import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

test('engine plumes disperse, animate independently and retain the existing shared draw structure', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  const previous = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
    const { EngineFlames } = await server.ssrLoadModule('/src/effects.ts');
    const root = new THREE.Group();
    const flames = new EngineFlames(root, [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0)]);
    flames.attach();
    const [left, right] = root.children;
    assert.equal(left.children.length, 3, 'glow, core and particles remain the only layers');
    assert.equal(left.children[0].geometry, right.children[0].geometry, 'glow geometry is shared');
    const shape = left.children[0].geometry.parameters;
    assert.ok(shape.radiusTop > shape.radiusBottom, 'the outer plume expands as it disperses');
    flames.update(80, 4.6, 26, 2);
    const leftClock = left.children[0].material.userData.flameClock;
    const rightClock = right.children[0].material.userData.flameClock;
    assert.ok(leftClock && rightClock && leftClock.value !== rightClock.value, 'engines flicker independently');
    const oldTime = leftClock.value;
    flames.update(80, 4.6, 26, 3);
    assert.ok(leftClock.value > oldTime, 'plume animation advances with game time');
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <dithering_fragment>' };
    left.children[0].material.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.flameTime, leftClock);
    assert.match(shader.fragmentShader, /vFlameFacing/, 'plume edges fade with viewing angle');
    assert.match(shader.fragmentShader, /smoothstep/, 'plume end fades smoothly');
  } finally { globalThis.document = previous; await server.close(); }
});
