import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { applyAimSpread } from '../src/enemy-aim.js';

test('difficulty spread increases aiming error while keeping shots in the forward hemisphere',()=>{
  const forward=new THREE.Vector3(0,0,-1), target=new THREE.Vector3(.5,.2,-.8).normalize();
  const shots=[.08,.025,.004,0].map(spread=>applyAimSpread(target,forward,spread,()=>.9));
  const errors=shots.map(shot=>shot.distanceTo(target));
  assert.ok(errors[0]>errors[1] && errors[1]>errors[2] && errors[2]>errors[3]);
  for(const shot of shots)assert.ok(shot.dot(forward)>=-1e-10 && Math.abs(shot.length()-1)<1e-10);
  for(const val of [0,.5,1]){
    const nearBoundary=new THREE.Vector3(1,0,0);
    assert.ok(applyAimSpread(nearBoundary,forward,.08,()=>val).dot(forward)>=-1e-10);
  }
});
