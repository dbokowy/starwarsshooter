import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

test('enemy projectiles report actual damage when hitting an escort', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), squad = new EnemySquadron({}, scene, '', {}, false);
    const escort = new THREE.Object3D(), laser = new THREE.Object3D();
    escort.position.set(15, 2, -40); laser.position.copy(escort.position); scene.add(laser);
    squad.bullets.push({ mesh: laser, velocity: new THREE.Vector3(), life: 1, damage: 2 });
    const hits = [];
    squad.handleEnemyHitsAllies([escort], (root, damage) => hits.push({ root, damage }));
    assert.deepEqual(hits, [{ root: escort, damage: 2 }]);
    assert.equal(squad.bullets.length, 0); assert.equal(laser.parent, null);
    const fast = new THREE.Object3D(); fast.position.copy(escort.position).add(new THREE.Vector3(12, 0, 0)); scene.add(fast);
    squad.bullets.push({ mesh: fast, velocity: new THREE.Vector3(40, 0, 0), life: 1, damage: 1 });
    squad.handleEnemyHitsAllies([escort], (root, damage) => hits.push({ root, damage }), .5);
    assert.equal(hits.length, 2, 'fast lasers cannot skip over an escort in a long frame');
    assert.equal(hits[1].damage, 1);
  } finally { await server.close(); }
});

test('level-two combat steers active enemies closer without changing level one', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const makeEnemy = () => ({root: new THREE.Object3D(), velocity: new THREE.Vector3(), orbitAngle: 0, radiusOffset: 0,
      wanderPhase: 0, wanderSpeed: 0, formationOffset: new THREE.Vector3(), approachProgress: 1, arrivalGraceUntil: 1,
      archetype: {speedTarget: 100, maxAccel: 10000, maxSpeed: 1000, collisionFailChance: 0}});
    const normal = makeEnemy(), close = makeEnemy();
    normal.root.position.z = close.root.position.z = -180;
    squad.updateMovement(normal, 0.1, new THREE.Vector3(), [], false, false);
    squad.updateMovement(close, 0.1, new THREE.Vector3(), [], false, true);
    assert.ok(close.velocity.x < normal.velocity.x - 5, 'level-two steering heads toward a smaller orbit');
    assert.ok(close.velocity.z > 0, 'the enemy still approaches the player');
  } finally { await server.close(); }
});

test('active enemies can pursue an escort without changing the level-one target', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const player = {root: new THREE.Object3D()}, escort = new THREE.Object3D(); escort.position.set(45, 5, -70);
    squad.enemies.push({root: new THREE.Object3D(), approachProgress: 1, justArrived: false, idleUntil: 0, healthBar: {group: new THREE.Group()}});
    squad.setActive(true);
    const targets = [];
    squad.updateMovement = (_enemy, _dt, target) => targets.push(target.clone());
    squad.updateOrientation = () => {}; squad.updateHitFlash = () => {}; squad.tryShoot = () => {};
    squad.updateBullets = () => {}; squad.handleEnemyHitsPlayer = () => {}; squad.handlePlayerHitsEnemies = () => {};
    squad.update(0.1, player, new THREE.PerspectiveCamera(), [], 10000, () => {}, () => {}, false);
    squad.update(0.1, player, new THREE.PerspectiveCamera(), [], 10000, () => {}, () => {}, false, [escort]);
    assert.ok(targets[0].equals(player.root.position), 'without escorts enemies still attack the player');
    assert.ok(targets[1].equals(escort.position), 'an assigned enemy pursues an active escort');
  } finally { await server.close(); }
});

test('a slower, older wave cannot overwrite a newer enemy reset', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const player = { root: new THREE.Object3D() };
    let release, calls = 0;
    squad.ensurePrefabs = () => ++calls === 1 ? new Promise(resolve => { release = resolve; }) : Promise.resolve();
    const stale = squad.reset(0, player);
    const fresh = squad.reset(0, player);
    assert.equal(await fresh, true);
    release();
    assert.equal(await stale, false);
  } finally {
    await server.close();
  }
});

test('ally hits damage real active enemies, including shields, and advance victory once', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const root = new THREE.Object3D();
    const enemy = { root, type: EnemyType.Patrol, shield: 1, health: 1, hitFlashTimer: 0 };
    squad.enemies.push(enemy);
    squad.updateShieldFill = () => {};
    squad.updateHealthFill = () => {};
    squad.destroyEnemy = () => {};
    let destroyed = 0;
    const onDestroyed = () => { destroyed++; };
    squad.hitByAlly(root, onDestroyed);
    assert.equal(enemy.shield, 1, 'inactive enemy cannot be hit');
    squad.setActive(true);
    squad.hitByAlly(root, onDestroyed);
    assert.equal(enemy.shield, 0);
    assert.equal(enemy.health, 1);
    squad.hitByAlly(root, onDestroyed);
    assert.equal(destroyed, 1);
    assert.equal(squad.getCount(), 0);
    squad.hitByAlly(root, onDestroyed);
    assert.equal(destroyed, 1, 'a stale shot cannot finish a wave twice');
  } finally {
    await server.close();
  }
});
