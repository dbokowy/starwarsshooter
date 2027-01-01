import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createWreckCollider, createWreckColliderSteps } from '../src/wreck-collision.js';

test('large colliders are prepared in bounded chunks without changing the result', () => {
  const root = new THREE.Group(), mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 128, 128)); root.add(mesh);
  root.updateMatrixWorld(true);
  const steps = createWreckColliderSteps(root), first = steps.next();
  assert.equal(first.done, false, 'large geometry yields to the game during preparation');
  let step = first, yields = 1;
  while (!step.done) { step = steps.next(); if (!step.done) yields++; }
  assert.ok(yields >= 2); assert.equal(step.value.triangleCount, mesh.geometry.index.count / 3);
  assert.ok(step.value.hitSegment(new THREE.Vector3(0,0,20),new THREE.Vector3(0,0,-20),0));
});

test('collider follows actual hull triangles rather than filling the whole bounding box', () => {
  const root = new THREE.Group(), hull = new THREE.Group(); hull.name = 'Hull';
  hull.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 4), new THREE.MeshBasicMaterial()));
  hull.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 4), new THREE.MeshBasicMaterial()));
  hull.children[0].position.x = -20; hull.children[1].position.x = 20; root.add(hull);
  root.position.set(100, 4, -30); root.updateMatrixWorld(true);
  const collider = createWreckCollider(root, { cellSize: 10 });
  assert.ok(collider.hitSegment(new THREE.Vector3(80, 4, -20), new THREE.Vector3(80, 4, -40), 0));
  assert.equal(collider.hitSegment(new THREE.Vector3(100, 4, -20), new THREE.Vector3(100, 4, -40), 0), false, 'opening stays passable');
  assert.ok(collider.hitSegment(new THREE.Vector3(80, 4, -20), new THREE.Vector3(80, 4, -40), 2), 'a fast ship cannot tunnel through');
  assert.equal(collider.hitSegment(new THREE.Vector3(100, 4, -20), new THREE.Vector3(100, 4, -40), 2), false);
  assert.ok(collider.hitSegment(new THREE.Vector3(80, 4, -27), new THREE.Vector3(80, 4, -27), 2), 'stationary proximity to a hull face collides');
});

test('detached fragments inside the model also act as real cover', () => {
  const root = new THREE.Group(), hull = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10)); hull.name = 'Hull'; root.add(hull);
  const debris = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10)); debris.name = 'Debris'; debris.position.x = 100; root.add(debris);
  root.updateMatrixWorld(true);
  const collider = createWreckCollider(root);
  assert.ok(collider.hitSegment(new THREE.Vector3(100, 0, 20), new THREE.Vector3(100, 0, -20), 0));
});

test('a long swept path detects a near-edge hit while preserving a close miss', () => {
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(10,10,10));
  const collider=createWreckCollider(mesh,{cellSize:40});
  assert.ok(collider.hitSegment(new THREE.Vector3(5.5,0,10000),new THREE.Vector3(5.5,0,-10000),1));
  assert.equal(collider.hitSegment(new THREE.Vector3(6.1,0,10000),new THREE.Vector3(6.1,0,-10000),1),false);
});
