import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { bindOriginalMaterials, createBattleTracers } from '../src/death-star-original.js';
import * as originalStation from '../src/death-star-original.js';

test('the original station is lowered by half its actual scaled height', () => {
  assert.equal(typeof originalStation.placeDeathStarBackdrop, 'function');
  const b = readFileSync('public/assets/death-star-original/source/DeathStar.fbx');
  const model = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  const bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3());
  model.position.sub(bounds.getCenter(new THREE.Vector3()));
  const star = new THREE.Group(); star.add(model); star.scale.setScalar(8000 / Math.max(size.x,size.y,size.z));
  originalStation.placeDeathStarBackdrop(star, size, 4000);
  const height = new THREE.Box3().setFromObject(star).getSize(new THREE.Vector3()).y;
  assert.ok(Math.abs(star.position.y - (-1800 + height * 0.5)) < 1e-6);
  assert.equal(star.position.x, 0); assert.equal(star.position.z, -8500);
});

test('original FBX uses its matching original hull and dish textures without changing geometry', () => {
  const b = readFileSync('public/assets/death-star-original/source/DeathStar.fbx');
  const model = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  const textures = { hullColor: new THREE.Texture(), hullNormal: new THREE.Texture(), dishColor: new THREE.Texture(), dishNormal: new THREE.Texture() };
  const hull = model.getObjectByName('DeathStar001');
  const dish = model.getObjectByName('DeathStar_misa001');
  assert.ok(hull && dish);
  const hullGeometry = hull.geometry, dishGeometry = dish.geometry;
  bindOriginalMaterials(model, textures);
  assert.equal(hull.geometry, hullGeometry);
  assert.equal(dish.geometry, dishGeometry);
  assert.equal(hull.material[0].map, textures.hullColor);
  assert.equal(hull.material[0].normalMap, textures.hullNormal);
  assert.equal(dish.material[1].map, textures.dishColor);
  assert.equal(dish.material[1].normalMap, textures.dishNormal);
  assert.equal(hull.material[0].fog, false);
  assert.equal(dish.material[1].fog, false);
});

test('only the original station materials receive a hue-preserving display contrast', () => {
  const hull = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({name:'1'}));
  const dish = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({name:'2'}));
  const otherMaterial = new THREE.MeshStandardMaterial({name:'other'});
  const other = new THREE.Mesh(new THREE.BoxGeometry(), otherMaterial);
  const root = new THREE.Group(); root.add(hull,dish,other);
  const textures = {hullColor:new THREE.Texture(),dishColor:new THREE.Texture()};
  const geometry = [hull.geometry,dish.geometry];
  bindOriginalMaterials(root,textures);
  for (const material of [hull.material,dish.material]) {
    const shader={fragmentShader:'#include <colorspace_fragment>'};
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/deathStarLuminance/);
    assert.match(shader.fragmentShader,/deathStarLuminance\s*\*\s*deathStarLuminance/);
    assert.match(shader.fragmentShader,/gl_FragColor\.rgb\s*\*=/);
  }
  assert.equal(hull.geometry,geometry[0]); assert.equal(dish.geometry,geometry[1]);
  assert.equal(hull.material.map,textures.hullColor); assert.equal(dish.material.map,textures.dishColor);
  assert.equal(other.material,otherMaterial);
});

test('ambient battle tracers are bounded and can be hidden with level one', () => {
  const effect = createBattleTracers();
  assert.equal(effect.group.visible, false);
  effect.update(10);
  const attr = effect.group.children[0].geometry.getAttribute('position');
  assert.ok(attr.count > 0 && attr.count < 150);
  for (const value of attr.array) assert.ok(Number.isFinite(value));
});

test('original dish faces the player and lies in the level-two view', () => {
  const b = readFileSync('public/assets/death-star-original/source/DeathStar.fbx');
  const model = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
  const dish = model.getObjectByName('DeathStar_misa001');
  assert.ok(new THREE.Box3().setFromObject(dish).getCenter(new THREE.Vector3()).z > center.z);
  model.position.sub(center);
  const backdrop = new THREE.Group(); backdrop.add(model);
  backdrop.scale.setScalar(8000 / Math.max(size.x, size.y, size.z));
  backdrop.position.set(0, -1800, -8500); backdrop.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 25000);
  camera.position.set(0, 6, 54); camera.lookAt(0, 2.3, 26); camera.updateMatrixWorld(true);
  const dishCenter = new THREE.Box3().setFromObject(dish).getCenter(new THREE.Vector3());
  const screen = dishCenter.clone().project(camera);
  assert.ok(Math.abs(screen.x) < 1 && Math.abs(screen.y) < 1 && screen.z < 1);
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(screen.x, screen.y), camera);
  const first = ray.intersectObject(backdrop, true).find(hit => hit.object.isMesh);
  assert.ok(first && first.object === dish, 'camera sees the real dish before the hull');
});

test('original roughness and hull lights use the supplied texture maps', () => {
  const b = readFileSync('public/assets/death-star-original/source/DeathStar.fbx');
  const model = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  const textures = { hullColor: new THREE.Texture(), hullNormal: new THREE.Texture(), hullRoughness: new THREE.Texture(), hullEmission: new THREE.Texture(), dishColor: new THREE.Texture(), dishNormal: new THREE.Texture(), dishRoughness: new THREE.Texture() };
  bindOriginalMaterials(model, textures);
  const hull = model.getObjectByName('DeathStar001').material[0];
  const dish = model.getObjectByName('DeathStar_misa001').material[1];
  assert.ok(hull.isMeshStandardMaterial && dish.isMeshStandardMaterial);
  assert.equal(hull.roughnessMap, textures.hullRoughness);
  assert.equal(dish.roughnessMap, textures.dishRoughness);
  assert.equal(hull.emissiveMap, textures.hullEmission);
  assert.ok(hull.emissiveIntensity <= 0.2, 'emissive lights remain subtle');
  assert.ok(hull.metalness > 0 && hull.roughness < 1);
});

test('distant shots are brief and sparse, not continuously circling', () => {
  const effect = createBattleTracers();
  const colors = effect.group.children[0].geometry.getAttribute('color');
  for (let t = 0.03; t < 5; t += 0.13) {
    effect.update(t);
    let active = 0;
    for (let i = 0; i < colors.count; i += 2) if (colors.getX(i) + colors.getY(i) + colors.getZ(i) > 0.001) active++;
    assert.ok(active <= 3, 'only a few traces may be active at once');
  }
});

test('closeup aims at the original superlaser without moving the model', async () => {
  const { setDeathStarCloseup } = await import('../src/death-star-original.js');
  const b = readFileSync('public/assets/death-star-original/source/DeathStar.fbx');
  const model = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  const box = new THREE.Box3().setFromObject(model), center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  model.position.sub(center);
  const backdrop = new THREE.Group(); backdrop.add(model); backdrop.scale.setScalar(8000 / Math.max(size.x, size.y, size.z)); backdrop.position.set(0, -1800, -8500); backdrop.updateMatrixWorld(true);
  const before = backdrop.matrixWorld.clone();
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 25000);
  setDeathStarCloseup(camera, backdrop);
  const dish = model.getObjectByName('DeathStar_misa001');
  const target = new THREE.Box3().setFromObject(dish).getCenter(new THREE.Vector3()).project(camera);
  assert.ok(Math.abs(target.x) < 0.05 && Math.abs(target.y) < 0.05);
  assert.ok(camera.fov < 70);
  assert.ok(backdrop.matrixWorld.equals(before));
});
