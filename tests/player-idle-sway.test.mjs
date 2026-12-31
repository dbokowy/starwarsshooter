import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

test('idle X-wing rocks gently without moving the gameplay root and settles when steering', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const config = { baseSpeed: 4.6, boostMultiplier: 26, maxHealth: 100, strafeSpeed: 18, flameOffsets: [], muzzleOffsets: [] };
    const bounds = { minX: -1e4, maxX: 1e4, minY: -1e4, maxY: 1e4, minZ: -1e4, maxZ: 1e4 };
    const player = new PlayerController({}, new THREE.Scene(), config, bounds, {});
    player.model = new THREE.Object3D(); player.root.add(player.model);
    player.model.userData.baseRotation = new THREE.Euler(.1, .2, -.1);
    const base = player.model.userData.baseRotation.z, samples = [];
    for (let i = 0; i < 600; i++) {
      player.update(1 / 60, {}); player.updateModelSway(i / 60, 1 / 60);
      samples.push(player.model.rotation.z - base);
      assert.equal(player.root.rotation.z, 0, 'idle animation does not alter steering');
    }
    assert.ok(Math.max(...samples) > .002 && Math.min(...samples) < -.002, 'visible, slow sway in both directions');
    assert.ok(Math.max(...samples.map(Math.abs)) < .012, 'sway remains very subtle');
    for (let i = 0; i < 180; i++) { player.update(1 / 60, { yawLeft: true }); player.updateModelSway(10 + i / 60, 1 / 60); }
    assert.ok(Math.abs(player.model.rotation.z - base) < .001, 'the idle sway fades during steering');
  } finally { await server.close(); }
});
