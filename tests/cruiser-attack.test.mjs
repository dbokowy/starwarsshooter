import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCruiserAttack } from '../src/cruiser-attack.js';

function setup(random = () => .5) {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const destroyer = new THREE.Mesh(new THREE.BoxGeometry(200, 100, 150), new THREE.MeshBasicMaterial());
  destroyer.position.set(0,0,-1000); scene.add(destroyer); scene.updateMatrixWorld(true);
  const asteroids = [], hits = [], warnings = [], allies = [];
  const attack = createCruiserAttack({ scene, player, getDestroyer: () => destroyer, getAsteroids: () => asteroids, getAllies: () => allies,
    onPlayerHit: () => hits.push('player'), onAsteroidHit: ast => { hits.push(ast); asteroids.splice(asteroids.indexOf(ast), 1); },
    onAllyHit: root => { hits.push(root); allies.splice(allies.indexOf(root),1); },
    onWarning: visible => warnings.push(visible), random });
  return {scene, player, destroyer, asteroids, allies, hits, warnings, attack};
}

test('first-level cruiser projectiles hit a wingman once and obstacles provide cover', () => {
  const f=setup(), ally=new THREE.Object3D();ally.position.set(0,0,-500);f.allies.push(ally);
  assert.ok(f.attack.fireAt(f.player.position));
  for(let i=0;i<5;i++)f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  assert.deepEqual(f.hits,[ally]);
  const g=setup(),protectedAlly=new THREE.Object3D();protectedAlly.position.set(0,0,-400);g.allies.push(protectedAlly);
  const asteroid={mesh:new THREE.Object3D(),radius:20};asteroid.mesh.position.set(0,0,-700);g.asteroids.push(asteroid);
  assert.ok(g.attack.fireAt(g.player.position));
  for(let i=0;i<5;i++)g.attack.update(.1,{enabled:true,previousPlayerPosition:g.player.position});
  assert.deepEqual(g.hits,[asteroid]);
});

test('moving wingmen use swept collision against first-level cruiser fire', () => {
  const f=setup(), ally=new THREE.Object3D();ally.position.set(-40,0,-500);f.allies.push(ally);
  assert.ok(f.attack.fireAt(f.player.position));f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  ally.position.x=10;f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  assert.deepEqual(f.hits,[ally]);
});

test('the first-level cruiser fires three spaced series of two paired volleys', () => {
  const f=setup(),events=[]; f.attack.onVolley = event => events.push(event);
  for(let i=0;i<700 && events.length<6;i++) f.attack.update(.05,{enabled:true,previousPlayerPosition:f.player.position});
  assert.equal(events.length,6);
  assert.ok(events.every(e=>e.shots.length===2),'each volley contains two bolts');
  for (const i of [0,2,4]) assert.ok(events[i+1].time-events[i].time>=.2 && events[i+1].time-events[i].time<=.5,'second pair follows promptly');
  for (const i of [1,3]) assert.ok(events[i+1].time-events[i].time>=.8 && events[i+1].time-events[i].time<=1.6,'the next series follows after a pause');
  assert.ok(events[0].shots.every(a=>events[1].shots.every(b=>a.start.distanceTo(b.start)>1)),'the second volley has different muzzles');
});

test('a pending cruiser barrage pauses during presentation and is cancelled when disabled', () => {
  const f=setup(),events=[];f.attack.onVolley=event=>events.push(event);
  for(let i=0;i<600&&!events.length;i++)f.attack.update(.05,{enabled:true});
  assert.equal(events.length,1);
  for(let i=0;i<100;i++)f.attack.update(.1,{enabled:true,paused:true});
  assert.equal(events.length,1);
  f.attack.update(.1,{enabled:false});
  for(let i=0;i<30;i++)f.attack.update(.1,{enabled:true});
  assert.equal(events.length,1,'no delayed salvos survive reset');
});

test('the first-level cruiser waits after the last salvo before starting another barrage', () => {
  const f=setup(),events=[];f.attack.onVolley=event=>events.push(event);
  for(let i=0;i<1600&&events.length<7;i++)f.attack.update(.05,{enabled:true});
  assert.ok(events.length>=7, 'the barrage repeats');
  assert.ok(events[6].time-events[5].time>=20.9, 'the 21-second cooldown starts after the last salvo');
});

test('cruiser shots are sparse, originate on its hull, and travel without homing', () => {
  const f = setup();
  for(let i=0;i<150;i++) f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  assert.equal(f.attack.shot.active,false,'no shot before 16 seconds');
  for(let i=0;i<120&&!f.attack.shot.active;i++) f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  const shot=f.attack.shot; assert.ok(shot.active); assert.ok(Math.abs(shot.start.z - (-925)) < .01, 'muzzle is on the visible surface');
  assert.ok(shot.target.distanceTo(f.player.position) >= 60, 'most shots deliberately aim well away from the player');
  const direction=shot.direction.clone(); f.player.position.x += 120; f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  assert.ok(shot.direction.equals(direction),'the projectile does not track the player');
  assert.equal(f.attack.group.children.length,12,'the entire burst uses a bounded reusable pool');
  assert.ok(f.attack.group.children.every(node=>node.children.length===2),'each projectile has a core and glow');
});

test('a direct hit is reported once, and swept collision cannot tunnel through the player', () => {
  const f=setup(); assert.ok(f.attack.fireAt(f.player.position));
  for(let i=0;i<10;i++) f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  assert.deepEqual(f.hits,['player']); assert.equal(f.attack.shot.active,false);
});

test('the nearest asteroid intercepts a shot before the player and is removed only once', () => {
  const f=setup(), asteroid={mesh:new THREE.Object3D(),radius:20}; asteroid.mesh.position.set(0,0,-500); f.asteroids.push(asteroid);
  assert.ok(f.attack.fireAt(f.player.position));
  for(let i=0;i<10;i++) f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  assert.deepEqual(f.hits,[asteroid]); assert.equal(f.asteroids.length,0); assert.equal(f.attack.shot.active,false);
});

test('moving players are tested by relative swept motion and close misses remain safe', () => {
  const f=setup(); assert.ok(f.attack.fireAt(f.player.position));
  for(let i=0;i<3;i++) f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position});
  const old=f.player.position.clone().set(-20,0,-100); f.player.position.set(20,0,-100);
  f.attack.update(.1,{enabled:true,previousPlayerPosition:old});
  assert.deepEqual(f.hits,['player']);
  const g=setup(); assert.ok(g.attack.fireAt(g.player.position)); g.player.position.x=30;
  for(let i=0;i<10;i++) g.attack.update(.1,{enabled:true,previousPlayerPosition:g.player.position});
  assert.deepEqual(g.hits,[]);
});

test('presentation pauses the shot, and disabling level one clears it and the warning', () => {
  const f=setup(); assert.ok(f.attack.fireAt(f.player.position)); const p=f.attack.shot.position.clone();
  f.attack.update(.1,{enabled:true,paused:true,previousPlayerPosition:f.player.position});
  assert.ok(f.attack.shot.position.equals(p)); assert.deepEqual(f.hits,[]);
  f.attack.update(.1,{enabled:true,previousPlayerPosition:f.player.position}); assert.ok(!f.attack.shot.position.equals(p));
  f.attack.update(.1,{enabled:false}); assert.equal(f.attack.shot.active,false); assert.equal(f.attack.group.visible,false);
  assert.equal(f.warnings.at(-1),false);
  f.destroyer.visible=false; assert.equal(f.attack.fireAt(f.player.position),false,'a hidden or absent shooter cannot fire');
});


test('a back-facing hull still launches from an actual model vertex', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const geometry = new THREE.BufferGeometry();
  const vertices = [-100,-20,-1000, 0,100,-1000, 100,-20,-1000];
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const source = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()); scene.add(source);
  const attack = createCruiserAttack({ scene, player, getDestroyer: () => source, getAsteroids: () => [], onPlayerHit: () => {}, onAsteroidHit: () => {} });
  assert.ok(attack.fireAt(player.position));
  assert.ok([0,3,6].some(i => attack.shot.start.distanceTo(new THREE.Vector3(...vertices.slice(i,i+3))) < .01));
});
