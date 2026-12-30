import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createPlayerDamageVisuals } from '../src/player-damage-visuals.js';

test('damage marks grow with damage and clear after repair', () => {
  const scene=new THREE.Scene(), root=new THREE.Group(), model=new THREE.Mesh(new THREE.BoxGeometry(16,3,12),new THREE.MeshBasicMaterial());
  scene.add(root);root.add(model);
  const effects=createPlayerDamageVisuals({scene,root}); effects.attachModel(model);
  const scars=root.getObjectByName('player-laser-scars');
  assert.ok(scars); assert.equal(scars.count,0);
  effects.setHealth(.75); assert.ok(scars.count>0);
  const count=scars.count;effects.setHealth(.3);assert.ok(scars.count>count);
  effects.setHealth(1);assert.equal(scars.count,0);
  effects.dispose();
});

test('smoke begins at 50 percent health and trails in world space with a bounded pool', () => {
  const scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);
  const effects=createPlayerDamageVisuals({scene,root}), smoke=scene.getObjectByName('player-damage-smoke');
  effects.setHealth(.51);effects.update(.1);assert.equal(smoke.visible,false);
  effects.setHealth(.5);for(let n=0;n<12;n++){root.position.z-=4;effects.update(.1);}
  assert.equal(smoke.visible,true);assert.ok(smoke.geometry.drawRange.count>1);
  const positions=smoke.geometry.attributes.position;
  assert.notEqual(positions.getZ(0),positions.getZ(smoke.geometry.drawRange.count-1),'particles retain independent world positions');
  assert.ok(positions.count<=64);
  effects.setHealth(1);effects.update(.1);assert.equal(smoke.visible,false);assert.equal(smoke.geometry.drawRange.count,0);
  effects.dispose();
});

test('smoke grows denser as damage exceeds 50 percent and remains bounded', () => {
  const scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);
  const effects=createPlayerDamageVisuals({scene,root}), smoke=scene.getObjectByName('player-damage-smoke');
  const run = (health) => { effects.setHealth(1);effects.setHealth(health);for(let n=0;n<150;n++)effects.update(.02);return smoke.geometry.drawRange.count; };
  const baseline=run(.5), medium=run(.25), severe=run(.05);
  assert.ok(baseline>0 && medium>baseline && severe>medium, `${baseline}, ${medium}, ${severe}`);
  assert.ok(severe<=48,'particle pool stays bounded');
  effects.dispose();
});
