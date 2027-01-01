import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultCampaign, validateCampaign, nextPlannedEncounter, encounterTypes } from '../src/campaign-plan.js';

test('default plan preserves both six-wave campaigns and the Lambda escort', () => {
  const plan = defaultCampaign();
  assert.equal(validateCampaign(plan).ok, true);
  assert.equal(plan.maps[0].waves.length, 6);
  assert.equal(plan.maps[1].waves.length, 6);
  const { fighters, interceptors, advanced, shuttles, wingmen } = plan.maps[1].waves[5];
  assert.deepEqual({ fighters, interceptors, advanced, shuttles, wingmen }, { fighters: 4, interceptors: 2, advanced: 2, shuttles: 1, wingmen: 2 });
  assert.equal(plan.maps[0].waves[2].pickups, true);
  assert.equal(plan.maps[0].waves[0].torpedoes, false);
});

test('wave counts control progression across maps without permitting invalid formations', () => {
  const plan = defaultCampaign(); plan.maps[0].waves.length = 2; plan.maps[1].waves.length = 1;
  assert.deepEqual(nextPlannedEncounter(plan, 1, 1), {level:1, wave:2});
  assert.deepEqual(nextPlannedEncounter(plan, 1, 2), {level:2, wave:1});
  assert.equal(nextPlannedEncounter(plan, 2, 1), null);
  plan.maps[0].waves[0].fighters = 20;
  assert.equal(validateCampaign(plan).ok, false);
});

test('malformed imports do not silently become valid configurations', () => {
  const plan = defaultCampaign(); plan.maps[1].waves[0].pickups = 'false';
  assert.equal(validateCampaign(plan).ok, false);
  assert.equal(validateCampaign({ maps: [] }).ok, false);
});

test('configured types have exact counts without implicit shuttle escorts or replacement fighters', () => {
  const wave = { fighters: 2, interceptors: 1, advanced: 3, shuttles: 1 };
  assert.deepEqual(encounterTypes(wave, 1), ['shuttle', 'alpha-wing', 'alpha-wing', 'alpha-wing', 'fighter', 'fighter', 'interceptor']);
  assert.deepEqual(encounterTypes(wave, 2).slice(-3), ['patrol', 'patrol', 'interceptor']);
});
