import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createEngineMalfunction } from '../src/player-engine-malfunction.js';
import * as THREE from 'three';
import { createServer } from 'vite';

test('engine failures require more than 60% damage and become more frequent above 80%', () => {
  const normal = createEngineMalfunction(4, () => .5);
  for (let t = 0; t < 30; t += .05) assert.equal(normal.update(.05, .4).intensity, 0);
  const count = health => {
    const effect = createEngineMalfunction(4, () => .5); let starts = 0, prior = false;
    for (let i = 0; i < 2400; i++) {
      const state = effect.update(.05, health), active = state.engineIndex >= 0;
      if (active && !prior) starts++;
      prior = active;
    }
    return starts;
  };
  const damaged = count(.39), critical = count(.19);
  assert.ok(damaged > 0 && critical >= damaged * 1.5, `${damaged} vs ${critical}`);
  assert.equal(count(.8), 0);
});

test('engine failures start twice as often at both damage tiers while lasting half a second', () => {
  for (const [health, expectedGap] of [[.39, 5.5], [.19, 2.25]]) {
    const effect = createEngineMalfunction(4, () => .5), starts = [], durations = [];
    let wasActive = false, started = 0;
    for (let i = 0; i < 25000 && starts.length < 5; i++) {
      const time = i * .01, active = effect.update(.01, health).engineIndex >= 0;
      if (active && !wasActive) { starts.push(time); started = time; }
      if (!active && wasActive) durations.push(time - started);
      wasActive = active;
    }
    assert.equal(starts.length, 5);
    for (let i = 1; i < starts.length; i++) assert.ok(Math.abs((starts[i] - starts[i - 1]) - expectedGap) < .04, `damage tier ${health} retains twice the prior start frequency`);
    for (const duration of durations) assert.ok(Math.abs(duration - .5) < .03, 'the fault itself still lasts half a second');
  }
});

test('player engine failures start 1.5 times as often without changing their duration', () => {
  for (const [health, oldGap] of [[.39, 5.5], [.19, 2.25]]) {
    const effect = createEngineMalfunction(4, () => .5, 1.5), starts = [], durations = [];
    let activeBefore = false, started = 0;
    for (let i = 0; i < 25000 && starts.length < 5; i++) {
      const time = i * .01, active = effect.update(.01, health).engineIndex >= 0;
      if (active && !activeBefore) { starts.push(time); started = time; }
      if (!active && activeBefore) durations.push(time - started);
      activeBefore = active;
    }
    assert.equal(starts.length, 5);
    for (let i = 1; i < starts.length; i++) assert.ok(Math.abs((starts[i]-starts[i-1])-oldGap/1.5)<.04);
    for (const duration of durations) assert.ok(Math.abs(duration-.5)<.03);
  }
});

test('the player uses the faster engine-failure frequency', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  const previous = Math.random;
  try {
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    Math.random = () => .5;
    const player = new PlayerController({}, new THREE.Scene(), { baseSpeed: 4.6, boostMultiplier: 26, maxHealth: 100, flameOffsets: [new THREE.Vector3()] }, {}, {});
    const starts = []; let activeBefore = false;
    for (let i = 0; i < 2000 && starts.length < 3; i++) {
      const active = player.engineMalfunction.update(.01, .39).engineIndex >= 0;
      if (active && !activeBefore) starts.push(i * .01);
      activeBefore = active;
    }
    assert.equal(starts.length, 3);
    assert.ok(Math.abs(starts[1] - starts[0] - 5.5 / 1.5) < .04);
  } finally { Math.random = previous; await server.close(); }
});

test('one engine flickers for half a second with a gentle fade and clears on repair', () => {
  const effect = createEngineMalfunction(4, () => .25);
  let state;
  for (let i = 0; i < 1500; i++) { state = effect.update(.01, .3); if (state.intensity > .99) break; }
  assert.ok(state.intensity > .99 && state.engineIndex >= 0 && state.engineIndex < 4);
  const affected = state.engineIndex;
  for (let i = 0; i < 25; i++) { state = effect.update(.01, .3); assert.equal(state.engineIndex, affected); }
  for (let i = 0; i < 40; i++) state = effect.update(.01, .3);
  assert.equal(state.engineIndex, -1);
  for (let i = 0; i < 1500; i++) { state = effect.update(.01, .3); if (state.intensity > 0) break; }
  assert.ok(state.intensity > 0);
  state = effect.update(.01, .5);
  assert.equal(state.intensity, 0); assert.equal(state.engineIndex, -1);
});

test('failures choose varied engines and irregular intervals at both common frame rates', () => {
  for (const dt of [1 / 30, 1 / 120]) {
    let seed = 41;
    const effect = createEngineMalfunction(4, () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
    const starts = [], engines = new Set(); let previous = -1;
    for (let t = 0; t < 180; t += dt) {
      const state = effect.update(dt, .19);
      if (state.engineIndex >= 0 && previous < 0) { starts.push(t); engines.add(state.engineIndex); }
      previous = state.engineIndex;
    }
    const intervals = starts.slice(1).map((t, i) => t - starts[i]);
    assert.ok(engines.size >= 3, 'failures are not limited to one engine');
    assert.ok(Math.max(...intervals) - Math.min(...intervals) > 1, 'intervals vary');
  }
});

test('only the affected exhaust turns red and shortens, and normal colors return', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  const previous = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
    const { EngineFlames } = await server.ssrLoadModule('/src/effects.ts');
    const root = new THREE.Object3D(), offsets = [-1, -1, 1, 1].map(x => new THREE.Vector3(x, 0, 0));
    const flames = new EngineFlames(root, offsets); flames.attach();
    flames.update(60, 4.6, 26, 1);
    const normal = root.children.map(group => ({ length: group.scale.y, color: group.children[1].material.color.clone() }));
    flames.update(60, 4.6, 26, 1, 0, 0, 0, 1, 1);
    assert.ok(root.children[1].scale.y < normal[1].length);
    const red = root.children[1].children[1].material.color;
    assert.ok(red.r > red.b * 1.5, 'the damaged engine core is red');
    for (const i of [0, 2, 3]) assert.ok(root.children[i].children[1].material.color.equals(normal[i].color));
    flames.update(60, 4.6, 26, 1);
    assert.ok(root.children[1].children[1].material.color.equals(normal[1].color));
  } finally { globalThis.document = previous; await server.close(); }
});

test('failure weakens thrust and turns the player only slightly; repair and presentation clear it', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  const previous = globalThis.document;
  try {
    globalThis.document = { body: { classList: { add() {}, remove() {} } }, createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const config = { baseSpeed: 4.6, boostMultiplier: 26, maxHealth: 100, strafeSpeed: 18, flameOffsets: [-1, -1, 1, 1].map(x => new THREE.Vector3(x, 0, 0)), muzzleOffsets: [] };
    const area = { minZ: -5000, maxZ: 5000, minX: -5000, maxX: 5000, minY: -5000, maxY: 5000 };
    const make = () => { const p = new PlayerController({}, new THREE.Scene(), config, area, {}); p.model = new THREE.Object3D(); p.root.add(p.model); p.currentSpeed = 100; return p; };
    const normal = make(), damaged = make(), failure = { engineIndex: 0, intensity: 1 };
    damaged.engineMalfunction = { state: failure, update: () => failure, reset: () => { failure.engineIndex = -1; failure.intensity = 0; } };
    for (let i = 0; i < 10; i++) { normal.update(.05, { boost: true }); damaged.update(.05, { boost: true }); }
    assert.ok(damaged.root.position.z > normal.root.position.z, 'the forward thrust is slightly weaker');
    assert.ok(Math.abs(damaged.root.rotation.y) > 0 && Math.abs(damaged.root.rotation.y) < .03, 'the drift is subtle');
    assert.ok(damaged.root.position.distanceTo(normal.root.position) < 5, 'steering remains controllable');
    damaged.pauseForPresentation(.05); assert.equal(failure.engineIndex, -1);
    failure.engineIndex = 0; failure.intensity = 1; damaged.fullyHeal(); assert.equal(failure.engineIndex, -1);
  } finally { globalThis.document = previous; await server.close(); }
});

test('player and enemy projectiles are removed when they cross battlefield cover', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  const previous = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), config = { baseSpeed: 4.6, boostMultiplier: 26, maxHealth: 100, strafeSpeed: 18, flameOffsets: [], muzzleOffsets: [] };
    const p = new PlayerController({}, scene, config, {}, {}), squad = new EnemySquadron({}, scene, '', {}, false);
    const a = new THREE.Object3D(), b = new THREE.Object3D(); scene.add(a, b);
    p.bullets.push({mesh:a, velocity:new THREE.Vector3(0,0,-100), life:2});
    squad.bullets.push({mesh:b, velocity:new THREE.Vector3(0,0,-100), life:2});
    const blocks = (from, to) => from.z > -5 && to.z <= -5;
    p.updateBullets(.1, blocks); squad.updateBullets(.1, blocks);
    assert.equal(p.bullets.length, 0); assert.equal(squad.bullets.length, 0);
    assert.equal(a.parent, null); assert.equal(b.parent, null);
  } finally { globalThis.document = previous; await server.close(); }
});
