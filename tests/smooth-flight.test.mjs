import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createAmbientSquadrons } from '../src/ambient-squadrons.js';
import { createBackgroundBattle } from '../src/background-battle.js';
import { createAlliedSquadron } from '../src/allied-squadron.js';
import { LEVEL_TWO_SUN_POSITION, LEVEL_TWO_LIGHT_POSITION } from '../src/death-star.js';

const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());

function verifyPilots(pilots, update, frames = 800) {
  const dt = .05;
  let headings = pilots.map(f => f.velocity.clone().normalize());
  const orientations = pilots.map(f => f.root.quaternion.clone());
  for (let frame = 1; frame <= frames; frame++) {
    update(frame * dt, dt);
    pilots.forEach((f, index) => {
      assert.ok(f.velocity.length() >= 120, 'does not slow down into a pivot');
      const direction = f.velocity.clone().normalize();
      assert.ok(headings[index].angleTo(direction) <= .045, 'turn rate is bounded');
      const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(f.root.quaternion);
      assert.ok(nose.dot(direction) > .995, 'nose points along the actual flight path');
      assert.ok(orientations[index].angleTo(f.root.quaternion) <= .075, 'wings cannot abruptly roll or flip');
      orientations[index].copy(f.root.quaternion);
      headings[index] = direction;
    });
  }
}

test('distant rebel ships fly forward with bounded turns through maneuvers and regrouping', () => {
  const player = new THREE.Object3D();
  const battle = createAmbientSquadrons({ player });
  const ships = battle.fighters.filter(f => f.side === 'rebel');
  verifyPilots(ships, (time, dt) => battle.update(time, dt));
});

test('nearby background X-wings fly forward with gentle continuous turns', () => {
  const player = new THREE.Object3D();
  const battle = createBackgroundBattle({ player, xwing: model(), tie: model(), frigate: model() });
  const ships = battle.fighters.filter(f => f.side === 'rebel');
  verifyPilots(ships, (time, dt) => battle.update(time, dt));
});

test('escorts move forward and do not pivot when returning to the player', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), root = new THREE.Object3D();
  root.position.set(200, 30, -120);
  const allies = createAlliedSquadron({ scene, player, model: model(), getTargets: () => [{ root, boundingRadius: 6 }], hitTarget: () => {} });
  allies.setEncounter(2, 1);
  for (let t=0;t<3.5;t+=.05) allies.update(.05, t);
  const ship = allies.getCombatRoots()[0];
  let previous = ship.position.clone(), heading = null;
  const orientation = ship.quaternion.clone();
  for (let i = 1; i <= 500; i++) {
    if (i === 180) player.position.x = 700;
    root.position.copy(ship.position).add(new THREE.Vector3(200, 30, -120));
    allies.update(.05, 3.5 + i * .05);
    const motion = ship.position.clone().sub(previous); previous.copy(ship.position);
    assert.ok(motion.length() >= 2.5, 'escort keeps moving');
    motion.normalize();
    if (heading) assert.ok(heading.angleTo(motion) <= .05, 'escort cannot snap-turn');
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
    assert.ok(nose.dot(motion) > .99, 'escort faces along its flight path');
    assert.ok(orientation.angleTo(ship.quaternion) <= .075, 'escort cannot abruptly roll or flip');
    orientation.copy(ship.quaternion);
    heading = motion;
  }
});

test('level-two sun stays 10 percent closer and moves behind with the key light fixed', () => {
  const start = new THREE.Vector3(0, 6, 54);
  const original = new THREE.Vector3(4800, 1800, -4500).sub(start);
  const current = LEVEL_TWO_SUN_POSITION.clone().sub(start);
  assert.ok(Math.abs(current.length() / original.length() - 5.4) < 1e-10);
  original.z *= -1;
  assert.ok(current.normalize().dot(original.normalize()) > .999999);
  assert.deepEqual(LEVEL_TWO_LIGHT_POSITION.toArray(), [480, 185.4, -401.40000000000003]);
});
