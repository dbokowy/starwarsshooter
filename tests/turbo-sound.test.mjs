import { strict as assert } from 'node:assert';
import { test } from 'node:test';

function fakeAudio(){return {isPlaying:false,events:[],setBuffer(value){this.buffer=value;return this},setLoop(value){this.loop=value;return this},setVolume(value){this.volume=value;return this},play(){this.isPlaying=true;this.events.push('play');return this},pause(){this.isPlaying=false;this.events.push('pause');return this},stop(){this.isPlaying=false;this.events.push('stop');return this}}}

test('turbo sound starts once per charge, pauses and resumes, and stops on end',async()=>{
  const {createTurboSound}=await import('../src/turbo-sound.js');const audio=fakeAudio(),sound=createTurboSound(()=>audio);
  sound.setBuffer({duration:7});assert.equal(audio.loop,false);assert.ok(audio.volume>0 && audio.volume<=1);assert.deepEqual(audio.events,[]);
  sound.setActive(true);sound.setActive(true);assert.deepEqual(audio.events,['play']);
  sound.setPaused(true);sound.setPaused(true);assert.deepEqual(audio.events,['play','pause']);
  sound.setPaused(false);sound.setPaused(false);assert.deepEqual(audio.events,['play','pause','play']);
  sound.setActive(false);sound.setActive(false);assert.deepEqual(audio.events,['play','pause','play','stop']);
  sound.setActive(true);assert.deepEqual(audio.events,['play','pause','play','stop','play']);
});

test('late loading does not play for a completed or paused turbo, but starts a still active one',async()=>{
  const {createTurboSound}=await import('../src/turbo-sound.js');
  const a=fakeAudio(),done=createTurboSound(()=>a);done.setActive(true);done.setActive(false);done.setBuffer({});assert.deepEqual(a.events,[]);
  const b=fakeAudio(),paused=createTurboSound(()=>b);paused.setActive(true);paused.setPaused(true);paused.setBuffer({});assert.deepEqual(b.events,[]);paused.setPaused(false);assert.deepEqual(b.events,['play']);
  const c=fakeAudio(),active=createTurboSound(()=>c);active.setActive(true);active.setBuffer({});assert.deepEqual(c.events,['play']);
});

test('a naturally completed clip is not restarted by a later pause and resume',async()=>{
  const {createTurboSound}=await import('../src/turbo-sound.js');const a=fakeAudio(),s=createTurboSound(()=>a);s.setBuffer({});s.setActive(true);a.isPlaying=false;s.setPaused(true);s.setPaused(false);assert.deepEqual(a.events,['play']);s.setActive(false);s.setActive(true);assert.deepEqual(a.events,['play','stop','play']);
});
