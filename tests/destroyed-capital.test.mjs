import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const fakeModel = () => {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(8, 3, 5), new THREE.MeshStandardMaterial({ color: 0x777777 })));
  return root;
};

test('the wreck sits farther left and lower in the approach view', async () => {
  const { DESTROYED_CAPITAL_POSITION } = await import('../src/background-battle.js');
  const start = new THREE.Vector3(0, -600, -2806.6666666666665);
  const previous = new THREE.Vector3(-1454.6168, -1249.6, -856.19936);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, .1, 50000);
  camera.position.copy(start); camera.lookAt(previous); camera.updateMatrixWorld(true);
  const before = previous.clone().project(camera), after = DESTROYED_CAPITAL_POSITION.clone().project(camera);
  assert.ok(after.x < before.x - .1, 'wreck shifts visibly left');
  assert.ok(after.y < before.y - .1, 'wreck shifts visibly down');
});

test('destroyed capital is stationary and has bounded local particle fires', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const { DESTROYED_CAPITAL_POSITION } = await import('../src/background-battle.js');
  const source = fakeModel(), originalEmissive = source.children[0].material.emissive.getHex();
  const origin = new THREE.Vector3(0, -600, -2806);
  const wreck = createDestroyedCapitalWreck({ source, origin, mobile: false });
  assert.equal(wreck.group.name, 'destroyed-capital-wreck');
  assert.equal(wreck.group.userData.playerCollision, true);
  assert.equal(source.children[0].material.emissive.getHex(), originalEmissive, 'the whole hull is not made emissive');
  assert.ok(wreck.group.position.distanceTo(DESTROYED_CAPITAL_POSITION) < 1e-8);
  const model = wreck.group.getObjectByName('destroyed-capital-model');
  assert.equal(model.parent.scale.x, 600, '8-unit test hull is normalized to 4800 units');
  const fire = wreck.group.getObjectByName('wreck-fire');
  assert.ok(fire?.isPoints, 'fire uses a single bounded particle system');
  assert.equal(fire.geometry.attributes.position.count, 208, '30% more small fire particles, still in one draw');
  assert.equal(wreck.group.getObjectByName('wreck-short-circuit-sparks'), undefined);
  const position = wreck.group.position.clone(), rotation = wreck.group.quaternion.clone();
  wreck.update(1, position); wreck.update(20, position);
  assert.ok(wreck.group.position.equals(position) && wreck.group.quaternion.equals(rotation));
  wreck.update(2, position.clone().add(new THREE.Vector3(40000, 0, 0)));
  assert.equal(wreck.group.visible, false, 'distant scenery is culled');
});

test('additional damage locations and mobile particles stay bounded and shared', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const source = fakeModel();
  for (const [i, name] of ['Hangar', 'Services', 'Batteries'].entries()) {
    const section = new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial());
    section.name = name; section.position.set(i * 2 - 2, 1, 0); source.add(section);
  }
  const wreck = createDestroyedCapitalWreck({ source, mobile: true });
  assert.equal(wreck.group.getObjectByName('wreck-fire').geometry.attributes.position.count, 156);
  assert.equal(wreck.group.getObjectByName('electrical-arcs').geometry.attributes.position.count, 33 * 72);
  assert.equal(wreck.group.children.filter(child => child.name === 'electrical-arcs').length, 1);
});

test('wreck has independent flickering windows and hangar tubes anchored to original fault nodes', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const source = fakeModel();
  for (const [i, name] of ['Fault_Bridge_A', 'Fault_Bridge_B', 'Fault_Side_A', 'Fault_Side_B', 'Fault_Bay_A', 'Fault_Bay_B'].entries()) {
    const anchor = new THREE.Object3D(); anchor.name = name; anchor.position.set(i * .6 - 1.5, 1, 2.5); source.add(anchor);
  }
  const wreck = createDestroyedCapitalWreck({ source });
  const windows = wreck.group.getObjectByName('wreck-window-lights');
  const tubes = wreck.group.getObjectByName('wreck-hangar-tubes');
  assert.ok(windows?.isInstancedMesh && tubes?.isInstancedMesh, 'two bounded shared draws');
  assert.ok(windows.count >= 4 && windows.count <= 12 && tubes.count >= 2 && tubes.count <= 6);
  assert.ok(windows.material.depthTest && tubes.material.depthTest, 'hull can occlude the lights');
  assert.equal(wreck.collider.triangleCount, 12, 'decorative lights do not add collision');
  assert.equal(source.getObjectByName('wreck-window-lights'), undefined, 'the source asset is untouched');
  const samples = [];
  for (let t=0; t<8; t+=.1) {
    wreck.update(t, wreck.group.position);
    const a=new THREE.Color(), b=new THREE.Color(); windows.getColorAt(0,a); windows.getColorAt(1,b);
    const c=new THREE.Color(), d=new THREE.Color(); tubes.getColorAt(0,c); tubes.getColorAt(1,d);
    samples.push([a.r,b.r,c.r,d.r]);
  }
  assert.ok(new Set(samples.map(row => row[0].toFixed(2))).size > 3, 'window brightness flickers');
  assert.ok(samples.some(row => Math.abs(row[0]-row[1]) > .1), 'windows do not flash in lockstep');
  assert.ok(new Set(samples.map(row => row[2].toFixed(2))).size > 3, 'hangar tubes flicker');
  assert.ok(samples.some(row => Math.abs(row[2]-row[3]) > .1), 'hangar tubes flicker independently');
  wreck.update(9, wreck.group.position.clone().add(new THREE.Vector3(10000,0,0)));
  assert.equal(windows.visible, false); assert.equal(tubes.visible, false);
  wreck.update(10, wreck.group.position); assert.equal(windows.visible, true); assert.equal(tubes.visible, true);
});

test('wreck keeps the original geometry and leaves its source unchanged', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const source = fakeModel();
  source.position.set(20000, -120, 7000); source.scale.setScalar(30); source.rotation.y = -Math.PI / 8; source.visible = false;
  const sourceColor = source.children[0].material.color.clone();
  const wreck = createDestroyedCapitalWreck({ source });
  const model = wreck.group.getObjectByName('destroyed-capital-model');
  assert.equal(model.visible, true);
  assert.equal(model.parent.scale.x, 600, 'normalization ignores the source placement');
  assert.ok(source.children[0].material.color.equals(sourceColor));
  assert.ok(model.children[0].material.color.equals(sourceColor.clone().multiplyScalar(.55)), 'the hull presentation is deliberately dim');
  assert.equal(model.children[0].material.metalness, source.children[0].material.metalness, 'the displayed hull retains its original metalness');
  assert.equal(source.children[0].material.emissive.getHex(), 0, 'presentation adjustment stays on the copy');
  assert.equal(model.children[0].geometry, source.children[0].geometry);
  assert.equal(source.visible, false);
  assert.equal(source.position.x, 20000);
  assert.equal(source.scale.x, 30);
});

test('static hull parts sharing material are batched without moving collision geometry', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const source = new THREE.Group(), material = new THREE.MeshStandardMaterial({ color: 0x777777 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(8,3,5),material), b = new THREE.Mesh(new THREE.BoxGeometry(8,3,5),material);
  a.position.x = -12; b.position.x = 12; source.add(a,b);
  const wreck = createDestroyedCapitalWreck({ source });
  const batch = wreck.group.getObjectByName('wreck-static-batches');
  assert.ok(batch && batch.children.length === 1, 'two compatible draws become one');
  assert.equal(batch.children[0].geometry.index.count, a.geometry.index.count + b.geometry.index.count);
  assert.equal(wreck.collider.triangleCount, 24);
  assert.ok(source.children.every(mesh => mesh.visible), 'source remains unchanged');
});

test('batching identity transforms does not modify or dispose source geometry', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const source = new THREE.Group(), material = new THREE.MeshBasicMaterial(), geometry = new THREE.BoxGeometry(8,3,5);
  let disposed = 0; geometry.addEventListener('dispose', () => disposed++);
  source.add(new THREE.Mesh(geometry,material),new THREE.Mesh(geometry,material));
  const wreck = createDestroyedCapitalWreck({source});
  assert.ok(wreck.group.getObjectByName('wreck-static-batches'));
  assert.equal(disposed,0); assert.equal(source.children[0].geometry,geometry);
});

test('the original Wreck VII file retains its exact downloaded contents', async () => {
  const file = await readFile(new URL('../public/assets/meshy-debris/wreck-vii-original.glb', import.meta.url));
  assert.equal(file.byteLength, 30301604);
  assert.equal(createHash('sha256').update(file).digest('hex'), 'a0dc358698e9e925aab4857093161313f9501f922200b161429ac30761e4d160');
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
  assert.equal(json.meshes.length, 18); assert.equal(json.materials.length, 30);
  assert.ok(json.animations.some(animation => animation.name === 'ResidualPower' && animation.channels.length === 6));
  for (const name of ['Hull', 'Hangar', 'Services', 'BridgeDetails']) assert.ok(json.nodes.some(node => node.name === name));
});

test('destroyed capital loads only on level two, cancels cleanly and is reused', async () => {
  const { createDestroyedCapitalController } = await import('../src/destroyed-capital.js');
  const scene = new THREE.Scene(), player = new THREE.Object3D(); let calls=0, release;
  const loader = { loadAsync: path => { assert.match(path, /meshy-debris\/wreck-vii-original\.glb$/); calls++; return new Promise(resolve => { release = () => resolve({scene:fakeModel(), animations:[new THREE.AnimationClip('ResidualPower', 48, [])]}); }); } };
  const controller = createDestroyedCapitalController({ loader, scene, player, assetPath: '/assets' });
  await controller.setActive(false); assert.equal(calls, 0);
  const pending = controller.setActive(true); await controller.setActive(false); release(); await pending;
  assert.equal(scene.children.length, 0, 'leaving while loading does not show the wreck');
  await controller.setActive(true);
  assert.equal(calls, 1, 'the original loaded asset is reused');
  assert.equal(scene.children.length, 1);
  await controller.setActive(false); assert.equal(controller.wreck.group.visible, false);
});

test('collider preparation yields and can be cancelled before the wreck becomes visible', async () => {
  const { createDestroyedCapitalController } = await import('../src/destroyed-capital.js');
  const scene = new THREE.Scene(), player = new THREE.Object3D(), source = new THREE.Group();
  source.add(new THREE.Mesh(new THREE.SphereGeometry(10,128,128), new THREE.MeshBasicMaterial()));
  const controller = createDestroyedCapitalController({ loader: { loadAsync: async () => ({scene:source, animations:[new THREE.AnimationClip('ResidualPower', 48, [])]}) }, scene, player, assetPath: '/assets' });
  const pending = controller.setActive(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(scene.children.length, 0, 'unprepared geometry is not rendered as a hidden hazard');
  await controller.setActive(false); await pending;
  assert.equal(scene.children.length, 0); assert.equal(controller.wreck, null);
});


test('residual power animates only the six named light nodes without merging them or making them collision geometry', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const source = fakeModel(), originalColor = source.children[0].material.color.clone();
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x223344 });
  for (const name of ['Fault_Bridge_A', 'Fault_Bridge_B']) {
    const light = new THREE.Mesh(new THREE.BoxGeometry(1,1,1),material); light.name = name; light.scale.setScalar(0); source.add(light);
  }
  const times = [0,1,1.5,48], values = [0,0,0, 1,1,1, 0,0,0, 0,0,0];
  const clip = new THREE.AnimationClip('ResidualPower', 48, [new THREE.VectorKeyframeTrack('Fault_Bridge_A.scale', times, values, THREE.InterpolateDiscrete)]);
  const wreck = createDestroyedCapitalWreck({ source, animations:[clip] });
  const model = wreck.group.getObjectByName('destroyed-capital-model'), a = model.getObjectByName('Fault_Bridge_A'), b = model.getObjectByName('Fault_Bridge_B');
  assert.equal(wreck.collider.triangleCount, 12, 'animated lights are not part of the static collision hull');
  assert.ok(a.visible && b.visible, 'animated nodes are never hidden by batching');
  assert.equal(a.material.emissive.getHex(), material.emissive.getHex());
  assert.ok(a.material.color.equals(material.color), 'fault emitters retain their original material');
  assert.ok(source.children[0].material.color.equals(originalColor), 'source material stays untouched');
  wreck.update(.5, wreck.group.position); assert.equal(a.scale.x, 0); assert.equal(b.scale.x, 0);
  wreck.update(1.25, wreck.group.position); assert.equal(a.scale.x, 1); assert.equal(b.scale.x, 0);
  wreck.update(2, wreck.group.position); assert.equal(a.scale.x, 0);
  wreck.update(49.25, wreck.group.position); assert.equal(a.scale.x, 1, 'the original 48-second clip loops');
});


test('loading fails safely when the Wreck VII residual-power animation is missing', async () => {
  const { createDestroyedCapitalController } = await import('../src/destroyed-capital.js');
  const scene = new THREE.Scene(), player = new THREE.Object3D(), errors=[];
  const controller = createDestroyedCapitalController({ loader: { loadAsync: async () => ({ scene:fakeModel(), animations:[] }) }, scene, player, assetPath:'/assets', onError:(...args)=>errors.push(args) });
  assert.equal(await controller.setActive(true), null); assert.equal(scene.children.length, 0); assert.equal(errors.length, 1);
});
