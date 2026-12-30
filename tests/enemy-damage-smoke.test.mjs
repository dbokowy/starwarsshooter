import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createEnemyDamageSmoke } from '../src/enemy-damage-smoke.js';

test('smoke trails damaged fighters in world space with a shared bounded particle pool', () => {
  const scene=new THREE.Scene(), root=new THREE.Group(); scene.add(root);
  const fighter={root, type:'fighter', health:2, archetype:{health:4}, boundingRadius:8};
  const smoke=createEnemyDamageSmoke({scene});
  smoke.update([fighter],.1); assert.equal(smoke.points.visible,false,'exactly 50% damage is not over the threshold');
  fighter.health=1;
  for(let i=0;i<30;i++){root.position.z-=4;smoke.update([fighter],.1)}
  const points=smoke.points, positions=points.geometry.attributes.position;
  assert.equal(points.visible,true);assert.ok(points.geometry.drawRange.count>1);
  assert.notEqual(positions.getZ(0),positions.getZ(points.geometry.drawRange.count-1),'smoke remains at earlier world positions');
  assert.ok(positions.count<=256,'the shared particle pool is bounded');
  smoke.update([],0);assert.equal(points.visible,false,'removed fighters leave no smoke');
  smoke.dispose();assert.equal(points.parent,null);
});

test('each damaged fighter contributes without giving smoke to the Lambda or healthy fighters', () => {
  const scene=new THREE.Scene(),a=new THREE.Group(),b=new THREE.Group(),c=new THREE.Group();scene.add(a,b,c);
  a.position.x=-100;b.position.x=100;c.position.x=500;
  const one={root:a,type:'fighter',health:1,archetype:{health:4},boundingRadius:7};
  const two={root:b,type:'interceptor',health:1,archetype:{health:4},boundingRadius:7};
  const shuttle={root:c,type:'shuttle',health:1,archetype:{health:18},boundingRadius:16};
  const smoke=createEnemyDamageSmoke({scene});
  for(let i=0;i<10;i++)smoke.update([one,two,shuttle],.1);
  const p=smoke.points.geometry.attributes.position, count=smoke.points.geometry.drawRange.count;
  const xs=Array.from({length:count},(_,i)=>p.getX(i));
  assert(xs.some(x=>x<0)&&xs.some(x=>x>0));assert(xs.every(x=>x<200));
  one.health=4;smoke.update([one,two,shuttle],0);
  const xAfter=Array.from({length:smoke.points.geometry.drawRange.count},(_,i)=>p.getX(i));
  assert(xAfter.every(x=>x>0),'repaired fighter smoke is cleared without disturbing the other');
  smoke.clear();assert.equal(smoke.points.visible,false);smoke.dispose();
});
