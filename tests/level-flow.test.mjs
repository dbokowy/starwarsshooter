import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { nextEncounter, levelTwoWave } from '../src/level-flow.js';
import * as levelFlow from '../src/level-flow.js';

test('the first-level cruiser is unlocked only after the fourth wave has actually begun', () => {
  assert.equal(typeof levelFlow.cruiserWaveUnlocked, 'function');
  for (const activeWave of [0, 1, 2, 3]) assert.equal(levelFlow.cruiserWaveUnlocked(1, activeWave), false);
  for (const activeWave of [4, 5, 6]) assert.equal(levelFlow.cruiserWaveUnlocked(1, activeWave), true);
  assert.equal(levelFlow.cruiserWaveUnlocked(2, 4), false, 'the first-level attack does not run on level two');
});

test('Death Star fire is unlocked only after the third level-two wave has actually begun', () => {
  assert.equal(typeof levelFlow.deathStarWaveUnlocked, 'function');
  for (const activeWave of [0, 1, 2]) assert.equal(levelFlow.deathStarWaveUnlocked(2, activeWave), false);
  for (const activeWave of [3, 4]) assert.equal(levelFlow.deathStarWaveUnlocked(2, activeWave), true);
  assert.equal(levelFlow.deathStarWaveUnlocked(1, 6), false);
});
test('level-two imperial cruiser gameplay fire starts at wave three without affecting level one', () => {
  for (const wave of [0,1,2]) assert.equal(levelFlow.levelTwoImperialFireUnlocked(2,wave),false);
  for (const wave of [3,4,5,6]) assert.equal(levelFlow.levelTwoImperialFireUnlocked(2,wave),true);
  assert.equal(levelFlow.levelTwoImperialFireUnlocked(1,6),false);
});
import * as flow from '../src/level-flow.js';

test('retry after a loss restarts the current map while victory restarts the campaign', () => {
  assert.equal(flow.resultRetryLevel(1, true), 1);
  assert.equal(flow.resultRetryLevel(2, true), 2);
  assert.equal(flow.resultRetryLevel(2, false), 1);
});

test('both levels leave the same ten-second interval before the first wave', () => {
  assert.equal(flow.FIRST_WAVE_DELAY_MS, 10000);
});

test('level-two reinforcements have seven seconds to arrive before the next wave', () => {
  assert.equal(flow.reinforcementDelay(2, 10000), 3000);
  assert.equal(flow.reinforcementDelay(2, 3000), 0);
  assert.equal(flow.reinforcementDelay(1, 10000), null);
  assert.equal(flow.reinforcementDelay(1, 10000, 3), null);
  assert.equal(flow.reinforcementDelay(1, 10000, 4), 3000);
  assert.equal(flow.reinforcementDelay(1, 10000, 6), 3000);
});

test('the level-two Lambda gets one presentation without replaying first-level enemy introductions', () => {
  assert.equal(typeof flow.presentationTypes, 'function');
  const seen = new Set(['fighter', 'interceptor']);
  assert.deepEqual(flow.presentationTypes(1, ['fighter', 'alpha-wing'], seen), ['alpha-wing']);
  assert.deepEqual(flow.presentationTypes(2, ['patrol', 'interceptor', 'shuttle', 'shuttle'], seen), ['shuttle']);
  seen.add('shuttle');
  assert.deepEqual(flow.presentationTypes(2, ['shuttle', 'patrol'], seen), []);
});

test('presentation camera converges promptly at both high and low frame rates', () => {
  assert.equal(typeof flow.presentationBlend, 'function');
  for (const delta of [1 / 60, .2, .5]) {
    let remaining = 1;
    for (let time = 0; time < 1; time += delta) remaining *= 1 - flow.presentationBlend(delta);
    assert.ok(remaining < .05, `camera converges with frame delta ${delta}`);
  }
});
test('level one progresses through six waves then enters level two', () => {
  assert.deepEqual(nextEncounter(1, 5), { level: 1, wave: 6 });
  assert.deepEqual(nextEncounter(1, 6), { level: 2, wave: 1 });
});
test('first-level late waves grow with one wingman and keep the final Advanced fighter', () => {
  assert.deepEqual(flow.debugWave(1,3),{fighters:3,interceptors:0,includeAlpha:false,includeShuttle:false});
  assert.deepEqual(flow.debugWave(1,4),{fighters:3,interceptors:2,includeAlpha:false,includeShuttle:false});
  assert.deepEqual(flow.debugWave(1,5),{fighters:3,interceptors:3,includeAlpha:false,includeShuttle:false});
  assert.deepEqual(flow.debugWave(1,6),{fighters:4,interceptors:3,includeAlpha:true,includeShuttle:false});
});
test('level two progresses through six increasingly challenging waves before victory', () => {
  for(let wave=1;wave<6;wave++) assert.deepEqual(nextEncounter(2,wave), {level:2,wave:wave+1});
  assert.equal(nextEncounter(2, 6), null);
  assert.deepEqual(levelTwoWave(1), { fighters: 3, interceptors: 1, includeAlpha: false });
  assert.deepEqual(levelTwoWave(2), { fighters: 3, interceptors: 2, includeAlpha: false });
  assert.deepEqual(levelTwoWave(3), { fighters: 4, interceptors: 2, includeAlpha: false });
  assert.deepEqual(levelTwoWave(4), { fighters: 4, interceptors: 3, includeAlpha: false });
  assert.deepEqual(levelTwoWave(5), { fighters: 5, interceptors: 3, includeAlpha: true });
  assert.deepEqual(levelTwoWave(6), { fighters: 4, interceptors: 2, includeAlpha: false, includeShuttle: true });
  assert.equal(levelTwoWave(7), null);
});
test('forced wave stays on the current level', () => {
  assert.deepEqual(nextEncounter(1, 6, 2), { level: 1, wave: 2 });
});
