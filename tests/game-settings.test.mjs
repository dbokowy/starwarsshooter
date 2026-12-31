import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as settings from '../src/game-settings.js';

test('settings validate, clamp and round-trip without losing defaults', () => {
  const initial=settings.normalizeSettings({musicVolume:7,sfxVolume:-3,brightness:3,lighting:.1,difficulty:'hard',musicMuted:true,bindings:{yawLeft:['KeyJ']}});
  assert.equal(initial.musicVolume,1); assert.equal(initial.sfxVolume,0); assert.equal(initial.brightness,1.5); assert.equal(initial.lighting,.4);
  assert.equal(initial.difficulty,'hard'); assert.equal(initial.musicMuted,true); assert.deepEqual(initial.bindings.yawLeft,['KeyJ']);
  assert.deepEqual(initial.bindings.pitchUp,['KeyW','ArrowUp']);
  const memory={v:null,getItem(){return this.v},setItem(_k,v){this.v=v}};
  settings.saveSettings(memory,initial); assert.deepEqual(settings.loadSettings(memory),initial);
  memory.v='not json';assert.deepEqual(settings.loadSettings(memory),settings.normalizeSettings({}));
});

test('key assignments reject reserved and already assigned keys', () => {
  const cfg=settings.normalizeSettings({});
  assert.equal(settings.assignKey(cfg,'yawLeft','Escape').ok,false);
  assert.equal(settings.assignKey(cfg,'yawLeft','KeyT').ok,false);
  assert.equal(settings.assignKey(cfg,'yawLeft','KeyW').ok,false);
  const changed=settings.assignKey(cfg,'yawLeft','KeyJ');assert.equal(changed.ok,true);assert.deepEqual(changed.settings.bindings.yawLeft,['KeyJ']);
  assert.deepEqual(cfg.bindings.yawLeft,['KeyA','ArrowLeft']);
});

test('turbo moves to F and torpedoes use R without overwriting older custom bindings', () => {
  assert.deepEqual(settings.normalizeSettings({}).bindings.turbo, ['KeyF']);
  assert.deepEqual(settings.normalizeSettings({}).bindings.torpedo, ['KeyR']);
  const prior = settings.normalizeSettings({bindings:{turbo:['KeyR'],pitchUp:['KeyJ']}});
  assert.deepEqual(prior.bindings.turbo,['KeyF']); assert.deepEqual(prior.bindings.torpedo,['KeyR']);
  const old = settings.normalizeSettings({bindings:{yawLeft:['KeyR'],pitchUp:['KeyJ']}});
  assert.deepEqual(old.bindings.yawLeft,['KeyR']);
  assert.deepEqual(old.bindings.pitchUp,['KeyJ']);
  assert.deepEqual(old.bindings.turbo,['KeyF']); assert.deepEqual(old.bindings.torpedo,[]);
  assert.equal(settings.assignKey(old,'turbo','KeyY').ok,true);
});

test('difficulty provides higher accuracy with higher difficulty', () => {
  assert.ok(settings.difficultySpread('easy') > settings.difficultySpread('normal'));
  assert.ok(settings.difficultySpread('normal') > settings.difficultySpread('hard'));
  assert.equal(settings.difficultySpread('unknown'),settings.difficultySpread('normal'));
  assert.ok(settings.cruiserAimMultiplier('easy') > settings.cruiserAimMultiplier('normal'));
  assert.ok(settings.cruiserAimMultiplier('normal') > settings.cruiserAimMultiplier('hard'));
});
