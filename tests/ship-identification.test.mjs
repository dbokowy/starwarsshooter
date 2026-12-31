import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createFactionOutline, updateFactionOutline } from '../src/ship-identification.js';
import { createAlliedSquadron } from '../src/allied-squadron.js';
import { createServer } from 'vite';

test('friendly and hostile outlines share geometry, face the camera and remain legible at range', () => {
  const friendly = createFactionOutline('ally', 10), other = createFactionOutline('ally', 8);
  const hostile = createFactionOutline('enemy', 8);
  assert.equal(friendly.geometry, hostile.geometry);
  assert.equal(friendly.material, other.material);
  assert.notEqual(friendly.material, hostile.material);
  assert.ok(friendly.material.color.b > friendly.material.color.r, 'allies use blue');
  assert.ok(hostile.material.color.r > hostile.material.color.b, 'enemies use red');
  assert.equal(friendly.material.depthTest, true, 'nearer scenery can occlude the outline');
  assert.equal(friendly.material.depthWrite, false);
  assert.equal(friendly.material.side, THREE.FrontSide, 'each outline needs one draw, not two transparent sides');
  const root = new THREE.Object3D(), camera = new THREE.PerspectiveCamera();
  root.rotation.set(.4, .7, .2); root.add(friendly); camera.position.set(0, 0, 1000); camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(); updateFactionOutline(friendly, root, camera);
  root.updateMatrixWorld(true);
  assert.ok(friendly.getWorldQuaternion(new THREE.Quaternion()).angleTo(camera.quaternion) < 1e-6);
  assert.ok(friendly.scale.x > 10, 'the marker does not disappear at distance');
  assert.equal(friendly.scale.x, friendly.scale.y);
});

test('wingman outlines disappear during presentations and return during play', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), camera = new THREE.PerspectiveCamera(); camera.position.z = 100;
  const model = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6), new THREE.MeshBasicMaterial());
  const squad = createAlliedSquadron({ scene, player, camera, model, getTargets: () => [], hitTarget: () => {} });
  squad.setEncounter(2, 1); squad.update(.1, 0);
  const outline = squad.getCombatRoots()[0].getObjectByName('ally-faction-outline');
  assert.ok(outline?.visible); squad.update(.1, .1, true); assert.equal(outline.visible, false);
  squad.update(.1, .2, false); assert.equal(outline.visible, true);
  squad.takeDamage(squad.getCombatRoots()[0], 100);
  assert.equal(squad.activeCount, 0);
});

test('enemy health and shield are separately labeled; depleted shields remain visible and empty', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), squad = new EnemySquadron({}, scene, '', {}, false);
    const model = new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    squad.prefabs[EnemyType.AlphaWing] = { scene: model, size: new THREE.Vector3(12,12,12) };
    squad.ensurePrefabs = async () => {}; squad.createHitFlash = () => new THREE.Sprite();
    const player = { root: new THREE.Object3D() }, camera = new THREE.PerspectiveCamera(); camera.position.z=100;
    await squad.reset(0, player, undefined, 0, true); squad.setActive(true);
    const enemy = squad.enemies[0], outline = enemy.root.getObjectByName('enemy-faction-outline');
    assert.ok(outline); assert.ok(enemy.healthBar.group.getObjectByName('status-mark-K'));
    assert.ok(enemy.shieldBar.group.getObjectByName('status-mark-T'));
    assert.ok(enemy.healthBar.fill.material.color.r > enemy.healthBar.fill.material.color.b);
    assert.ok(enemy.shieldBar.fill.material.color.r > enemy.shieldBar.fill.material.color.b, 'shield does not look friendly blue');
    const originalHealth = enemy.health;
    for (let i=0; i<enemy.shieldMax; i++) squad.hitByAlly(enemy.root, () => {});
    squad.updateHealthBar(enemy, camera, player.root.position);
    assert.equal(enemy.health, originalHealth); assert.equal(enemy.shield, 0);
    assert.equal(enemy.shieldBar.fill.scale.x, 0); assert.equal(enemy.shieldBar.group.visible, true);
    squad.hitByAlly(enemy.root, () => {}); assert.equal(enemy.health, originalHealth - 1);
    squad.update(.01, player, camera, [], 1000, () => {}, () => {}, true, [], false, () => {}, true);
    assert.equal(outline.visible, true, 'active enemy is marked');
    squad.update(.01, player, camera, [], 1010, () => {}, () => {}, false, [], false, () => {}, true);
    assert.equal(outline.visible, false, 'presentation hides combat markers');
    await squad.reset(0, player); assert.equal(enemy.root.parent, null, 'reset removes the marker with its ship');
  } finally { await server.close(); }
});
