import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { getApproachOrigin } from '../src/enemy-approach.js';

test('an enemy wave without a capital-ship origin approaches from in front of the player', () => {
  const position = new THREE.Vector3(10, 20, 30);
  for (const yaw of [0, Math.PI / 2, Math.PI]) {
    const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    const origin = getApproachOrigin(position, orientation, 510, true);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation);
    assert.ok(origin.clone().sub(position).distanceTo(forward.multiplyScalar(510)) < 1e-8);
    assert.deepEqual(position.toArray(), [10, 20, 30]);
  }
});

test('level one retains its original fallback spawn position', () => {
  const position = new THREE.Vector3(10, 20, 30);
  const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
  assert.deepEqual(getApproachOrigin(position, orientation, 510).toArray(), [10, 20, 540]);
});
