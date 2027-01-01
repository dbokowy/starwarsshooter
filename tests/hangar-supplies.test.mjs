import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findHangarSupplyPositions } from '../src/hangar-supplies.js';

test('supplies are spaced in front of the hangar and follow its transform', () => {
  const space = new THREE.Object3D();
  space.position.set(100, 40, -20); space.scale.setScalar(2); space.rotation.set(.2, .4, 0); space.updateMatrixWorld(true);
  const box = new THREE.Box3(new THREE.Vector3(-80, -60, -40), new THREE.Vector3(80, 20, 40));
  const positions = findHangarSupplyPositions(space, box, () => true);
  const values = Object.values(positions);
  assert.equal(values.length, 3);
  assert.ok(values[0].distanceTo(values[1]) >= 60 && values[1].distanceTo(values[2]) >= 60);
  for (const point of values) assert.ok(space.worldToLocal(point.clone()).y < box.min.y);
  const before = positions.shield.clone(); space.position.x += 500; space.updateMatrixWorld(true);
  const after = findHangarSupplyPositions(space, box, () => true).shield;
  assert.ok(after.clone().sub(before).distanceTo(new THREE.Vector3(500, 0, 0)) < 1e-8);
});

test('blocked approaches cause a search for clear positions, with no unsafe fallback', () => {
  const space = new THREE.Object3D(); space.updateMatrixWorld(true);
  const box = new THREE.Box3(new THREE.Vector3(-80, -60, -40), new THREE.Vector3(80, 20, 40));
  const positions = findHangarSupplyPositions(space, box, (point, from, to) => point.y < -300 && from.y < point.y && to.y > point.y);
  assert.ok(positions && Object.values(positions).every(p => p.y < -300));
  assert.equal(findHangarSupplyPositions(space, box, () => false), null);
});
