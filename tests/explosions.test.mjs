import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

test('explosions have independent animated layers, moving sparks and bounded lifetime', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ExplosionManager } = await server.ssrLoadModule('/src/explosions.ts');
    const base = new THREE.Group();
    const sourceMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    base.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sourceMaterial));
    const loader = { load: (_path, done) => done({ scene: base, animations: [] }) };
    const scene = new THREE.Scene(), manager = new ExplosionManager(loader, scene, '/assets', {});
    await manager.init();
    manager.trigger(new THREE.Vector3(0, 0, 0), 16);
    manager.trigger(new THREE.Vector3(100, 0, 0), 16);
    const [first, second] = scene.children;
    assert.ok(first.getObjectByName('explosion-flash') && first.getObjectByName('explosion-fire') && first.getObjectByName('explosion-ring'));
    const sparks = first.getObjectByName('explosion-sparks');
    assert.ok(sparks?.isLineSegments, 'outward sparks are present');
    const before = Array.from(sparks.geometry.attributes.position.array);
    const firstModel = first.getObjectByName('explosion-model'), secondModel = second.getObjectByName('explosion-model');
    assert.notEqual(firstModel.children[0].material, secondModel.children[0].material);
    assert.equal(sourceMaterial.color.getHex(), 0xffffff, 'source asset material is untouched');
    manager.update(.25);
    assert.notDeepEqual(Array.from(sparks.geometry.attributes.position.array), before);
    assert.ok(first.getObjectByName('explosion-ring').scale.x > 0);
    manager.update(2);
    assert.equal(scene.children.length, 0, 'completed explosions leave the scene');
    for (let i = 0; i < 20; i++) manager.trigger(new THREE.Vector3(i, 0, 0), 12);
    assert.ok(scene.children.length <= 12, 'simultaneous explosions are bounded');
  } finally { await server.close(); }
});
