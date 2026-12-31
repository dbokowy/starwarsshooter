import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { prepareDeathStar, createDeathStarLight } from '../src/death-star.js';
import * as lighting from '../src/death-star.js';
import { resetFlightView } from '../src/level-view.js';

test('stock Death Star materials remain visible beyond the scene fog', async () => {
  const bytes = readFileSync('public/assets/death-star.glb');
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const materials = [];
  gltf.scene.traverse(node => { if (node.isMesh) materials.push(...(Array.isArray(node.material) ? node.material : [node.material])); });
  assert.ok(materials.length > 0);
  assert.ok(materials.every(material => material.fog), 'stock material is affected by fog');
  const oldVisibility = Math.exp(-Math.pow(0.001 * 4500, 2));
  assert.ok(oldVisibility < 0.000001, 'scene fog makes the nearest surface essentially black');
  prepareDeathStar(gltf.scene);
  gltf.scene.traverse(node => {
    if (!node.isMesh) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      assert.equal(material.fog, false);
      assert.ok(material.emissive && material.emissive.getHex() > 0, 'model has a low baseline light');
    }
  });
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  gltf.scene.position.sub(center);
  const star = new THREE.Group();
  star.add(gltf.scene);
  star.scale.setScalar(8000 / Math.max(size.x, size.y, size.z));
  star.position.set(0, -1800, -8500);
  star.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 25000);
  const player = new THREE.Object3D(); player.position.set(0, 0, 40);
  resetFlightView(camera, player, new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 6, 14), new THREE.Vector3(0, 2.3, -14));
  const projected = star.position.clone().project(camera);
  assert.ok(Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1, 'station center appears on screen');
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(projected.x, projected.y), camera);
  const hits = ray.intersectObject(star, true);
  assert.ok(hits.length > 0, 'camera ray hits the actual model geometry');
  assert.ok(hits[0].distance < camera.far, 'nearest surface is inside camera clipping range');
});

test('front light is scoped to the second level and faces the station', () => {
  const light = createDeathStarLight();
  assert.equal(light.visible, false);
  assert.equal(light.castShadow, false);
  assert.ok(light.position.z > light.target.position.z);
  assert.ok(light.intensity > 0);
});

test('moving the station light preserves its direction and intensity', () => {
  assert.equal(typeof lighting.moveDeathStarLight, 'function');
  const light=createDeathStarLight(), direction=light.position.clone().sub(light.target.position), intensity=light.intensity;
  const target=new THREE.Vector3(0,6160,-8500); lighting.moveDeathStarLight(light,target);
  assert.ok(light.target.position.equals(target));
  assert.ok(light.position.clone().sub(light.target.position).distanceTo(direction)<1e-8);
  assert.equal(light.intensity,intensity);
});

test('station faces its superlaser towards the player and has visible surface details', async () => {
  const { configureDeathStarBackdrop } = await import('../src/death-star.js');
  const backdrop = new THREE.Group();
  configureDeathStarBackdrop(backdrop, 1);
  backdrop.updateMatrixWorld(true);
  const dish = backdrop.getObjectByName('superlaser-detail');
  const panels = backdrop.getObjectByName('surface-panels');
  assert.ok(dish && panels, 'dish and panel details are present');
  const face = new THREE.Vector3(0, 0, 1).transformDirection(dish.matrixWorld);
  assert.ok(face.z > 0.7 && face.y > 0.2, 'dish points towards the player and above the equator');
  assert.equal(dish.material.fog, false);
  assert.equal(panels.material.fog, false);
  assert.ok(panels.geometry.getAttribute('position').count > 100, 'panel markings cover the surface');
});

test('superlaser detail is in front of the station and visible from the player camera', async () => {
  const { configureDeathStarBackdrop } = await import('../src/death-star.js');
  const bytes = readFileSync('public/assets/death-star.glb');
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const center = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
  const dimension = Math.max(size.x, size.y, size.z);
  gltf.scene.position.sub(center);
  const star = new THREE.Group(); star.add(gltf.scene);
  configureDeathStarBackdrop(star, dimension / 2);
  star.scale.setScalar(8000 / dimension); star.position.set(0, -1800, -8500); star.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 25000);
  const player = new THREE.Object3D(); player.position.set(0, 0, 40);
  resetFlightView(camera, player, new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 6, 14), new THREE.Vector3(0, 2.3, -14));
  const dish = star.getObjectByName('superlaser-detail');
  const screen = dish.getWorldPosition(new THREE.Vector3()).project(camera);
  assert.ok(Math.abs(screen.x) < 1 && Math.abs(screen.y) < 1, 'dish is on screen');
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(screen.x, screen.y), camera);
  const hits = ray.intersectObject(star, true);
  const firstMesh = hits.find(hit => hit.object.isMesh);
  assert.ok(firstMesh?.object === dish, 'first mesh hit: ' + (firstMesh?.object.name || 'none'));
});
