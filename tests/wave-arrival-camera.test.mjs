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

test('level one holds the complete formation after arrival before returning the camera', () => {
  assert.equal(typeof cameraFlow.waveArrivalPhase, 'function');
  const state = {level:1, now:2700, arrivalEnd:2700, holdUntil:0, allArrived:false, hasShips:true};
  let phase = cameraFlow.waveArrivalPhase(state);
  assert.equal(phase.active,true,'a slow ship must not end the camera shot');
  phase = cameraFlow.waveArrivalPhase({...state, now:2900, allArrived:true});
  assert.equal(phase.active,true); assert.equal(phase.holdUntil,4900);
  assert.equal(cameraFlow.waveArrivalPhase({...state, now:4800, allArrived:true, holdUntil:phase.holdUntil}).active,true);
  assert.equal(cameraFlow.waveArrivalPhase({...state, now:4900, allArrived:true, holdUntil:phase.holdUntil}).active,false);
  assert.equal(cameraFlow.waveArrivalPhase({...state, now:2900, allArrived:true, hasShips:false}).active,false);
  const second = cameraFlow.waveArrivalPhase({...state, level:2, now:2900, allArrived:true});
  assert.equal(second.active,true,'level two also presents the arrived formation');
  assert.equal(second.holdUntil,4900);
});

test('the group presentation moves the camera closer while retaining the whole formation in frame', () => {
  assert.equal(typeof cameraFlow.waveFormationView, 'function');
  const roots=[[-88,0],[-44,36],[0,0],[44,36],[88,0]].map(([x,y])=>{const r=new THREE.Object3D();r.position.set(x,y,-120);return r;});
  const anchor=new THREE.Vector3(0,65,240), original=waveArrivalView(roots,new THREE.Vector3(),1,anchor);
  const view=cameraFlow.waveFormationView(roots,anchor);
  assert.ok(view.cameraPos.distanceTo(view.lookTarget)<original.cameraPos.distanceTo(original.lookTarget)*.9, 'the camera moves closer for the formation shot');
  const camera=new THREE.PerspectiveCamera(WAVE_ARRIVAL_FOV,16/9,3,50000);
  camera.position.copy(view.cameraPos);camera.up.copy(view.cameraUp);camera.lookAt(view.lookTarget);camera.updateMatrixWorld();
  for(const root of roots){const p=root.position.clone().project(camera);assert.ok(Math.abs(p.x)<.9&&Math.abs(p.y)<.9,'each ship remains comfortably in the shot');}
  assert.equal(cameraFlow.waveFormationView([],anchor),null);
});


test('formation camera leaves room around ships while bringing their formation closer', () => {
  const roots=[[-68,0],[-34,28],[0,0],[34,28],[68,0]].map(([x,y])=>{const r=new THREE.Object3D();r.position.set(x,y,-120);return r;});
  const view=cameraFlow.waveFormationView(roots,new THREE.Vector3(0,65,240));
  assert.ok(view.cameraPos.distanceTo(view.lookTarget)<260,'ships fill more of the frame');
  const camera=new THREE.PerspectiveCamera(WAVE_ARRIVAL_FOV,16/9,3,50000);
  camera.position.copy(view.cameraPos);camera.up.copy(view.cameraUp);camera.lookAt(view.lookTarget);camera.updateMatrixWorld();
  for(const root of roots){const p=root.position.clone().project(camera);assert.ok(Math.abs(p.x)<.9 && Math.abs(p.y)<.9,'ships remain in frame');}
});
