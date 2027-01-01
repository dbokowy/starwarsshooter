import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCapitalDefense } from '../src/capital-defense.js';
import { levelTwoImperialFireUnlocked } from '../src/level-flow.js';

const fighter = (x, faction) => { const root = new THREE.Object3D(); root.position.x = x; return { root, radius: 8, faction }; };
function setup({ random = () => .5, obstacle = () => null } = {}) {
  const scene = new THREE.Scene(), imperial = { position: new THREE.Vector3(0,0,0), size: 100 }, rebel = { position: new THREE.Vector3(0,0,0), size: 100 };
  const player = fighter(500, 'rebel'), foe = fighter(550, 'imperial'), hits = [], volleys = [];
  player.kind='player';
  let imperials=[imperial], rebels=[], fighters=[player], station=null;
  const warnings=[];
  const defense = createCapitalDefense({ scene, getImperials:()=>imperials, getRebels:()=>rebels, getFighters:()=>fighters,
    getStation:()=>station, onWarning:(visible,source)=>warnings.push({visible,source}),
    getMuzzle:(source,_target,out,slot)=>out.copy(source.position).add(new THREE.Vector3(0, slot*2, 0)),
    hitObstacle: obstacle, onFighterHit:craft=>{ hits.push(craft); fighters=fighters.filter(item=>item!==craft); }, onObstacleHit:item=>hits.push(item), onVolley:event=>volleys.push(event), random });
  return { defense, imperial, rebel, player, foe, hits, volleys, warnings, setImperials:v=>imperials=v, setRebels:v=>rebels=v, setFighters:v=>fighters=v, setStation:v=>station=v };
}

test('configured station fire works independently of nearby imperial cruiser defense', () => {
  const q = setup(); q.setImperials([]); q.setStation({position:new THREE.Vector3(-5000,0,0),radius:4000,kind:'station'});
  for (let i=0;i<600;i++) q.defense.update(.1,{enabled:true,stationWave:1,imperialEnabled:false,stationEnabled:true});
  assert.ok(q.volleys.some(v => v.source === 'station'));
  const count = q.volleys.length;
  for (let i=0;i<300;i++) q.defense.update(.1,{enabled:true,stationWave:5,imperialEnabled:true,stationEnabled:false});
  assert.equal(q.volleys.length, count);
});

test('Death Star attacks start in wave three and later waves increase frequency', () => {
  const simulate = wave => {
    const q=setup();q.setImperials([]);q.setStation({position:new THREE.Vector3(-5000,0,0),radius:4000,kind:'station'});
    for(let i=0;i<600;i++)q.defense.update(.1,{enabled:true,stationWave:wave});
    return q;
  };
  for(const wave of [0,1,2]) assert.equal(simulate(wave).volleys.length,0);
  const third=simulate(3), fourth=simulate(4);
  assert.ok(third.volleys.length>=2,'the station fires pairs in wave 3');
  assert.ok(fourth.volleys.length>third.volleys.length,'wave 4 fires more frequently');
  assert.ok(third.volleys.every(v=>v.source==='station' && v.faction==='imperial' && v.shots===2));
  assert.ok(third.warnings.some(w=>w.visible&&w.source==='station'));
});

test('Death Star fire can target a wingman, is lethal and obeys presentation, debug and cover', () => {
  const q=setup({random:()=>0});q.setImperials([]);
  const station={position:new THREE.Vector3(-5000,0,0),radius:4000,kind:'station'};
  const wingman=fighter(500,'rebel');wingman.kind='ally';q.setStation(station);q.setFighters([wingman]);
  for(let i=0;i<400;i++)q.defense.update(.1,{enabled:true,stationWave:2});
  assert.equal(q.volleys.length,0);
  for(let i=0;i<400;i++)q.defense.update(.1,{enabled:true,stationWave:3,paused:true});
  assert.equal(q.volleys.length,0);
  for(let i=0;i<400;i++)q.defense.update(.1,{enabled:true,stationWave:3,imperialEnabled:false});
  assert.equal(q.volleys.length,0);
  for(let i=0;i<300&&!q.hits.includes(wingman);i++)q.defense.update(.1,{enabled:true,stationWave:3});
  assert.ok(q.hits.includes(wingman));
  assert.equal(q.hits.filter(x=>x===wingman).length,1);
  const blocked=setup({random:()=>0, obstacle:()=>({id:'cover'})});blocked.setImperials([]);blocked.setStation(station);
  for(let i=0;i<300&&!blocked.hits.length;i++)blocked.defense.update(.1,{enabled:true,stationWave:3});
  assert.equal(blocked.hits[0].id,'cover');assert.ok(!blocked.hits.includes(blocked.player));
});

test('Death Star aims at both player and wingmen from its surface and clears shots when disabled', () => {
  const q=setup(), station={position:new THREE.Vector3(-5000,0,0),radius:4000,kind:'station'};
  const wingman=fighter(1200,'rebel');wingman.kind='ally';q.setStation(station);q.setImperials([]);q.setFighters([q.player,wingman]);
  for(let i=0;i<500;i++)q.defense.update(.1,{enabled:true,stationWave:3});
  const firstPairs=q.volleys.filter(v=>v.source==='station'&&v.salvo===0);
  assert.ok(firstPairs.length>=4);
  assert.ok(firstPairs[0].target.distanceTo(q.player.root.position)<200);
  assert.ok(firstPairs[3].target.distanceTo(wingman.root.position)<200);
  for(const volley of firstPairs)assert.ok(Math.abs(volley.position.distanceTo(station.position)-station.radius)<1e-6,'muzzle is on the station surface');
  for(let i=0;i<300&&!q.defense.shots.some(s=>s.active&&s.source==='station');i++)q.defense.update(.1,{enabled:true,stationWave:3});
  assert.ok(q.defense.shots.some(s=>s.active&&s.source==='station'));
  assert.equal(q.warnings.at(-1).source,'station');
  q.defense.update(.1,{enabled:true,stationWave:3,paused:true});
  assert.equal(q.warnings.at(-1).visible,false,'no warning during the presentation');
  q.defense.update(.1,{enabled:true,stationWave:3});
  q.defense.update(.1,{enabled:true,stationWave:2});
  assert.ok(q.defense.shots.every(s=>!s.active||s.source!=='station'));
  assert.equal(q.warnings.at(-1).visible,false);
});

test('friendly capital fire never triggers the hostile-fire warning', () => {
  const q=setup();q.defense.fireAt(q.rebel,q.player.root.position,'rebel');
  q.defense.update(.05,{enabled:true});
  assert.ok(!q.warnings.some(w=>w.visible));
});

test('nearby hostile cruisers fire two consecutive pairs and distant ones do not', () => {
  const q=setup(); q.player.root.position.x=5000;
  for(let i=0;i<60;i++)q.defense.update(.1,{enabled:true});
  assert.equal(q.volleys.length,0);
  q.player.root.position.x=500;
  for(let i=0;i<70;i++)q.defense.update(.1,{enabled:true});
  assert.ok(q.volleys.length>=2); assert.equal(q.volleys[0].shots,2); assert.equal(q.volleys[1].shots,2);
  assert.equal(q.volleys[0].faction,'imperial'); assert.equal(q.volleys[0].salvo,0); assert.equal(q.volleys[1].salvo,1);
});

test('cruisers and the Death Star fire three separated two-salvo series', () => {
  for (const source of ['cruiser','station']) {
    const q=setup();
    if(source==='station') {q.setImperials([]);q.setStation({position:new THREE.Vector3(-5000,0,0),radius:4000,kind:'station'});}
    const times=[];
    for(let i=0;i<700&&times.length<6;i++) {
      const before=q.volleys.length;q.defense.update(.05,{enabled:true,stationWave:3});
      if(q.volleys.length>before) times.push(i*.05);
    }
    assert.equal(times.length,6,`${source} produces all three series`);
    assert.ok(q.volleys.slice(0,6).every(v=>v.source===source&&v.shots===2));
    for(const i of [0,2,4]) assert.ok(times[i+1]-times[i]>=.2&&times[i+1]-times[i]<=.5);
    for(const i of [1,3]) assert.ok(times[i+1]-times[i]>=.8&&times[i+1]-times[i]<=1.6);
  }
});

test('pending station salvos pause during presentations and are cancelled below wave three', () => {
  const q=setup();q.setImperials([]);q.setStation({position:new THREE.Vector3(-5000,0,0),radius:4000,kind:'station'});
  for(let i=0;i<400&&!q.volleys.length;i++)q.defense.update(.1,{enabled:true,stationWave:3});
  assert.equal(q.volleys.length,1);
  for(let i=0;i<100;i++)q.defense.update(.1,{enabled:true,stationWave:3,paused:true});
  assert.equal(q.volleys.length,1);
  q.defense.update(.1,{enabled:true,stationWave:2});
  for(let i=0;i<30;i++)q.defense.update(.1,{enabled:true,stationWave:2});
  assert.equal(q.volleys.length,1);
});

test('capital defenses wait after the last salvo before repeating a barrage', () => {
  for(const source of ['cruiser','station']){
    const q=setup();if(source==='station'){q.setImperials([]);q.setStation({position:new THREE.Vector3(-5000,0,0),radius:4000,kind:'station'});}
    const times=[];
    for(let i=0;i<1600&&times.length<7;i++){
      const before=q.volleys.length;q.defense.update(.05,{enabled:true,stationWave:3});
      if(q.volleys.length>before)times.push(i*.05);
    }
    assert.ok(times.length>=7, `${source} repeats the barrage`);
    assert.ok(times[6]-times[5]>=20.9, `${source} waits 21 seconds after the last salvo`);
  }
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

test('imperial defense unlocks at wave three while rebel defense works from wave one', () => {
  const q=setup();q.setRebels([q.rebel]);q.setFighters([q.player,q.foe]);
  for (const wave of [1,2]) {
    q.volleys.length=0;
    for(let i=0;i<300;i++)q.defense.update(.1,{enabled:true,imperialEnabled:levelTwoImperialFireUnlocked(2,wave),stationWave:wave});
    assert.ok(q.volleys.some(v=>v.faction==='rebel'));
    assert.ok(q.volleys.every(v=>v.faction==='rebel'));
  }
  q.volleys.length=0;
  for(let i=0;i<100;i++)q.defense.update(.1,{enabled:true,imperialEnabled:levelTwoImperialFireUnlocked(2,3),stationWave:3});
  assert.ok(q.volleys.some(v=>v.faction==='imperial' && v.source==='cruiser'));
});
