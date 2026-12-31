import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as view from '../src/level-view.js';

test('portrait touch view widens smoothly while landscape and desktop framing remain unchanged', () => {
  assert.equal(view.mobileFlightFov(70, 16 / 9, false), 70);
  assert.equal(view.mobileFlightFov(70, 16 / 9, true), 70);
  assert.equal(view.mobileFlightFov(70, .46, false), 70);
  assert.ok(view.mobileFlightFov(70, .46, true) > 90);
  assert.ok(view.mobileFlightFov(70, .46, true) <= 100);
  assert.ok(view.mobileFlightFov(70, .8, true) < view.mobileFlightFov(70, .46, true));
});

test('flight camera improves distant depth precision without clipping the chase view', () => {
  assert.ok(view.FLIGHT_CAMERA_NEAR >= 3 && view.FLIGHT_CAMERA_NEAR < 5);
  const quantizedDepth = (near, distance) => {
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, near, 50000);
    const z = new THREE.Vector3(0, 0, -distance).project(camera).z;
    return Math.round((z * .5 + .5) * (2 ** 24 - 1));
  };
  const precision = near => Math.abs(quantizedDepth(near, 8500) - quantizedDepth(near, 8510));
  assert.ok(precision(view.FLIGHT_CAMERA_NEAR) >= 5, 'nearby distant hull surfaces occupy different depth values');
  assert.ok(precision(.1) <= 1, 'the former near plane cannot separate them');
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, view.FLIGHT_CAMERA_NEAR, 50000);
  camera.position.set(0, 6, 14); camera.lookAt(0, 2.3, -14); camera.updateMatrixWorld(true);
  assert.ok(new THREE.Vector3(0, 0, 0).project(camera).z > -1, 'the player center remains in front of the near plane');
});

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
