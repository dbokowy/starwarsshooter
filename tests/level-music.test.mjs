import test from 'node:test';
import assert from 'node:assert/strict';
import { createLevelMusic } from '../src/level-music.js';

function fakeAudio() {
  return { src:'', muted:false, volume:.7, loop:false, preload:'', plays:0, pauses:0, loads:0,
    play(){this.plays++;return Promise.resolve()}, pause(){this.pauses++}, load(){this.loads++} };
}
test('music selects each level and changes back on campaign restart', async () => {
  const audio=fakeAudio(), music=createLevelMusic({audio, urls:{1:'/level1.ogg',2:'/level2.m4a'}});
  music.start(); assert.equal(audio.src,'/level1.ogg'); assert.equal(audio.plays,0); assert.equal(audio.loop,true);
  music.play(true); assert.equal(audio.plays,1);
  music.setLevel(2); assert.equal(audio.src,'/level2.m4a'); assert.equal(audio.plays,2); assert.equal(audio.pauses,1);
  music.setLevel(2); assert.equal(audio.loads,2);
  music.setLevel(1); assert.equal(audio.src,'/level1.ogg'); assert.equal(audio.plays,3);
});
test('switching tracks obeys mute and a change before first load selects the right level', () => {
  const audio=fakeAudio(), music=createLevelMusic({audio, urls:{1:'/level1.ogg',2:'/level2.m4a'}});
  music.setLevel(2); audio.muted=true; music.start(); music.play(true);
  assert.equal(audio.src,'/level2.m4a'); assert.equal(audio.plays,0);
  audio.muted=false; music.play(true); assert.equal(audio.plays,1);
  audio.muted=true; music.setLevel(1); assert.equal(audio.plays,1); assert.equal(audio.src,'/level1.ogg');
});
