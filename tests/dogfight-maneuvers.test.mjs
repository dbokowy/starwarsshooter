import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createAmbientSquadrons } from '../src/ambient-squadrons.js';
import { createBackgroundBattle } from '../src/background-battle.js';
import { orientForward } from '../src/flight-steering.js';

const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());
const battles = () => {
  const player = new THREE.Object3D();
  return [createAmbientSquadrons({ player }), createBackgroundBattle({ player, xwing: model(), tie: model(), frigate: model() })];
};

test('decorative X-wings perform a smooth complete roll during flight', () => {
  for (const battle of battles()) {
    const fighter = battle.fighters.find(f => f.side === 'rebel');
    let previous = fighter.root.quaternion.clone(), roll = 0;
    for (let frame = 1; frame <= 500; frame++) {
      battle.update(frame * .05, .05);
      const expected = previous.clone(); orientForward(expected, fighter.velocity);
      const difference = expected.invert().multiply(fighter.root.quaternion);
      roll += 2 * Math.atan2(difference.z, difference.w);
      assert.ok(previous.angleTo(fighter.root.quaternion) < .075, 'roll has no sudden flip');
      assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(fighter.root.quaternion).dot(fighter.velocity.clone().normalize()) > .995);
      previous.copy(fighter.root.quaternion);
    }
    assert.ok(Math.abs(roll) > 5.5, 'fighter rolls almost a full revolution');
  }
});

test('TIE pursuit changes its approach around the same decorative target over time', () => {
  const first = battles(), second = battles();
  for (let i = 0; i < first.length; i++) {
    first[i].update(1, .1); second[i].update(4, .1);
    const tie1 = first[i].fighters.find(f => f.side === 'empire');
    const tie2 = second[i].fighters.find(f => f.side === 'empire');
    assert.ok(tie1.target?.side === 'rebel' && tie2.target?.side === 'rebel');
    assert.ok(tie1.velocity.angleTo(tie2.velocity) > .005, 'approach varies with time');
  }
});
