import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

test('fighter lasers share smooth luminous geometry without changing shots or their speed', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), config = { baseSpeed: 4.6, boostMultiplier: 26, maxHealth: 100, strafeSpeed: 18,
      flameOffsets: [], muzzleOffsets: [new THREE.Vector3(-3, 0, 0), new THREE.Vector3(3, 0, 0)] };
    const area = { minX: -100, maxX: 100, minY: -100, maxY: 100, minZ: -100, maxZ: 100 };
    const player = new PlayerController({}, scene, config, area, {}); player.model = new THREE.Object3D(); player.root.add(player.model);
    player.shoot(1000);
    const squad = new EnemySquadron({}, scene, '', {}, false), root = new THREE.Object3D();
    const enemy = { root, archetype: { muzzleOffsets: [new THREE.Vector3(-2, 0, 0), new THREE.Vector3(2, 0, 0)], bulletSpeed: 260, bulletLife: 4, damageMultiplier: 1.5 } };
    const forward = new THREE.Vector3(0, 0, -1), target = new THREE.Vector3(0, 0, -100);
    squad.spawnLaser(enemy, forward, forward, target); squad.spawnLaser(enemy, forward, forward, target);
    assert.equal(player.bullets.length, 2); assert.equal(squad.bullets.length, 4);
    const red = player.bullets[0].mesh, green = squad.bullets[0].mesh;
    for (const bullet of [...player.bullets, ...squad.bullets]) {
      const mesh = bullet.mesh;
      assert.equal(mesh.name, 'fighter-laser'); assert.equal(mesh.isMesh, true, 'one draw per shot');
      assert.ok(mesh.geometry.getAttribute('laserCap'), 'the tapered glow includes an end-on face');
      assert.equal(mesh.material.transparent, true); assert.equal(mesh.material.depthWrite, false);
      assert.equal(mesh.material.blending, THREE.AdditiveBlending);
      assert.equal(mesh.geometry, red.geometry, 'all salvos share the same geometry');
    }
    assert.equal(squad.bullets[3].mesh.material, green.material, 'enemy salvos share a material');
    assert.notEqual(red.material, green.material, 'factions keep their own colors');
    assert.ok(red.material.uniforms.tint.value.r > red.material.uniforms.tint.value.g);
    assert.ok(green.material.uniforms.tint.value.g > green.material.uniforms.tint.value.r);
    assert.equal(player.bullets[0].velocity.length(), 320); assert.equal(squad.bullets[0].velocity.length(), 260);
    assert.equal(player.bullets[0].life, 2); assert.equal(squad.bullets[0].life, 4); assert.equal(squad.bullets[0].damage, 1.5);
  } finally { await server.close(); }
});
