import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { createDebrisController, createDebrisField, DEBRIS_MODELS } from '../src/debris-field.js';
import { DESTROYED_CAPITAL_POSITION, DESTROYED_CAPITAL_ROTATION, DESTROYED_CAPITAL_LENGTH } from '../src/background-battle.js';

const fakeModel = () => {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial()));
  return group;
};
const setup = (seed = 42, mobile = false) => {
  const player = new THREE.Object3D(); player.position.set(696, -717, 1950);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, .1, 50000);
  camera.position.copy(player.position); camera.lookAt(player.position.clone().add(new THREE.Vector3(0, 0, -1)));
  camera.updateMatrixWorld(true);
  const models = new Map(DEBRIS_MODELS.map(spec => [spec.key, fakeModel()]));
  return { player, camera, models, field: createDebrisField({ models, player, camera, seed, mobile }) };
};

test('a destroyed debris instance is removed from rendering and collision and can be restored', () => {
  const { field, player, camera } = setup();
  for (const item of field.instances) item.position.set(100000,100000,100000);
  const item=field.instances[0];item.position.set(0,0,-100);
  camera.position.set(0,0,0);camera.lookAt(0,0,-100);camera.updateMatrixWorld(true);player.position.set(0,0,0);
  field.group.visible=true;field.update(0);
  const from=new THREE.Vector3(0,0,0),to=new THREE.Vector3(0,0,-200);
  assert.equal(field.hitSegment(from,to,0),item);
  assert.equal(field.destroy(item),true);field.update(0);
  assert.equal(field.hitSegment(from,to,0),null);assert.ok(!field.renderedInstances.includes(item));
  field.restore();field.update(0);assert.equal(field.hitSegment(from,to,0),item);
});

test('all debris forms a navigable three-dimensional field around the wreck', () => {
  const inverse = new THREE.Quaternion().setFromEuler(DESTROYED_CAPITAL_ROTATION).invert();
  for (const seed of [1, 42, 99, 12345]) {
    const { field, player } = setup(seed);
    assert.equal(field.instances.length, 412, 'roughly 40% more fragments than the previous 294');
    assert.ok(field.instances.every(item => item.position.distanceTo(DESTROYED_CAPITAL_POSITION) < 3300), 'all debris stays close to the wreck');
    const locals = field.instances.map(item => item.position.clone().sub(DESTROYED_CAPITAL_POSITION).applyQuaternion(inverse));
    assert.ok(locals.every(v => Math.abs(v.x) <= DESTROYED_CAPITAL_LENGTH * .55));
    for (const xSign of [-1, 1]) for (const ySign of [-1, 1]) for (const zSign of [-1, 1]) {
      assert.ok(locals.filter(v => v.x*xSign > 0 && v.y*ySign > 0 && v.z*zSign > 0).length >= 10, 'debris occupies every side of the hull');
    }
    const start = player.position.clone(), end = start.clone().add(new THREE.Vector3(-.446, 0, -.895).multiplyScalar(260));
    const lane = new THREE.Line3(start, end), closest = new THREE.Vector3();
    for (let i=0; i<field.instances.length; i++) {
      const a = field.instances[i];
      assert.ok(lane.closestPointToPoint(a.position, true, closest).distanceTo(a.position) > a.size + 45, 'spawn and initial flight corridor remain clear');
      for (let j=i+1; j<field.instances.length; j++) {
        const b=field.instances[j];
        assert.ok(a.position.distanceTo(b.position) >= Math.max(55, (a.size+b.size)*.55+20), 'pieces have room between them');
      }
    }
  }
});

test('all textured debris types are distributed around the hull reproducibly', () => {
  const { field } = setup();
  assert.equal(field.group.userData.playerCollision, true); assert.equal(field.meshes.length, 15);
  assert.equal(field.instances.length, 412);
  assert.ok(!DEBRIS_MODELS.some(spec => spec.key === 'wreckage-cloud-plain'));
  for (const spec of DEBRIS_MODELS) {
    const items = field.instances.filter(item => item.key === spec.key);
    assert.equal(items.length, spec.key === 'textured-field' ? 34 : 27);
    assert.ok(items.every(item => item.clustered && (item.large ? item.size >= 130 && item.size <= 230 : item.size >= spec.minSize && item.size <= spec.maxSize)));
    assert.ok(items.some(item => item.position.y > DESTROYED_CAPITAL_POSITION.y));
    assert.ok(items.some(item => item.position.y < DESTROYED_CAPITAL_POSITION.y));
  }
  assert.equal(field.instances.filter(item => item.large).length, 12, 'additional very large recognizable fragments');
  assert.ok(field.instances.filter(item => item.large).every(item => ['truss-frame', 'x-wing', 'debris-plating', 'laser-turret'].includes(item.key)));
  const positions = f => f.instances.map(item => item.position.toArray());
  assert.deepEqual(positions(field), positions(setup().field));
  assert.notDeepEqual(positions(field), positions(setup(99).field));
});

test('wrecks share geometry and submit only a bounded number of nearby visible instances', () => {
  for (const mobile of [false, true]) {
    const { field, models, camera, player } = setup(42, mobile);
    camera.position.copy(DESTROYED_CAPITAL_POSITION).add(new THREE.Vector3(0,1100,3800)); camera.lookAt(DESTROYED_CAPITAL_POSITION); camera.updateMatrixWorld(true); player.position.copy(camera.position);
    field.group.visible = true; field.update(0);
    let visible = 0;
    for (let i = 0; i < field.meshes.length; i++) {
      const mesh = field.meshes[i], source = models.get(DEBRIS_MODELS[i].key).children[0];
      assert.ok(mesh.isInstancedMesh);
      assert.equal(mesh.geometry, source.geometry, 'repetitions share the source geometry');
      assert.ok(mesh.count <= 8, 'visible repetitions stay within the per-type rendering budget');
      visible += mesh.count;
    }
    assert.ok(visible >= (mobile ? 4 : 6), 'multiple wrecks are visible near the hull');
    assert.ok(field.instances.some(item => item.large && field.renderedInstances.includes(item)), 'large pieces are not all culled near the wreck');
    assert.ok(visible <= (mobile ? 60 : 96), 'the whole field has a global render budget');
    field.group.visible = false; field.update(2);
    assert.ok(field.meshes.every(mesh => mesh.count === 0));
  }
});

test('a dense view may display more debris than the old 72-instance cap', () => {
  const { field, player, camera } = setup();
  player.position.copy(DESTROYED_CAPITAL_POSITION).add(new THREE.Vector3(0, 1250, 3500));
  camera.position.copy(player.position); camera.lookAt(DESTROYED_CAPITAL_POSITION); camera.updateMatrixWorld(true);
  field.group.visible = true; field.update(0);
  assert.ok(field.renderedInstances.length > 72, 'additional pieces are visible rather than only present in the field data');
  assert.ok(field.renderedInstances.length <= 96);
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
  assert.equal(field.hitSegment(start, end, 0), wreck, 'the same visible wreck blocks laser fire');
  player.position.copy(end); camera.position.copy(end); camera.lookAt(end.clone().add(new THREE.Vector3(0, 0, -1)));
  field.update(.1);
  assert.equal(field.hitPlayer(start, end, 6.5), wreck, 'swept collision keeps the previous visible frame');
  assert.equal(field.hitPlayer(start.clone().add(new THREE.Vector3(80, 0, 0)), end.clone().add(new THREE.Vector3(80, 0, 0)), 6.5), null, 'near misses remain safe');
  field.group.visible = false; assert.equal(field.hitPlayer(start, end, 6.5), null, 'inactive level has no collision');
});

test('large fragments retain navigable swept collisions at their displayed scale', () => {
  const { field, player } = setup();
  const large = field.instances.find(item => item.large);
  for (const item of field.instances) item.position.set(100000, 100000, 100000);
  const start = player.position.clone(), end = start.clone().add(new THREE.Vector3(0, 0, -600));
  large.position.copy(start).add(new THREE.Vector3(0, 0, -300));
  field.group.visible = true; field.update(0); field.update(.1);
  assert.ok(field.renderedInstances.includes(large));
  assert.equal(field.hitPlayer(start, end, 6.5), large);
  const offset = new THREE.Vector3(large.size * 2, 0, 0);
  assert.equal(field.hitPlayer(start.clone().add(offset), end.clone().add(offset), 6.5), null);
});

test('only rendered wrecks collide and the nearest wrecks take priority', () => {
  const { field, player } = setup();
  for (const item of field.instances) item.position.set(100000, 100000, 100000);
  const sameType = field.instances.filter(item => item.key === field.instances[0].key);
  for (let i=0;i<9;i++) { sameType[i].position.copy(player.position).add(new THREE.Vector3(i*25-75,0,-500)); sameType[i].size=20; }
  const nearest = sameType[8]; nearest.position.copy(player.position).add(new THREE.Vector3(0,0,-80));
  field.group.visible = true; field.update(0);
  assert.ok(field.renderedInstances.includes(nearest), 'a nearby wreck cannot be displaced by distant ones');
  assert.equal(field.hitPlayer(nearest.position, nearest.position, 6.5), null, 'newly selected geometry is displayed before becoming dangerous');
  assert.equal(field.hitSegment(nearest.position, nearest.position, 0), nearest, 'shots before the next field update see the last displayed geometry');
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
