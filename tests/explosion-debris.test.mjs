import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createExplosionDebris } from '../src/explosion-debris.js';

const fakeModel=()=>{const group=new THREE.Group();group.add(new THREE.Mesh(new THREE.BoxGeometry(2,1,3),new THREE.MeshStandardMaterial()));return group;};

test('destroyed fighters release a few scaled, non-colliding shared fragments and a fine debris field', async()=>{
  const scene=new THREE.Scene(),models=new Map(),loads=[];
  const effect=createExplosionDebris({scene,getModel:async key=>{loads.push(key);if(!models.has(key))models.set(key,fakeModel());return models.get(key);},random:()=>.5});
  await effect.preload();assert.deepEqual(loads.sort(),['cockpit-console','debris-plating','maneuvering-thruster','textured-field','tie-wing','x-wing']);
  const origin=new THREE.Vector3(100,50,-300);effect.spawn(origin,8,new THREE.Vector3(0,0,-15));effect.update(.1);
  assert.equal(effect.group.userData.playerCollision,false);assert.equal(effect.group.children.length,6);
  assert.equal(effect.group.children.reduce((sum,m)=>sum+m.count,0),4,'three fragments plus fine debris');
  assert.equal(effect.pieces.length,4);assert(effect.pieces.every(p=>p.size>0&&p.size<=16));
  assert(effect.pieces.every(p=>p.position.distanceTo(origin)<20));
  const before=effect.pieces[0].position.clone();effect.update(1);assert(before.distanceTo(effect.pieces[0].position)>0,'pieces drift independently');
  assert(effect.group.children.every(mesh=>[...models.values()].some(model=>model.children[0].geometry===mesh.geometry)),'model geometry is shared');
  effect.clear();assert.equal(effect.pieces.length,0);assert(effect.group.children.every(m=>m.count===0));
});

test('fragments have a bounded pool and expire without lingering collision objects', async()=>{
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:async()=>fakeModel(),random:()=>.37});await effect.preload();
  for(let i=0;i<100;i++)effect.spawn(new THREE.Vector3(i,0,0),8,new THREE.Vector3());
  assert.ok(effect.pieces.length<=32);effect.update(20);
  assert.equal(effect.pieces.length,0);assert(effect.group.children.every(m=>m.count===0));
});

test('an explosion during loading is kept briefly and uses the same in-flight load', async()=>{
  const models=new Map();let calls=0,releases=[];
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:key=>{calls++;return new Promise(resolve=>releases.push(()=>{if(!models.has(key))models.set(key,fakeModel());resolve(models.get(key));}));}});
  const pending=effect.preload();effect.spawn(new THREE.Vector3(),8,new THREE.Vector3());
  assert.equal(calls,6);releases.forEach(release=>release());await pending;effect.update(.1);
  assert.equal(calls,6);assert.equal(effect.pieces.length,4);assert.equal(effect.group.children.reduce((n,m)=>n+m.count,0),4);
});


test('destroyed X-wings leave X-wing fragments rather than TIE wings in the same bounded pool', async()=>{
  const scene = new THREE.Scene(), effect=createExplosionDebris({scene,getModel:async()=>fakeModel(),random:()=>.5});
  await effect.preload(); const origin=new THREE.Vector3(12,5,-25), velocity=new THREE.Vector3(0,0,-80);
  effect.spawn(origin,8,velocity,'x-wing'); effect.update(.1);
  assert.equal(effect.pieces.length,4);
  assert.equal(effect.pieces[0].key,'x-wing');
  assert.deepEqual(effect.pieces.map(p=>p.key),['x-wing','cockpit-console','maneuvering-thruster','textured-field']);
  assert.ok(effect.pieces.every(piece=>piece.key!=='tie-wing'));
  assert.equal(effect.group.children.find(mesh=>mesh.name==='explosion-debris-x-wing').count,1);
  assert.equal(effect.group.children.find(mesh=>mesh.name==='explosion-debris-tie-wing').count,0);
  assert.equal(effect.group.userData.playerCollision,false);
  for(let i=0;i<30;i++) effect.spawn(origin,8,velocity,i%2?'x-wing':'tie-wing');
  assert.ok(effect.pieces.length<=32,'the existing global limit also applies to mixed bursts');
  effect.update(20); assert.equal(effect.pieces.length,0);
});

test('X-wing fragments scatter faster than the existing TIE debris without increasing the pool', async()=>{
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:async()=>fakeModel(),random:()=>.5});
  await effect.preload();effect.spawn(new THREE.Vector3(),8,new THREE.Vector3(),'tie-wing');
  const tieSpeed=effect.pieces[0].velocity.length();effect.clear();
  effect.spawn(new THREE.Vector3(),8,new THREE.Vector3(),'x-wing');
  assert.ok(effect.pieces[0].velocity.length()>tieSpeed*1.5);
  effect.update(1);assert.ok(effect.pieces[0].position.length()>tieSpeed);
});
