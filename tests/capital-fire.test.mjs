import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import * as battle from '../src/background-battle.js';

const ship = (x, y, z) => ({ position: new THREE.Vector3(x, y, z), size: 1000 });

test('heavy impacts flash briefly then fade into bounded smoke and directional fragments', () => {
  const effect=battle.createCapitalFire({getImperials:()=>[],getRebels:()=>[]});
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
  const effect=battle.createCapitalFire({getImperials:()=>[imperial],getRebels:()=>rebels});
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
  assert.equal(effect.shots.length,8,'station fire shares the existing bounded pool');
});

test('all heavy laser instances use faction colors', () => {
  const effect=battle.createCapitalFire({getImperials:()=>[ship(-3000,0,-4000)],getRebels:()=>[ship(3000,0,-4000)]});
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
  const effect = battle.createCapitalFire({ getImperials: () => [ship(-1500, 0, -4000)], getRebels: () => [ship(1500, 0, -4000)] });
  const flashes = effect.group.getObjectByName('capital-impact-flashes');
  for (let frame=0; frame<300 && !flashes.count; frame++) effect.update(frame*.05,.05);
  assert.ok(flashes.count > 0);
  const color = new THREE.Color(); flashes.getColorAt(0, color);
  assert.ok(color.b >= color.r * .6 && color.g >= color.r * .85, 'impact flash has a bright pale center');
});

test('capital ships exchange fire frequently in both directions', () => {
  const effect = battle.createCapitalFire({ getImperials: () => [ship(-3000, 0, -4000)], getRebels: () => [ship(3000, 0, -4000)] });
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
  assert.ok(effect.shots.length <= 8, 'projectiles remain pooled');
});

test('capital ships fire 30 percent less often while keeping the existing projectile pool', () => {
  const imperial=ship(-3000,0,-4000), rebel=ship(3000,0,-4000);
  const effect=battle.createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel]});
  const previous=new Map(), fired={imperial:0,rebel:0,station:0};
  for(let frame=0;frame<300;frame++) {
    effect.update(frame*.02,.02);
    for(const shot of effect.shots) {
      const last=previous.get(shot);
      if(shot.active&&shot.sourceType==='ship'&&(!last?.active||shot.elapsed<last.elapsed)) fired[shot.targetType]++;
      previous.set(shot,{active:shot.active,elapsed:shot.elapsed});
    }
  }
  assert.ok(fired.imperial+fired.rebel >= 12 && fired.imperial+fired.rebel <= 15, `ship-to-ship shots: ${JSON.stringify(fired)}`);
  assert.ok(fired.imperial>=6 && fired.rebel>=6, 'both fleets continue shooting');
  assert.equal(effect.shots.length, 8, 'no extra projectile allocations');
});

test('successive shots use different real hull points for the same pair', () => {
  const hull=x=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh]};};
  const imperial=hull(-1500), rebel=hull(1500);
  const effect=battle.createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel]});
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
  const effect=battle.createCapitalFire({getImperials:()=>imperials,getRebels:()=>rebels});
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

test('every tenth ship impact creates one visual explosion on the hit hull without damaging it', () => {
  const hull = x => {const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh],health:42};};
  const imperial=hull(-1500), rebel=hull(1500), explosions=[];
  const effect=battle.createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel],onShipExplosion:(position,target)=>explosions.push({position:position.clone(),target})});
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
  assert.equal(explosions.length,Math.floor(hits/10));
  assert.ok(explosions.every(({position,target}) => (target===imperial || target===rebel) && new THREE.Box3().setFromObject(target.surfaceMeshes[0]).distanceToPoint(position)<.01), 'explosions originate on hit hulls');
  assert.equal(imperial.health,42);assert.equal(rebel.health,42);
  effect.reset();
  assert.equal(effect.shots.filter(s=>s.active).length,0);
});

test('capital laser bolts are visibly larger than fighter fire', () => {
  const effect = battle.createCapitalFire({ getImperials: () => [ship(-1500, 0, -4000)], getRebels: () => [ship(1500, 0, -4000)] });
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
  const effect = battle.createCapitalFire({ getImperials: () => imperials, getRebels: () => rebels });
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
  assert.ok(effect.shots.length <= 8 && effect.impacts.length <= 8, 'effects are pooled');
  effect.reset();
  assert.ok(effect.shots.every(s => !s.active) && effect.impacts.every(i => !i.active));
});

test('no shots or impacts are created until both actual fleets are available', () => {
  assert.equal(typeof battle.createCapitalFire, 'function');
  const effect = battle.createCapitalFire({ getImperials: () => [], getRebels: () => [ship(1500, 0, -4000)] });
  for (let frame = 0; frame < 200; frame++) effect.update(frame * .05, .05);
  assert.ok(effect.shots.every(s => !s.active));
  assert.ok(effect.impacts.every(i => !i.active));
});

test('capital fire has bounded layered muzzle flashes, impact sparks and shockwaves', () => {
  const effect = battle.createCapitalFire({ getImperials: () => [ship(-1500, 0, -4000)], getRebels: () => [ship(1500, 0, -4000)] });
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
    assert.ok(sparks.count <= 64 && muzzle.count <= 8 && ring.count <= 8);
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
  const effect = battle.createCapitalFire({ getImperials: () => [imperial], getRebels: () => [rebel] });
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
  const effect = battle.createCapitalFire({ getImperials: () => [imperial], getRebels: () => [rebel] });
  let shot;
  for (let frame = 0; frame < 100 && !shot; frame++) { effect.update(frame * .01, .01); shot = effect.shots.find(s => s.active); }
  assert.ok(shot);
  assert.ok(Math.abs(shot.end.x - 1200) < .01, 'impact reaches the second hull rather than the nearer instance');
});

test('moving hulls keep their impact anchored to their surface', () => {
  const hull = (x) => {const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh]};};
  const imperial=hull(-1500), rebel=hull(1500), effect=battle.createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel]});
  let shot; for(let i=0;i<100&&!shot;i++){effect.update(i*.01,.01);shot=effect.shots.find(s=>s.active);}
  const x=shot.end.x; rebel.position.x+=80;
  for(let i=0;i<100&&shot.active;i++)effect.update(i*.01,.01);
  const hit=effect.impacts.find(i=>i.active);assert.ok(hit);assert.ok(Math.abs(hit.position.x-x-80)<.01);
  rebel.position.x+=20; effect.update(2,.01); assert.ok(Math.abs(hit.position.x-x-100)<.01);
});

test('projectile endpoints and impacts remain attached as a capital hull turns', () => {
  const hull=x=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:1000,surfaceMeshes:[mesh],orientation:mesh.quaternion};};
  const imperial=hull(-1500), rebel=hull(1500), effect=battle.createCapitalFire({getImperials:()=>[imperial],getRebels:()=>[rebel]});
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
  const effect=battle.createCapitalFire({getImperials:()=>[],getRebels:()=>[]});
  const ring=effect.group.getObjectByName('capital-impact-rings');
  assert.ok(ring.material.isShaderMaterial, 'shield falloff is generated continuously');
  assert.ok(effect.group.getObjectByName('capital-impact-flashes').material.map.image.width >= 256);
});

test('capital impact cloud is irregular and its shield is restrained', () => {
  const effect=battle.createCapitalFire({getImperials:()=>[],getRebels:()=>[]});
  const flash=effect.group.getObjectByName('capital-impact-flashes');
  const ring=effect.group.getObjectByName('capital-impact-rings');
  const image=flash.material.map.image, alpha=(x,y)=>image.data[(y*image.width+x)*4+3];
  const c=image.width/2, d=Math.round(image.width*.2);
  const samples=[alpha(c+d,c),alpha(c-d,c),alpha(c,c+d),alpha(c,c-d)];
  assert.ok(Math.max(...samples)-Math.min(...samples)>15, `impact cloud varies around its center: ${samples}`);
  assert.ok(!ring.material.fragmentShader.includes('.42 * (ring + center)'), 'the strong uniform ring is softened');
});

test('capital shots to ships and station both travel at the reduced speed', () => {
  const effect=battle.createCapitalFire({getImperials:()=>[ship(-3000,0,-4000)],getRebels:()=>[ship(3000,0,-4000)]});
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
  const effect=battle.createCapitalFire({getImperials:()=>[hullA],getRebels:()=>[hullB]});
  const hullA=hull(-500), hullB=hull(500);
  let shot;for(let i=0;i<100&&!shot;i++){effect.update(i*.05,.05);shot=effect.shots.find(s=>s.active);}
  assert.ok(shot,'at least one visible flight frame');
  assert.ok(Math.abs(shot.start.distanceTo(shot.end)/shot.duration-12600)<.01, 'short shot uses the same reduced speed');
});
