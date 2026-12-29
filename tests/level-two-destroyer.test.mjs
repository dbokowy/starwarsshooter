import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeLevelTwoDestroyer } from '../src/level-two-destroyer.js';

test('original GLB becomes a fog-free, visible, non-colliding level-two backdrop', async () => {
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  const bytes = readFileSync('public/assets/low-poly-imperial-star-destroyer.glb');
  const result = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  assert.equal(result.parser.json.asset.extras.author, 'Digital Sock (https://sketchfab.com/DigitalSock)');
  assert.equal(result.parser.json.asset.extras.license, 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)');
  assert.ok(result.parser.json.images.length > 0);
  const ship = makeLevelTwoDestroyer(result.scene);
  assert.equal(ship.visible, false);
  ship.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(ship);
  assert.ok(box.max.z < -5000, 'ship is outside playable Z bounds');
  assert.ok(box.getSize(new THREE.Vector3()).length() > 900, 'ship is large enough to see');
  ship.traverse(node => { if (node.isMesh) for (const mat of Array.isArray(node.material) ? node.material : [node.material]) assert.equal(mat.fog, false); });
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 25000);
  camera.position.set(0, 6, 54); camera.lookAt(0, 2.3, 26); camera.updateMatrixWorld(true);
  const projected = box.getCenter(new THREE.Vector3()).project(camera);
  assert.ok(Math.abs(projected.x) < 0.9 && Math.abs(projected.y) < 0.9 && projected.z < 1, 'ship starts within view');
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(projected.x, projected.y), camera);
  const starCenter = new THREE.Vector3(0, -1800, -8500);
  assert.ok(ray.ray.distanceSqToPoint(starCenter) > 4000 ** 2, 'station does not hide ship');
});

test('imperial capital ship is farther away than the fighter formations', () => {
  const model = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshBasicMaterial());
  const destroyer = makeLevelTwoDestroyer(model);
  assert.ok(destroyer.position.z < -7500);
});
