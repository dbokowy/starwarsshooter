import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createAmbientSquadrons } from '../src/ambient-squadrons.js';
import { createBackgroundBattle } from '../src/background-battle.js';

const start = new THREE.Vector3(0, -600, -2806);
const station = new THREE.Vector3(0, -1800, -8500);
const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());

test('all decorative fighters are 35 percent slower without changing their factions', () => {
  const player = new THREE.Object3D(); player.position.copy(start);
  const ambient = createAmbientSquadrons({ player });
  const detailed = createBackgroundBattle({ player, xwing: model(), tie: model(), frigate: model() });
  for (const battle of [ambient, detailed]) {
    for (let frame = 1; frame <= 100; frame++) battle.update(frame * .05, .05);
    for (const fighter of battle.fighters) {
      const oldSpeed = battle === ambient ? (fighter.side === 'empire' ? 537.5 : 450) : (fighter.side === 'empire' ? 525 : 437.5);
      assert.ok(Math.abs(fighter.velocity.length() - oldSpeed * 1.5 * .65) < 1e-6, 'decorative flight is 35% slower');
      assert.ok(fighter.target && fighter.target.side !== fighter.side, 'fights remain between decorative factions');
    }
  }
});

test('both decorative factions keep moving throughout maneuvers', () => {
  const player = new THREE.Object3D(); player.position.copy(start);
  const battles = [createAmbientSquadrons({ player }), createBackgroundBattle({ player, xwing: model(), tie: model(), frigate: model() })];
  for (const battle of battles) {
    for (let frame = 1; frame <= 300; frame++) {
      battle.update(frame * .05, .05);
      assert.ok(battle.fighters.every(f => f.velocity.length() >= 400), 'fighters keep their speed while maneuvering');
    }
  }
});

test('decorative squadrons stay closer to the player and toward the station', () => {
  const player = new THREE.Object3D(); player.position.set(696, -717, 1950);
  const battle = createAmbientSquadrons({ player });
  const toStation = station.clone().sub(player.position).normalize();
  const distances = battle.fighters.map(f => f.position.distanceTo(player.position));
  const ahead = battle.fighters.map(f => f.position.clone().sub(player.position).dot(toStation));
  assert.ok(Math.max(...distances) < 1800, 'all initial fighters are close to the battle');
  assert.ok(distances.reduce((a,b) => a+b, 0) / distances.length < 1050, 'the formation is substantially closer');
  assert.ok(ahead.reduce((a,b) => a+b, 0) / ahead.length > 200, 'the centre of the battle is toward the station');
  assert.ok(ahead.some(x => x > 300) && ahead.some(x => x < -150), 'some fighters can pass behind the player');
  for (let frame=1; frame<=800; frame++) {
    battle.update(frame*.05,.05);
    assert.ok(battle.fighters.every(f => f.position.distanceTo(station) > 4000));
    if (frame % 50 === 0) assert.ok(battle.fighters.filter(f => f.position.distanceTo(player.position) < 2500).length >= battle.fighters.length * .8, 'dogfights stay near the player');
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
    assert.ok(Math.min(...distances) > 200);
    assert.ok(Math.max(...distances) > 400);
    assert.ok(Math.max(...distances) < 700);
  };
  verify(); player.position.x += 400; battle.reset(); verify();
});


test('the combined background fight contains 22 ships from both sides', () => {
  const player=new THREE.Object3D();
  const ambient=createAmbientSquadrons({player});
  const near=createBackgroundBattle({player,xwing:model(),tie:model(),frigate:model()});
  const total=ambient.fighters.length+near.fighters.length;
  assert.equal(total,22);
  assert.equal([...ambient.fighters,...near.fighters].filter(f=>f.side==='rebel').length,13);
  assert.equal([...ambient.fighters,...near.fighters].filter(f=>f.side==='empire').length,9);
});
