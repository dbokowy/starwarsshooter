import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createFireParticles } from '../src/fire-particles.js';

test('a bounded fire emitter animates in place with reusable buffers', () => {
  const fire = createFireParticles({ count: 48, radius: 12, mode: 'persistent', anchors: [new THREE.Vector3(2, 3, 4)] });
  assert.ok(fire.points.isPoints);
  assert.equal(fire.points.geometry.attributes.position.count, 48);
  const positions = fire.points.geometry.attributes.position.array;
  fire.update(.25);
  const first = Array.from(positions);
  fire.update(.75);
  assert.equal(fire.points.geometry.attributes.position.array, positions, 'the particle buffer is reused');
  assert.notDeepEqual(Array.from(positions), first, 'particles move and are recycled');
  assert.ok(Array.from(positions).every(Number.isFinite));
  fire.dispose();
  assert.equal(fire.points.parent, null);
});

test('a burst ends and does not respawn after its lifetime', () => {
  const fire = createFireParticles({ count: 32, radius: 8, mode: 'burst' });
  fire.update(.2);
  assert.ok(fire.points.visible);
  fire.update(2);
  assert.equal(fire.points.visible, false);
  fire.dispose();
});
