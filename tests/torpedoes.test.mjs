import { strict as assert } from 'node:assert';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';

async function setup(extra = {}) {
  assert.ok(existsSync('src/torpedoes.js'), 'the torpedo system is available');
  const {createTorpedoSystem}=await import('../src/torpedoes.js');
  const scene=new THREE.Scene(), player=new THREE.Object3D(), camera=new THREE.PerspectiveCamera(70,1.25,.1,5000);
  camera.position.set(0,0,10);camera.lookAt(0,0,-100);camera.updateMatrixWorld();
  const root=new THREE.Object3D();root.position.set(0,0,-250);scene.add(root);
  const targets=[{root,boundingRadius:8}], hits=[];
  const system=createTorpedoSystem({scene,player,camera,getTargets:()=>targets,onHit:(...args)=>hits.push(args),...extra});
  const asset={create:()=>({root:new THREE.Group(),update(){}})};system.setAsset(asset);
  const update=(dt=.016,enabled=true)=>system.update({delta:dt,enabled,crosshair:{x:0,y:0},width:1000,height:800});
  return {scene,player,camera,root,targets,hits,system,update};
}

test('only level two equips two shots; aiming is bounded to visible enemies near the reticle', async()=>{
  const {system,root,update}=await setup();system.setLevel(1);update();
  assert.equal(system.count,0);assert.equal(system.lock,null);assert.equal(system.fire(),false);
  system.setLevel(2);update();assert.equal(system.count,2);assert.equal(system.lock,root);
  root.position.x=18;update();assert.equal(system.lock,root,'a modest near-reticle offset is assisted');
  root.position.x=150;update();assert.equal(system.lock,null,'distant off-axis ships are not magnetically captured');
  assert.equal(system.fire(),false);assert.equal(system.count,2,'a shot without a lock cannot waste ammunition');
  root.position.set(0,0,100);update();assert.equal(system.lock,null,'ships behind the player are not targeted');
  root.position.set(0,0,-3000);update();assert.equal(system.lock,null,'targets outside range are not captured');
});

test('two guided projectiles consume ammunition, hit once and pause safely', async()=>{
  const {system,root,hits,update}=await setup();system.setLevel(2);update();
  assert.ok(system.fire());assert.equal(system.count,1);assert.ok(system.fire());assert.equal(system.count,0);assert.equal(system.fire(),false);
  const first=system.shots[0].root.position.clone();update(.1,false);assert.ok(system.shots[0].root.position.equals(first));
  for(let i=0;i<100 && hits.length<2;i++)update(.05);
  assert.equal(hits.length,2);assert.ok(hits.every(hit=>hit[0]===root));
  for(let i=0;i<20;i++)update(.05);assert.equal(hits.length,2,'each projectile resolves once');
  system.setCount(5);assert.equal(system.count,2);system.setCount(-1);assert.equal(system.count,0);
});

test('loss of target or obstacle prevents a hit and map reset clears projectiles', async()=>{
  const {system,targets,hits,update}=await setup();system.setLevel(2);update();assert.ok(system.fire());
  targets.length=0;update(.05);assert.equal(hits.length,0);assert.ok(system.shots.every(s=>!s.active));
  system.setLevel(1);assert.equal(system.count,0);assert.ok(system.shots.every(s=>!s.active));
  let blocked=0;const covered=await setup({isBlocked:()=>true,onBlocked:()=>blocked++});
  covered.system.setLevel(2);covered.update();assert.ok(covered.system.fire());covered.update(.05);
  assert.equal(blocked,1);assert.equal(covered.hits.length,0);assert.ok(covered.system.shots.every(s=>!s.active));
});

test('detonation points stay at the collision rather than beyond the ship or obstacle on a fast frame', async()=>{
  const impact=await setup();impact.system.setLevel(2);impact.update();assert.ok(impact.system.fire());
  for(let i=0;i<30&&!impact.hits.length;i++)impact.update(.1);
  assert.equal(impact.hits.length,1);
  assert.ok(impact.hits[0][1].distanceTo(impact.root.position)<=10.001,'direct hit is on the swept target boundary');
  let blockedPoint;
  const covered=await setup({isBlocked:(from,to)=>from.z>-100&&to.z<=-100,onBlocked:p=>{blockedPoint=p.clone();}});
  covered.system.setLevel(2);covered.update();assert.ok(covered.system.fire());
  for(let i=0;i<30&&!blockedPoint;i++)covered.update(.1);
  assert.ok(blockedPoint);assert.ok(blockedPoint.z>-100&&blockedPoint.z< -99,'obstacle explosion remains just before the cover');
  const beyond=await setup({isBlocked:(from,to)=>from.z>-255&&to.z<=-255});
  beyond.system.setLevel(2);beyond.update();assert.ok(beyond.system.fire());
  for(let i=0;i<30&&!beyond.hits.length;i++)beyond.update(.1);
  assert.equal(beyond.hits.length,1,'an obstacle behind the target does not intercept its hit');
});
