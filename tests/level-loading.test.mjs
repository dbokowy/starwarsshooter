import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareLevelAssets } from '../src/level-loading.js';

test('loading waits for every scene asset and reports completed work', async () => {
  let release; const progress = [];
  const delayed = new Promise(resolve => { release = resolve; });
  let done = false;
  const pending = prepareLevelAssets([{ name: 'wreck', load: () => delayed }, { name: 'fleet', load: async () => 1 }], (completed, total) => progress.push([completed, total])).then(() => { done = true; });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(done, false); assert.deepEqual(progress, [[1, 2]]);
  release(); await pending; assert.equal(done, true); assert.deepEqual(progress, [[1, 2], [2, 2]]);
});

test('loading waits for all attempts before reporting named failures', async () => {
  let release; const delayed = new Promise(resolve => { release = resolve; }); let done = false;
  const pending = prepareLevelAssets([{ name: 'nebula', load: async () => { throw Error('missing'); } }, { name: 'wreck', load: () => delayed }], () => {}).catch(error => { done = true; return error; });
  await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(done, false);
  release(); const error = await pending; assert.match(error.message, /nebula/); assert.equal(done, true);
});
