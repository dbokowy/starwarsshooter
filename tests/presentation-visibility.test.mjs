import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { renderWithoutFrozenCombat, isEnemyPresentation } from '../src/presentation-visibility.js';

function setup() {
  const scene = new THREE.Scene(), player = new THREE.Group(), allies = new THREE.Group();
  const playerShot = new THREE.Mesh(), enemyShot = new THREE.Mesh(), alreadyHidden = new THREE.Mesh();
  const effect = new THREE.Group(), ambient = new THREE.Group(), enemy = new THREE.Group();
  effect.name = 'allied-boost-wing-trails'; alreadyHidden.name = 'player-damage-smoke'; alreadyHidden.visible = false;
  ambient.name = 'fighter-flight-trails'; scene.add(player, allies, playerShot, enemyShot, effect, alreadyHidden, ambient, enemy);
  return { scene, player, allies, playerShot, enemyShot, effect, alreadyHidden, ambient, enemy };
}

test('wave presentation hides frozen combat objects only for the render and restores their state', () => {
  const v = setup();
  renderWithoutFrozenCombat({ enabled: true, scene: v.scene, playerRoot: v.player, allies: v.allies,
    playerBullets: [{ mesh: v.playerShot }], enemyBullets: [v.enemyShot], draw: () => {
      for (const object of [v.player, v.allies, v.playerShot, v.enemyShot, v.effect, v.alreadyHidden]) assert.equal(object.visible, false);
      assert.equal(v.ambient.visible, true); assert.equal(v.enemy.visible, true);
    } });
  for (const object of [v.player, v.allies, v.playerShot, v.enemyShot, v.effect, v.ambient, v.enemy]) assert.equal(object.visible, true);
  assert.equal(v.alreadyHidden.visible, false);
});

test('intro or normal flight stays visible and render errors restore pre-existing visibility', () => {
  const v = setup(), options = { scene: v.scene, playerRoot: v.player, allies: v.allies,
    playerBullets: [{ mesh: v.playerShot }], enemyBullets: [v.enemyShot] };
  renderWithoutFrozenCombat({ ...options, enabled: false, draw: () => assert.equal(v.player.visible, true) });
  assert.throws(() => renderWithoutFrozenCombat({ ...options, enabled: true, draw: () => { throw Error('render failure'); } }), /render failure/);
  assert.equal(v.player.visible, true); assert.equal(v.allies.visible, true); assert.equal(v.alreadyHidden.visible, false);
});

test('individual enemy close-ups are masked even if wave control already returned', () => {
  assert.equal(isEnemyPresentation({ controlsLocked: false, introActive: false, returningFromIntro: false, focusCamera: true, focusUntil: 200, now: 100 }), true);
  assert.equal(isEnemyPresentation({ controlsLocked: true, introActive: true, returningFromIntro: false, focusCamera: true, focusUntil: 200, now: 100 }), false);
  assert.equal(isEnemyPresentation({ controlsLocked: true, introActive: false, returningFromIntro: true, focusCamera: false, focusUntil: 0, now: 100 }), false);
  assert.equal(isEnemyPresentation({ controlsLocked: false, introActive: false, returningFromIntro: false, focusCamera: true, focusUntil: 100, now: 100 }), false);
});
