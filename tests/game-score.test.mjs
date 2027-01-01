import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunStats, rankEntries } from '../src/game-score.js';

test('scoring counts maps, waves, player kills, laser accuracy and deaths', () => {
  const stats = createRunStats(); stats.mapCompleted(1); stats.mapCompleted(1); stats.waveCompleted();
  stats.shot(4); stats.hit(); stats.hit(); stats.kill(); stats.death();
  const result = stats.result(false);
  assert.equal(result.maps, 1); assert.equal(result.waves, 1); assert.equal(result.kills, 1);
  assert.equal(result.deaths, 1); assert.equal(result.accuracy, 50);
  assert.equal(result.score, 5350);
});

test('ranking sorts scores without accepting empty names or malformed results', () => {
  const list = rankEntries([{name:' B ', score:200}, {name:'A', score:900}, {name:' ',score:1000}, {name:'C',score:NaN}]);
  assert.deepEqual(list.map(e=>e.name), ['A','B']);
});
