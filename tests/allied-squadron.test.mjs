import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createAlliedSquadron } from '../src/allied-squadron.js';

const makeModel = () => new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6), new THREE.MeshStandardMaterial());

test('escorts have real health, show their damage, and a destroyed pilot stays down until restart', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), camera = new THREE.PerspectiveCamera();
  const changes = [], destroyed = [];
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {}, camera,
    onStatusChange: status => changes.push(status), onDestroyed: position => destroyed.push(position) });
  allies.setEncounter(2, 1); allies.update(.05, 0);
  assert.equal(typeof allies.getStatus, 'function');
  assert.equal(typeof allies.takeDamage, 'function');
  const first = allies.getCombatRoots()[0], bar = first.getObjectByName('allied-health-bar');
  assert.ok(bar?.visible && bar.getObjectByName('allied-health-fill'));
  const initial = allies.getStatus()[0];
  assert.equal(initial.alive, true); assert.ok(initial.health > 1);
  allies.takeDamage(first, 2);
  assert.equal(allies.getStatus()[0].health, initial.health - 2);
  assert.ok(bar.getObjectByName('allied-health-fill').scale.x < 1);
  allies.takeDamage(first, initial.health);
  assert.equal(allies.getStatus()[0].alive, false); assert.equal(destroyed.length, 1);
  assert.equal(allies.getCombatRoots().length, 0);
  allies.setEncounter(2, 2); assert.equal(allies.getStatus()[0].alive, false);
  allies.setEncounter(2, 3); allies.update(.05, 1);
  assert.deepEqual(allies.getStatus().map(s => s.alive), [false, true]);
  assert.equal(allies.activeCount, 1); assert.equal(allies.getCombatRoots().length, 1);
  assert.ok(changes.some(status => status.length === 2 && !status[0].alive && status[1].alive));
  allies.setEncounter(1, 1); assert.equal(allies.getStatus().length, 0);
  allies.setEncounter(2, 1); assert.equal(allies.getStatus()[0].health, initial.health);
});

test('an escort does not copy an abrupt turn or position change by the player', () => {
  function setup() {
    const scene = new THREE.Scene(), player = new THREE.Object3D();
    const allies = createAlliedSquadron({scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {}});
    allies.setEncounter(2, 1); allies.update(0.1, 0);
    return {player, allies, root: allies.getCombatRoots()[0]};
  }
  const control = setup(), turned = setup();
  turned.player.rotation.y = Math.PI;
  turned.player.position.x += 100;
  control.allies.update(0.1, 0.1); turned.allies.update(0.1, 0.1);
  assert.ok(control.root.position.distanceTo(turned.root.position) < 1, 'existing flight path is independent of the player movement');
});

test('each active escort updates its own engine effects using its flight speed', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), effects = [];
  const allies = createAlliedSquadron({scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {},
    createEffects(root) { const state = {root, samples: []}; effects.push(state); return {update: speed => state.samples.push(speed)}; }});
  allies.setEncounter(2, 3);
  for (let t = 0; t < 2; t += 0.1) allies.update(0.1, t);
  assert.equal(effects.length, 2);
  assert.ok(effects.every(effect => effect.samples.some(speed => speed > 1)), 'engine effects follow actual motion');
  const before = effects.map(effect => effect.samples.length);
  allies.setEncounter(1, 1); allies.update(0.1, 3);
  assert.deepEqual(effects.map(effect => effect.samples.length), before);
});

test('escorts pursue enemies and return toward a distant player', () => {
  function setup(targets) {
    const scene = new THREE.Scene(), player = new THREE.Object3D();
    const allies = createAlliedSquadron({scene, player, model: makeModel(), getTargets: () => targets, hitTarget: () => {}});
    allies.setEncounter(2, 1); allies.update(0.1, 0);
    return {player, allies, root: allies.getCombatRoots()[0]};
  }
  const enemy = new THREE.Object3D(); enemy.position.set(120, 0, -50);
  const idle = setup([]), combat = setup([{root: enemy, boundingRadius: 6}]);
  for (let t = 0.1; t < 2; t += 0.1) { idle.allies.update(0.1, t); combat.allies.update(0.1, t); }
  assert.ok(combat.root.position.distanceTo(enemy.position) < idle.root.position.distanceTo(enemy.position) - 20, 'pilot closes on an active target');
  combat.player.position.set(700, 0, 0);
  const before = combat.root.position.distanceTo(combat.player.position);
  for (let t = 2; t < 5; t += 0.1) combat.allies.update(0.1, t);
  assert.ok(combat.root.position.distanceTo(combat.player.position) < before - 100, 'pilot returns when far from the player');
});

test('escorts frame the player at a readable distance during level-two combat', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const allies = createAlliedSquadron({scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {}});
  allies.setEncounter(2, 3); allies.update(0.1, 0);
  const roots = allies.getCombatRoots();
  assert.ok(roots[0].position.x < -30 && roots[1].position.x > 30, 'escorts flank the player');
  assert.ok(roots.every(root => Math.abs(root.position.x) < 70 && root.position.z < -35 && root.position.z > -100), 'escorts are close enough to participate visibly');
});

test('escorts maneuver independently while remaining near the player and react to threats', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), hostile = new THREE.Object3D();
  hostile.position.set(-50, 0, -75);
  let threats = [];
  const allies = createAlliedSquadron({scene, player, model: makeModel(), getTargets: () => threats, hitTarget: () => {}});
  allies.setEncounter(2, 3);
  const roots = allies.group.children.filter(child => child.isGroup);
  allies.update(0.1, 0);
  const start = roots.map(root => root.position.clone());
  for (let t = 0.1; t <= 4; t += 0.1) allies.update(0.1, t);
  assert.ok(roots.every((root, i) => root.position.distanceTo(start[i]) > 12), 'both pilots maneuver');
  assert.ok(roots.every(root => root.position.distanceTo(player.position) < 280), 'escorts remain nearby');
  const before = roots[0].position.clone();
  threats = [{root: hostile, boundingRadius: 6}];
  for (let t = 4; t <= 6; t += 0.1) allies.update(0.1, t);
  assert.ok(roots[0].position.distanceTo(before) > 15, 'a nearby threat changes flight');
});

test('one escort joins level two and a second joins at wave three', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
  allies.setEncounter(2, 1);
  assert.equal(allies.activeCount, 1);
  allies.setEncounter(2, 2);
  assert.equal(allies.activeCount, 1);
  allies.setEncounter(2, 3);
  assert.equal(allies.activeCount, 2);
  allies.setEncounter(2, 4);
  assert.equal(allies.activeCount, 2);
  allies.setEncounter(1, 1);
  assert.equal(allies.activeCount, 0);
});

test('two static escorts share mesh draws while preserving geometry and line details', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const model = new THREE.Group();
  const mesh = makeModel(); mesh.position.set(1, 2, 3); model.add(mesh);
  const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]), new THREE.LineBasicMaterial());
  model.add(line);
  const originalColor = mesh.material.color.clone();
  const allies = createAlliedSquadron({ scene, player, model, getTargets: () => [], hitTarget: () => {} });
  allies.setEncounter(2, 3);
  allies.update(0.1, 0);
  const shared = allies.group.children.filter(child => child.isInstancedMesh);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].count, 2);
  assert.equal(shared[0].geometry, mesh.geometry);
  assert.equal(shared[0].material, mesh.material);
  assert.ok(mesh.material.color.equals(originalColor));
  let lines = 0;
  allies.group.traverse(child => { if (child.isLineSegments) lines++; });
  assert.equal(lines, 2);
  const first = new THREE.Matrix4(), second = new THREE.Matrix4();
  shared[0].getMatrixAt(0, first); shared[0].getMatrixAt(1, second);
  assert.notDeepEqual(first.elements, second.elements, 'the two ships have separate world transforms');
});

test('escorts fire at active enemies and stop firing when the encounter ends', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), root = new THREE.Object3D();
  root.position.set(0, 0, -180); scene.add(root);
  const target = { root, boundingRadius: 6 };
  let targets = [target], hits = 0;
  const pilots = new Set();
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => targets, hitTarget: (hit, pilot) => { assert.equal(hit, root); hits++; pilots.add(pilot); } });
  allies.setEncounter(2, 3);
  for (let t = 0; t < 5; t += 0.05) allies.update(0.05, t);
  assert.ok(hits >= 2, 'both escorts can hit the actual combat target');
  assert.deepEqual([...pilots].sort(), [0, 1]);
  assert.ok(hits <= 6, 'escorts do not defeat the wave instantly');
  targets = [];
  allies.setEncounter(1, 1);
  const before = hits;
  for (let t = 5; t < 10; t += 0.05) allies.update(0.05, t);
  assert.equal(hits, before);
  assert.equal(allies.activeShots, 0);
});

test('allied fire can reach a nearby enemy during a long frame', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), root = new THREE.Object3D();
  root.position.set(0, 0, -180); scene.add(root);
  let hits = 0;
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [{ root, boundingRadius: 6 }], hitTarget: () => { hits++; } });
  allies.setEncounter(2, 1);
  allies.update(1, 1);
  assert.equal(hits, 1);
});
