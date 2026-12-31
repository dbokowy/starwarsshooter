import test from 'node:test';
import assert from 'node:assert/strict';
import { createPausableScheduler } from '../src/pausable-scheduler.js';
import { scheduleWaveRetry, RESPAWN_DELAY_MS, RESPAWN_WAVE_DELAY_MS } from '../src/respawn-flow.js';

function clock() {
  let time=0, id=0; const pending=new Map();
  const scheduler=createPausableScheduler({now:()=>time,setTimer:(fn,delay)=>{const key=++id;pending.set(key,{fn,at:time+delay});return key},clearTimer:key=>pending.delete(key)});
  async function advance(ms) {
    const target=time+ms;
    while(true){const next=[...pending].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>target)break;time=next[1].at;pending.delete(next[0]);next[1].fn();await Promise.resolve();await Promise.resolve();}
    time=target;await Promise.resolve();await Promise.resolve();
  }
  return {scheduler,advance};
}

test('after death the player respawns first and the same wave waits at least five more seconds', async()=>{
  const c=clock(),events=[];
  scheduleWaveRetry({scheduler:c.scheduler,isValid:()=>true,onRespawn:()=>{events.push('respawn');return true},onWave:()=>events.push('wave'),onError:e=>{throw e}});
  assert.ok(RESPAWN_DELAY_MS>=2000);assert.ok(RESPAWN_WAVE_DELAY_MS>=5000);
  await c.advance(RESPAWN_DELAY_MS-1);assert.deepEqual(events,[]);
  await c.advance(1);assert.deepEqual(events,['respawn']);
  await c.advance(RESPAWN_WAVE_DELAY_MS-1);assert.deepEqual(events,['respawn']);
  await c.advance(1);assert.deepEqual(events,['respawn','wave']);
});

test('the preparation delay pauses with settings and cancellation prevents a stale wave', async()=>{
  const c=clock(),events=[];
  const retry=scheduleWaveRetry({scheduler:c.scheduler,isValid:()=>true,onRespawn:()=>{events.push('respawn');return true},onWave:()=>events.push('wave'),onError:e=>{throw e}});
  await c.advance(RESPAWN_DELAY_MS+1000);c.scheduler.pause();await c.advance(20000);
  assert.deepEqual(events,['respawn']);c.scheduler.resume();await c.advance(RESPAWN_WAVE_DELAY_MS-1001);assert.deepEqual(events,['respawn']);
  retry.cancel();await c.advance(50000);assert.deepEqual(events,['respawn']);
});

test('cancellation during asynchronous respawn never schedules the wave', async()=>{
  const c=clock(),events=[];let finish;
  const retry=scheduleWaveRetry({scheduler:c.scheduler,isValid:()=>true,onRespawn:()=>new Promise(resolve=>{finish=resolve}),onWave:()=>events.push('wave'),onError:e=>{throw e}});
  await c.advance(RESPAWN_DELAY_MS);retry.cancel();finish(true);await Promise.resolve();await Promise.resolve();await c.advance(60000);
  assert.deepEqual(events,[]);
});

test('changing map or game state invalidates an already scheduled retry', async()=>{
  const c=clock(),events=[];let valid=true;
  scheduleWaveRetry({scheduler:c.scheduler,isValid:()=>valid,onRespawn:()=>{events.push('respawn');return true},onWave:()=>events.push('wave'),onError:e=>{throw e}});
  await c.advance(RESPAWN_DELAY_MS);assert.deepEqual(events,['respawn']);
  valid=false;await c.advance(RESPAWN_WAVE_DELAY_MS);assert.deepEqual(events,['respawn']);
});

test('failed respawn does not start a wave and reports the error once', async()=>{
  const c=clock(),events=[];
  scheduleWaveRetry({scheduler:c.scheduler,isValid:()=>true,onRespawn:()=>{throw new Error('load failed')},onWave:()=>events.push('wave'),onError:e=>events.push(e.message)});
  await c.advance(RESPAWN_DELAY_MS+RESPAWN_WAVE_DELAY_MS+1);assert.deepEqual(events,['load failed']);
});
