import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { createDebrisController, createDebrisField, DEBRIS_MODELS } from '../src/debris-field.js';
import { DESTROYED_CAPITAL_POSITION, DESTROYED_CAPITAL_ROTATION } from '../src/background-battle.js';

const fakeModel = () => {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial()));
  return group;
};
const setup = (seed = 42, mobile = false) => {
  const player = new THREE.Object3D(); player.position.set(0, -600, -2806);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, .1, 50000);
  camera.position.copy(player.position); camera.lookAt(player.position.clone().add(new THREE.Vector3(0, 0, -1)));
  camera.updateMatrixWorld(true);
  const models = new Map(DEBRIS_MODELS.map(spec => [spec.key, fakeModel()]));
  return { player, camera, models, field: createDebrisField({ models, player, camera, seed, mobile }) };
};

test('the starting battlefield retains visible debris and a clear spawn', () => {
  for (const seed of [1, 42, 99]) {
    const { field, player } = setup(seed);
    const nearby = field.instances.filter(item => item.position.distanceTo(player.position) <= 1050);
    assert.ok(nearby.length >= 25 && nearby.length <= 115, `${nearby.length} wrecks near the start`);
    assert.ok(nearby.every(item => item.position.distanceTo(player.position) >= 150), 'spawn is clear');
    assert.ok(nearby.some(item => item.position.z > player.position.z), 'wrecks surround the player');
    field.group.visible = true; field.update(0);
    assert.ok(field.meshes.reduce((sum, mesh) => sum + mesh.count, 0) >= 6, 'wrecks are visible at the start');
  }
});

test('textured wreck types appear at varied, deterministic locations', () => {
  const { field, player } = setup();
  assert.equal(field.group.userData.playerCollision, true);
  assert.equal(field.meshes.length, 15);
  assert.equal(field.instances.length, 150);
  for (const key of ['cockpit-console','maneuvering-thruster','laser-turret','truss-frame','textured-field','wreckage-cloud','avionics-box','conduit-pipe','debris-plating','debris-girder','armor-shard','hydraulic-actuator','debris-pod']) {
    assert.ok(DEBRIS_MODELS.some(spec => spec.key === key), `${key} is included`);
  }
  const cluster = field.instances.filter(item => item.clustered);
  assert.equal(cluster.length, 150, 'all pieces surround the wreck');
  assert.ok(!DEBRIS_MODELS.some(spec => spec.key === 'wreckage-cloud-plain'), 'untextured model is absent from the battlefield');
  assert.ok(cluster.every(item => item.position.distanceTo(DESTROYED_CAPITAL_POSITION) < 3500));
  assert.ok(cluster.some(item => item.position.y > DESTROYED_CAPITAL_POSITION.y) && cluster.some(item => item.position.y < DESTROYED_CAPITAL_POSITION.y), 'pieces surround the wreck in three dimensions');
  const approach = DESTROYED_CAPITAL_POSITION.clone().add(new THREE.Vector3(-700, 850, -1150).applyEuler(DESTROYED_CAPITAL_ROTATION));
  assert.ok(cluster.filter(item => item.position.distanceTo(approach) < 950).length >= 24, 'a visible concentration sits near one side of the hull');
  assert.ok(cluster.some(item => item.size >= 60), 'large groups of fragments remain discernible at a distance');
  for (const spec of DEBRIS_MODELS) {
    const items = field.instances.filter(item => item.key === spec.key);
    assert.equal(items.length, 10);
    assert.ok(items.some(item => item.position.distanceTo(player.position) < 800), 'visible near the start');
    assert.equal(items.filter(item => item.clustered).length, 10, 'every piece belongs to the wreck field');
    assert.ok(items.every(item => item.size >= spec.minSize && item.size <= spec.maxSize));
  }
  const positions = f => f.instances.map(item => item.position.toArray());
  assert.deepEqual(positions(field), positions(setup().field));
  assert.notDeepEqual(positions(field), positions(setup(99).field));
});

test('wrecks share geometry and submit only a bounded number of nearby visible instances', () => {
  for (const mobile of [false, true]) {
    const { field, models } = setup(42, mobile);
    field.group.visible = true; field.update(0);
    let visible = 0;
    for (let i = 0; i < field.meshes.length; i++) {
      const mesh = field.meshes[i], source = models.get(DEBRIS_MODELS[i].key).children[0];
      assert.ok(mesh.isInstancedMesh);
      assert.equal(mesh.geometry, source.geometry, 'repetitions share the source geometry');
      assert.ok(mesh.count <= 3, 'visible repetitions stay within the per-type rendering budget');
      visible += mesh.count;
    }
    assert.ok(visible >= (mobile ? 4 : 6), 'multiple wrecks are visible from the start');
    assert.ok(visible <= (mobile ? 16 : 24), 'the whole field has a global render budget');
    field.group.visible = false; field.update(2);
    assert.ok(field.meshes.every(mesh => mesh.count === 0));
  }
});

test('a detached camera sees distant wreck debris while the player remains elsewhere', () => {
  const { field, player, camera } = setup();
  for (const item of field.instances) item.position.set(100000, 100000, 100000);
  const wreck = field.instances[0];
  camera.position.copy(DESTROYED_CAPITAL_POSITION).add(new THREE.Vector3(0, 0, 5000));
  camera.lookAt(DESTROYED_CAPITAL_POSITION); camera.updateMatrixWorld(true);
  wreck.position.copy(DESTROYED_CAPITAL_POSITION);
  assert.ok(wreck.position.distanceTo(player.position) > 1250);
  field.group.visible = true; field.update(0);
  assert.ok(field.renderedInstances.includes(wreck), 'camera proximity determines distant visibility');
});

test('wreck debris remains visible from several sides of the wreck', () => {
  const { field, player, camera } = setup();
  field.group.visible = true;
  for (const offset of [[0, 0, 4000], [4000, 1000, 0], [-3500, -500, 1000]]) {
    camera.position.copy(DESTROYED_CAPITAL_POSITION).add(new THREE.Vector3(...offset));
    player.position.copy(camera.position);
    camera.lookAt(DESTROYED_CAPITAL_POSITION);
    field.update(0);
    assert.ok(field.meshes.reduce((sum, mesh) => sum + mesh.count, 0) >= 4, `wrecks visible from ${offset}`);
  }
});

test('models load only for level two and are reused on return', async () => {
  const { player, camera } = setup(), scene = new THREE.Scene(), calls = [];
  const loader = { loadAsync: async path => { calls.push(path); return { scene: fakeModel() }; } };
  const controller = createDebrisController({ loader, scene, player, camera, assetPath: '/assets', mobile: false });
  await controller.setActive(false);
  assert.equal(calls.length, 0); assert.equal(scene.children.length, 0);
  await controller.setActive(true);
  assert.equal(calls.length, DEBRIS_MODELS.length); assert.equal(scene.children.length, 1);
  assert.ok(controller.field.group.visible && controller.field.group.userData.playerCollision);
  controller.update(1);
  await controller.setActive(false);
  assert.equal(controller.field.group.visible, false);
  assert.equal(controller.field.renderedInstances.length, 0, 'leaving the level clears previously visible hazards');
  assert.equal(controller.hitPlayer(player.position, player.position, 6.5), null);
  await controller.setActive(true);
  assert.equal(calls.length, DEBRIS_MODELS.length, 'models are reused after leaving and returning');
});

test('the first wreck becomes visible while later types are still loading', async () => {
  const { player, camera } = setup(), scene = new THREE.Scene();
  let release, calls = 0;
  const loader = { loadAsync: () => {
    calls++;
    return calls === 2 ? new Promise(resolve => { release = () => resolve({ scene: fakeModel() }); }) : Promise.resolve({ scene: fakeModel() });
  } };
  const controller = createDebrisController({ loader, scene, player, camera, assetPath: '/assets' });
  const pending = controller.setActive(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(scene.children.length, 1);
  assert.equal(controller.field.meshes.length, 1, 'first type is ready without waiting for all assets');
  release(); await pending;
  assert.equal(controller.field.meshes.length, DEBRIS_MODELS.length);
});

test('visible wrecks collide with the player even when a fast frame crosses them', () => {
  const { field, player, camera } = setup();
  for (const item of field.instances) item.position.set(100000, 100000, 100000);
  const wreck = field.instances[0], start = player.position.clone();
  wreck.position.copy(start).add(new THREE.Vector3(0, 0, -180)); wreck.size = 30;
  field.group.visible = true; field.update(0);
  assert.ok(field.renderedInstances.includes(wreck), 'the obstacle was rendered before the crossing');
  const end = start.clone().add(new THREE.Vector3(0, 0, -360));
  player.position.copy(end); camera.position.copy(end); camera.lookAt(end.clone().add(new THREE.Vector3(0, 0, -1)));
  field.update(.1);
  assert.equal(field.hitPlayer(start, end, 6.5), wreck, 'swept collision keeps the previous visible frame');
  assert.equal(field.hitPlayer(start.clone().add(new THREE.Vector3(80, 0, 0)), end.clone().add(new THREE.Vector3(80, 0, 0)), 6.5), null, 'near misses remain safe');
  field.group.visible = false; assert.equal(field.hitPlayer(start, end, 6.5), null, 'inactive level has no collision');
});

test('only rendered wrecks collide and the nearest wrecks take priority', () => {
  const { field, player } = setup();
  for (const item of field.instances) item.position.set(100000, 100000, 100000);
  const sameType = field.instances.filter(item => item.key === field.instances[0].key);
  for (let i=0;i<7;i++) { sameType[i].position.copy(player.position).add(new THREE.Vector3(i*25-75,0,-500)); sameType[i].size=20; }
  const nearest = sameType[6]; nearest.position.copy(player.position).add(new THREE.Vector3(0,0,-80));
  field.group.visible = true; field.update(0);
  assert.ok(field.renderedInstances.includes(nearest), 'a nearby wreck cannot be displaced by distant ones');
  assert.equal(field.hitPlayer(nearest.position, nearest.position, 6.5), null, 'newly selected geometry is displayed before becoming dangerous');
  field.update(.05);
  assert.equal(field.hitPlayer(nearest.position, nearest.position, 6.5), nearest);
  const unrendered = sameType.find(item => !field.renderedInstances.includes(item));
  assert.ok(unrendered);
  assert.equal(field.hitPlayer(unrendered.position, unrendered.position, 6.5), null, 'culled geometry is not a hidden obstacle');
  player.position.copy(nearest.position).add(new THREE.Vector3(0,0,10)); field.update(.1);
  assert.ok(field.renderedInstances.includes(nearest), 'wreck remains rendered close to the player');
});

test('leaving level two during loading does not add wrecks to level one', async () => {
  const { player, camera } = setup(), scene = new THREE.Scene(), calls = [];
  let release;
  const loader = { loadAsync: path => {
    calls.push(path);
    if (calls.length === 1) return new Promise(resolve => { release = () => resolve({ scene: fakeModel() }); });
    return Promise.resolve({ scene: fakeModel() });
  } };
  const controller = createDebrisController({ loader, scene, player, camera, assetPath: '/assets', mobile: false });
  const pending = controller.setActive(true);
  await controller.setActive(false); release(); await pending;
  assert.equal(scene.children.length, 0);
  await controller.setActive(true);
  assert.equal(calls.length, DEBRIS_MODELS.length); assert.equal(scene.children.length, 1);
});

test('optimized GLBs keep the textured models within the geometry and file-size budget', () => {
  for (const spec of DEBRIS_MODELS) {
    const path = `public/assets/meshy-debris/${spec.path}`;
    assert.ok(statSync(path).size < 6 * 1024 * 1024, `${spec.key} is small enough to load`);
    const file = readFileSync(path);
    assert.equal(file.toString('ascii', 0, 4), 'glTF');
    const jsonLength = file.readUInt32LE(12);
    const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8'));
    const primitive = gltf.meshes[0].primitives[0];
    assert.ok(gltf.accessors[primitive.indices].count / 3 <= 32000);
    assert.deepEqual(Object.keys(primitive.attributes).sort(), ['NORMAL', 'POSITION', 'TEXCOORD_0']);
    assert.equal(gltf.images?.length ?? 0, 3, 'color, surface and normal maps are retained');
    const colorIndex = gltf.materials[primitive.material].pbrMetallicRoughness.baseColorTexture?.index;
    assert.ok(Number.isInteger(colorIndex), `${spec.key} has a base color texture`);
    const imageIndex = gltf.textures[colorIndex]?.source;
    assert.ok(Number.isInteger(imageIndex) && gltf.images[imageIndex], `${spec.key} color texture points to an image`);
  }
});

test('explosion debris and battlefield share an in-flight model request', async () => {
  const {player,camera}=setup(),scene=new THREE.Scene();let calls=0,release;
  const loader={loadAsync:()=>{calls++;return new Promise(resolve=>{release=()=>resolve({scene:fakeModel()});});}};
  const controller=createDebrisController({loader,scene,player,camera,assetPath:'/assets'});
  const a=controller.getModel('tie-wing'),b=controller.getModel('tie-wing');assert.equal(calls,1);
  release();assert.equal(await a,await b);assert.equal(await controller.getModel('tie-wing'),await a);assert.equal(calls,1);
});
