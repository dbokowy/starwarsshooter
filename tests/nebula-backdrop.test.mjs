import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createNebulaBackdrop } from '../src/nebula-backdrop.js';

function fixture() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const texture = new THREE.Texture();
  const sourceMaterial = new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveMap: texture });
  const model = new THREE.Group(), mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), sourceMaterial);
  model.add(mesh);
  let calls = 0, resolveLoad;
  const loader = { loadAsync: () => { calls++; return new Promise(resolve => { resolveLoad = () => resolve({scene: model}); }); } };
  const backdrop = createNebulaBackdrop({ scene, camera, loader, url: '/assets/nebula.glb' });
  return {scene, camera, texture, model, mesh, backdrop, resolve: () => resolveLoad(), calls: () => calls};
}

test('nebula loads only for level two, surrounds and follows the camera, and is reused', async () => {
  const f = fixture();
  await f.backdrop.setActive(false);
  assert.equal(f.calls(), 0, 'level one does not load the nebula');
  const loading = f.backdrop.setActive(true), duplicate = f.backdrop.setActive(true);
  assert.equal(f.calls(), 1, 'concurrent activation uses one request');
  f.resolve(); await Promise.all([loading, duplicate]);
  const group = f.scene.getObjectByName('level-two-nebula');
  assert.ok(group?.visible && group.scale.x >= 19000 && group.scale.x < 25000);
  assert.equal(f.mesh.material.map, f.texture, 'panorama uses the source emissive texture');
  assert.equal(f.mesh.material.side, THREE.DoubleSide, 'the panorama is visible from inside');
  assert.equal(f.mesh.material.depthWrite, false); assert.equal(f.mesh.material.depthTest, false);
  assert.equal(f.mesh.material.fog, false); assert.ok(f.mesh.renderOrder < 0);
  f.camera.position.set(123,456,-789); f.backdrop.update();
  assert.ok(group.position.equals(f.camera.position), 'the camera remains inside the panorama');
  await f.backdrop.setActive(false); assert.equal(group.visible, false);
  await f.backdrop.setActive(true); assert.equal(f.calls(), 1); assert.equal(group.visible, true);
});

test('leaving level two during loading never reveals the panorama on level one', async () => {
  const f = fixture(); const loading = f.backdrop.setActive(true);
  await f.backdrop.setActive(false); f.resolve(); await loading;
  assert.equal(f.scene.getObjectByName('level-two-nebula').visible, false);
  await f.backdrop.setActive(true); assert.equal(f.calls(), 1);
  assert.equal(f.scene.getObjectByName('level-two-nebula').visible, true);
});

test('a failed asset request can be retried on the next level-two entry', async () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const model = new THREE.Group();
  model.add(new THREE.Mesh(new THREE.SphereGeometry(1,8,6), new THREE.MeshStandardMaterial({emissiveMap:new THREE.Texture()})));
  let calls = 0;
  const loader = { loadAsync: async () => { if (++calls === 1) throw new Error('unavailable'); return {scene:model}; } };
  const backdrop = createNebulaBackdrop({ scene, camera, loader, url: '/assets/nebula.glb' });
  await assert.rejects(backdrop.setActive(true), /unavailable/);
  await backdrop.setActive(false); await backdrop.setActive(true);
  assert.equal(calls, 2);
  assert.equal(scene.getObjectByName('level-two-nebula').visible, true);
});
