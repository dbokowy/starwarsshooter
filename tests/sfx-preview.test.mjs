import test from 'node:test';
import assert from 'node:assert/strict';
import { createSfxPreview } from '../src/sfx-preview.js';

test('preview reuses one game sound without overlapping voices and stops on close', async () => {
  const context = { state:'running' }, voices=[];
  const preview=createSfxPreview({ context, createAudio:()=>{const voice={isPlaying:false, setBuffer(b){this.buffer=b},setVolume(v){this.volume=v},play(){this.isPlaying=true;this.plays=(this.plays||0)+1},stop(){this.isPlaying=false}};voices.push(voice);return voice} });
  assert.equal(await preview.play(),false);
  preview.setBuffer('shot');assert.equal(await preview.play(),true);assert.equal(await preview.play(),false);
  assert.equal(voices.length,1);assert.equal(voices[0].buffer,'shot');assert.equal(voices[0].volume,.3);
  preview.stop();assert.equal(voices[0].isPlaying,false);assert.equal(await preview.play(),true);assert.equal(voices[0].plays,2);
});

test('closing settings cancels a preview waiting for the audio context', async () => {
  let resume;const context={state:'suspended',resume:()=>new Promise(resolve=>{resume=resolve})};
  let played=0;const preview=createSfxPreview({context,createAudio:()=>({setBuffer(){},setVolume(){},play(){played++}})});
  preview.setBuffer('shot');const waiting=preview.play();preview.stop();context.state='running';resume();
  assert.equal(await waiting,false);assert.equal(played,0);
});
