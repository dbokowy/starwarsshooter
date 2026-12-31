import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as captions from '../src/level-flow.js';

test('new enemy close-ups identify the actual model and omit unknown types', () => {
  assert.equal(typeof captions.enemyPresentationName, 'function');
  assert.equal(captions.enemyPresentationName('fighter'), 'TIE Fighter');
  assert.equal(captions.enemyPresentationName('patrol'), 'TIE/ln Fighter');
  assert.equal(captions.enemyPresentationName('interceptor'), 'TIE Interceptor');
  assert.equal(captions.enemyPresentationName('alpha-wing'), 'TIE Advanced x1');
  assert.equal(captions.enemyPresentationName('shuttle'), 'Prom klasy Lambda');
  assert.equal(captions.enemyPresentationName('unknown'), '');
});

test('enemy caption is limited to the active model close-up', () => {
  assert.equal(typeof captions.enemyPresentationCaption, 'function');
  const active = { type: 'shuttle', now: 100, until: 4000, followingWave: false, playing: true, loading: false };
  assert.equal(captions.enemyPresentationCaption(active), 'Prom klasy Lambda');
  assert.equal(captions.enemyPresentationCaption({ ...active, followingWave: true }), '');
  assert.equal(captions.enemyPresentationCaption({ ...active, now: 4000 }), '');
  assert.equal(captions.enemyPresentationCaption({ ...active, playing: false }), '');
  assert.equal(captions.enemyPresentationCaption({ ...active, loading: true }), '');
  assert.equal(captions.enemyPresentationCaption({ ...active, type: null }), '');
});
