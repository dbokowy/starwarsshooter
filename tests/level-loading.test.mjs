import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareLevelAssets, LEVEL_TWO_LOADING_TIPS, LEVEL_TWO_MIN_LOADING_MS, getLevelTwoLoadingTip } from '../src/level-loading.js';
import { createTorpedoPreloader } from '../src/torpedo-preload.js';

test('level loading waits for P-07 readiness and shares the request', async () => {
  let release, calls = 0;
  const delayed = new Promise(resolve => { release = resolve; });
  const torpedoes = {ready:false, setAsset(asset){this.ready=!!asset;}};
  const preload = createTorpedoPreloader({torpedoes, load:() => {calls++;return delayed;}});
  const first = preload(), second = preload();
  let finished = false;
  const transition = prepareLevelAssets([{name:'torpeda P-07',load:preload}],()=>{}).then(()=>{finished=true;});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(calls,1); assert.equal(finished,false); assert.equal(torpedoes.ready,false);
  release({create(){}}); await Promise.all([first,second,transition]);
  assert.equal(torpedoes.ready,true); assert.equal(finished,true);
  await preload(); assert.equal(calls,1,'returning to the map reuses the loaded model');
});

test('a failed P-07 load blocks the level and can be retried', async () => {
  let calls=0;
  const torpedoes={ready:false,setAsset(asset){this.ready=!!asset;}};
  const preload=createTorpedoPreloader({torpedoes,load:async()=>{if(++calls===1)throw Error('missing');return {create(){}};}});
  await assert.rejects(prepareLevelAssets([{name:'torpeda P-07',load:preload}]),/torpeda P-07/);
  assert.equal(torpedoes.ready,false);
  await prepareLevelAssets([{name:'torpeda P-07',load:preload}]);
  assert.equal(torpedoes.ready,true);assert.equal(calls,2);
});

test('level two selects one concise, level-specific hint and leaves time to read it', () => {
  assert.ok(LEVEL_TWO_LOADING_TIPS.length >= 3);
  assert.ok(LEVEL_TWO_LOADING_TIPS.every(tip => tip.length <= 95 && !tip.includes('\n')));
  assert.equal(getLevelTwoLoadingTip(() => 0), LEVEL_TWO_LOADING_TIPS[0]);
  assert.equal(getLevelTwoLoadingTip(() => .999), LEVEL_TWO_LOADING_TIPS.at(-1));
  assert.ok(LEVEL_TWO_LOADING_TIPS.some(tip => /Lambda/.test(tip)));
  assert.ok(LEVEL_TWO_LOADING_TIPS.some(tip => /wrak|złom/i.test(tip)));
  assert.ok(LEVEL_TWO_LOADING_TIPS.some(tip => /dział|krążownik/i.test(tip)));
  assert.ok(LEVEL_TWO_MIN_LOADING_MS >= 4000);
});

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
