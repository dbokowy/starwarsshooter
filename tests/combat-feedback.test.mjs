import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';
import { createShieldRecharge, createEnemyImpact } from '../src/combat-feedback.js';

test('shield recharge is a brief three-dimensional pulse with time-based fading', () => {
  const root = new THREE.Object3D(), effect = createShieldRecharge({ root });
  assert.equal(effect.mesh.visible, false);
  assert.ok(effect.mesh.isMesh && effect.mesh.geometry.type === 'SphereGeometry');
  assert.ok(effect.mesh.scale.x > effect.mesh.scale.y && effect.mesh.scale.z > effect.mesh.scale.y);
  assert.equal(effect.mesh.material.depthWrite, false);
  effect.trigger(); effect.update(.2);
  assert.equal(effect.mesh.visible, true); assert.ok(effect.mesh.material.uniforms.uFade.value > 0);
  const earlier = effect.mesh.material.uniforms.uProgress.value;
  effect.update(.25); assert.ok(effect.mesh.material.uniforms.uProgress.value > earlier);
  effect.update(2); assert.equal(effect.mesh.visible, false);
  effect.trigger(); effect.reset(); assert.equal(effect.mesh.visible, false);
});

test('recharge timing is independent of frame rate', () => {
  for(const fps of [30,60,144]) {
    const e=createShieldRecharge({root:new THREE.Object3D()});e.trigger();
    for(let i=0;i<Math.floor(fps*.5);i++)e.update(1/fps);
    assert.ok(e.mesh.visible);assert.ok(Math.abs(e.mesh.material.uniforms.uProgress.value-.5/1.1)<.01);
    for(let i=0;i<fps;i++)e.update(1/fps);
    assert.equal(e.mesh.visible,false);
  }
});

test('shield recharge is centered on the model and follows its local rotation', () => {
  const root = new THREE.Object3D(), model = new THREE.Group();
  model.position.set(1, -2, 3); model.rotation.set(.17, .26, -.18); model.scale.setScalar(.9);
  const hull = new THREE.Mesh(new THREE.BoxGeometry(12, 4, 10), new THREE.MeshBasicMaterial());
  hull.position.set(2, 3, -1); model.add(hull); root.add(model);
  const effect = createShieldRecharge({root});
  effect.attachModel(model);
  assert.equal(effect.mesh.parent, root, 'effect does not alter the ship model');
  assert.ok(effect.mesh.scale.x >= 6*.9 && effect.mesh.scale.y >= 2*.9 && effect.mesh.scale.z >= 5*.9);
  root.rotation.set(.4, -.7, .3); model.rotation.z += .2; effect.trigger(); effect.update(0); root.updateMatrixWorld(true);
  const hullCenter = hull.getWorldPosition(new THREE.Vector3()), pulseCenter = effect.mesh.getWorldPosition(new THREE.Vector3());
  assert.ok(pulseCenter.distanceTo(hullCenter) < 1e-6, 'centers remain aligned during maneuvers');
  const pulseRotation = effect.mesh.getWorldQuaternion(new THREE.Quaternion());
  const hullRotation = hull.getWorldQuaternion(new THREE.Quaternion());
  assert.ok(pulseRotation.angleTo(hullRotation) < 1e-6, 'pulse rotates with the model');
});

test('enemy impact uses the actual hit location and differentiates hull and shield', () => {
  const root=new THREE.Object3D();root.position.set(17,8,-20);root.rotation.y=.7;root.updateMatrixWorld(true);
  const camera=new THREE.PerspectiveCamera();camera.position.set(0,5,50);camera.updateMatrixWorld(true);
  const e=createEnemyImpact({root,radius:8}),point=root.localToWorld(new THREE.Vector3(2,1,-3));
  e.trigger(point,false);e.update(.04,camera);
  assert.ok(e.mesh.visible);assert.ok(e.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(point)<1e-5);
  assert.equal(e.mesh.material.uniforms.uShield.value,0);assert.equal(e.mesh.material.depthWrite,false);assert.ok(e.mesh.material.uniforms.uDepthBias.value>0);
  e.trigger(undefined,true);e.update(.05,camera);assert.equal(e.mesh.material.uniforms.uShield.value,1);
  assert.ok(e.mesh.position.length()>1,'fallback impact appears on the visible surface');
  e.update(1,camera);assert.equal(e.mesh.visible,false);e.dispose();assert.equal(e.mesh.parent,null);
});


test('regeneration fires only on real healing and clears on restart or destruction', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {PlayerController}=await server.ssrLoadModule('/src/player.ts');
    const player=new PlayerController({},new THREE.Scene(),{baseSpeed:4.6,boostMultiplier:26,maxHealth:100,flameOffsets:[]},{},{});
    const pulse=player.root.getObjectByName('shield-recharge-pulse');assert.ok(pulse && !pulse.visible);
    player.fullyHeal();assert.equal(pulse.visible,false,'no pulse at full shields');
    player.takeDamage(20);player.fullyHeal();assert.equal(player.health,100);assert.equal(pulse.visible,true);
    player.updateModelSway(0,.3);assert.ok(pulse.material.uniforms.uProgress.value > 0);
    player.reset();assert.equal(pulse.visible,false);
    player.takeDamage(20);player.fullyHeal();player.destroy();assert.equal(pulse.visible,false);
  } finally {await server.close()}
});

test('a player laser reports its collision point and shield state without changing damage', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const scene=new THREE.Scene(), squad=new EnemySquadron({},scene,'',{trigger(){}},false), model=new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));
    squad.prefabs[EnemyType.Fighter]={scene:model,size:new THREE.Vector3(12,12,12)};squad.ensurePrefabs=async()=>{};
    const player={root:new THREE.Object3D(),bullets:[]};await squad.reset(1,player);squad.setActive(true);
    const enemy=squad.enemies[0];enemy.root.position.set(0,0,-100);enemy.root.updateMatrixWorld(true);enemy.shield=1;enemy.shieldMax=1;
    function hit(offset) {const bullet={mesh:new THREE.Object3D()};bullet.mesh.position.copy(enemy.root.position).add(offset);scene.add(bullet.mesh);player.bullets.push(bullet);squad.handlePlayerHitsEnemies(player,()=>{});return bullet.mesh.position.clone();}
    const p=hit(new THREE.Vector3(2,0,1)),effect=enemy.root.getObjectByName('enemy-laser-impact');
    assert.equal(enemy.shield,0);assert.equal(enemy.health,3);assert.equal(effect.material.uniforms.uShield.value,1);
    assert.ok(effect.getWorldPosition(new THREE.Vector3()).distanceTo(p)<1e-5);
    hit(new THREE.Vector3(-3,0,2));assert.equal(enemy.health,2);assert.equal(effect.material.uniforms.uShield.value,0);
    const allyHit=enemy.root.position.clone().add(new THREE.Vector3(1,2,-2));squad.hitByAlly(enemy.root,()=>{},allyHit);
    assert.equal(enemy.health,1);assert.ok(effect.getWorldPosition(new THREE.Vector3()).distanceTo(allyHit)<1e-5,'ally contact point is passed to the same effect');
    await squad.reset(0,player);assert.equal(effect.parent,null,'effect is disposed when the wave resets');
  } finally {await server.close()}
});
