import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCapitalDefense } from '../src/capital-defense.js';

const fighter = (x, faction) => { const root = new THREE.Object3D(); root.position.x = x; return { root, radius: 8, faction }; };
function setup({ random = () => .5, obstacle = () => null } = {}) {
  const scene = new THREE.Scene(), imperial = { position: new THREE.Vector3(0,0,0), size: 100 }, rebel = { position: new THREE.Vector3(0,0,0), size: 100 };
  const player = fighter(500, 'rebel'), foe = fighter(550, 'imperial'), hits = [], volleys = [];
  let imperials=[imperial], rebels=[], fighters=[player];
  const defense = createCapitalDefense({ scene, getImperials:()=>imperials, getRebels:()=>rebels, getFighters:()=>fighters,
    getMuzzle:(source,_target,out,slot)=>out.copy(source.position).add(new THREE.Vector3(0, slot*2, 0)),
    hitObstacle: obstacle, onFighterHit:craft=>{ hits.push(craft); fighters=fighters.filter(item=>item!==craft); }, onObstacleHit:item=>hits.push(item), onVolley:event=>volleys.push(event), random });
  return { defense, imperial, rebel, player, foe, hits, volleys, setImperials:v=>imperials=v, setRebels:v=>rebels=v, setFighters:v=>fighters=v };
}

test('nearby hostile cruisers fire two consecutive pairs and distant ones do not', () => {
  const q=setup(); q.player.root.position.x=5000;
  for(let i=0;i<60;i++)q.defense.update(.1,{enabled:true});
  assert.equal(q.volleys.length,0);
  q.player.root.position.x=500;
  for(let i=0;i<70;i++)q.defense.update(.1,{enabled:true});
  assert.ok(q.volleys.length>=2); assert.equal(q.volleys[0].shots,2); assert.equal(q.volleys[1].shots,2);
  assert.equal(q.volleys[0].faction,'imperial'); assert.equal(q.volleys[0].salvo,0); assert.equal(q.volleys[1].salvo,1);
});

test('imperial cruiser can engage an allied wingman even when the player is out of range', () => {
  const q = setup(), wingman = fighter(500, 'rebel');
  q.player.root.position.x = 5000;
  q.setFighters([q.player, wingman]);
  for (let i = 0; i < 70; i++) q.defense.update(.1, { enabled: true });
  assert.ok(q.volleys.some(volley => volley.faction === 'imperial'), 'the wingman is a valid target');
});

test('rebel cruiser only engages enemies when a rebel fighter is nearby', () => {
  const q=setup(); q.setImperials([]);q.setRebels([q.rebel]);q.setFighters([q.foe]);
  for(let i=0;i<70;i++)q.defense.update(.1,{enabled:true}); assert.equal(q.volleys.length,0);
  q.setFighters([q.player,q.foe]);for(let i=0;i<70;i++)q.defense.update(.1,{enabled:true});
  assert.ok(q.volleys.some(v=>v.faction==='rebel'));
});

test('swept hits are lethal once and obstacles intercept before a fighter', () => {
  let block=true;const obstacle={id:'debris'};const q=setup({random:()=>0,obstacle:()=>block?obstacle:null});
  q.defense.fireAt(q.imperial,q.player.root.position,'imperial');q.defense.update(.1,{enabled:true});
  assert.ok(q.hits.includes(obstacle));assert.ok(!q.hits.includes(q.player));
  q.defense.reset();q.hits.length=0;block=false;
  q.defense.fireAt(q.imperial,q.player.root.position,'imperial');
  for(let i=0;i<4;i++)q.defense.update(.1,{enabled:true});
  assert.equal(q.hits.filter(v=>v===q.player).length,1);
});

test('disabled defense clears shots and never fires', () => {
  const q=setup();q.defense.fireAt(q.imperial,q.player.root.position,'imperial');q.defense.update(.1,{enabled:false});
  assert.equal(q.defense.shots.filter(s=>s.active).length,0);
  const fired=q.volleys.length;for(let i=0;i<100;i++)q.defense.update(.1,{enabled:false});assert.equal(q.volleys.length,fired);
});

test('friendly fire is also lethal, and cinematic presentation freezes projectiles', () => {
  const q=setup({random:()=>0});q.defense.fireAt(q.rebel,q.player.root.position,'rebel');
  const before=q.defense.shots[0].position.clone();q.defense.update(.1,{enabled:true,paused:true});
  assert.ok(q.defense.shots[0].position.equals(before));assert.equal(q.hits.length,0);
  for(let i=0;i<4;i++)q.defense.update(.1,{enabled:true});
  assert.equal(q.hits.filter(v=>v===q.player).length,1);
});

test('enemy-fire debug switch suppresses imperial shots while rebel defense remains active', () => {
  const q=setup();q.setRebels([q.rebel]);q.setFighters([q.player,q.foe]);
  for(let i=0;i<75;i++)q.defense.update(.1,{enabled:true,imperialEnabled:false});
  assert.ok(q.volleys.some(v=>v.faction==='rebel'));
  assert.ok(q.volleys.every(v=>v.faction==='rebel'));
});
