import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as flow from '../src/level-flow.js';

test('three lives permit two wave retries and defeat on the third loss', () => {
  assert.equal(typeof flow.createLives, 'function');
  const lives = flow.createLives();
  assert.equal(lives.remaining, 3);
  assert.equal(lives.lose(), true); assert.equal(lives.remaining, 2);
  assert.equal(lives.lose(), false, 'a repeated death event cannot consume a second life');
  assert.equal(lives.revive(), true);
  assert.equal(lives.lose(), true); assert.equal(lives.remaining, 1);
  assert.equal(lives.revive(), true);
  assert.equal(lives.lose(), true); assert.equal(lives.remaining, 0);
  assert.equal(lives.revive(), false, 'the final loss cannot be revived');
  assert.equal(lives.lose(), false);
  lives.reset(); assert.equal(lives.remaining, 3);
  assert.equal(lives.lose(), true, 'a new map or campaign starts a new life');
});
