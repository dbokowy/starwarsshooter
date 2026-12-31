import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createLevelIntro } from '../src/level-intro.js';

for (const level of [1, 2]) test(`level ${level} intro approaches from its backdrop and returns to the exact start pose`, () => {
  const start = new THREE.Vector3(696, -717, 1950), source = new THREE.Vector3(8000, -4000, 9000);
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, .463, 0));
  const intro = createLevelIntro({ level, startPosition: start, startQuaternion: rotation, sourcePosition: source });
  const first = intro.sample(0), last = intro.sample(intro.duration);
  assert.equal(first.phase, 'approach');
  assert.ok(first.position.clone().sub(start).normalize().dot(source.clone().sub(start).normalize()) > .9999);
  assert.ok(first.position.distanceTo(start) > 500, 'the ship travels a visible distance');
  assert.equal(last.phase, 'complete');
  assert.ok(last.position.distanceTo(start) < 1e-8);
  assert.ok(last.quaternion.angleTo(rotation) < 1e-7);
  assert.equal(first.showWingman, false);
  for (let t = 0; t <= intro.duration; t += .05) {
    const frame = intro.sample(t);
    assert.ok(frame.cameraPosition.distanceTo(frame.lookTarget) > 5);
    assert.ok([...frame.position.toArray(), ...frame.cameraPosition.toArray(), ...frame.lookTarget.toArray()].every(Number.isFinite));
  }
});

test('the second-level wingman arrives after the player and gets a 2.5-second shared shot', () => {
  const intro = createLevelIntro({ level: 2, startPosition: new THREE.Vector3(), startQuaternion: new THREE.Quaternion(), sourcePosition: new THREE.Vector3(1000, 0, 0) });
  assert.equal(intro.sample(2.6).showWingman, false);
  assert.equal(intro.sample(2.8).phase, 'wingman');
  assert.equal(intro.sample(2.8).showWingman, true);
  assert.equal(intro.sample(5.6).phase, 'formation');
  assert.equal(intro.sample(7.9).phase, 'formation');
  assert.equal(intro.sample(8.3).phase, 'complete');
  const frame = intro.sample(6.5), camera = new THREE.PerspectiveCamera(52, 16 / 9, .1, 50000);
  camera.position.copy(frame.cameraPosition); camera.lookAt(frame.lookTarget); camera.updateMatrixWorld();
  for (const point of [new THREE.Vector3(), new THREE.Vector3(-24, 5, -38)]) {
    const projected = point.project(camera);
    assert.ok(Math.abs(projected.x) < .7 && Math.abs(projected.y) < .7, 'both formation positions fit comfortably in frame');
  }
});

test('the first-level shot has no wingman and lasts 2.5 seconds after arrival', () => {
  const intro = createLevelIntro({ level: 1, startPosition: new THREE.Vector3(), startQuaternion: new THREE.Quaternion(), sourcePosition: new THREE.Vector3(0, 0, -12000) });
  assert.equal(intro.sample(2.8).phase, 'formation');
  assert.equal(intro.sample(5.1).phase, 'formation');
  assert.equal(intro.sample(5.1).showWingman, false);
  assert.equal(intro.sample(5.3).phase, 'complete');
});
