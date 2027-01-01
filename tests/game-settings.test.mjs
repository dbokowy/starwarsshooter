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

test('radar visibility defaults to on and persists when changed', () => {
  assert.equal(settings.normalizeSettings({}).radarVisible, true);
  assert.equal(settings.normalizeSettings({radarVisible: false}).radarVisible, false);
  const memory={v:null,getItem(){return this.v},setItem(_k,v){this.v=v}};
  settings.saveSettings(memory, settings.normalizeSettings({radarVisible:false}));
  assert.equal(settings.loadSettings(memory).radarVisible, false);
});

test('key assignments reject reserved and already assigned keys', () => {
  const cfg=settings.normalizeSettings({});
  assert.equal(settings.assignKey(cfg,'yawLeft','Escape').ok,false);
  assert.equal(settings.assignKey(cfg,'yawLeft','KeyT').ok,false);
  assert.equal(settings.assignKey(cfg,'yawLeft','KeyW').ok,false);
  const changed=settings.assignKey(cfg,'yawLeft','KeyJ');assert.equal(changed.ok,true);assert.deepEqual(changed.settings.bindings.yawLeft,['KeyJ']);
  assert.deepEqual(cfg.bindings.yawLeft,['KeyA','ArrowLeft']);
});

test('space fires torpedoes and R retains vertical flight with migration of prior defaults', () => {
  const defaults=settings.normalizeSettings({});
  assert.deepEqual(defaults.bindings.turbo,['KeyF']);assert.deepEqual(defaults.bindings.torpedo,['Space']);assert.deepEqual(defaults.bindings.up,['KeyR']);
  const prior=settings.normalizeSettings({bindings:{up:['Space'],torpedo:['KeyR'],turbo:['KeyF'],pitchUp:['KeyJ']}});
  assert.deepEqual(prior.bindings.torpedo,['Space']);assert.deepEqual(prior.bindings.up,['KeyR']);assert.deepEqual(prior.bindings.pitchUp,['KeyJ']);
  assert.deepEqual(settings.normalizeSettings(prior),prior,'migration is idempotent');
  const older=settings.normalizeSettings({bindings:{up:['Space'],turbo:['KeyR'],pitchUp:['KeyJ']}});
  assert.deepEqual(older.bindings.turbo,['KeyF']);assert.deepEqual(older.bindings.torpedo,['Space']);assert.deepEqual(older.bindings.up,['KeyR']);
});

test('migration preserves unrelated custom keys and explicitly customized torpedo keys', () => {
  const custom=settings.normalizeSettings({bindings:{up:['KeyU'],torpedo:['KeyV'],yawLeft:['KeyJ']}});
  assert.deepEqual(custom.bindings.up,['KeyU']);assert.deepEqual(custom.bindings.torpedo,['KeyV']);assert.deepEqual(custom.bindings.yawLeft,['KeyJ']);
  const occupied=settings.normalizeSettings({bindings:{yawLeft:['KeyR'],pitchUp:['KeyJ']}});
  assert.deepEqual(occupied.bindings.yawLeft,['KeyR']);assert.deepEqual(occupied.bindings.pitchUp,['KeyJ']);
  assert.deepEqual(occupied.bindings.torpedo,['Space']);assert.deepEqual(occupied.bindings.up,[]);
  const explicitSpace=settings.normalizeSettings({bindings:{up:['KeyU'],torpedo:['KeyV'],yawLeft:['Space']}});
  assert.deepEqual(explicitSpace.bindings.yawLeft,['Space']);assert.deepEqual(explicitSpace.bindings.torpedo,['KeyV']);
  const rebound=settings.assignKey(settings.assignKey(settings.normalizeSettings({}),'up','KeyU').settings,'torpedo','KeyR').settings;
  assert.deepEqual(settings.normalizeSettings(rebound).bindings.torpedo,['KeyR'],'new custom R binding is not migrated again');
});

test('difficulty provides higher accuracy with higher difficulty', () => {
  assert.ok(settings.difficultySpread('easy') > settings.difficultySpread('normal'));
  assert.ok(settings.difficultySpread('normal') > settings.difficultySpread('hard'));
  assert.equal(settings.difficultySpread('unknown'),settings.difficultySpread('normal'));
  assert.ok(settings.cruiserAimMultiplier('easy') > settings.cruiserAimMultiplier('normal'));
  assert.ok(settings.cruiserAimMultiplier('normal') > settings.cruiserAimMultiplier('hard'));
});
