import test from 'node:test';
import assert from 'node:assert/strict';
import { createRadar, projectRadarContact } from '../src/radar.js';
import * as THREE from 'three';

const origin = { x: 100, z: 50 };

test('radar projects ahead, right and behind relative to the player heading', () => {
  const forward = { x: 0, z: -1 };
  assert.deepEqual(projectRadarContact(origin, forward, { x: 100, z: -50 }, 200), { x: 0, y: -0.5, edge: false });
  assert.deepEqual(projectRadarContact(origin, forward, { x: 200, z: 50 }, 200), { x: 0.5, y: 0, edge: false });
  assert.deepEqual(projectRadarContact(origin, forward, { x: 100, z: 150 }, 200), { x: 0, y: 0.5, edge: false });
  assert.deepEqual(projectRadarContact(origin, { x: 1, z: 0 }, { x: 200, z: 50 }, 200), { x: 0, y: -0.5, edge: false });
});

test('distant contacts stay on the edge and invalid data does not produce markers', () => {
  const contact = projectRadarContact(origin, { x: 0, z: -1 }, { x: 1100, z: -950 }, 200);
  assert.ok(Math.abs(Math.hypot(contact.x, contact.y) - 1) < 1e-10);
  assert.equal(contact.edge, true);
  assert.equal(projectRadarContact(origin, { x: 0, z: -1 }, { x: NaN, z: 1 }, 200), null);
  assert.equal(projectRadarContact(origin, { x: 0, z: 0 }, { x: 0, z: 0 }, 200), null);
});

test('radar updates moving contacts, reuses markers and hides removed contacts', () => {
  const oldDocument = globalThis.document;
  const markers = [];
  globalThis.document = { createElementNS() { return { attrs: {}, style: {}, classList: { toggle() {} }, setAttribute(key, value) { this.attrs[key] = value; } }; } };
  try {
    const element = { hidden: true, querySelector() { return { appendChild(marker) { markers.push(marker); } }; } };
    const radar = createRadar(element);
    const player = new THREE.Object3D();
    const enemy = new THREE.Object3D(); enemy.position.set(100, 0, -100);
    const ally = new THREE.Object3D(); ally.position.set(-100, 0, -100);
    radar.update({ visible: true, player, allies: [ally], enemies: [enemy], now: 0 });
    assert.equal(element.hidden, false);
    assert.equal(markers.length, 2);
    assert.equal(markers[0].attrs.cx, '86.5');
    enemy.position.x = 200;
    radar.update({ visible: true, player, allies: [], enemies: [enemy], now: 60 });
    assert.equal(markers.length, 2);
    assert.equal(markers[0].attrs.cx, '93.0');
    assert.equal(markers[1].style.display, 'none');
    radar.update({ visible: false, player, allies: [], enemies: [], now: 120 });
    assert.equal(element.hidden, true);
  } finally { globalThis.document = oldDocument; }
});
