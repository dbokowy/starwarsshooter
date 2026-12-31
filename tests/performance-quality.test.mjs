import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { normalizeSettings } from '../src/game-settings.js';
import { graphicsProfile } from '../src/graphics-quality.js';
import { batchStaticEnemyMeshes } from '../src/enemy-batching.js';
import { createDebrisController, createDebrisField, DEBRIS_MODELS } from '../src/debris-field.js';

test('graphics quality is saved, validated and reduces resolution and distant detail only', () => {
  assert.equal(normalizeSettings({}).graphicsQuality, 'high');
  assert.equal(normalizeSettings({graphicsQuality:'medium'}).graphicsQuality, 'medium');
  assert.equal(normalizeSettings({graphicsQuality:'low'}).graphicsQuality, 'low');
  assert.equal(normalizeSettings({graphicsQuality:'invalid'}).graphicsQuality, 'high');
  assert.ok(graphicsProfile('high').lodDistance > graphicsProfile('medium').lodDistance);
  assert.ok(graphicsProfile('medium').lodDistance > graphicsProfile('low').lodDistance);
  assert.ok(graphicsProfile('high').resolution > graphicsProfile('medium').resolution);
  assert.ok(graphicsProfile('medium').resolution > graphicsProfile('low').resolution);
});

test('every debris type has a bounded, valid low-detail geometry', () => {
  for (const spec of DEBRIS_MODELS) {
    const data=readFileSync(new URL(`../public/assets/meshy-debris/lod/${spec.key}.bin`,import.meta.url));
    const count=data.readUInt32LE(0), indices=data.readUInt32LE(4);
    assert.ok(count>=3 && indices>=3 && indices%3===0,spec.key);
    assert.equal(data.length,8+count*32+indices*4,spec.key);
    const start=8+count*32;
    for(let i=0;i<indices;i++) assert.ok(data.readUInt32LE(start+i*4)<count,spec.key);
    const glb=readFileSync(new URL(`../public/assets/meshy-debris/${spec.path}`,import.meta.url));
    const length=glb.readUInt32LE(12), json=JSON.parse(glb.toString('utf8',20,20+length));
    const original=json.accessors[json.meshes[0].primitives[0].indices].count;
    assert.ok(indices<original*.8,`${spec.key}: LOD removes at least 20% of triangles`);
  }
});

test('distant debris uses shared low-detail geometry without changing its collider', () => {
  const root = new THREE.Group(), full = new THREE.BoxGeometry(2,2,2), low = new THREE.TetrahedronGeometry(1);
  root.add(new THREE.Mesh(full, new THREE.MeshStandardMaterial()));
  const player = new THREE.Object3D(), camera = new THREE.PerspectiveCamera(70,1,.1,10000);
  camera.lookAt(0,0,-1); camera.updateMatrixWorld(true);
  const field = createDebrisField({models:new Map([[DEBRIS_MODELS[0].key,root]]),player,camera,seed:42});
  field.addLod(DEBRIS_MODELS[0].key,low);
  for (const item of field.instances) item.position.set(100000,100000,100000);
  const item=field.instances[0]; item.position.set(0,0,-1600); item.size=100;
  field.group.visible=true; field.update(0);
  assert.equal(field.renderedInstances.includes(item),true);
  assert.equal(field.meshes.find(m=>m.geometry===low).count,1);
  const ray = [new THREE.Vector3(0,0,0),new THREE.Vector3(0,0,-2000)];
  assert.equal(field.hitSegment(...ray),item);
  field.setQuality('low'); field.update(0);
  assert.equal(field.hitSegment(...ray),item);
  item.position.set(0,0,-100); field.update(0);
  assert.equal(field.meshes.find(m=>m.geometry===full).count,1);
  assert.equal(field.meshes.find(m=>m.geometry===low).count,0);
});

test('leaving level two during an LOD request cannot attach debris to level one', async () => {
  const savedWindow=globalThis.window, savedFetch=globalThis.fetch;
  let release; const pending=new Promise(resolve=>{release=resolve});
  globalThis.window={}; globalThis.fetch=()=>pending;
  try {
    const scene=new THREE.Scene(), player=new THREE.Object3D(), camera=new THREE.PerspectiveCamera();
    const loader={loadAsync:async()=>{const group=new THREE.Group();group.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()));return {scene:group}}};
    const debris=createDebrisController({loader,scene,player,camera,assetPath:'/assets'});
    const loading=debris.setActive(true); await new Promise(resolve=>setImmediate(resolve));
    await debris.setActive(false); release({ok:false}); await loading;
    assert.equal(scene.children.includes(debris.field.group),false);
  } finally {globalThis.window=savedWindow;globalThis.fetch=savedFetch;}
});

test('enemy batching preserves transforms and material while skipping transparent meshes', () => {
  const root = new THREE.Group(), group = new THREE.Group(); root.add(group);
  group.position.set(3, 0, 0);
  const mat = new THREE.MeshStandardMaterial(), glass = new THREE.MeshStandardMaterial({transparent:true});
  const a = new THREE.Mesh(new THREE.BoxGeometry(1,1,1),mat), b = new THREE.Mesh(new THREE.BoxGeometry(1,1,1),mat);
  a.geometry.clearGroups(); b.geometry.clearGroups();
  b.position.x = 2; group.add(a,b); const clear = new THREE.Mesh(new THREE.BoxGeometry(1,1,1),glass); group.add(clear);
  root.updateMatrixWorld(true);
  const before = new THREE.Box3().setFromObject(root).clone();
  assert.equal(batchStaticEnemyMeshes(root, []), 1);
  const merged = root.children.find(child => child.name === 'enemy-batched');
  assert.ok(merged); assert.equal(merged.material,mat); assert.equal(clear.visible,true);
  assert.equal(a.visible,false); assert.equal(b.visible,false);
  // The merged geometry occupies the exact original area, without changing source assets.
  merged.geometry.computeBoundingBox();
  assert.equal(merged.geometry.boundingBox.min.x,2.5);
  assert.equal(merged.geometry.boundingBox.max.x,5.5);
  assert.equal(new THREE.Box3().setFromObject(root).min.x,before.min.x);
  const animated = new THREE.Group(); animated.add(new THREE.Mesh(new THREE.BoxGeometry(),mat),new THREE.Mesh(new THREE.BoxGeometry(),mat));
  assert.equal(batchStaticEnemyMeshes(animated,[{}]),0);
});
