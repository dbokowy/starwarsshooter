import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { segmentHitsSphere } from '../src/swept-sphere.js';

test('fast motion cannot skip an asteroid and near misses remain safe', () => {
  const from={x:-40,y:0,z:0},to={x:40,y:0,z:0},center={x:0,y:0,z:0};
  assert.equal(segmentHitsSphere(from,to,center,10),true);
  assert.equal(segmentHitsSphere({...from,y:11},{...to,y:11},center,10),false);
  assert.equal(segmentHitsSphere(center,center,center,10),true);
  assert.equal(segmentHitsSphere(from,from,center,10),false);
});
