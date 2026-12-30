import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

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
  assert.equal(wreck.group.userData.playerCollision, false);
  assert.equal(source.children[0].material.emissive.getHex(), originalEmissive, 'the whole hull is not made emissive');
  assert.ok(wreck.group.position.distanceTo(DESTROYED_CAPITAL_POSITION) < 1e-8);
  const model = wreck.group.getObjectByName('destroyed-capital-model');
  assert.equal(model.parent.scale.x, 600, '8-unit test hull is normalized to 4800 units');
  const fire = wreck.group.getObjectByName('wreck-fire');
  assert.ok(fire?.isPoints, 'fire uses a single bounded particle system');
  assert.equal(fire.geometry.attributes.position.count, 160, 'twice the previous number of fire particles');
  assert.equal(wreck.group.getObjectByName('wreck-short-circuit-sparks'), undefined);
  const position = wreck.group.position.clone(), rotation = wreck.group.quaternion.clone();
  wreck.update(1, position); wreck.update(20, position);
  assert.ok(wreck.group.position.equals(position) && wreck.group.quaternion.equals(rotation));
  wreck.update(2, position.clone().add(new THREE.Vector3(40000, 0, 0)));
  assert.equal(wreck.group.visible, false, 'distant scenery is culled');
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
  assert.equal(source.children[0].material.emissive.getHex(), 0, 'presentation adjustment stays on the copy');
  assert.equal(model.children[0].geometry, source.children[0].geometry);
  assert.equal(source.visible, false);
  assert.equal(source.position.x, 20000);
  assert.equal(source.scale.x, 30);
});

test('the game contains the original, unmodified CruiserFieryEmbers GLB', async () => {
  const file = await readFile(new URL('../public/assets/meshy-debris/cruiser-fiery-embers-original.glb', import.meta.url));
  assert.equal(file.byteLength, 92971352);
  assert.equal(createHash('sha256').update(file).digest('hex'), '8a97f319e3c1f5124ec1f510f76e9a139dcf1bf767b53cb258ef8bed0b73f99b');
});

test('destroyed capital loads only on level two, cancels cleanly and is reused', async () => {
  const { createDestroyedCapitalController } = await import('../src/destroyed-capital.js');
  const scene = new THREE.Scene(), player = new THREE.Object3D(); let calls=0, release;
  const loader = { loadAsync: path => { assert.match(path, /meshy-debris\/cruiser-fiery-embers-original\.glb$/); calls++; return new Promise(resolve => { release = () => resolve({scene:fakeModel()}); }); } };
  const controller = createDestroyedCapitalController({ loader, scene, player, assetPath: '/assets' });
  await controller.setActive(false); assert.equal(calls, 0);
  const pending = controller.setActive(true); await controller.setActive(false); release(); await pending;
  assert.equal(scene.children.length, 0, 'leaving while loading does not show the wreck');
  await controller.setActive(true);
  assert.equal(calls, 1, 'the original loaded asset is reused');
  assert.equal(scene.children.length, 1);
  await controller.setActive(false); assert.equal(controller.wreck.group.visible, false);
});
