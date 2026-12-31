import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createTorpedoLaunchSound } from '../src/torpedo-launch-sound.js';

test('launch effect uses two reusable voices and respects the audio context', () => {
  const voices=[]; let running=false;
  const sound=createTorpedoLaunchSound(()=>{const a={isPlaying:false,plays:0,
    setBuffer(b){this.buffer=b},setLoop(b){this.loop=b},setVolume(v){this.volume=v},
    play(){this.isPlaying=true;this.plays++}};voices.push(a);return a},()=>running);
  assert.equal(sound.play(),false);sound.setBuffer({});sound.setBuffer({});
  assert.equal(voices.length,2);assert.equal(sound.play(),false);
  running=true;assert.equal(sound.play(),true);assert.equal(sound.play(),true);assert.equal(sound.play(),false);
  assert.ok(voices.every(v=>!v.loop && v.volume>0 && v.volume<=1));
  voices[0].isPlaying=false;assert.equal(sound.play(),true);assert.equal(voices[0].plays,2);
});

test('the bundled rocket ignition is a short non-silent PCM clip', () => {
  const data=readFileSync('public/assets/torpedo-launch.wav');
  assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.toString('ascii',8,12),'WAVE');
  assert.equal(data.readUInt16LE(22),1);assert.equal(data.readUInt16LE(34),16);
  const rate=data.readUInt32LE(24),samples=(data.length-44)/2;
  assert.ok(samples/rate>=.5 && samples/rate<=2);
  let peak=0;for(let i=44;i+1<data.length;i+=2)peak=Math.max(peak,Math.abs(data.readInt16LE(i)));
  assert.ok(peak>4000 && peak<32767);
});
