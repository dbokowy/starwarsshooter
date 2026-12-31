import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
import { LEVEL_TWO_CAPITAL_LAYOUT as layout } from '../src/background-battle.js';

test('both maps allow flight to the starting position of every capital ship with maneuvering room', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const { PLAY_AREA, LEVEL_TWO_PLAY_AREA } = await server.ssrLoadModule('/src/config.ts');
    const { loadStarDestroyer } = await server.ssrLoadModule('/src/environment.ts');
    const config = { baseSpeed: 4.6, boostMultiplier: 26, maxHealth: 100, strafeSpeed: 18, flameOffsets: [], muzzleOffsets: [] };
    const player = new PlayerController({}, new THREE.Scene(), config, PLAY_AREA, {});
    player.model = new THREE.Object3D(); player.root.add(player.model);
    assert.ok(LEVEL_TWO_PLAY_AREA, 'level two has its own bounds');
    assert.equal(typeof player.setPlayArea, 'function');
    player.setPlayArea(LEVEL_TWO_PLAY_AREA);
    const ships = [layout.imperial[0], layout.imperial[2], ...layout.frigates, ...layout.additional];
    for (const ship of ships) {
      player.root.position.copy(ship.position); player.update(0, {});
      assert.ok(player.root.position.distanceTo(ship.position) < 1e-6, 'the initial position itself is reachable');
      for (const [axis, min, max] of [['x','minX','maxX'], ['y','minY','maxY'], ['z','minZ','maxZ']]) {
        assert.ok(ship.position[axis] - LEVEL_TWO_PLAY_AREA[min] >= 1000 && LEVEL_TWO_PLAY_AREA[max] - ship.position[axis] >= 1000,
          `level-two ${axis} margin permits maneuvering near the ship`);
      }
    }
    const model = await loadStarDestroyer({ load(_path, onLoad) { onLoad({ scene: new THREE.Group() }); } }, new THREE.Scene(), '/assets');
    player.setPlayArea(PLAY_AREA); player.root.position.copy(model.position); player.update(0, {});
    assert.ok(player.root.position.distanceTo(model.position) < 1e-6, 'the first-level destroyer position itself is reachable');
    assert.ok(PLAY_AREA.maxX - model.position.x >= 1000 && PLAY_AREA.maxZ - model.position.z >= 1000, 'there is room to fly past the destroyer');
    player.root.position.set(30000, 6400, 30000); player.update(0, {});
    assert.equal(player.root.position.x, PLAY_AREA.maxX); assert.equal(player.root.position.y, 5200); assert.equal(player.root.position.z, PLAY_AREA.maxZ);
    assert.equal(LEVEL_TWO_PLAY_AREA.minZ, PLAY_AREA.minZ, 'the station-side boundary remains unchanged');
  } finally { await server.close(); }
});
