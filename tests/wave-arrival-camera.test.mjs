import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { WAVE_ARRIVAL_FOV, waveArrivalView } from '../src/wave-arrival-camera.js';
import * as cameraFlow from '../src/wave-arrival-camera.js';

test('arrival and settled formation use one continuous shot on both maps', () => {
  const player=new THREE.Vector3(), roots=[-68,0,68].map(x=>{const r=new THREE.Object3D();r.position.set(x,0,-180);return r;});
  const anchor=new THREE.Vector3(0,65,240);
  for(const level of [1,2]) for(const aspect of [16/9,9/16]) {
    const arriving=cameraFlow.wavePresentationView({roots,playerPosition:player,progress:1,cameraAnchor:anchor,aspect,active:true,holdUntil:0,level});
    const holding=cameraFlow.wavePresentationView({roots,playerPosition:player,progress:1,cameraAnchor:anchor,aspect,active:true,holdUntil:10000,level});
    assert.ok(arriving.cameraPos.distanceTo(anchor)<1e-8);
    assert.ok(holding.cameraPos.distanceTo(arriving.cameraPos)<1e-8,'camera does not move to a second formation shot');
    assert.equal(holding.fov,arriving.fov,'the field of view does not jump at the hold');
    assert.ok(holding.lookTarget.distanceTo(arriving.lookTarget)<1e-8);
    assert.equal(cameraFlow.wavePresentationView({roots,playerPosition:player,cameraAnchor:anchor,active:false}),null);
  }
});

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

test('arrival zoom makes the approaching squadron larger while keeping ship extents in view', () => {
  for (const aspect of [16/9, 1, 9/16]) {
    const roots=[[-68,0],[-34,28],[0,0],[34,28],[68,0],[0,-55]].map(([x,y])=>{
      const root=new THREE.Object3D();root.position.set(x,y,-1500);root.userData.presentationRadius=18;return root;
    });
    const anchor=new THREE.Vector3(0,65,240);
    const view=waveArrivalView(roots,new THREE.Vector3(),.5,anchor,aspect);
    assert.ok(view.fov < WAVE_ARRIVAL_FOV, 'the distant squadron is magnified');
    const camera=new THREE.PerspectiveCamera(view.fov,aspect,3,50000);
    camera.position.copy(view.cameraPos);camera.up.copy(view.cameraUp);camera.lookAt(view.lookTarget);camera.updateMatrixWorld();
    const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
    const up=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
    for (const root of roots) for(const offset of [right,up]) for(const sign of [-1,1]) {
      const projected=root.position.clone().addScaledVector(offset,18*sign).project(camera);
      assert.ok(Math.abs(projected.x)<.95 && Math.abs(projected.y)<.95,`whole ship is visible at aspect ${aspect}`);
    }
  }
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
