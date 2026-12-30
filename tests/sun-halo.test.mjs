import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as scene from '../src/death-star.js';

test('level two uses the first level halo animation at a comparable apparent size', () => {
  assert.equal(typeof scene.updateSunHalo, 'function');
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 6, 54);
  const firstSun = new THREE.Group();
  const firstHalo = new THREE.Sprite(new THREE.SpriteMaterial({ opacity: 0 }));
  firstHalo.name = 'sun-halo';
  firstHalo.scale.set(784 * 9.6, 784 * 9.6, 1);
  firstSun.add(firstHalo);
  firstSun.position.set(-13000, 1600, -9000);

  const secondSun = new THREE.Group();
  const secondHalo = new THREE.Sprite(new THREE.SpriteMaterial({ opacity: 0 }));
  secondHalo.name = 'sun-halo';
  secondHalo.scale.set(960, 960, 1);
  secondSun.add(secondHalo, new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial()), new THREE.Sprite(new THREE.SpriteMaterial()));
  secondSun.position.copy(scene.LEVEL_TWO_SUN_POSITION);
  scene.prepareLevelTwoSun(secondSun);
  assert.equal(firstHalo.material.map, null, 'the first-level halo texture is unchanged');
  assert.equal(firstHalo.material.color.getHex(), 0xffffff, 'the first-level halo color is unchanged');
  scene.updateSunHalo(firstSun, camera, 0);
  scene.updateSunHalo(secondSun, camera, 0);
  assert.equal(firstHalo.material.opacity, 0.5);
  assert.equal(secondHalo.material.opacity, firstHalo.material.opacity * 0.65);
  const firstSize = firstHalo.scale.x / camera.position.distanceTo(firstSun.position);
  const secondSize = secondHalo.scale.x / camera.position.distanceTo(secondSun.position);
  assert.ok(Math.abs(secondSize / firstSize - 1) < 0.02);
  const initialScale = secondHalo.scale.x;
  scene.updateSunHalo(secondSun, camera, 1);
  assert.ok(secondHalo.scale.x > initialScale);
  assert.ok(secondHalo.material.opacity > 0.5 * 0.65);
});

test('level-two sun core blends smoothly into the halo without a hard alpha edge', () => {
  const sun=new THREE.Group(), halo=new THREE.Sprite(new THREE.SpriteMaterial()); halo.name='sun-halo';
  sun.add(halo, new THREE.Mesh(new THREE.SphereGeometry(1),new THREE.MeshBasicMaterial()), new THREE.Sprite(new THREE.SpriteMaterial()));
  scene.prepareLevelTwoSun(sun);
  const disc=sun.getObjectByName('level-two-sun-disc'), material=disc.material, image=material.map.image;
  assert.equal(material.transparent,true); assert.equal(material.blending,THREE.AdditiveBlending);
  assert.equal(material.alphaTest,0); assert.ok(image.width>=128);
  const sample=r=>{const x=Math.floor(image.width*(.5+r*.5)),y=Math.floor(image.height/2);return image.data[(y*image.width+x)*4+3];};
  const levels=[0,.55,.72,.84,.93,.99].map(sample);
  assert.ok(levels[0]===255 && levels[1]>levels[2] && levels[2]>levels[3] && levels[3]>levels[4] && levels[4]>levels[5]);
  assert.equal(material.map.magFilter,THREE.LinearFilter);
  assert.ok(sample(.1) < sample(0) && sample(.25) < sample(.1) && sample(.4) < sample(.25), 'light falls off gradually from the center, with no solid disc');
});

test('level-two sun has a blue-white core and a cool, smoothly fading halo', () => {
  const sun=new THREE.Group(), halo=new THREE.Sprite(new THREE.SpriteMaterial()); halo.name='sun-halo';
  const glow=new THREE.Sprite(new THREE.SpriteMaterial());
  sun.add(halo, new THREE.Mesh(new THREE.SphereGeometry(1),new THREE.MeshBasicMaterial()), glow);
  scene.prepareLevelTwoSun(sun);
  const disc=sun.getObjectByName('level-two-sun-disc');
  for (const layer of [disc, halo, glow]) assert.ok(layer.material.color.b > layer.material.color.r, 'every sun layer is cool');
  const image=halo.material.map.image;
  assert.equal(glow.material.map,halo.material.map, 'level-two layers reuse one cool halo texture');
  const sample=r=>{const x=Math.floor(image.width*(.5+r*.5)),y=Math.floor(image.height/2),i=(y*image.width+x)*4;return image.data.slice(i,i+4);};
  assert.ok(sample(.4)[2]>sample(.4)[0], 'the halo texture is blue rather than warm');
  assert.ok(sample(0)[3]>sample(.4)[3] && sample(.4)[3]>sample(.8)[3] && sample(.99)[3]<5, 'halo fades smoothly');
  assert.ok(Math.abs(scene.LEVEL_TWO_LIGHT_INTENSITY-.42*1.15)<1e-10, 'sunlight is 15% brighter than before');
});
