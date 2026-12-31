import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import * as battle from '../src/background-battle.js';

const ship = (x, y, z) => ({ position: new THREE.Vector3(x, y, z), size: 1000 });
const createCapitalFire = options => battle.createCapitalFire({ random: () => .9, ...options });

test('capital engagements sometimes fire just one pair that can miss without an impact', () => {
  const effect = createCapitalFire({ getImperials: () => [ship(-3000, 0, -4000)], getRebels: () => [ship(3000, 0, -4000)], random: () => .1 });
  const seen = new Map();
  for (let frame = 0; frame < 25; frame++) {
    effect.update(frame * .05, .05, { stationFireEnabled: false });
    for (const shot of effect.shots) if (shot.active && shot.volleyId === 1) {
      seen.set(`${shot.salvo}:${shot.pairIndex}`, shot.missed);
      const closest = new THREE.Line3(shot.start, shot.end).closestPointToPoint(new THREE.Vector3(3000, 0, -4000), true, new THREE.Vector3());
      assert.ok(closest.distanceTo(new THREE.Vector3(3000, 0, -4000)) > 1000, 'a missed trajectory clears the target');
    }
  }
  assert.deepEqual([...seen.keys()].sort(), ['0:0', '0:1'], 'one salvo contains two projectiles');
  assert.ok([...seen.values()].every(Boolean), 'misses are explicitly marked');
  assert.ok(effect.impacts.every(impact => !impact.active), 'missed bolts do not create false impacts');
});

test('capital engagements can also fire two successive pairs that hit', () => {
  const effect = createCapitalFire({ getImperials: () => [ship(-3000, 0, -4000)], getRebels: () => [ship(3000, 0, -4000)], random: () => .9 });
  const seen = new Map(); let impacts = 0;
  for (let frame = 0; frame < 30; frame++) {
    effect.update(frame * .05, .05, { stationFireEnabled: false });
    for (const shot of effect.shots) if (shot.active && shot.volleyId === 1) seen.set(`${shot.salvo}:${shot.pairIndex}`, shot.missed);
    impacts += effect.impacts.filter(impact => impact.active).length;
  }
  assert.deepEqual([...seen.keys()].sort(), ['0:0', '0:1', '1:0', '1:1']);
  assert.ok([...seen.values()].every(missed => missed === false));
  assert.ok(impacts > 0, 'successful shots still create impacts');
});

test('a seeded battle mixes one- and two-salvo sequences with hits and misses', () => {
  let seed = 193;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const effect = createCapitalFire({ getImperials: () => [ship(-3000, 0, -4000)], getRebels: () => [ship(3000, 0, -4000)], random });
  const volleys = new Map(), outcomes = new Set();
  for (let frame = 0; frame < 1000; frame++) {
    effect.update(frame * .05, .05, { stationFireEnabled: false });
    for (const shot of effect.shots) if (shot.active && shot.sourceType === 'ship' && shot.targetType !== 'station') {
      if (!volleys.has(shot.volleyId)) volleys.set(shot.volleyId, new Set());
      volleys.get(shot.volleyId).add(`${shot.salvo}:${shot.pairIndex}`); outcomes.add(shot.missed);
    }
  }
  const sizes = new Set([...volleys.values()].map(shots => shots.size));
  assert.ok(sizes.has(2) && sizes.has(4), 'one and two pairs both occur');
  assert.deepEqual(outcomes, new Set([true, false]), 'both hits and misses occur');
  assert.ok([...sizes].every(size => size === 2 || size === 4), 'salvos contain complete pairs');
});

test('station fire can be gated without interrupting either fleet or rebel fire at the station', () => {
  const effect = createCapitalFire({ getImperials: () => [ship(-3000, 0, -4000)], getRebels: () => [ship(3000, 0, -4000)] });
  const seen = new Set();
  for (let i = 0; i < 250; i++) {
    effect.update(i * .05, .05, { stationFireEnabled: false });
    for (const shot of effect.shots) if (shot.active) {
      assert.notEqual(shot.sourceType, 'station', 'the station does not fire before it is unlocked');
      seen.add(`${shot.side}:${shot.targetType}`);
    }
  }
  assert.ok(seen.has('imperial:rebel') && seen.has('rebel:imperial') && seen.has('rebel:station'), 'the rest of the battle continues');
  let fired = false;
  for (let i = 0; i < 100 && !fired; i++) {
    effect.update(13 + i * .05, .05, { stationFireEnabled: true });
    fired = effect.shots.some(s => s.active && s.sourceType === 'station');
  }
  assert.ok(fired, 'the station fires after the third wave starts');
  effect.update(20, .05, { stationFireEnabled: false });
  assert.ok(effect.shots.every(s => !s.active || s.sourceType !== 'station'), 'returning to an earlier wave removes in-flight station shots');
});

test('preparing hull points avoids triangle scans while the battle runs', async () => {
  const hull = x => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(600, 240, 400), new THREE.MeshBasicMaterial()); mesh.position.set(x, 0, -4000); mesh.updateMatrixWorld(true); return { position: mesh.position, size: 1000, surfaceMeshes: [mesh] }; };
  const imperial = hull(-1500), rebel = hull(1500);
  const effect = createCapitalFire({ getImperials: () => [imperial], getRebels: () => [rebel] });
  const original = THREE.Raycaster.prototype.intersectObjects;
  let scans = 0;
  THREE.Raycaster.prototype.intersectObjects = function (...args) { scans++; return original.apply(this, args); };
  try {
    assert.equal(await effect.prepareSurfaces({ yieldNow: async () => {} }), true);
    const preparedScans = scans;
    assert.ok(preparedScans > 0);
    const muzzles = Array.from({length: 4}, (_, i) => {const point=new THREE.Vector3();assert.ok(effect.getCombatMuzzle(imperial,rebel.position,point,i));return point;});
    assert.ok(new Set(muzzles.map(point=>point.toArray().map(n=>n.toFixed(1)).join(','))).size >= 3);
    for (let frame = 0; frame < 500; frame++) effect.update(frame * .05, .05);
    assert.equal(scans, preparedScans, 'no hull triangle scans during gameplay');
  } finally { THREE.Raycaster.prototype.intersectObjects = original; }
});

test('capital ships fire two successive pairs from distinct hull positions', () => {
  const effect=createCapitalFire({getImperials:()=>[ship(-3000,0,-4000)],getRebels:()=>[ship(3000,0,-4000)]});
  const found=new Map();
  for(let i=0;i<30;i++) {
    effect.update(i*.05,.05);
    for (const shot of effect.shots) if (shot.active && shot.sourceType==='ship' && shot.volleyId===1) {
      found.set(`${shot.salvo}:${shot.pairIndex}`,shot.start.clone());
    }
  }
  assert.equal(found.size,4,'two bolts in each of two salvos');
  assert.ok(found.get('0:0').distanceTo(found.get('1:0'))>1,'the second salvo has a different origin');
});

test('paired salvos choose nearby, distinct points on the actual hull', () => {
  const hull=x=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh]};};
  const source=hull(-1500),target=hull(1500),effect=createCapitalFire({getImperials:()=>[source],getRebels:()=>[target]});
  const starts=new Map();
  for(let i=0;i<30;i++) {effect.update(i*.05,.05);for(const shot of effect.shots)if(shot.active&&shot.sourceType==='ship'&&shot.volleyId===1)starts.set(`${shot.salvo}:${shot.pairIndex}`,shot.start.clone());}
  assert.equal(starts.size,4);
  const a=starts.get('0:0'),b=starts.get('0:1'),c=starts.get('1:0'),d=starts.get('1:1');
  const same=(x,y)=>x.distanceTo(y)<1;
  assert.ok(!same(a,b)&&!same(c,d),'each pair has separate muzzles');
  assert.ok(!same(c,a)&&!same(c,b)&&!same(d,a)&&!same(d,b),'the second pair uses different points');
  for(const point of [a,b,c,d]) {assert.ok(point.distanceTo(a)<=source.size*.2);assert.ok(new THREE.Box3().setFromObject(source.surfaceMeshes[0]).distanceToPoint(point)<.01);}
});

test('station heavy fire originates at and hits the relocated station', () => {
  const center = new THREE.Vector3(0, 6160, -8500), imperials=[ship(-3000,0,-4000)], rebels=[ship(3000,0,-4000)];
  const effect=createCapitalFire({getImperials:()=>imperials,getRebels:()=>rebels,getStation:()=>center});
  let launched=0, hit=0;
  for(let frame=0;frame<1000;frame++) {
    effect.update(frame*.05,.05);
    for (const shot of effect.shots) if (shot.active && shot.sourceType==='station') {
      assert.ok(Math.abs(shot.start.distanceTo(center)-4010)<.01); launched++;
    }
    for (const impact of effect.impacts) if (impact.active && impact.targetType==='station') {
      assert.ok(Math.abs(impact.position.distanceTo(center)-4010)<.01); hit++;
    }
  }
  assert.ok(launched>0 && hit>0);
});

test('every seventh successful hit on the Death Star creates a decorative surface explosion', () => {
  const center = new THREE.Vector3(0, 6160, -8500), blasts = [];
  const effect = createCapitalFire({ getImperials: () => [ship(-3000, 0, -4000)], getRebels: () => [ship(3000, 0, -4000)],
    getStation: () => center, random: () => .6,
    onStationExplosion: (point, target) => blasts.push({ point: point.clone(), target }) });
  const previous = new Map(); let hits = 0;
  for (let frame = 0; frame < 3000; frame++) {
    effect.update(frame * .05, .05);
    for (const impact of effect.impacts) {
      const last = previous.get(impact);
      if (impact.active && impact.targetType === 'station' && (!last?.active || impact.elapsed < last.elapsed)) hits++;
      previous.set(impact, { active: impact.active, elapsed: impact.elapsed });
    }
  }
  assert.ok(hits >= 21, `observed ${hits} station hits`);
  assert.equal(blasts.length, Math.floor(hits / 7));
  assert.ok(blasts.every(({ point, target }) => Math.abs(point.distanceTo(center) - 4010) < .01 && target.size > 0));
});

test('heavy impacts flash briefly then fade into bounded smoke and directional fragments', () => {
  const effect=createCapitalFire({getImperials:()=>[],getRebels:()=>[]});
  const impact=effect.impacts[0];impact.active=true;impact.elapsed=0;impact.position.set(0,0,0);impact.target=null;impact.targetType='rebel';impact.seed=5;
  const flash=effect.group.getObjectByName('capital-impact-flashes');
  const sparks=effect.group.getObjectByName('capital-impact-sparks');
  const smoke=effect.group.getObjectByName('capital-impact-smoke');
  assert.ok(smoke && smoke.isInstancedMesh,'smoke uses one bounded instanced layer');
  effect.update(0,.05);
  const first=new THREE.Color(),later=new THREE.Color();flash.getColorAt(0,first);
  assert.ok(smoke.count===1 && sparks.count>0 && sparks.count<=48);
  const a=new THREE.Matrix4(),b=new THREE.Matrix4(),p=new THREE.Vector3(),q1=new THREE.Quaternion(),q2=new THREE.Quaternion(),scale=new THREE.Vector3();
  sparks.getMatrixAt(0,a);sparks.getMatrixAt(1,b);a.decompose(p,q1,scale);b.decompose(p,q2,scale);
  assert.ok(Math.abs(q1.dot(q2))<.98,'fragments point in different directions');
  effect.update(.1,.1);effect.update(.2,.1);flash.getColorAt(0,later);
  assert.ok(first.r>later.r*1.6,`brief flash fades promptly: ${first.r} to ${later.r}`);
  assert.ok(first.b>=first.r*.85,'flash is near neutral rather than saturated');
  effect.reset();assert.equal(smoke.count,0,'smoke clears with the other effects');
});

test('the Death Star fires green decorative shots from its surface at several rebel hulls', () => {
  const hull=(x,z)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,z);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh],health:42};};
  const imperial=ship(-3000,0,-4000), rebels=[hull(1800,-3500),hull(2800,-2500)];
  const effect=createCapitalFire({getImperials:()=>[imperial],getRebels:()=>rebels});
  const center=new THREE.Vector3(0,-1800,-8500), seen=new Map(), targets=new Set();
  let observedHits=0;
  for(let frame=0;frame<1000;frame++) {
    effect.update(frame*.02,.02);
    for(const shot of effect.shots) {
      const last=seen.get(shot);
      if(shot.active && shot.sourceType==='station' && (!last?.active||shot.elapsed<last.elapsed)) {
        assert.equal(shot.side,'imperial');
        assert.equal(shot.targetType,'rebel');
        assert.ok(rebels.includes(shot.target)); targets.add(shot.target);
        assert.ok(Math.abs(shot.start.distanceTo(center)-4010)<.01, 'shot begins on the station surface');
        assert.ok(new THREE.Box3().setFromObject(shot.target.surfaceMeshes[0]).distanceToPoint(shot.end)<.01, 'shot reaches the actual hull');
        assert.ok(Math.abs(shot.start.distanceTo(shot.end)/shot.duration-12600)<.01);
      }
      seen.set(shot,{active:shot.active,elapsed:shot.elapsed});
    }
    for(const impact of effect.impacts) if(impact.active&&rebels.includes(impact.target)) observedHits++;
  }
  assert.equal(targets.size,2,'the station can fire at different rebel ships');
  assert.ok(observedHits>0,'hits remain visible');
  assert.ok(rebels.every(s=>s.health===42),'scenery fire does not damage ships');
  assert.equal(effect.shots.length,32,'station fire shares the bounded pool');
});

test('all heavy laser instances use faction colors', () => {
  const effect=createCapitalFire({getImperials:()=>[ship(-3000,0,-4000)],getRebels:()=>[ship(3000,0,-4000)]});
  const glow=effect.group.getObjectByName('capital-bolt-glow'), color=new THREE.Color(), sources=new Set();
  for(let frame=0;frame<500;frame++) {
    effect.update(frame*.02,.02); let index=0;
    for(const shot of effect.shots) if(shot.active) {
      glow.getColorAt(index++,color);
      if(shot.side==='rebel') assert.ok(color.r>color.g && color.r>color.b,'rebel bolts are red');
      else { assert.equal(shot.side,'imperial'); assert.ok(color.g>color.r && color.g>color.b,'imperial bolts are green'); }
      sources.add(shot.sourceType==='station'?'station':shot.side);
    }
  }
  assert.deepEqual([...sources].sort(),['imperial','rebel','station']);
});

test('capital-ship impact flashes remain bright and pale rather than orange', () => {
  const effect = createCapitalFire({ getImperials: () => [ship(-1500, 0, -4000)], getRebels: () => [ship(1500, 0, -4000)] });
  const flashes = effect.group.getObjectByName('capital-impact-flashes');
  for (let frame=0; frame<300 && !flashes.count; frame++) effect.update(frame*.05,.05);
  assert.ok(flashes.count > 0);
  const color = new THREE.Color(); flashes.getColorAt(0, color);
  assert.ok(color.b >= color.r * .6 && color.g >= color.r * .85, 'impact flash has a bright pale center');
});

test('capital ships exchange fire frequently in both directions', () => {
  const effect = createCapitalFire({ getImperials: () => [ship(-3000, 0, -4000)], getRebels: () => [ship(3000, 0, -4000)] });
  const fired = { imperial: 0, rebel: 0, station: 0 };
  const previous = new Map();
  for (let frame = 0; frame < 300; frame++) {
    effect.update(frame * .02, .02);
    for (const shot of effect.shots) {
      const last = previous.get(shot);
      if (shot.active && (!last?.active || shot.elapsed < last.elapsed)) fired[shot.targetType]++;
      previous.set(shot, { active: shot.active, elapsed: shot.elapsed });
    }
  }
  assert.ok(fired.imperial >= 3 && fired.rebel >= 3 && fired.station >= 3, JSON.stringify(fired));
  assert.ok(effect.shots.length <= 32, 'projectiles remain pooled');
});

test('capital ships space paired salvos while keeping the projectile pool bounded', () => {
  const imperial=ship(-3000,0,-4000), rebel=ship(3000,0,-4000);
  const effect=createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel]});
  const previous=new Map(), fired={imperial:0,rebel:0,station:0};
  for(let frame=0;frame<300;frame++) {
    effect.update(frame*.02,.02);
    for(const shot of effect.shots) {
      const last=previous.get(shot);
      if(shot.active&&shot.sourceType==='ship'&&(!last?.active||shot.elapsed<last.elapsed)) fired[shot.targetType]++;
      previous.set(shot,{active:shot.active,elapsed:shot.elapsed});
    }
  }
  assert.ok(fired.imperial+fired.rebel >= 24 && fired.imperial+fired.rebel <= 32, `ship-to-ship shots: ${JSON.stringify(fired)}`);
  assert.ok(fired.imperial>=6 && fired.rebel>=6, 'both fleets continue shooting');
  assert.equal(effect.shots.length, 32, 'projectiles use a bounded pool');
});

test('successive shots use different real hull points for the same pair', () => {
  const hull=x=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh]};};
  const imperial=hull(-1500), rebel=hull(1500);
  const effect=createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel]});
  const previous=new Map(), starts=new Set(), ends=new Set();
  for(let frame=0;frame<1000;frame++) {
    effect.update(frame*.02,.02);
    for(const shot of effect.shots) {
      const last=previous.get(shot);
      if(shot.active && shot.sourceType==='ship' && shot.target===rebel && (!last?.active || shot.elapsed<last.elapsed)) {
        assert.ok(Math.abs(shot.start.x+1200)<.01 && Math.abs(shot.end.x-1200)<.01, 'both endpoints touch their hulls');
        starts.add(`${shot.start.y.toFixed(1)},${shot.start.z.toFixed(1)}`);
        ends.add(`${shot.end.y.toFixed(1)},${shot.end.z.toFixed(1)}`);
      }
      previous.set(shot,{active:shot.active,elapsed:shot.elapsed});
    }
  }
  assert.ok(starts.size>=3, `different muzzle points: ${starts.size}`);
  assert.ok(ends.size>=3, `different impact points: ${ends.size}`);
});

test('each imperial cruiser can shoot at different rebel cruisers', () => {
  const imperials=[ship(-3000,0,-5000),ship(-3000,0,-4000),ship(-3000,0,-3000)];
  const rebels=[ship(3000,0,-5000),ship(3000,0,-4000),ship(3000,0,-3000)];
  const effect=createCapitalFire({getImperials:()=>imperials,getRebels:()=>rebels});
  const previous=new Map(), targets=new Set();
  for(let frame=0;frame<1000;frame++) {
    effect.update(frame*.02,.02);
    for(const shot of effect.shots) {
      const last=previous.get(shot);
      if(shot.active && shot.sourceType==='ship' && shot.side==='imperial' && (!last?.active || shot.elapsed<last.elapsed)) {
        const source=imperials.reduce((best,s)=>s.position.distanceToSquared(shot.start)<best.position.distanceToSquared(shot.start)?s:best);
        if(source===imperials[0]) targets.add(shot.target);
      }
      previous.set(shot,{active:shot.active,elapsed:shot.elapsed});
    }
  }
  assert.ok(targets.size>=2, `targets for one imperial cruiser: ${targets.size}`);
});

test('every seventh ship impact creates one visual explosion on the hit hull without damaging it', () => {
  const hull = x => {const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh],health:42};};
  const imperial=hull(-1500), rebel=hull(1500), explosions=[];
  const effect=createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel],onShipExplosion:(position,target)=>explosions.push({position:position.clone(),target})});
  const previous=new Map();let hits=0;
  for(let frame=0;frame<1500;frame++) {
    effect.update(frame*.02,.02);
    for(const hit of effect.impacts) {
      const last=previous.get(hit);
      if(hit.active&&(!last?.active||hit.elapsed<last.elapsed)&&hit.target) hits++;
      previous.set(hit,{active:hit.active,elapsed:hit.elapsed});
    }
  }
  assert.ok(hits>=30, `observed ${hits} ship hits`);
  assert.equal(explosions.length,Math.floor(hits/7));
  assert.ok(explosions.every(({position,target}) => (target===imperial || target===rebel) && new THREE.Box3().setFromObject(target.surfaceMeshes[0]).distanceToPoint(position)<.01), 'explosions originate on hit hulls');
  assert.equal(imperial.health,42);assert.equal(rebel.health,42);
  effect.reset();
  assert.equal(effect.shots.filter(s=>s.active).length,0);
});

test('capital laser bolts are visibly larger than fighter fire', () => {
  const effect = createCapitalFire({ getImperials: () => [ship(-1500, 0, -4000)], getRebels: () => [ship(1500, 0, -4000)] });
  const core = effect.group.getObjectByName('capital-bolt-core');
  const glow = effect.group.getObjectByName('capital-bolt-glow');
  for (let frame = 0; frame < 10 && !core.count; frame++) effect.update(frame * .05, .05);
  assert.ok(core.count > 0);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
  core.getMatrixAt(0, matrix); matrix.decompose(position, rotation, scale);
  assert.ok(scale.x >= 15 && scale.y >= 400, 'capital bolt has a broad, long core');
  glow.getMatrixAt(0, matrix); matrix.decompose(position, rotation, scale);
  assert.ok(scale.x >= 40 && scale.y >= 500, 'halo follows the enlarged core');
});

test('capital ships exchange decorative fire and rebel shots strike the station', () => {
  assert.equal(typeof battle.createCapitalFire, 'function');
  const imperials = [ship(-1500, -400, -4300), ship(-1600, 300, -2100)];
  const rebels = [ship(1500, -500, -4250), ship(1500, 400, -3050)];
  const original = [...imperials, ...rebels].map(s => s.position.clone());
  const effect = createCapitalFire({ getImperials: () => imperials, getRebels: () => rebels });
  assert.equal(effect.group.visible, false);
  const fired = new Set(), hit = new Set();
  for (let frame = 0; frame < 800; frame++) {
    effect.update(frame * .05, .05);
    for (const shot of effect.shots) if (shot.active) {
      fired.add(`${shot.side}:${shot.targetType}`);
      assert.ok(shot.position.toArray().every(Number.isFinite));
    }
    for (const impact of effect.impacts) if (impact.active) {
      hit.add(impact.targetType);
      if (impact.targetType === 'station') {
        assert.ok(Math.abs(impact.position.distanceTo(new THREE.Vector3(0, -1800, -8500)) - 4010) < .01);
      }
    }
  }
  assert.ok(fired.has('imperial:rebel') && fired.has('rebel:imperial') && fired.has('rebel:station'));
  assert.ok(hit.has('imperial') && hit.has('rebel') && hit.has('station'));
  assert.ok([...imperials, ...rebels].every((s, i) => s.position.equals(original[i])), 'ships stay unchanged');
  assert.ok(effect.shots.length <= 32 && effect.impacts.length <= 32, 'effects are pooled');
  effect.reset();
  assert.ok(effect.shots.every(s => !s.active) && effect.impacts.every(i => !i.active));
});

test('no shots or impacts are created until both actual fleets are available', () => {
  assert.equal(typeof battle.createCapitalFire, 'function');
  const effect = createCapitalFire({ getImperials: () => [], getRebels: () => [ship(1500, 0, -4000)] });
  for (let frame = 0; frame < 200; frame++) effect.update(frame * .05, .05);
  assert.ok(effect.shots.every(s => !s.active));
  assert.ok(effect.impacts.every(i => !i.active));
});

test('capital fire has bounded layered muzzle flashes, impact sparks and shockwaves', () => {
  const effect = createCapitalFire({ getImperials: () => [ship(-1500, 0, -4000)], getRebels: () => [ship(1500, 0, -4000)] });
  const glow = effect.group.getObjectByName('capital-bolt-glow');
  const muzzle = effect.group.getObjectByName('capital-muzzle-flashes');
  const sparks = effect.group.getObjectByName('capital-impact-sparks');
  const ring = effect.group.getObjectByName('capital-impact-rings');
  assert.ok(glow.material.isShaderMaterial, 'glow has a soft falloff');
  assert.ok(muzzle && sparks && ring, 'muzzle and layered impacts exist');
  let sawMuzzle = false, sawSparks = false, sawRing = false;
  for (let frame=0; frame<300; frame++) {
    effect.update(frame*.05,.05);
    sawMuzzle ||= muzzle.count > 0; sawSparks ||= sparks.count > 0; sawRing ||= ring.count > 0;
    assert.ok(sparks.count <= 192 && muzzle.count <= 32 && ring.count <= 32);
  }
  assert.ok(sawMuzzle && sawSparks && sawRing);
  effect.reset();
  assert.equal(muzzle.count + sparks.count + ring.count, 0);
});

test('fast capital shots start and hit on the rendered ship surfaces', () => {
  const hull = (x) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(600, 240, 400), new THREE.MeshBasicMaterial());
    mesh.position.set(x, 0, -4000); mesh.updateMatrixWorld(true);
    return { position: mesh.position, size: 1000, surfaceMeshes: [mesh] };
  };
  const imperial = hull(-1500), rebel = hull(1500);
  const effect = createCapitalFire({ getImperials: () => [imperial], getRebels: () => [rebel] });
  let first;
  for (let frame=0; frame<100 && !first; frame++) { effect.update(frame*.01,.01); first=effect.shots.find(s => s.active); }
  assert.ok(first);
  assert.ok(Math.abs(first.start.x - (-1200)) < .01, 'muzzle is on the source hull');
  assert.ok(Math.abs(first.end.x - 1200) < .01 && Math.abs(first.end.y) < .01, 'impact is on the target hull');
  assert.ok(Math.abs(first.start.distanceTo(first.end) / first.duration - 12600) < .01, 'capital fire is 30% slower than 18000');
  const end = first.end.clone();
  for (let frame=0; frame<100 && first.active; frame++) effect.update(frame*.01,.01);
  assert.ok(effect.impacts.some(hit => hit.active && hit.position.distanceTo(end) < .01), 'visible impact meets the final position');
});

test('capital fire hits the intended hull when frigates share an instanced mesh', () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(600, 240, 400), new THREE.MeshBasicMaterial(), 2);
  mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(500, 0, -4000));
  mesh.setMatrixAt(1, new THREE.Matrix4().makeTranslation(1500, 0, -4000));
  mesh.updateMatrixWorld(true);
  const imperial = ship(-1500, 0, -4000);
  const rebel = { ...ship(1500, 0, -4000), surfaceMeshes: [mesh], surfaceInstanceId: 1 };
  const effect = createCapitalFire({ getImperials: () => [imperial], getRebels: () => [rebel] });
  let shot;
  for (let frame = 0; frame < 100 && !shot; frame++) { effect.update(frame * .01, .01); shot = effect.shots.find(s => s.active); }
  assert.ok(shot);
  assert.ok(Math.abs(shot.end.x - 1200) < .01, 'impact reaches the second hull rather than the nearer instance');
});

test('moving hulls keep their impact anchored to their surface', () => {
  const hull = (x) => {const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh]};};
  const imperial=hull(-1500), rebel=hull(1500), effect=createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel]});
  let shot; for(let i=0;i<100&&!shot;i++){effect.update(i*.01,.01);shot=effect.shots.find(s=>s.active);}
  const x=shot.end.x; rebel.position.x+=80;
  for(let i=0;i<100&&shot.active;i++)effect.update(i*.01,.01);
  const hit=effect.impacts.find(i=>i.active);assert.ok(hit);assert.ok(Math.abs(hit.position.x-x-80)<.01);
  rebel.position.x+=20; effect.update(2,.01); assert.ok(Math.abs(hit.position.x-x-100)<.01);
});

test('projectile endpoints and impacts remain attached as a capital hull turns', () => {
  const hull=x=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh],orientation:mesh.quaternion};};
  const imperial=hull(-1500), rebel=hull(1500), effect=createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel]});
  let shot;for(let i=0;i<100&&!shot;i++){effect.update(i*.01,.01);shot=effect.shots.find(s=>s.active);}
  const offset=shot.end.clone().sub(rebel.position), turn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),.6);
  rebel.orientation.copy(turn);effect.update(2,.01);
  const expected=offset.clone().applyQuaternion(turn).add(rebel.position);
  assert.ok(shot.end.distanceTo(expected)<.001,'the projectile tracks the rotated hull');
  for(let i=0;i<100&&shot.active;i++)effect.update(2+i*.01,.01);
  const hit=effect.impacts.find(i=>i.active);assert.ok(hit);
  rebel.orientation.setFromAxisAngle(new THREE.Vector3(0,1,0),.9);effect.update(4,.01);
  assert.ok(hit.position.distanceTo(offset.clone().applyQuaternion(rebel.orientation).add(rebel.position))<.001,'the impact turns with the hull');
});

test('capital shields use resolution-independent soft falloff', () => {
  const effect=createCapitalFire({getImperials:()=>[],getRebels:()=>[]});
  const ring=effect.group.getObjectByName('capital-impact-rings');
  assert.ok(ring.material.isShaderMaterial, 'shield falloff is generated continuously');
  assert.ok(effect.group.getObjectByName('capital-impact-flashes').material.map.image.width >= 256);
});

test('capital impact cloud is irregular and its shield is restrained', () => {
  const effect=createCapitalFire({getImperials:()=>[],getRebels:()=>[]});
  const flash=effect.group.getObjectByName('capital-impact-flashes');
  const ring=effect.group.getObjectByName('capital-impact-rings');
  const image=flash.material.map.image, alpha=(x,y)=>image.data[(y*image.width+x)*4+3];
  const c=image.width/2, d=Math.round(image.width*.2);
  const samples=[alpha(c+d,c),alpha(c-d,c),alpha(c,c+d),alpha(c,c-d)];
  assert.ok(Math.max(...samples)-Math.min(...samples)>15, `impact cloud varies around its center: ${samples}`);
  assert.ok(!ring.material.fragmentShader.includes('.42 * (ring + center)'), 'the strong uniform ring is softened');
});

test('capital shots to ships and station both travel at the reduced speed', () => {
  const effect=createCapitalFire({getImperials:()=>[ship(-3000,0,-4000)],getRebels:()=>[ship(3000,0,-4000)]});
  const types=new Set();
  for(let frame=0;frame<500;frame++) {
    effect.update(frame*.02,.02);
    for(const shot of effect.shots) if(shot.active) {
      types.add(shot.targetType);
      assert.ok(Math.abs(shot.start.distanceTo(shot.end)/shot.duration-12600)<.01);
    }
  }
  assert.ok(types.has('station') && types.has('imperial') && types.has('rebel'));
});

test('short crossings keep the same high speed and render at least one frame', () => {
  const hull=x=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:600,surfaceMeshes:[mesh]};};
  const effect=createCapitalFire({getImperials:()=>[hullA],getRebels:()=>[hullB]});
  const hullA=hull(-500), hullB=hull(500);
  let shot;for(let i=0;i<100&&!shot;i++){effect.update(i*.05,.05);shot=effect.shots.find(s=>s.active);}
  assert.ok(shot,'at least one visible flight frame');
  assert.ok(Math.abs(shot.start.distanceTo(shot.end)/shot.duration-12600)<.01, 'short shot uses the same reduced speed');
});


test('capital impacts have three times the previous flash size and brightness', () => {
  const effect=createCapitalFire({getImperials:()=>[],getRebels:()=>[]});
  const impact=effect.impacts[0]; Object.assign(impact,{active:true,elapsed:0,target:null,targetType:'rebel',seed:5});
  effect.update(0,.05);
  const flash=effect.group.getObjectByName('capital-impact-flashes'), matrix=new THREE.Matrix4(), position=new THREE.Vector3(), rotation=new THREE.Quaternion(), size=new THREE.Vector3(), color=new THREE.Color();
  flash.getMatrixAt(0,matrix);matrix.decompose(position,rotation,size);flash.getColorAt(0,color);
  const progress=.05/.9, brightness=.9*Math.exp(-12*progress)+.16*Math.exp(-2.2*progress);
  assert.ok(Math.abs(size.x-3*(100+220*progress))<.001);
  assert.ok(Math.abs(color.r-3*brightness)<.001);
});

test('seventh hits replace shield ripples with hull explosions and bounded scorch marks that follow moving ships', () => {
  const hull=x=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh],orientation:mesh.quaternion,health:42};};
  const a=hull(-1500), b=hull(1500), explosions=[];
  const effect=createCapitalFire({getImperials:()=>[a],getRebels:()=>[b],onShipExplosion:(point,target)=>explosions.push({point:point.clone(),target})});
  const marks=effect.group.getObjectByName('capital-hull-scorches'), rings=effect.group.getObjectByName('capital-impact-rings');
  assert.ok(marks?.isInstancedMesh);
  for(let i=0;i<2000&&explosions.length<1;i++)effect.update(i*.02,.02);
  assert.equal(explosions.length,1); assert.equal(marks.count,1);
  const hit=effect.impacts.find(i=>i.active&&i.hullExplosion);assert.ok(hit);
  const active=effect.impacts.filter(i=>i.active).length;
  assert.equal(rings.count,active-1,'a hull explosion replaces the shield ripple');
  const matrix=new THREE.Matrix4(),before=new THREE.Vector3(),after=new THREE.Vector3();marks.getMatrixAt(0,matrix);before.setFromMatrixPosition(matrix);
  explosions[0].target.position.x+=80;effect.update(50,.01);marks.getMatrixAt(0,matrix);after.setFromMatrixPosition(matrix);
  assert.ok(Math.abs(after.x-before.x-80)<.01,'scorch follows its target');
  for(let i=0;i<3000;i++)effect.update(60+i*.02,.02);
  assert.ok(marks.count<=32,'scorch marks remain bounded');
  assert.equal(a.health,42);assert.equal(b.health,42);
  effect.reset();assert.equal(marks.count,0);
});


test('occasional capital-hull explosions are large, intense and decorative', async () => {
  const { createCapitalHullExplosion } = await import('../src/capital-fire.js');
  const calls = [], explosions = { trigger: (...args) => calls.push(args) };
  const point = new THREE.Vector3(12, 34, 56), target = {size: 1400, health: 42};
  createCapitalHullExplosion(explosions)(point, target);
  assert.equal(calls.length, 1);
  const [position, radius, forward, options] = calls[0];
  assert.equal(position, point); assert.ok(radius >= 120 && radius <= 240, 'large relative to a fighter explosion');
  assert.equal(forward, undefined); assert.equal(options.silent, true);
  assert.equal(options.intensity, 1); assert.equal(options.naturalImpact, false, 'use the full bright blast instead of the subdued impact');
  assert.equal(target.health, 42, 'decorative impacts never damage the ship');
});
