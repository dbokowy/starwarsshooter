import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { WAVE_ARRIVAL_FOV, waveArrivalView } from '../src/wave-arrival-camera.js';
import * as cameraFlow from '../src/wave-arrival-camera.js';

test('level-two camera stays close to and follows the approaching formation', () => {
  const player = new THREE.Vector3(0, 0, 0);
  const roots = [-66, -22, 22, 66].map(x => { const root = new THREE.Object3D(); root.position.set(x, 0, -4000); return root; });
  const first = waveArrivalView(roots, player);
  assert.ok(first.cameraPos.distanceTo(first.lookTarget) < 400, 'camera is near the wave, not thousands of units away');
  assert.ok(first.cameraPos.z > first.lookTarget.z, 'camera looks toward the oncoming ships');
  assert.ok(WAVE_ARRIVAL_FOV <= 45, 'the ships receive a visible zoom');
  const camera = new THREE.PerspectiveCamera(WAVE_ARRIVAL_FOV, 16 / 9, .1, 10000);
  camera.position.copy(first.cameraPos); camera.lookAt(first.lookTarget); camera.updateMatrixWorld();
  assert.ok(roots.every(root => Math.abs(root.position.clone().project(camera).x) < .9), 'formation fits in the frame');
  roots.forEach(root => { root.position.z += 500; });
  const moved = waveArrivalView(roots, player);
  assert.ok(Math.abs(moved.lookTarget.z - first.lookTarget.z - 500) < .001, 'camera target follows the actual ships');
  assert.ok(Math.abs(moved.cameraPos.z - first.cameraPos.z - 500) < .001, 'camera travels with the formation');
});

test('an empty wave has no arrival view', () => {
  assert.equal(waveArrivalView([], new THREE.Vector3()), null);
});

test('control returns only after camera position, aim, and field of view have settled', () => {
  const camera = new THREE.PerspectiveCamera(70), desired = new THREE.Vector3(2, 3, 10), look = new THREE.Vector3(0, 0, -20);
  camera.position.copy(desired);
  assert.equal(cameraFlow.flightCameraSettled(camera, desired, look, look, 70), true);
  camera.position.x += 1;
  assert.equal(cameraFlow.flightCameraSettled(camera, desired, look, look, 70), false);
  camera.position.copy(desired); camera.fov = 69;
  assert.equal(cameraFlow.flightCameraSettled(camera, desired, look, look, 70), false);
  camera.fov = 70;
  assert.equal(cameraFlow.flightCameraSettled(camera, desired, look.clone().add(new THREE.Vector3(1, 0, 0)), look, 70), false);
});

test('the approaching wave grows in frame over the presentation', () => {
  const player = new THREE.Vector3(), roots = [-40, 40].map(x => { const root = new THREE.Object3D(); root.position.set(x, 0, -3000); return root; });
  const start = waveArrivalView(roots, player, 0), end = waveArrivalView(roots, player, 1);
  assert.ok(end.cameraPos.distanceTo(end.lookTarget) < start.cameraPos.distanceTo(start.lookTarget) * .65);
});
