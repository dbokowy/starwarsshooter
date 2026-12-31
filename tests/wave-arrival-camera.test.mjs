import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { WAVE_ARRIVAL_FOV, waveArrivalView } from '../src/wave-arrival-camera.js';
import * as cameraFlow from '../src/wave-arrival-camera.js';

test('arrival camera stays near the player while the formation approaches from the backdrop', () => {
  const player=new THREE.Vector3(0,0,0), roots=[-66,-22,22,66].map(x=>{const r=new THREE.Object3D();r.position.set(x,0,-4000);return r;});
  const first=waveArrivalView(roots,player), anchor=first.cameraPos.clone();
  assert.ok(Math.abs(anchor.z - player.z - 240)<1e-8, 'the camera frames arrivals closer to the player');
  assert.ok(anchor.distanceTo(player)<500,'camera stays near the player, not attached to the enemies');
  assert.ok(anchor.z>player.z,'camera sees the fighters approaching the player');
  roots.forEach(r=>r.position.z+=3000);
  const moved=waveArrivalView(roots,player,.7,anchor);
  assert.ok(moved.cameraPos.distanceTo(anchor)<1e-8,'camera remains fixed in world space');
  assert.ok(moved.lookTarget.distanceTo(first.lookTarget)>2900,'aim follows the real ships');
  const camera=new THREE.PerspectiveCamera(WAVE_ARRIVAL_FOV,16/9,.1,25000);
  camera.position.copy(anchor);camera.lookAt(first.lookTarget);camera.updateMatrixWorld();
  const far=roots[0].position.clone().setZ(-4000).project(camera).x;
  const near=roots[0].position.clone().project(camera).x;
  assert.ok(Math.abs(near)>Math.abs(far)*2,'formation grows rapidly as it approaches');
});

test('an empty wave has no arrival view', () => {
  assert.equal(waveArrivalView([], new THREE.Vector3()), null);
});

test('control returns only after camera position, aim, and field of view have settled', () => {
  const camera = new THREE.PerspectiveCamera(70), desired = new THREE.Vector3(2, 3, 10), look = new THREE.Vector3(0, 0, -20);
  camera.position.copy(desired);
  assert.equal(cameraFlow.flightCameraSettled(camera, desired, look, look, 70), true);
  camera.position.x += 1;
  assert.equal(cameraFlow.flightCameraSettled(camera, desired, look, look, 70), false);
  camera.position.copy(desired); camera.fov = 69;
  assert.equal(cameraFlow.flightCameraSettled(camera, desired, look, look, 70), false);
  camera.fov = 70;
  assert.equal(cameraFlow.flightCameraSettled(camera, desired, look.clone().add(new THREE.Vector3(1, 0, 0)), look, 70), false);
});

test('the camera remains in front of an approach and returns the same anchor', () => {
  const player=new THREE.Vector3(120,50,80), roots=[-40,40].map(x=>{const r=new THREE.Object3D();r.position.set(x,0,-3000);return r;});
  const first=waveArrivalView(roots,player,0), anchor=first.cameraPos.clone();
  roots.forEach(root=>root.position.z+=2200);
  const end=waveArrivalView(roots,player,1,anchor);
  assert.ok(end.cameraPos.distanceTo(anchor)<1e-9,'camera does not travel with the wave');
  assert.ok(end.cameraPos.distanceTo(end.lookTarget)<first.cameraPos.distanceTo(first.lookTarget)*.4,'ships approach the fixed camera');
});
