import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { createLevelIntro } from '../src/level-intro.js';

test('both maps begin with the flight camera and schedule their first wave without the X-wing fly-in', () => {
  const main=readFileSync(new URL('../src/main.ts',import.meta.url),'utf8');
  const first=main.slice(main.indexOf('function startGame()'),main.indexOf('function showResult('));
  const second=main.slice(main.indexOf('async function startLevelTwo()'),main.indexOf('async function restartGame()'));
  for (const section of [first,second]) {
    assert.doesNotMatch(section,/beginLevelIntro\(/);
    assert.match(section,/resetFlightView\(/);
    assert.match(section,/queueFirstWave\(\)/);
    assert.match(section,/delaySeconds\s*\*\s*1000/);
  }
  assert.match(second,/alliedSquadron\?\.setEncounter\(2,\s*1,\s*configuredWave/);
  assert.match(first,/planet\?\.getWorldPosition\(new THREE\.Vector3\(\)\)/, 'the first map targets the actual planet');
  assert.match(first,/firstLevelStartQuaternion\(player\.root\.position,\s*planetTarget\)/);
});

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
  assert.equal(intro.sample(1.4).showWingman, false);
  assert.equal(intro.sample(1.6).phase, 'wingman');
  assert.equal(intro.sample(1.6).showWingman, true);
  assert.equal(intro.sample(4.4).phase, 'formation');
  assert.equal(intro.sample(6.7).phase, 'formation');
  assert.equal(intro.sample(7).phase, 'camera-return');
  assert.equal(intro.sample(intro.duration).phase, 'complete');
  const frame = intro.sample(5), camera = new THREE.PerspectiveCamera(44, 16 / 9, .1, 50000);
  camera.position.copy(frame.cameraPosition); camera.lookAt(frame.lookTarget); camera.updateMatrixWorld();
  for (const point of [new THREE.Vector3(), new THREE.Vector3(-24, 5, -38).applyQuaternion(frame.quaternion)]) {
    const projected = point.project(camera);
    assert.ok(Math.abs(projected.x) < .7 && Math.abs(projected.y) < .7, 'both formation positions fit comfortably in frame');
  }
});

test('second-level X-wing rapidly approaches a fixed camera, faces it, then returns smoothly behind the ship', () => {
  const end = new THREE.Vector3(696, -717, 1950), source = new THREE.Vector3(8000, -4000, 9000);
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, .463, 0));
  const intro = createLevelIntro({level:2, startPosition:end, startQuaternion:rotation, sourcePosition:source});
  const first = intro.sample(0), midpoint = intro.sample(.75), arrived = intro.sample(1.5);
  const hero = intro.sample(6), turning = intro.sample(7.7), last = intro.sample(intro.duration);
  for (const frame of [midpoint, arrived, hero]) {
    assert.ok(frame.cameraPosition.distanceTo(first.cameraPosition) < 1e-8, 'camera is fixed throughout approach and hero shot');
    assert.ok(frame.lookTarget.distanceTo(first.lookTarget) < 1e-8, 'camera does not follow the fighter');
    const facing = new THREE.Vector3(0,0,-1).applyQuaternion(frame.quaternion);
    assert.ok(facing.dot(frame.cameraPosition.clone().sub(frame.position).normalize()) > .99, 'fighter faces the camera');
  }
  assert.ok(midpoint.position.distanceTo(end) < first.position.distanceTo(end) * .2, 'ship closes most of the distance quickly');
  assert.ok(first.cameraPosition.distanceTo(first.position) > 20 * arrived.cameraPosition.distanceTo(arrived.position), 'ship grows markedly in the view');
  assert.ok(turning.cameraPosition.distanceTo(hero.cameraPosition) > 1, 'camera moves behind after the presentation');
  assert.ok(turning.cameraPosition.distanceTo(end) > 10, 'camera does not cut through the ship');
  assert.ok(last.quaternion.angleTo(rotation) < 1e-7, 'gameplay heading is preserved');
  assert.ok(last.cameraPosition.distanceTo(new THREE.Vector3(0,6,14).applyQuaternion(rotation).add(end)) < 1e-7);
});

test('the first-level shot has no wingman and lasts 2.5 seconds after arrival', () => {
  const intro = createLevelIntro({ level: 1, startPosition: new THREE.Vector3(), startQuaternion: new THREE.Quaternion(), sourcePosition: new THREE.Vector3(0, 0, -12000) });
  assert.equal(intro.sample(2.8).phase, 'formation');
  assert.equal(intro.sample(5.1).phase, 'formation');
  assert.equal(intro.sample(5.1).showWingman, false);
  assert.equal(intro.sample(5.3).phase, 'camera-return');
  assert.equal(intro.sample(intro.duration).phase, 'complete');
});

test('first-level fly-in approaches a fixed camera and grows dramatically in frame', () => {
  const end = new THREE.Vector3(0, 0, 40), planet = new THREE.Vector3(0, -2000, -12000);
  const intro = createLevelIntro({ level: 1, startPosition: end, startQuaternion: new THREE.Quaternion(), sourcePosition: planet });
  const first = intro.sample(0), midpoint = intro.sample(1.35), arrival = intro.sample(2.7), hero = intro.sample(4);
  for (const frame of [midpoint, arrival, hero]) {
    assert.ok(frame.cameraPosition.distanceTo(first.cameraPosition) < 1e-8, 'camera does not follow the fighter');
    assert.ok(frame.lookTarget.distanceTo(first.lookTarget) < 1e-8, 'camera direction remains fixed');
  }
  assert.ok(first.cameraPosition.distanceTo(first.position) > 40 * arrival.cameraPosition.distanceTo(arrival.position), 'ship grows substantially as it approaches');
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 3, 50000);
  camera.position.copy(first.cameraPosition); camera.lookAt(first.lookTarget); camera.updateMatrixWorld();
  for (const frame of [first, midpoint, arrival]) {
    const projected = frame.position.clone().project(camera);
    assert.ok(Math.abs(projected.x) < .8 && Math.abs(projected.y) < .8 && projected.z < 1, 'ship stays in the camera view');
  }
});

test('first-map starting orientation points the nose at the planet', async () => {
  const { firstLevelStartQuaternion } = await import('../src/level-intro.js');
  const position = new THREE.Vector3(0, 0, 40), planet = new THREE.Vector3(0, -2000, -12000);
  const q = firstLevelStartQuaternion(position, planet);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const expected = planet.clone().sub(position).setY(0).normalize();
  assert.ok(forward.dot(expected) > .99999, 'nose points at the planet in the flight plane');
  assert.ok(Math.abs(forward.y) < 1e-9, 'ship starts level without pitch');
});


test('first-level fly-in and hero pose face the camera before a smooth return to the start heading', () => {
  const start = new THREE.Vector3(300, -20, 400), source = new THREE.Vector3(-500, -2000, -12000);
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 1.1, 0));
  const intro = createLevelIntro({level:1, startPosition:start, startQuaternion:rotation, sourcePosition:source});
  for (const t of [0, 1.35, 2.7, 4.9]) {
    const frame = intro.sample(t), facing = new THREE.Vector3(0,0,-1).applyQuaternion(frame.quaternion);
    assert.ok(facing.dot(frame.cameraPosition.clone().sub(frame.position).normalize()) > .995, `front faces camera at ${t}s`);
  }
  const hero = intro.sample(5.19), beginning = intro.sample(5.2), returning = intro.sample(5.9), end = intro.sample(intro.duration);
  assert.ok(hero.quaternion.angleTo(beginning.quaternion)<.01,'no rotation before camera return');
  assert.ok(returning.quaternion.angleTo(hero.quaternion) > .01, 'turn is gradual during return');
  assert.ok(end.quaternion.angleTo(rotation)<1e-7, 'gameplay begins at original heading');
  assert.ok(returning.cameraPosition.distanceTo(start)>10,'camera does not pass through the ship');
});
