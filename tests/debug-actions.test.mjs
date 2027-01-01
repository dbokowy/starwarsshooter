import test from 'node:test';
import assert from 'node:assert/strict';
import { createDebugActions } from '../src/debug-actions.js';
import { debugWave } from '../src/level-flow.js';
import { createElectricDamage, setElectricEffectsEnabled } from '../src/electric-damage.js';
import { createDestroyedCapitalController, createDestroyedCapitalWreck } from '../src/destroyed-capital.js';
import * as THREE from 'three';

test('debug refill restores two torpedoes only for a living player on level two', () => {
  let level=2, destroyed=false, count=0, notifications=0;
  const player={isDestroyed:()=>destroyed};
  const torpedoes={setCount(n){count=Math.min(2,n);}};
  const actions=createDebugActions({player,getLevel:()=>level,torpedoes,onTorpedoesChanged:()=>notifications++});
  assert.equal(actions.resetTorpedoes(),true);assert.equal(count,2);assert.equal(notifications,1);
  count=1;assert.equal(actions.resetTorpedoes(),true);assert.equal(count,2);
  level=1;count=0;assert.equal(actions.resetTorpedoes(),false);assert.equal(count,0);
  level=2;destroyed=true;assert.equal(actions.resetTorpedoes(),false);assert.equal(count,0);
});

test('direct wave selection uses the real compositions for both levels', () => {
  assert.deepEqual(debugWave(1, 1), { fighters: 1, interceptors: 0, includeAlpha: false, includeShuttle: false });
  assert.deepEqual(debugWave(1, 6), { fighters: 0, interceptors: 2, includeAlpha: true, includeShuttle: false });
  assert.deepEqual(debugWave(2, 5), { fighters: 5, interceptors: 3, includeAlpha: true, includeShuttle: false });
  assert.deepEqual(debugWave(2, 6), { fighters: 4, interceptors: 2, includeAlpha: false, includeShuttle: true });
  assert.equal(debugWave(2, 7), null);
  assert.equal(debugWave(1, 1.5), null);
});

test('debug damage and repair use normal player, ally and enemy mechanics', () => {
  const calls = [], player = { health: 100, isDestroyed: () => false, fullyHeal: () => calls.push('heal') };
  const root = {}, foe = {}, allies = { getCombatRoots: () => [root], takeDamage: (who, damage) => { calls.push(['ally', who, damage]); return true; }, setEncounter: (l,w) => calls.push(['renew',l,w]) };
  const enemies = { getAllyTargets: () => [{root:foe}], hitByAlly: (who,cb) => { calls.push(['enemy',who]); cb('fighter'); } };
  const actions = createDebugActions({ player, maxHealth: 100, getLevel: () => 2, getWave: () => 3,
    getAllies: () => allies, getEnemies: () => enemies, damagePlayer: n => calls.push(['player',n]), onEnemyDestroyed: t => calls.push(['destroyed',t]) });
  assert.ok(actions.damagePlayer()); assert.ok(actions.healPlayer());
  assert.ok(actions.damageAlly()); assert.ok(actions.renewAllies()); assert.ok(actions.damageEnemy());
  assert.deepEqual(calls, [['player',25], 'heal', ['ally',root,25], ['renew',2,3], ['enemy',foe], ['destroyed','fighter']]);
});

test('actions safely report when a live player, ally or enemy is unavailable', () => {
  const actions = createDebugActions({ player:{isDestroyed:()=>true}, maxHealth: 100, getLevel:()=>1, getWave:()=>1,
    getAllies:()=>null, getEnemies:()=>({getAllyTargets:()=>[]}), damagePlayer:()=>{}, onEnemyDestroyed:()=>{} });
  assert.equal(actions.damagePlayer(), false); assert.equal(actions.healPlayer(), false);
  assert.equal(actions.damageAlly(), false); assert.equal(actions.renewAllies(), false); assert.equal(actions.damageEnemy(), false);
});

test('electrical and wreck-fire toggles survive hide and return', () => {
  const root = new THREE.Object3D(), effect = createElectricDamage({ root });
  effect.setDamaged(true);
  setElectricEffectsEnabled(false);
  assert.equal(effect.mesh.material.visible, false);
  effect.setDamaged(false); effect.setDamaged(true);
  assert.equal(effect.mesh.material.visible, false);
  setElectricEffectsEnabled(true);
  assert.equal(effect.mesh.material.visible, true); effect.dispose();
  const source = new THREE.Mesh(new THREE.BoxGeometry(8,3,5), new THREE.MeshBasicMaterial());
  const wreck = createDestroyedCapitalWreck({source});
  const playerPosition = wreck.group.position.clone(), fire = wreck.group.getObjectByName('wreck-fire');
  wreck.setFireEnabled(false); wreck.update(1,playerPosition); assert.equal(fire.visible,false);
  wreck.setFireEnabled(true); wreck.update(2,playerPosition); assert.equal(fire.visible,true);
});

test('wreck fire preference is retained when the model loads later', async () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const loader = { loadAsync: async () => ({scene: new THREE.Mesh(new THREE.BoxGeometry(8,3,5), new THREE.MeshBasicMaterial()), animations:[new THREE.AnimationClip('ResidualPower', 48, [])]}) };
  const controller = createDestroyedCapitalController({ loader, scene, player, assetPath: '/assets' });
  controller.setFireEnabled(false);
  const wreck = await controller.setActive(true); player.position.copy(wreck.group.position);
  controller.update(1); assert.equal(wreck.group.getObjectByName('wreck-fire').visible,false);
  await controller.setActive(false); await controller.setActive(true);
  controller.update(2); assert.equal(wreck.group.getObjectByName('wreck-fire').visible,false);
  controller.setFireEnabled(true); controller.update(3); assert.equal(wreck.group.getObjectByName('wreck-fire').visible,true);
});
