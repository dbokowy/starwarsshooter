import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createAlliedSquadron } from '../src/allied-squadron.js';

const makeModel = () => new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6), new THREE.MeshStandardMaterial());

test('both wingmen repeat a lateral maneuver after a delay and catch up smoothly', () => {
  for (const fps of [20, 60, 144]) {
    function setup() {
      const scene = new THREE.Scene(), player = new THREE.Object3D();
      const squad = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
      squad.setEncounter(2, 3); return { player, squad };
    }
    const moving = setup(), control = setup(), dt = 1 / fps;
    for (let i=0;i<5*fps;i++) { moving.squad.update(dt, i*dt); control.squad.update(dt, i*dt); }
    for (let i=0;i<Math.round(.4*fps);i++) {
      moving.player.position.x += 18*dt;
      const t=5+i*dt; moving.squad.update(dt,t); control.squad.update(dt,t);
    }
    let a = moving.squad.getCombatRoots(), b = control.squad.getCombatRoots();
    assert.ok(a.every((ship,i) => Math.abs(ship.position.x-b[i].position.x) < 1), `${fps} fps: wingmen do not immediately copy strafe`);
    for (let i=0;i<Math.round(3*fps);i++) {
      const t=5.4+i*dt; moving.squad.update(dt,t); control.squad.update(dt,t);
    }
    a = moving.squad.getCombatRoots(); b = control.squad.getCombatRoots();
    const displacement = moving.player.position.x;
    assert.ok(a.every((ship,i) => Math.abs((ship.position.x-b[i].position.x)-displacement) < 1), `${fps} fps: wingmen return to formation`);
  }
});

test('wingmen turn after the player rather than rotating rigidly with the player', () => {
  function setup() {
    const player = new THREE.Object3D(), squad = createAlliedSquadron({ scene: new THREE.Scene(), player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
    squad.setEncounter(2,3); return {player,squad};
  }
  const turning = setup(), control = setup(), dt = .025;
  for (let t=0;t<5;t+=dt) { turning.squad.update(dt,t); control.squad.update(dt,t); }
  turning.player.rotation.y = .6;
  for (let t=5;t<5.4;t+=dt) { turning.squad.update(dt,t); control.squad.update(dt,t); }
  let a = turning.squad.getCombatRoots(), b = control.squad.getCombatRoots();
  assert.ok(a.every((ship,i) => ship.quaternion.angleTo(b[i].quaternion) < .04), 'the player turns before the escorts');
  for (let t=5.4;t<8.5;t+=dt) { turning.squad.update(dt,t); control.squad.update(dt,t); }
  a = turning.squad.getCombatRoots(); b = control.squad.getCombatRoots();
  assert.ok(a.every((ship,i) => ship.quaternion.angleTo(b[i].quaternion) > .4), 'both escorts follow the turn');
});

test('wingmen keep up with sustained boost while retaining their side formation', () => {
  const player = new THREE.Object3D();
  const squad = createAlliedSquadron({ scene: new THREE.Scene(), player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
  squad.setEncounter(2, 3);
  for (let t=0;t<5;t+=.05) squad.update(.05,t);
  for (let t=5;t<13;t+=.05) { player.position.z -= 180*.05; squad.update(.05,t); }
  const roots = squad.getCombatRoots();
  assert.ok(roots.every(ship => Math.abs(ship.position.z - player.position.z) < 60), 'boost does not leave escorts far behind');
  assert.ok(roots[0].position.x < -15 && roots[1].position.x > 15, 'both pilots remain on their respective sides');
});

test('wingman bolts leave the nose and continue in a straight line when the target moves', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), root = new THREE.Object3D();
  root.position.set(0, 0, -400);
  let targets = []; const hits = [];
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => targets, hitTarget: hit => hits.push(hit) });
  allies.setEncounter(2, 1);
  for (let t=0;t<3.1;t+=.01) allies.update(.01,t);
  targets = [{root, boundingRadius:6}];
  let bolt, start, heading, ship;
  for (let t=3.1;t<15;t+=.01) {
    allies.update(.01,t);
    bolt = allies.group.children.find(child => child.isMesh && child.visible && child.geometry.type === 'CylinderGeometry');
    if (bolt) { ship = allies.getCombatRoots()[0]; start = bolt.position.clone(); heading = new THREE.Vector3(0,1,0).applyQuaternion(bolt.quaternion); break; }
  }
  assert.ok(bolt, 'the wingman finds an opportunity to shoot');
  const nose = new THREE.Vector3(0,0,-1).applyQuaternion(ship.quaternion);
  assert.ok(heading.dot(nose) > .995, 'the shot leaves straight ahead');
  root.position.x += 250;
  allies.update(.05, 15.1);
  assert.ok(bolt.visible && hits.length === 0, 'a distant moving target is not hit immediately');
  assert.ok(bolt.position.clone().sub(start).normalize().dot(heading) > .999, 'the projectile does not home');
});

test('escorts can lead a moving target with straight, forward-firing bolts', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), root = new THREE.Object3D();
  root.position.set(-80, 0, -180);
  const target = { root, boundingRadius: 6, velocity: new THREE.Vector3(40,0,0) };
  let hits = 0;
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [target], hitTarget: () => hits++ });
  allies.setEncounter(2, 3);
  for (let t=0;t<12;t+=.02) { root.position.addScaledVector(target.velocity, .02); allies.update(.02,t); }
  assert.ok(hits > 0, 'at least one wingman intercepts a moving enemy');
});

test('new wingmen arrive from behind and settle beside the player without enemies', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
  allies.setEncounter(2, 3); allies.update(.05, 0);
  const roots = allies.getCombatRoots();
  assert.ok(roots.every(root => root.position.z > 40), 'arrivals start behind the player');
  for (let t=.05;t<6;t+=.05) allies.update(.05,t);
  assert.ok(roots[0].position.x < -12 && roots[1].position.x > 12, 'pilots occupy opposite sides');
  assert.ok(roots.every(root => root.position.z < -20 && root.position.z > -60 && root.position.distanceTo(player.position) < 70), 'formation remains visible ahead');
  const before = roots.map(root => root.position.clone());
  for (let t=6;t<8;t+=.05) allies.update(.05,t);
  assert.ok(roots.every((root, i) => root.position.distanceTo(before[i]) < 12), 'formation stays near its slot');
});

test('a destroyed wingman returns from behind while a surviving pilot stays in formation', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
  allies.setEncounter(2, 3);
  for (let t=0;t<5;t+=.05) allies.update(.05,t);
  const [lost, survivor] = allies.getCombatRoots(), previous = survivor.position.clone();
  allies.takeDamage(lost, 99); allies.setEncounter(2, 4); allies.update(.05, 5);
  assert.ok(lost.position.z > 40, 'replacement arrives from behind');
  assert.ok(survivor.position.distanceTo(previous) < 15, 'living wingman is not teleported');
  assert.equal(allies.getStatus()[0].health, allies.getStatus()[0].maxHealth);
});

test('the status reports arrival until the wingman reaches formation', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
  allies.setEncounter(2, 1);
  assert.equal(allies.getStatus()[0].arriving, true);
  for (let t=0;t<4;t+=.05) allies.update(.05,t);
  assert.equal(allies.getStatus()[0].arriving, false);
});

test('the first-level wingman preview flies in and exits without combat', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const hostile = { root: new THREE.Object3D(), boundingRadius: 6 }; let hits = 0;
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [hostile], hitTarget: () => hits++ });
  allies.startIntro(); allies.update(.05, 0);
  assert.equal(allies.activeCount, 1);
  assert.ok(allies.getCombatRoots()[0].position.z > 40);
  assert.ok(allies.getIntroFocus(), 'the camera has a moving subject');
  for (let t=.05;t<7;t+=.05) allies.update(.05,t);
  assert.equal(allies.activeCount, 0); assert.equal(hits, 0);
  assert.equal(allies.getIntroFocus(), null);
});

test('a slow frame rate still lets the introduction reach formation before it ends', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
  allies.startIntro();
  for (let t=0;t<4;t++) allies.update(1,t);
  assert.ok(allies.introActive);
  assert.ok(allies.getCombatRoots()[0].position.z < -20, 'arrival completes within the presentation');
});

test('arrival and formation do not teleport when the player changes position abruptly', () => {
  for (const beforeJump of [1.4, 5]) {
    const scene = new THREE.Scene(), player = new THREE.Object3D();
    const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
    allies.setEncounter(2, 1);
    for (let t=0;t<beforeJump;t+=.05) allies.update(.05,t);
    const ship = allies.getCombatRoots()[0], previous = ship.position.clone();
    player.position.x += 1000; allies.update(.05,beforeJump);
    assert.ok(ship.position.distanceTo(previous) <= 10, 'escort moves with a bounded speed');
  }
});

test('escorts show damage and are restored for each new wave', () => {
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
  allies.setEncounter(2, 2); assert.equal(allies.getStatus()[0].alive, true);
  assert.equal(allies.getStatus()[0].health, initial.maxHealth);
  assert.equal(allies.getCombatRoots().length, 1);
  allies.takeDamage(allies.getCombatRoots()[0], 2);
  allies.setEncounter(2, 3); allies.update(.05, 1);
  assert.deepEqual(allies.getStatus().map(s => s.alive), [true, true]);
  assert.equal(allies.getStatus()[0].health, initial.maxHealth);
  assert.equal(allies.activeCount, 2); assert.equal(allies.getCombatRoots().length, 2);
  assert.ok(changes.some(status => status.length === 2 && status.every(s => s.alive)));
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
  for (let t = 0.1; t < 4; t += 0.1) { idle.allies.update(0.1, t); combat.allies.update(0.1, t); }
  assert.ok(combat.root.position.distanceTo(enemy.position) < idle.root.position.distanceTo(enemy.position) - 10, 'pilot closes on an active target after arriving');
  combat.player.position.set(700, 0, 0);
  const before = combat.root.position.distanceTo(combat.player.position);
  for (let t = 4; t < 7; t += 0.1) combat.allies.update(0.1, t);
  assert.ok(combat.root.position.distanceTo(combat.player.position) < before - 100, 'pilot returns when far from the player');
});

test('escorts frame the player at a readable distance during level-two combat', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const allies = createAlliedSquadron({scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {}});
  allies.setEncounter(2, 3); for (let t=0;t<4;t+=.1) allies.update(.1,t);
  const roots = allies.getCombatRoots();
  assert.ok(roots[0].position.x < -15 && roots[1].position.x > 15, 'escorts flank the player');
  assert.ok(roots.every(root => Math.abs(root.position.x) < 50 && root.position.z < -25 && root.position.z > -60), 'escorts are close enough to participate visibly');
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
  let targets = [];
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => targets, hitTarget: () => { hits++; } });
  allies.setEncounter(2, 1);
  for (let t=0;t<3;t+=.05) allies.update(.05,t);
  targets = [{ root, boundingRadius: 6 }];
  let bolt;
  for (let t=3;t<8 && !bolt;t+=.01) {
    allies.update(.01,t);
    bolt = allies.group.children.find(child => child.isMesh && child.visible && child.geometry.type === 'CylinderGeometry');
  }
  assert.ok(bolt, 'the escort has fired forward');
  const heading = new THREE.Vector3(0, 1, 0).applyQuaternion(bolt.quaternion);
  root.position.copy(bolt.position).addScaledVector(heading, 100);
  allies.update(1, 9);
  assert.equal(hits, 1);
});
