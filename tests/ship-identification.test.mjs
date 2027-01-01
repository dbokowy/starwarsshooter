import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import * as identification from '../src/ship-identification.js';
import { createAlliedSquadron } from '../src/allied-squadron.js';
import { createServer } from 'vite';

test('faction identification no longer creates camera-facing circles', () => {
  assert.equal(identification.createFactionOutline, undefined);
  assert.equal(identification.updateFactionOutline, undefined);
  assert.ok(identification.createStatusMark('W', 'ally').material.color.b > identification.createStatusMark('W', 'ally').material.color.r);
});

test('wingmen retain their blue health bars without a circular marker', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), camera = new THREE.PerspectiveCamera(); camera.position.z = 100;
  const model = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6), new THREE.MeshBasicMaterial());
  const squad = createAlliedSquadron({ scene, player, camera, model, getTargets: () => [], hitTarget: () => {} });
  squad.setEncounter(2, 1); squad.update(.1, 0);
  const root = squad.getCombatRoots()[0];
  assert.ok(!root.getObjectByName('ally-faction-outline'));
  const bar = root.getObjectByName('allied-health-bar'), fill = bar.getObjectByName('allied-health-fill');
  assert.ok(bar && fill && fill.material.color.b > fill.material.color.r);
  assert.ok(!bar.getObjectByName('status-mark-W'), 'wingman health bars have no letter marker');
  squad.update(.1, .1, true); squad.update(.1, .2, false);
  assert.ok(!root.getObjectByName('ally-faction-outline'));
  squad.takeDamage(root, 100); assert.equal(squad.activeCount, 0);
});

test('enemy bars identify hull and shield separately without a circular marker', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), squad = new EnemySquadron({}, scene, '', {}, false);
    const model = new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    squad.prefabs[EnemyType.AlphaWing] = { scene: model, size: new THREE.Vector3(12,12,12) };
    squad.ensurePrefabs = async () => {}; squad.createHitFlash = () => new THREE.Sprite();
    const player = { root: new THREE.Object3D() }, camera = new THREE.PerspectiveCamera(); camera.position.z=100;
    await squad.reset(0, player, undefined, 0, true); squad.setActive(true);
    const enemy = squad.enemies[0];
    assert.ok(!enemy.root.getObjectByName('enemy-faction-outline'));
    assert.ok(!enemy.healthBar.group.getObjectByName('status-mark-K'), 'hull bar has no letter');
    assert.ok(!enemy.shieldBar.group.getObjectByName('status-mark-T'), 'shield bar has no letter');
    assert.ok(enemy.healthBar.fill.material.color.r > enemy.healthBar.fill.material.color.b);
    assert.ok(enemy.shieldBar.fill.material.color.r > enemy.shieldBar.fill.material.color.b);
    const originalHealth = enemy.health;
    for (let i=0; i<enemy.shieldMax; i++) squad.hitByAlly(enemy.root, () => {});
    squad.updateHealthBar(enemy, camera, player.root.position);
    assert.equal(enemy.health, originalHealth); assert.equal(enemy.shield, 0);
    assert.equal(enemy.shieldBar.fill.scale.x, 0); assert.equal(enemy.shieldBar.group.visible, true);
    squad.hitByAlly(enemy.root, () => {}); assert.equal(enemy.health, originalHealth - 1);
    squad.update(.01, player, camera, [], 1000, () => {}, () => {}, true, [], false, () => {}, true);
    assert.ok(!enemy.root.getObjectByName('enemy-faction-outline'));
    await squad.reset(0, player); assert.equal(enemy.root.parent, null);
  } finally { await server.close(); }
});
