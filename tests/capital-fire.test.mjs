import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import * as battle from '../src/background-battle.js';

const ship = (x, y, z) => ({ position: new THREE.Vector3(x, y, z), size: 1000 });

test('capital laser bolts are visibly larger than fighter fire', () => {
  const effect = battle.createCapitalFire({ getImperials: () => [ship(-1500, 0, -4000)], getRebels: () => [ship(1500, 0, -4000)] });
  for (let frame = 0; frame < 10; frame++) effect.update(frame * .05, .05);
  const core = effect.group.getObjectByName('capital-bolt-core');
  const glow = effect.group.getObjectByName('capital-bolt-glow');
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
  assert.ok(first.start.distanceTo(first.end) / first.duration >= 11000, 'shot flies several times faster');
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

test('capital shields use resolution-independent soft falloff', () => {
  const effect=battle.createCapitalFire({getImperials:()=>[],getRebels:()=>[]});
  const ring=effect.group.getObjectByName('capital-impact-rings');
  assert.ok(ring.material.isShaderMaterial, 'shield falloff is generated continuously');
  assert.ok(effect.group.getObjectByName('capital-impact-flashes').material.map.image.width >= 256);
});

test('short crossings keep the same high speed and render at least one frame', () => {
  const hull=x=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(600,240,400),new THREE.MeshBasicMaterial());mesh.position.set(x,0,-4000);mesh.updateMatrixWorld(true);return {position:mesh.position,size:600,surfaceMeshes:[mesh]};};
  const effect=battle.createCapitalFire({getImperials:()=>[hullA],getRebels:()=>[hullB]});
  const hullA=hull(-500), hullB=hull(500);
  let shot;for(let i=0;i<100&&!shot;i++){effect.update(i*.05,.05);shot=effect.shots.find(s=>s.active);}
  assert.ok(shot,'at least one visible flight frame');
  assert.ok(shot.start.distanceTo(shot.end)/shot.duration>11000, 'short shot is equally fast');
});
