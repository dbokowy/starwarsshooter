import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAudioLevels } from '../src/audio-levels.js';
import { createLevelMusic } from '../src/level-music.js';

test('music and effects sliders independently use half their previous output', () => {
  const listener = { setMasterVolume(value) { this.volume = value; } };
  const music = { volume: 0, muted: false };
  const settings = { musicVolume: 1, sfxVolume: .5, musicMuted: false };
  applyAudioLevels(listener, music, settings);
  assert.equal(music.volume, .5);
  assert.equal(listener.volume, .25);
  assert.deepEqual(settings, { musicVolume: 1, sfxVolume: .5, musicMuted: false });
  applyAudioLevels(listener, music, { musicVolume: 0, sfxVolume: 1, musicMuted: true });
  assert.equal(music.volume, 0);
  assert.equal(listener.volume, .5);
  assert.equal(music.muted, true);
});

test('level transitions preserve music output and mute', () => {
  const listener = { setMasterVolume() {} };
  const audio = { muted: false, volume: 1, play() { return Promise.resolve(); }, pause() {}, load() {} };
  const music = createLevelMusic({ audio, urls: { 1: '/one.ogg', 2: '/two.ogg' } });
  applyAudioLevels(listener, audio, { musicVolume: .5, sfxVolume: 0, musicMuted: true });
  music.start();
  music.setLevel(2);
  assert.equal(audio.src, '/two.ogg');
  assert.equal(audio.volume, .25);
  assert.equal(audio.muted, true);
});
