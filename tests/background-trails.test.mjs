import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createAmbientSquadrons } from '../src/ambient-squadrons.js';
import { createBackgroundBattle } from '../src/background-battle.js';
import { createFighterTrails } from '../src/fighter-trails.js';

const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());

test('both background squadrons leave short, bounded blue trails', () => {
  const player = new THREE.Object3D();
  const battles = [createAmbientSquadrons({ player }), createBackgroundBattle({ player, xwing: model(), tie: model(), frigate: model() })];
  for (const battle of battles) {
    const trail = battle.group.getObjectByName('fighter-flight-trails');
    assert.ok(trail?.isLineSegments, 'one shared trail draw');
    assert.equal(trail.material.depthWrite, false);
    assert.equal(trail.geometry.drawRange.count, 0, 'no path before movement');
    const geometry = trail.geometry, colors = geometry.getAttribute('color');
    let blue = false, visibleFrames = 0;
    for (let frame = 1; frame <= 200; frame++) {
      battle.update(frame * .05, .05);
      const count = geometry.drawRange.count;
      assert.ok(count <= battle.fighters.length * 16);
      if (count) visibleFrames++;
      for (let i = 0; i < count; i++) {
        blue ||= colors.getZ(i) > colors.getX(i) * 1.1;
        assert.ok(colors.getZ(i) > colors.getX(i) * 1.1, 'every visible wake is blue');
      }
    }
    assert.ok(visibleFrames > 0 && visibleFrames < 200, 'wakes appear intermittently');
    assert.ok(blue, 'visible wakes are blue');
    const exhaust = battle.group.getObjectByName('ambient-engine-exhaust');
    if (exhaust) assert.ok(exhaust.material.color.b > exhaust.material.color.r * 1.1, 'ambient engine streaks are blue too');
    battle.reset();
    assert.equal(geometry.drawRange.count, 0, 'reset removes stale paths');
  }
});

test('rebel and imperial maneuver wakes use the same blue hue', () => {
  for (const side of ['rebel', 'empire']) {
    const group = new THREE.Group(), fighter = { position: new THREE.Vector3(), velocity: new THREE.Vector3(0, 0, -100), side, alive: true };
    const trails = createFighterTrails({ fighters: [fighter], group });
    trails.update(0); fighter.velocity.z = -150;
    for (let i = 0; i < 3; i++) { fighter.position.z -= 15; trails.update(.1); }
    const geometry = trails.group.geometry, colors = geometry.getAttribute('color');
    assert.ok(geometry.drawRange.count > 0);
    for (let i = 0; i < geometry.drawRange.count; i++) assert.ok(colors.getZ(i) > colors.getX(i) * 1.1, `${side} wake is blue`);
  }
});

test('a maneuver trail is brief, fades during straight flight and never bridges a respawn', () => {
  const group = new THREE.Group();
  const fighter = { position: new THREE.Vector3(), velocity: new THREE.Vector3(0, 0, -1), side: 'rebel', alive: true, trailOffset: 0 };
  const trails = createFighterTrails({ fighters: [fighter], group });
  trails.update(0);
  for (let i=1; i<=10; i++) { fighter.position.z -= 10; trails.update(.1); }
  const geometry = group.getObjectByName('fighter-flight-trails').geometry;
  assert.equal(geometry.drawRange.count, 0, 'straight flight leaves no continuous trail');
  fighter.velocity.set(1, 0, 0);
  for (let i=1; i<=3; i++) { fighter.position.x += 10; trails.update(.1); }
  assert.ok(geometry.drawRange.count > 0, 'sharp turn triggers a short trail');
  for (let i=1; i<=15; i++) { fighter.position.x += 10; trails.update(.1); }
  assert.equal(geometry.drawRange.count, 0, 'trail dissipates during steady flight');
  fighter.velocity.set(0, 0, -1);
  for (let i=1; i<=3; i++) { fighter.position.z -= 10; trails.update(.1); }
  fighter.alive = false; trails.update(.1);
  assert.equal(geometry.drawRange.count, 0);
  fighter.position.set(10000, 0, 10000); fighter.alive = true; trails.update(.1);
  assert.equal(geometry.drawRange.count, 0, 'respawn starts a new path');
});

test('acceleration also triggers a short wake', () => {
  const group = new THREE.Group();
  const fighter = { position: new THREE.Vector3(), velocity: new THREE.Vector3(0, 0, -100), side: 'rebel', alive: true };
  const trails = createFighterTrails({ fighters: [fighter], group });
  trails.update(0); fighter.velocity.z = -150;
  for (let i = 0; i < 3; i++) { fighter.position.z -= 15; trails.update(.1); }
  assert.ok(group.getObjectByName('fighter-flight-trails').geometry.drawRange.count > 0);
});

test('distant decorative fighters emit no detached wakes and resume cleanly when nearby', () => {
  const group = new THREE.Group(), camera = new THREE.PerspectiveCamera(70, 1, .1, 10000);
  camera.lookAt(0, 0, -1); camera.updateMatrixWorld(true);
  const fighter = { position: new THREE.Vector3(0, 0, -4000), velocity: new THREE.Vector3(0, 0, -100), side: 'rebel', alive: true };
  const trails = createFighterTrails({ fighters: [fighter], group, camera, maxDistance: 2500 });
  trails.update(0); fighter.velocity.z = -150;
  for (let i=0; i<3; i++) { fighter.position.z -= 15; trails.update(.1); }
  const geometry = group.getObjectByName('fighter-flight-trails').geometry;
  assert.equal(geometry.drawRange.count, 0);
  fighter.position.set(0, 0, -500); trails.update(.1);
  assert.equal(geometry.drawRange.count, 0);
  fighter.velocity.set(150,0,0);
  for (let i=0; i<3; i++) { fighter.position.x += 15; trails.update(.1); }
  assert.ok(geometry.drawRange.count > 0);
});
