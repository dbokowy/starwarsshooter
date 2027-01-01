import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createPowerups, TURBO_DURATION, TURBO_SPEED, powerupsAvailable } from '../src/powerups.js';

const tick = (system, player, dt, level, wave, enabled = true, from = player.position) =>
  system.update({ delta: dt, level, wave, enabled, previousPosition: from });
function setup(opts = {}) {
  const scene = new THREE.Scene(), player = new THREE.Object3D(); scene.add(player);
  let repairs = 0;
  const system = createPowerups({ scene, player, random: () => .5, onShield: () => { repairs++; return true; }, ...opts });
  return { scene, player, system, get repairs() { return repairs; } };
}

test('first-level pickups appear near the original start across waves, not near the current player', () => {
  let seed = 41;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  const position = new THREE.Vector3(100, 25, 40), quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const { system, player } = setup({ random, getFirstLevelSpawn: () => ({ position, quaternion }) });
  player.position.set(4000, 500, -2000);
  tick(system, player, .1, 1, 2);
  assert.ok(system.items.every(item => !item.active));
  tick(system, player, .1, 1, 3);
  const pickups = system.items.filter(item => item.active);
  assert.deepEqual(pickups.map(item => item.kind).sort(), ['shield', 'turbo']);
  for (const item of pickups) {
    assert.ok(item.position.distanceTo(position) < 300);
    assert.ok(item.position.distanceTo(player.position) > 1000);
  }
  const before = pickups.map(item => item.position.clone());
  player.position.set(-5000, -600, 3000);
  tick(system, player, .1, 1, 4);
  for (const [index, item] of pickups.entries()) {
    assert.ok(item.active && item.position.distanceTo(position) < 300);
    assert.ok(item.position.distanceTo(before[index]) >= 40);
  }
});

test('first-level placement continues searching when nearby asteroid candidates are blocked', () => {
  let attempts = 0;
  const { system, player } = setup({ getFirstLevelSpawn: () => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }),
    isSafe: () => ++attempts > 20 });
  player.position.set(4000, 0, 0);
  tick(system, player, .1, 1, 3);
  assert.equal(system.items.filter(item => item.active).length, 2);
  assert.ok(attempts > 20);
});

test('level two supplies use the hangar positions, collect once and renew on a new wave', () => {
  let ammunition = 0;
  const positions = { shield: new THREE.Vector3(500, -100, 800), turbo: new THREE.Vector3(560, -100, 800), missiles: new THREE.Vector3(620, -100, 800) };
  let anchors = [{ id: 'wreck-hangar', pickupPositions: positions }];
  const { system, player, ...context } = setup({ getSupplyAnchors: () => anchors,
    torpedoes: { getCount: () => ammunition, setCount: n => { ammunition = n; } } });
  tick(system, player, .1, 2, 1);
  const supplies = system.items.filter(item => item.shipId === 'wreck-hangar');
  assert.equal(supplies.length, 3);
  for (const item of supplies) assert.ok(item.active && item.position.equals(positions[item.kind]));
  assert.ok(system.items.filter(item => !item.shipId).every(item => !item.active));
  const shield = supplies.find(item => item.kind === 'shield');
  player.position.copy(shield.position); tick(system, player, .1, 2, 1);
  assert.equal(shield.active, false);
  player.position.set(0, 0, 0); tick(system, player, .1, 2, 2);
  assert.equal(shield.active, true);
  const missiles = supplies.find(item => item.kind === 'missiles');
  player.position.copy(missiles.position); tick(system, player, .1, 2, 2);
  assert.equal(ammunition, 2);
  anchors = []; tick(system, player, .1, 2, 2);
  assert.ok(supplies.every(item => !item.group.visible));
});

test('hangar set refills shield and turbo and respects the two-torpedo cap', () => {
  for (const initial of [0, 1, 2]) {
    let ammo = initial, repairs = 0;
    const pickupPositions = { shield: new THREE.Vector3(500, 0, 0), missiles: new THREE.Vector3(570, 0, 0), turbo: new THREE.Vector3(640, 0, 0) };
    const { system, player } = setup({ getSupplyAnchors: () => [{ id: 'wreck-hangar', pickupPositions }],
      onShield: () => { repairs++; return true; }, torpedoes: { getCount: () => ammo, setCount: n => { ammo = n; } } });
    tick(system, player, .1, 2, 1);
    assert.ok(system.activateTurbo());
    for (const kind of ['shield', 'missiles', 'turbo']) {
      const item = system.items.find(x => x.shipId === 'wreck-hangar' && x.kind === kind);
      player.position.copy(item.position); tick(system, player, .1, 2, 1);
      assert.equal(item.active, kind === 'missiles' && initial === 2);
    }
    assert.equal(repairs, 1); assert.equal(ammo, 2); assert.equal(system.turbo.ready, true);
  }
});

test('level two supplies follow each rebel capital ship and renew only collected items on the next wave', () => {
  let ammunition = 0;
  const ships = [
    { id: 'frigate', position: new THREE.Vector3(1000, 100, -500), orientation: new THREE.Quaternion(), pickupHeight: 100 },
    { id: 'venator', position: new THREE.Vector3(-1000, -200, -900), orientation: new THREE.Quaternion(), pickupHeight: 180 }
  ];
  const {system,player}=setup({getRebelShips:()=>ships,torpedoes:{getCount:()=>ammunition,setCount:n=>{ammunition=n;}}});
  tick(system,player,.1,2,1);
  const supplies=system.items.filter(item=>item.shipId);
  assert.equal(supplies.length,6);
  for (const ship of ships) {
    const set=supplies.filter(item=>item.shipId===ship.id);
    assert.deepEqual(set.map(item=>item.kind).sort(),['missiles','shield','turbo']);
    assert.ok(set.every(item=>item.active && item.position.y>ship.position.y));
  }
  const shield=supplies.find(item=>item.shipId==='frigate'&&item.kind==='shield');
  const missile=supplies.find(item=>item.shipId==='frigate'&&item.kind==='missiles');
  const initial=shield.position.clone();ships[0].position.add(new THREE.Vector3(100,30,-40));
  tick(system,player,.1,2,1);
  assert.ok(shield.position.clone().sub(initial).distanceTo(new THREE.Vector3(100,30,-40))<1e-6,'pickups follow the moving hull');
  const missilePosition=missile.position.clone();
  player.position.copy(shield.position);tick(system,player,.1,2,1);
  assert.equal(shield.active,false);assert.equal(missile.active,true);
  player.position.set(0,0,0);
  for(let i=0;i<500;i++) tick(system,player,.1,2,1);
  assert.equal(shield.active,false,'collected supplies stay consumed for the wave');
  tick(system,player,.1,2,2);
  assert.ok(shield.active && missile.active);
  assert.ok(missile.position.equals(missilePosition),'uncollected items keep their position on a new wave');
  assert.ok(system.items.filter(item=>!item.shipId).every(item=>!item.active),'no duplicates near the player');
});

test('anchored torpedo pickups refill up to the limit and do not reload model files per ship', async () => {
  for (const initial of [0,1,2]) {
    let ammunition=initial, loads=0;
    const ships=[{id:'one',position:new THREE.Vector3(1000,0,0),orientation:new THREE.Quaternion(),pickupHeight:100},
      {id:'two',position:new THREE.Vector3(-1000,0,0),orientation:new THREE.Quaternion(),pickupHeight:100}];
    const {system,player}=setup({getRebelShips:()=>ships,torpedoes:{getCount:()=>ammunition,setCount:n=>{ammunition=n;}}});
    tick(system,player,.1,2,1);
    await system.loadModels({loadAsync:async()=>{loads++;return {scene:new THREE.Group()};}},'/assets');
    assert.equal(loads,3);
    const item=system.items.find(x=>x.shipId==='one'&&x.kind==='missiles');
    assert.ok(item.group.getObjectByName('pickup-model-missiles'));
    player.position.copy(item.position);tick(system,player,.01,2,1);
    assert.equal(ammunition,2);assert.equal(item.active,initial===2);
  }
});

test('a map starts with one turbo charge and each new wave restores it once, including while turbo is active', () => {
  const {system,player}=setup();
  assert.equal(system.turbo.ready,true,'a charge is available from the start');
  assert.equal(system.activateTurbo(),true);
  tick(system,player,.1,1,1);
  assert.equal(system.turbo.ready,true,'the first wave replenishes a spent opening charge');
  assert.equal(system.activateTurbo(),false,'an active boost cannot be restarted or stacked');
  tick(system,player,TURBO_DURATION,1,1);
  assert.equal(system.activateTurbo(),true,'the stored charge is usable after the first boost');
  tick(system,player,TURBO_DURATION,1,1);
  assert.equal(system.turbo.ready,false,'remaining on one wave does not repeatedly restore charges');
  tick(system,player,.1,1,2,false);
  assert.equal(system.turbo.ready,false,'a paused wave does not restore early');
  tick(system,player,.1,1,2);
  assert.equal(system.turbo.ready,true,'a new wave restores one charge even before pickups are available');
  system.reset();assert.equal(system.turbo.ready,true,'restarting a map restores the opening charge');
});

test('every available pickup stays fixed while making complete continuous rotations', () => {
  const {system,player}=setup({torpedoes:{getCount:()=>1,setCount:()=>{}}});
  tick(system,player,.1,2,1);
  const positions=system.items.map(item=>item.position.clone()), turns=system.items.map(item=>item.group.rotation.y);
  assert.ok(system.items.every(item=>item.active));
  for(let i=0;i<50;i++)tick(system,player,.1,2,1);
  system.items.forEach((item,i)=>{
    assert.ok(item.position.equals(positions[i]),`${item.kind} does not drift`);
    assert.ok(item.group.rotation.y-turns[i]>2*Math.PI,`${item.kind} rotates through a full turn`);
    assert.equal(item.group.rotation.z,0,'no rocking');
  });
});

test('pickups are restricted to level one wave three and level two wave one onward', () => {
  for (const [level,wave,expected] of [[1,1,false],[1,2,false],[1,3,true],[2,0,false],[2,1,true]]) assert.equal(powerupsAvailable(level,wave),expected);
  const {system,player}=setup();
  for(let i=0;i<200;i++) tick(system,player,.1,1,2);
  assert.ok(system.items.every(item=>!item.active));
  for(let i=0;i<50;i++) tick(system,player,.1,1,3);
  assert.equal(system.items.filter(item=>item.active).length,2);
});

test('pickups stay spaced and bounded, avoid unsafe locations and collect on a swept flight path', () => {
  const game=setup(), {system,player}=game;
  for(let i=0;i<150;i++) tick(system,player,.1,2,1);
  assert.equal(system.items.filter(item=>item.active).length,2);
  const shield=system.items.find(item=>item.kind==='shield'), turbo=system.items.find(item=>item.kind==='turbo');
  assert.ok(shield.position.distanceTo(turbo.position)>60);
  assert.ok(shield.group.visible&&turbo.group.visible);
  const from=shield.position.clone().add(new THREE.Vector3(-40,0,0));player.position.copy(shield.position).add(new THREE.Vector3(40,0,0));
  tick(system,player,.01,2,1,true,from);assert.equal(game.repairs,1);assert.equal(shield.active,false);
  const blocked=setup({isSafe:()=>false});for(let i=0;i<200;i++)tick(blocked.system,blocked.player,.1,2,1);
  assert.ok(blocked.system.items.every(item=>!item.active));
});

test('a single turbo charge lasts seven seconds at the upgraded speed and pauses cleanly', () => {
  const {system,player}=setup();
  for(let i=0;i<150;i++)tick(system,player,.1,2,1);
  assert.equal(system.turbo.ready,true);assert.equal(system.activateTurbo(),true);assert.equal(system.turbo.ready,false);
  assert.equal(TURBO_DURATION,7);assert.equal(system.turbo.remaining,7);assert.equal(TURBO_SPEED,675);
  tick(system,player,1,2,1,false);assert.equal(system.turbo.remaining,TURBO_DURATION,'paused during cinematics/settings');
  for(let i=0;i<50;i++)tick(system,player,.1,2,1);
  assert.ok(Math.abs(system.turbo.remaining - 2) < 1e-8, 'two seconds remain after the previous five-second duration');
  for(let i=0;i<19;i++)tick(system,player,.1,2,1);
  assert.ok(system.turbo.remaining > 0, 'turbo remains active just before seven seconds');
  for(let i=0;i<2;i++)tick(system,player,.1,2,1);assert.equal(system.turbo.remaining,0);
  assert.equal(system.activateTurbo(),false);system.reset();assert.equal(system.turbo.ready,true);
});

test('a slow frame still consumes the actual turbo duration', () => {
  const {system,player}=setup();for(let i=0;i<150;i++)tick(system,player,.1,2,1);
  const item=system.items.find(item=>item.kind==='turbo');player.position.copy(item.position);tick(system,player,.01,2,1);
  assert.equal(system.activateTurbo(),true);tick(system,player,7.2,2,1);assert.equal(system.turbo.remaining,0);
});

test('full-health ships cannot waste a shield pickup, and resetting clears the field', () => {
  let health=100; const game=setup({onShield:()=>{if(health===100)return false;health=100;return true;}});
  const {system,player}=game;for(let i=0;i<50;i++)tick(system,player,.1,2,1);
  const shield=system.items.find(item=>item.kind==='shield');player.position.copy(shield.position);
  tick(system,player,.1,2,1);assert.equal(shield.active,true);
  health=40;tick(system,player,.1,2,1);assert.equal(health,100);assert.equal(shield.active,false);
  system.reset();assert.equal(system.turbo.ready,true);assert.equal(system.turbo.remaining,0);assert.ok(system.items.every(item=>!item.active));
});

test('collected pickups do not rapidly respawn or stack extra turbo charges', () => {
  const {system,player}=setup();
  for(let i=0;i<150;i++)tick(system,player,.1,2,1);
  const shield=system.items.find(item=>item.kind==='shield'), turbo=system.items.find(item=>item.kind==='turbo');
  assert.equal(system.activateTurbo(),true);
  player.position.copy(shield.position);tick(system,player,.01,2,1);
  player.position.copy(turbo.position);tick(system,player,.01,2,1);
  assert.equal(system.turbo.ready,true,'a pickup can reserve one charge during an active boost');
  assert.equal(turbo.active,false);
  for(let i=0;i<340;i++)tick(system,player,.1,2,1);
  assert.equal(shield.active,false,'shield stays unavailable for at least 35 seconds');
  assert.equal(turbo.active,false,'a collected pickup does not immediately return');
  for(let i=0;i<120;i++)tick(system,player,.1,2,1);
  assert.equal(shield.active,true);assert.equal(turbo.active,true,'a new pickup can be visible even when the charge is full');
  player.position.copy(turbo.position);tick(system,player,.01,2,1);
  assert.equal(turbo.active,true,'a full charge does not waste the pickup or stack another charge');
});

test('missile pickup stays unavailable without a torpedo system and on level one', () => {
  const missing = setup();
  for (let i=0; i<500; i++) tick(missing.system, missing.player, .1, 2, 1);
  const item = missing.system.items.find(item => item.kind === 'missiles');
  assert.ok(item, 'the future pickup is prepared');
  assert.equal(item.active, false, 'a pickup cannot spawn without a torpedo system');
  const attached = setup({torpedoes:{getCount:()=>0,setCount:()=>{}}});
  for (let i=0; i<500; i++) tick(attached.system, attached.player, .1, 1, 3);
  assert.equal(attached.system.items.find(item=>item.kind==='missiles').active, false);
});

test('missile pickup refills zero or one torpedo to two, and is not wasted at two', () => {
  for (const initial of [0,1,2]) {
    let count=initial, updates=0, notices=0;
    const {system,player}=setup({torpedoes:{getCount:()=>count,setCount:n=>{count=n;updates++;}},onMissilesReady:()=>notices++});
    for(let i=0;i<230;i++) tick(system,player,.1,2,1);
    const item=system.items.find(item=>item.kind==='missiles');
    assert.ok(item.active);
    player.position.copy(item.position); tick(system,player,.01,2,1);
    assert.equal(count,2); assert.equal(updates,initial<2?1:0);
    assert.equal(notices,initial<2?1:0); assert.equal(item.active,initial===2);
  }
});

test('a torpedo provider can be connected later and disconnected without leaving a pickup', () => {
  const {system,player}=setup();
  for(let i=0;i<300;i++)tick(system,player,.1,2,1);
  const item=system.items.find(item=>item.kind==='missiles');
  assert.equal(item.active,false);
  system.setTorpedoProvider({getCount:()=>1,setCount:()=>{}});
  for(let i=0;i<230;i++)tick(system,player,.1,2,1);
  assert.equal(item.active,true);
  system.setTorpedoProvider(null);tick(system,player,.1,2,1);
  assert.equal(item.active,false);assert.equal(item.group.visible,false);
});

test('the three models load once, stay anchored despite embedded hover animations and fall back after failure', async () => {
  const {system,player}=setup();
  const loads=[];
  const loader={loadAsync:async url=>{
    loads.push(url);
    if(url.endsWith('/shield.glb')) throw new Error('test load failure');
    const scene=new THREE.Group(), mesh=new THREE.Mesh(new THREE.BoxGeometry(2,2,1),new THREE.MeshBasicMaterial());
    mesh.name='Beacon';scene.add(mesh);
    return {scene,animations:[new THREE.AnimationClip('Hover',1,[new THREE.VectorKeyframeTrack('Beacon.position',[0,1],[0,0,0,0,1,0])])]};
  }};
  const warnings=[], originalWarn=console.warn;
  let result;
  try {
    console.warn=(...args)=>warnings.push(args);
    result=await system.loadModels(loader,'/assets');
    await system.loadModels(loader,'/assets');
  } finally { console.warn=originalWarn; }
  assert.equal(warnings.length,1, 'a failed model is reported');
  assert.equal(loads.length,3,'each asset is requested only once');
  assert.equal(result.filter(x=>x.loaded).length,2);
  const turbo=system.items.find(item=>item.kind==='turbo'), shield=system.items.find(item=>item.kind==='shield');
  const model=turbo.group.getObjectByName('pickup-model-turbo');
  assert.ok(model);assert.ok(!shield.group.getObjectByName('pickup-model-shield'));
  assert.ok(shield.group.children.some(child=>child.visible),'failed model retains a usable fallback');
  const mesh=model.getObjectByName('Beacon'), y=mesh.position.y;
  turbo.active=true;turbo.position.set(0,0,-200);
  for(let i=0;i<5;i++)tick(system,player,.1,2,1);
  assert.equal(mesh.position.y,y,'the supplied hover animation does not move the beacon');
});

test('new available waves replenish shield and turbo at fresh positions without stacking a stored charge', () => {
  let seed=9;
  const random=()=>{ seed=(seed*1664525+1013904223)>>>0;return seed/0x100000000; };
  const {system,player}=setup({random,torpedoes:{getCount:()=>1,setCount:()=>{}}});
  tick(system,player,.1,1,2);
  assert.ok(system.items.every(item=>!item.active));
  tick(system,player,.1,1,3);
  const shield=system.items.find(item=>item.kind==='shield'), turbo=system.items.find(item=>item.kind==='turbo'), missiles=system.items.find(item=>item.kind==='missiles');
  assert.ok(shield.active && turbo.active, 'both rewards appear when the first eligible wave begins');
  const shieldBefore=shield.position.clone(), turboBefore=turbo.position.clone();
  const missileTimer=missiles.timer;
  tick(system,player,.1,1,4,false);
  assert.ok(shield.position.equals(shieldBefore), 'a paused presentation does not advance the wave');
  tick(system,player,.1,1,4);
  assert.ok(shield.active && turbo.active);
  assert.ok(shield.position.distanceTo(shieldBefore)>=40, 'shield moves away from its old location');
  assert.ok(turbo.position.distanceTo(turboBefore)>=40, 'turbo moves away from its old location');
  assert.ok(shield.position.distanceTo(turbo.position)>=70);
  assert.equal(missiles.timer,missileTimer, 'level-one missile pickup is unaffected');
  player.position.copy(turbo.position);tick(system,player,.01,1,4);
  assert.equal(system.turbo.ready,true);
  tick(system,player,.1,1,5);
  assert.equal(system.turbo.ready,true, 'stored turbo survives the wave change');
  assert.equal(turbo.active,true, 'the pickup still returns while the stored charge remains full');
});

test('level two wave refresh retries safely if there is no suitable location', () => {
  let safe=true;
  const {system,player}=setup({isSafe:()=>safe});
  tick(system,player,.1,2,1);
  assert.ok(system.items.find(x=>x.kind==='shield').active);
  safe=false;tick(system,player,.1,2,2);
  assert.ok(system.items.filter(x=>x.kind!=='missiles').every(x=>!x.active));
  safe=true;player.position.x+=150;
  for(let i=0;i<60;i++) tick(system,player,.1,2,2);
  assert.ok(system.items.filter(x=>x.kind!=='missiles').every(x=>x.active));
});

test('a collected shield and the level-two missile pickup return at fresh locations for the next wave', () => {
  let seed=42, count=0;
  const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/0x100000000;};
  const {system,player}=setup({random,torpedoes:{getCount:()=>count,setCount:n=>{count=n;}}});
  for(let i=0;i<230;i++)tick(system,player,.1,2,1);
  const shield=system.items.find(x=>x.kind==='shield'), missiles=system.items.find(x=>x.kind==='missiles');
  assert.ok(shield.active && missiles.active);
  const previous=shield.position.clone(), missilePosition=missiles.position.clone();
  player.position.copy(shield.position); tick(system,player,.01,2,1);
  assert.equal(shield.active,false);
  tick(system,player,.1,2,2);
  assert.ok(shield.active && shield.position.distanceTo(previous)>=40);
  assert.ok(missiles.active && missiles.position.distanceTo(missilePosition)>=40);
  assert.ok(missiles.age<=.1,'the missile pickup has been renewed');
});
