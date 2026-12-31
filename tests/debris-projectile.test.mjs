import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDebrisField, createDebrisProjectileHit, DEBRIS_MODELS } from '../src/debris-field.js';

function setup() {
  const player=new THREE.Object3D(), camera=new THREE.PerspectiveCamera(70,16/9,.1,50000);
  camera.lookAt(0,0,-1);camera.updateMatrixWorld(true);
  const model=new THREE.Group();model.add(new THREE.Mesh(new THREE.BoxGeometry(2,1,3),new THREE.MeshBasicMaterial()));
  const field=createDebrisField({models:new Map([[DEBRIS_MODELS[0].key,model]]),player,camera,seed:42});
  for(const item of field.instances)item.position.set(100000,100000,100000);
  const item=field.instances[0];item.position.set(0,0,-100);item.size=30;
  field.group.visible=true;field.update(0);field.update(.1);
  const from=new THREE.Vector3(0,0,0),to=new THREE.Vector3(0,0,-200);
  return {field,item,from,to};
}

test('player cannon fire destroys a visible fragment once with one explosion and no residual collision',()=>{
 const {field,item,from,to}=setup(), explosions=[];
 const hit=createDebrisProjectileHit({debris:field,wreck:{hitSegment:()=>false},onDestroy:i=>explosions.push(i)});
 assert.equal(hit(from,to),true);assert.equal(item.destroyed,true);assert.deepEqual(explosions,[item]);
 assert.equal(hit(from,to),false,'subsequent shots pass the destroyed fragment');
 field.update(.2);assert.ok(!field.renderedInstances.includes(item));
 field.restore();field.update(.3);assert.equal(field.hitSegment(from,to,0),item,'level reset restores collision');
});

test('wreck hull blocks cannon fire without destroying debris behind it',()=>{
 const {field,item,from,to}=setup();let explosions=0;
 const hit=createDebrisProjectileHit({debris:field,wreck:{hitSegment:(a,b)=>a.z>=-40&&b.z<=-40},onDestroy:()=>explosions++});
 assert.equal(hit(from,to),true);assert.equal(item.destroyed,undefined);assert.equal(explosions,0);
 const missFrom=new THREE.Vector3(200,0,0),missTo=new THREE.Vector3(200,0,-200);
 assert.equal(createDebrisProjectileHit({debris:field,wreck:{hitSegment:()=>false},onDestroy:()=>explosions++})(missFrom,missTo),false);
});

test('a stationary projectile inside an obstacle uses a finite point for hull occlusion',()=>{
 const {field,item}=setup();let calls=0;
 const hit=createDebrisProjectileHit({debris:field,wreck:{hitSegment:(from,to)=>{calls++;assert.ok(Number.isFinite(to.x)&&Number.isFinite(to.y)&&Number.isFinite(to.z));return true;}},onDestroy:()=>assert.fail('the hull blocks this shot')});
 assert.equal(hit(item.position,item.position),true);assert.equal(calls,1);assert.equal(item.destroyed,undefined);
});
