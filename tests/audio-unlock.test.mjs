import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioUnlock } from '../src/audio-unlock.js';

test('a player gesture resumes suspended game audio and avoids duplicate resume calls', async () => {
  let calls=0, finish;
  const context={state:'suspended',resume(){calls++;return new Promise(resolve=>{finish=()=>{context.state='running';resolve();};});}};
  const unlock=createAudioUnlock(context);
  const first=unlock(), second=unlock();
  assert.equal(calls,1);finish();
  assert.equal(await first,true);assert.equal(await second,true);
  assert.equal(await unlock(),true);assert.equal(calls,1);
});

test('audio unlock retries after a blocked or interrupted resume', async () => {
  let calls=0;
  const context={state:'suspended',resume(){calls++;if(calls===1)return Promise.reject(new Error('blocked'));context.state='running';return Promise.resolve();}};
  const unlock=createAudioUnlock(context);
  assert.equal(await unlock(),false);assert.equal(await unlock(),true);
  context.state='interrupted';assert.equal(await unlock(),true);assert.equal(calls,3);
});
