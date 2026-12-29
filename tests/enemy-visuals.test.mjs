import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEnemyVisualState, updateEnemyVisuals } from '../src/enemy-visuals.js';

test('enemy model banks smoothly with a bounded roll without changing gameplay transform', () => {
  const root = new THREE.Object3D(), model = new THREE.Object3D(), state = createEnemyVisualState();
  root.add(model); root.position.set(1, 2, 3);
  const position = root.position.clone(), rotation = root.quaternion.clone();
  updateEnemyVisuals(model, root, new THREE.Vector3(0, 0, -100), state, 1 / 60);
  const angles = [];
  for (let i = 1; i <= 30; i++) {
    updateEnemyVisuals(model, root, new THREE.Vector3(i * 2, 0, -100), state, 1 / 60);
    angles.push(model.rotation.z);
  }
  assert.ok(Math.abs(angles.at(-1)) > .05 && Math.abs(angles.at(-1)) <= .36);
  assert.ok(angles.every((angle, i) => !i || Math.abs(angle - angles[i - 1]) < .06));
  assert.ok(root.position.equals(position) && root.quaternion.equals(rotation));
  for (let i = 0; i < 180; i++) updateEnemyVisuals(model, root, new THREE.Vector3(60, 0, -100), state, 1 / 60);
  assert.ok(Math.abs(model.rotation.z) < .01, 'roll returns to level during steady flight');
});
