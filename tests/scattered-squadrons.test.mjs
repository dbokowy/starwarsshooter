import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createAmbientSquadrons } from '../src/ambient-squadrons.js';
import { createBackgroundBattle } from '../src/background-battle.js';

const start = new THREE.Vector3(0, -600, -2806);
const station = new THREE.Vector3(0, -1800, -8500);
const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());

test('all decorative fighter groups fly 50 percent faster without changing their factions', () => {
  const player = new THREE.Object3D(); player.position.copy(start);
  const ambient = createAmbientSquadrons({ player });
  const detailed = createBackgroundBattle({ player, xwing: model(), tie: model(), frigate: model() });
  for (const battle of [ambient, detailed]) {
    for (let frame = 1; frame <= 100; frame++) battle.update(frame * .05, .05);
    for (const fighter of battle.fighters) {
      const oldSpeed = battle === ambient ? (fighter.side === 'empire' ? 537.5 : 450) : (fighter.side === 'empire' ? 525 : 437.5);
      assert.ok(Math.abs(fighter.velocity.length() - oldSpeed * 1.5) < 1e-6, 'decorative flight is 50% faster');
      assert.ok(fighter.target && fighter.target.side !== fighter.side, 'fights remain between decorative factions');
    }
  }
});

test('both decorative factions fly several times faster throughout maneuvers', () => {
  const player = new THREE.Object3D(); player.position.copy(start);
  const battles = [createAmbientSquadrons({ player }), createBackgroundBattle({ player, xwing: model(), tie: model(), frigate: model() })];
  for (const battle of battles) {
    for (let frame = 1; frame <= 300; frame++) {
      battle.update(frame * .05, .05);
      assert.ok(battle.fighters.every(f => f.velocity.length() >= 400), 'fighters keep their speed while maneuvering');
    }
  }
});

test('decorative squadrons occupy a much wider area around the player', () => {
  const player = new THREE.Object3D(); player.position.copy(start);
  const battle = createAmbientSquadrons({ player });
  const distances = battle.fighters.map(f => f.position.distanceTo(player.position));
  assert.ok(Math.max(...distances) > 2500);
  assert.ok(distances.reduce((a, b) => a + b, 0) / distances.length > 1500);
  assert.ok(battle.fighters.some(f => f.position.z < start.z - 500));
  assert.ok(battle.fighters.some(f => f.position.z > start.z + 1000));
  assert.ok(battle.fighters.every(f => f.position.distanceTo(station) > 4050), 'spawn outside the station');
  for (let frame = 1; frame <= 800; frame++) {
    battle.update(frame * .05, .05);
    assert.ok(battle.fighters.every(f => f.position.distanceTo(station) > 4000), 'avoid the station while flying');
  }
});

test('faster squadrons stay outside the station and mostly near the player at different frame rates', () => {
  for (const dt of [.033, .1]) {
    const player = new THREE.Object3D(); player.position.copy(start);
    const battle = createAmbientSquadrons({ player });
    for (let frame = 1; frame <= 60 / dt; frame++) {
      battle.update(frame * dt, dt);
      assert.ok(battle.fighters.every(f => f.position.distanceTo(station) > 4000));
      if (frame % 30 === 0) {
        const nearby = battle.fighters.filter(f => f.position.distanceTo(player.position) < 6000).length;
        assert.ok(nearby >= battle.fighters.length * .75, 'most of the fight remains around the player');
      }
    }
  }
});

test('detailed decorative fighters also spread out and reset around the player', () => {
  const player = new THREE.Object3D(); player.position.copy(start);
  const battle = createBackgroundBattle({ player, xwing: model(), tie: model(), frigate: model() });
  const verify = () => {
    const distances = battle.fighters.map(f => f.position.distanceTo(player.position));
    assert.ok(Math.min(...distances) > 350);
    assert.ok(Math.max(...distances) > 650);
    assert.ok(Math.max(...distances) < 1200);
  };
  verify(); player.position.x += 400; battle.reset(); verify();
});
