import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as view from '../src/level-view.js';

test('flight camera keeps a constant relative position when frame time varies', () => {
  assert.equal(typeof view.carryFlightCamera, 'function');
  assert.equal(typeof view.flightCameraBlend, 'function');
  const player = new THREE.Vector3(), previous = player.clone();
  const camera = new THREE.Vector3(0, 6, 14), look = new THREE.Vector3(0, 2.3, -14);
  const desired = new THREE.Vector3(), target = new THREE.Vector3();
  const distances = [];
  for (let i = 0; i < 300; i++) {
    const dt = i % 2 ? 1 / 30 : 1 / 120;
    previous.copy(player); player.z -= 120 * dt;
    view.carryFlightCamera(camera, look, player, previous);
    desired.copy(player).add(new THREE.Vector3(0, 6, 14));
    target.copy(player).add(new THREE.Vector3(0, 2.3, -14));
    camera.lerp(desired, view.flightCameraBlend(.12, dt));
    look.lerp(target, view.flightCameraBlend(.2, dt));
    distances.push(camera.z - player.z);
  }
  assert.ok(Math.max(...distances) - Math.min(...distances) < 1e-8);
  assert.ok(Math.abs(look.z - player.z + 14) < 1e-8);
});

test('camera damping has the same response over time at different frame rates', () => {
  assert.equal(typeof view.flightCameraBlend, 'function');
  const response = dt => { let value = 0; for (let t = 0; t < 1 - dt / 2; t += dt) value += (1 - value) * view.flightCameraBlend(.12, dt); return value; };
  assert.ok(Math.abs(response(1 / 30) - response(1 / 120)) < 1e-9);
});
