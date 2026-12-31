import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createPausableScheduler } from '../src/pausable-scheduler.js';

test('paused wave timers retain their remaining time and cancelled timers never fire',()=>{
 let now=0,id=0;const tasks=new Map(),events=[];
 const clock={now:()=>now,setTimer:(fn,delay)=>{tasks.set(++id,{fn,at:now+delay});return id},clearTimer:key=>tasks.delete(key)};
 function advance(ms){now+=ms;for(const [key,task] of [...tasks])if(task.at<=now){tasks.delete(key);task.fn()}}
 const scheduler=createPausableScheduler(clock);
 scheduler.set(()=>events.push('wave'),10000);const cancelled=scheduler.set(()=>events.push('cancelled'),5000);
 advance(2000);scheduler.pause();scheduler.clear(cancelled);advance(20000);assert.deepEqual(events,[]);
 scheduler.resume();advance(7999);assert.deepEqual(events,[]);advance(1);assert.deepEqual(events,['wave']);
});
