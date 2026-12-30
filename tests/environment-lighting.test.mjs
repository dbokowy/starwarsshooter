import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setEnvironmentLightingLevel } from '../src/environment-lighting.js';
import { createDeathStarLight, createLevelTwoFillLight, LEVEL_TWO_LIGHT_INTENSITY } from '../src/death-star.js';

test('level two reduces fill more than sunlight for contrast and restores level one', () => {
  const scene=new THREE.Scene();
  const hemisphere=new THREE.HemisphereLight(0xffffff,0x000000,.9); hemisphere.name='environment-hemisphere-light';
  const rim=new THREE.DirectionalLight(0xffffff,.4); rim.name='environment-rim-light';
  const unrelated=new THREE.DirectionalLight(0xffffff,2); scene.add(hemisphere,rim,unrelated);
  setEnvironmentLightingLevel(scene,2);
  assert.ok(Math.abs(hemisphere.intensity-.9*.55)<1e-10);
  assert.ok(Math.abs(rim.intensity-.4*.7)<1e-10);
  assert.ok(Math.abs(LEVEL_TWO_LIGHT_INTENSITY-.42*1.15)<1e-10, 'main sunlight is 15% brighter');
  assert.ok(Math.abs(createDeathStarLight().intensity-.224*1.15)<1e-10, 'station sunlight is also 15% brighter');
  assert.ok(Math.abs(createLevelTwoFillLight().intensity-.4*.5)<1e-10);
  assert.equal(unrelated.intensity,2);
  setEnvironmentLightingLevel(scene,2);
  assert.ok(Math.abs(hemisphere.intensity-.9*.55)<1e-10, 're-entering does not compound dimming');
  setEnvironmentLightingLevel(scene,1);
  assert.equal(hemisphere.intensity,.9); assert.equal(rim.intensity,.4);
  setEnvironmentLightingLevel(scene,2); setEnvironmentLightingLevel(scene,1);
  assert.equal(hemisphere.intensity,.9); assert.equal(rim.intensity,.4);
});
