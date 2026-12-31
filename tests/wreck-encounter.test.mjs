import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createWreckEnemyCollisions } from '../src/wreck-encounter.js';

test('enemy collisions use the swept path and report each destruction exactly once', () => {
  const first = new THREE.Object3D(), second = new THREE.Object3D(); second.position.x = 100;
  let roots = [first, second], reports = [];
  const enemies = { getEnemyRoots: () => roots, getCollisionRadius: () => 6,
    isEnemyArrivingByRoot: () => false,
    destroyEnemyByRoot: root => { if (!roots.includes(root)) return null; roots = roots.filter(item => item !== root); return 'fighter'; } };
  const collision = createWreckEnemyCollisions(); collision.snapshot(enemies);
  first.position.z = -100;
  collision.resolve(enemies, (from, to) => from.z === 0 && to.z === -100, type => reports.push(type));
  assert.deepEqual(reports, ['fighter']); assert.deepEqual(roots, [second]);
  collision.resolve(enemies, () => true, type => reports.push(type));
  assert.deepEqual(reports, ['fighter'], 'an old snapshot cannot destroy another enemy');
});

test('ships already removed or still in their cinematic arrival are not destroyed again', () => {
  const ship = new THREE.Object3D(); let roots = [ship], kills = 0;
  const enemies = { getEnemyRoots: () => roots, getCollisionRadius: () => 6, isEnemyArrivingByRoot: () => true,
    destroyEnemyByRoot: () => { kills++; return 'fighter'; } };
  const collision = createWreckEnemyCollisions(); collision.snapshot(enemies);
  collision.resolve(enemies, () => true, () => {}); assert.equal(kills, 0);
  roots = []; collision.resolve(enemies, () => true, () => {}); assert.equal(kills, 0);
});
