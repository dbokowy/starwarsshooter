import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const start = new THREE.Vector3(0, -600, -2806);
async function setup(camera = null) {
  const { createAmbientSquadrons } = await import('../src/ambient-squadrons.js');
  const player = new THREE.Object3D(); player.position.copy(start);
  const battle = createAmbientSquadrons({ player, camera });
  return { player, battle };
}

test('additional squadrons surround the player at varied distances', async () => {
  const { player, battle } = await setup();
  assert.equal(battle.fighters.filter(f => f.type === 'xwing').length, 25);
  assert.equal(battle.fighters.filter(f => f.type === 'tie').length, 13);
  assert.equal(battle.fighters.filter(f => f.side === 'rebel' && f.type !== 'xwing').length, 0);
  const offsets = battle.fighters.map(f => f.position.clone().sub(player.position));
  assert.ok(offsets.some(p => p.z < -300) && offsets.some(p => p.z > 300));
  assert.ok(offsets.some(p => p.x < -300) && offsets.some(p => p.x > 300));
  assert.ok(Math.max(...offsets.map(p => p.length())) - Math.min(...offsets.map(p => p.length())) > 500);
  assert.ok(battle.group.children.filter(child => child.isInstancedMesh).length <= 6, 'bounded draw calls');
});

test('background ships maneuver and target only the other decorative faction', async () => {
  const { player, battle } = await setup();
  const before = battle.fighters.map(f => f.position.clone());
  for (let t = 0.05; t < 3; t += 0.05) battle.update(t, 0.05);
  assert.ok(battle.fighters.every((f, i) => f.position.distanceTo(before[i]) > 50));
  assert.ok(battle.fighters.every(f => f.target && f.target.side !== f.side));
  assert.ok(battle.fighters.every(f => f.target !== player));
  assert.ok(battle.fighters.every(f => f.position.toArray().every(Number.isFinite)));
  assert.ok(Array.from({ length: 60 }, (_, i) => { battle.update(i * .15, .05); return battle.shots.some(s => s.visible); }).some(Boolean));
});

test('player bullets can accidentally hit decorative fighters and they respawn', async () => {
  const { battle } = await setup();
  const scene = new THREE.Scene(); scene.add(battle.group); battle.group.visible = true;
  const fighter = battle.fighters[0], shot = new THREE.Object3D();
  shot.position.copy(fighter.position); scene.add(shot);
  const bullets = [{ mesh: shot, velocity: new THREE.Vector3(), life: 1 }];
  assert.equal(battle.hitPlayerBullets(bullets, 0), 1);
  assert.equal(fighter.alive, false); assert.equal(bullets.length, 0);
  battle.update(10, .05); assert.equal(fighter.alive, true);
});

test('off-screen decorative ships are not submitted but resume rendering in view', async () => {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 50000);
  camera.position.copy(start); camera.lookAt(start.clone().add(new THREE.Vector3(0, 0, -1))); camera.updateMatrixWorld(true);
  const { battle } = await setup(camera);
  battle.update(0, 0);
  const xwings = battle.fighters.filter(f => f.type === 'xwing');
  assert.ok(xwings.some(f => f.root.visible) && xwings.some(f => !f.root.visible));
  const hidden = xwings.find(f => !f.root.visible);
  hidden.position.copy(start).add(new THREE.Vector3(0, 0, -500));
  battle.update(1, 0);
  assert.equal(hidden.root.visible, true);
});

test('every decorative X-wing has four engine exhausts and a flight trail', async () => {
  const { battle } = await setup();
  battle.update(1, .05);
  const exhaust = battle.group.getObjectByName('ambient-engine-exhaust');
  assert.ok(exhaust, 'engine exhaust mesh exists');
  assert.equal(exhaust.count, 25 * 4);
  assert.ok(battle.group.getObjectByName('fighter-flight-trails'));
});

test('very distant decorative fighters are culled without stopping their simulation', async () => {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, .1, 50000);
  camera.position.copy(start); camera.lookAt(start.clone().add(new THREE.Vector3(0, 0, -1))); camera.updateMatrixWorld(true);
  const { battle } = await setup(camera);
  const fighter = battle.fighters.find(f => f.type === 'xwing');
  fighter.position.copy(start).add(new THREE.Vector3(0, 0, -4000)); battle.update(1, 0);
  assert.equal(fighter.root.visible, false);
  const before = fighter.position.clone(); battle.update(1.05, .05);
  assert.ok(fighter.position.distanceTo(before) > 0);
  fighter.position.copy(start).add(new THREE.Vector3(0, 0, -500)); battle.update(2, 0);
  assert.equal(fighter.root.visible, true);
});
