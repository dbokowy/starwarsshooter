import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { resetFlightView } from '../src/level-view.js';
import * as flightView from '../src/level-view.js';

test('level two starts one third closer to the Death Star without moving it', () => {
  assert.equal(typeof flightView.moveFlightTowardBackdrop, 'function');
  const player = new THREE.Object3D(); player.position.set(0, 0, 40);
  const backdrop = new THREE.Object3D(); backdrop.position.set(0, -1800, -8500);
  const initial = player.position.clone(), station = backdrop.position.clone();
  const initialDistance = initial.distanceTo(station);
  flightView.moveFlightTowardBackdrop(player, backdrop);
  assert.ok(Math.abs(player.position.distanceTo(station) / initialDistance - 2 / 3) < 1e-10);
  assert.ok(player.position.distanceTo(initial.clone().lerp(station, 1 / 3)) < 1e-10);
  assert.ok(backdrop.position.equals(station));
  assert.ok(player.position.z > -5000, 'start remains inside the flight area');
});

test('level transition frames the player and Death Star and resets movement history', async () => {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 25000);
  camera.position.set(10000, 2000, 3000);
  const player = new THREE.Object3D();
  player.position.set(0, 0, 40);
  const look = new THREE.Vector3(9000, 1000, 3000);
  const previous = new THREE.Vector3(5000, 3000, 1000);
  resetFlightView(camera, player, look, previous, new THREE.Vector3(0, 6, 14), new THREE.Vector3(0, 2.3, -14));
  camera.updateMatrixWorld();
  const playerInView = player.position.clone().project(camera);
  assert.ok(Math.abs(playerInView.x) < 1 && Math.abs(playerInView.y) < 1 && playerInView.z < 1, 'player is within the camera view');
  assert.ok(previous.equals(player.position), 'teleport does not register as a drift');
  const bytes = readFileSync('public/assets/death-star.glb');
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  gltf.scene.position.sub(center);
  const star = new THREE.Group();
  star.add(gltf.scene);
  star.scale.setScalar(8000 / Math.max(size.x, size.y, size.z));
  star.position.set(0, -1800, -8500);
  star.updateMatrixWorld(true);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  assert.ok(frustum.intersectsBox(new THREE.Box3().setFromObject(star)), 'Death Star is in view');
});
