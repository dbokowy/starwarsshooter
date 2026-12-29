import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { nextEncounter, levelTwoWave } from '../src/level-flow.js';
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
  assert.deepEqual(levelTwoWave(4), { fighters: 4, interceptors: 3, includeAlpha: true });
  assert.equal(levelTwoWave(5), null);
});
test('forced wave stays on the current level', () => {
  assert.deepEqual(nextEncounter(1, 6, 2), { level: 1, wave: 2 });
});
