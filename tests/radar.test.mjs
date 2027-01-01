import test from 'node:test';
import assert from 'node:assert/strict';
import { createRadar, projectRadarContact, projectRadarLandmark, radarTargetRange, smoothRadarRange } from '../src/radar.js';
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

test('radar range follows nearby combat without a lone distant contact collapsing the display', () => {
  const ship = (x, z) => ({ position: { x, z } });
  assert.equal(radarTargetRange({ x: 0, z: 0 }, []), 600);
  assert.equal(radarTargetRange({ x: 0, z: 0 }, [ship(50, 0), ship(120, 0)]), 300);
  assert.equal(radarTargetRange({ x: 0, z: 0 }, [ship(100, 0), ship(500, 0), ship(900, 0), ship(9000, 0)]), 1080);
  assert.equal(radarTargetRange({ x: 0, z: 0 }, [ship(9000, 0)]), 2500);
  assert.equal(radarTargetRange({ x: 0, z: 0 }, [ship(NaN, 0)]), 600);
});

test('zoom smoothly approaches its target and is stable for zero time', () => {
  assert.equal(smoothRadarRange(600, 300, 0), 600);
  assert.ok(smoothRadarRange(600, 300, .5) < 600 && smoothRadarRange(600, 300, .5) > 300);
  assert.ok(smoothRadarRange(300, 2000, .5) > 300 && smoothRadarRange(300, 2000, .5) < 2000);
});

test('landmarks keep their bearing and distant landmarks use a compressed outer band', () => {
  const origin = { x: 0, z: 0 }, forward = { x: 0, z: -1 }, range = 500;
  const near = projectRadarLandmark(origin, forward, { x: 250, z: 0 }, range);
  const far = projectRadarLandmark(origin, forward, { x: 2500, z: 0 }, range);
  const farther = projectRadarLandmark(origin, forward, { x: 12000, z: 0 }, range);
  assert.ok(Math.abs(near.x - .5 * 49 / 65) < 1e-8);
  assert.equal(near.y, 0);
  assert.ok(far.x > 49 / 65 && far.x < farther.x && farther.x <= 1);
  assert.equal(projectRadarLandmark(origin, forward, { x: NaN, z: 0 }, range), null);
});

test('landmarks follow their actual positions and disappear when removed', () => {
  const oldDocument = globalThis.document;
  const markers = [];
  globalThis.document = { createElementNS() { return { attrs: {}, style: {}, classList: { toggle() {} }, setAttribute(key, value) { this.attrs[key] = value; } }; } };
  try {
    const element = { hidden: true, querySelector() { return { appendChild(marker) { markers.push(marker); } }; } };
    const radar = createRadar(element), player = new THREE.Object3D();
    const station = { position: new THREE.Vector3(2000, 0, -4000), type: 'station' };
    const ship = { position: new THREE.Vector3(500, 0, 200), type: 'imperial' };
    radar.update({ visible: true, player, allies: [], enemies: [], landmarks: [station, ship], now: 0 });
    assert.equal(markers.length, 2);
    assert.match(markers[0].attrs.class, /station/);
    assert.match(markers[1].attrs.class, /imperial/);
    const before = markers[1].attrs.cx;
    ship.position.x += 500;
    radar.update({ visible: true, player, allies: [], enemies: [], landmarks: [station, ship], now: 100 });
    assert.notEqual(markers[1].attrs.cx, before);
    radar.update({ visible: true, player, allies: [], enemies: [], landmarks: [station], now: 200 });
    assert.equal(markers[1].style.display, 'none');
  } finally { globalThis.document = oldDocument; }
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
    const firstX = Number(markers[0].attrs.cx);
    assert.ok(firstX > 80);
    enemy.position.x = 200;
    radar.update({ visible: true, player, allies: [], enemies: [enemy], now: 60 });
    assert.equal(markers.length, 2);
    assert.ok(Number(markers[0].attrs.cx) > firstX);
    assert.equal(markers[1].style.display, 'none');
    radar.update({ visible: false, player, allies: [], enemies: [], now: 120 });
    assert.equal(element.hidden, true);
  } finally { globalThis.document = oldDocument; }
});
