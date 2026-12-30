import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { nextEncounter, levelTwoWave } from '../src/level-flow.js';
import * as flow from '../src/level-flow.js';

test('both levels leave the same ten-second interval before the first wave', () => {
  assert.equal(flow.FIRST_WAVE_DELAY_MS, 10000);
});

test('level-two reinforcements have seven seconds to arrive before the next wave', () => {
  assert.equal(flow.reinforcementDelay(2, 10000), 3000);
  assert.equal(flow.reinforcementDelay(2, 3000), 0);
  assert.equal(flow.reinforcementDelay(1, 10000), null);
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
test('level two progresses through four increasingly challenging waves', () => {
  assert.deepEqual(nextEncounter(2, 1), { level: 2, wave: 2 });
  assert.deepEqual(nextEncounter(2, 2), { level: 2, wave: 3 });
  assert.deepEqual(nextEncounter(2, 3), { level: 2, wave: 4 });
  assert.equal(nextEncounter(2, 4), null);
  assert.deepEqual(levelTwoWave(1), { fighters: 3, interceptors: 1, includeAlpha: false });
  assert.deepEqual(levelTwoWave(2), { fighters: 3, interceptors: 2, includeAlpha: false });
  assert.deepEqual(levelTwoWave(3), { fighters: 5, interceptors: 3, includeAlpha: false });
  assert.deepEqual(levelTwoWave(4), { fighters: 4, interceptors: 2, includeAlpha: false, includeShuttle: true });
  assert.equal(levelTwoWave(5), null);
});
test('forced wave stays on the current level', () => {
  assert.deepEqual(nextEncounter(1, 6, 2), { level: 1, wave: 2 });
});
