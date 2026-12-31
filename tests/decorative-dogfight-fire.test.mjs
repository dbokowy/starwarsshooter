import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createAmbientSquadrons } from '../src/ambient-squadrons.js';
import { createBackgroundBattle } from '../src/background-battle.js';
import { createDecorativeDogfightFire, replacementPosition } from '../src/decorative-dogfight-fire.js';

const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());

test('decorative fighters cannot shoot backwards and their bolts do not home', () => {
  const source = { side: 'rebel', alive: true, position: new THREE.Vector3(), velocity: new THREE.Vector3(0,0,-10) };
  const target = { side: 'empire', alive: true, position: new THREE.Vector3(0,0,100), velocity: new THREE.Vector3() };
  const shot = { visible: false, position: new THREE.Vector3() };
  const fire = createDecorativeDogfightFire({ shots: [shot], period: 4, duration: 1, stagger: 0, onHit() {} });
  fire.step(0, 0, source, target, true);
  assert.equal(shot.visible, false, 'a target behind the nose cannot be shot');
  target.position.z = -100;
  fire.step(0, 4, source, target, true);
  assert.equal(shot.visible, true);
  const origin = shot.position.clone();
  fire.step(0, 4.25, source, target, true);
  const initial = shot.position.clone().sub(origin).normalize();
  target.position.x += 100;
  fire.step(0, 4.5, source, target, true);
  assert.ok(shot.position.clone().sub(origin).normalize().dot(initial) > .999, 'the bolt remains on its original line');
});

test('a successful decorative bolt reaches the target before its explosion', () => {
  const source = { side: 'rebel', alive: true, position: new THREE.Vector3() };
  const target = { side: 'empire', alive: true, position: new THREE.Vector3(0, 0, -1000) };
  const shot = { visible: false, position: new THREE.Vector3() }, hits = [];
  const fire = createDecorativeDogfightFire({ shots: [shot], period: 4, duration: .4, stagger: 0, onHit: victim => hits.push(victim) });
  for (const time of [0, .1, .2, .3]) fire.step(0, time, source, target, true);
  fire.step(0, .4, source, target, true);
  assert.ok(shot.visible && shot.position.distanceTo(target.position) < .001, 'impact frame reaches the target');
  assert.equal(hits.length, 0, 'target is still present in the impact frame');
  fire.step(0, .45, source, target, true);
  assert.deepEqual(hits, [target]);
});

test('reinforcements start outside the view and fly into the battle', () => {
  for (const aspect of [9 / 16, 16 / 9, 21 / 9]) {
    const camera = new THREE.PerspectiveCamera(70, aspect, .1, 50000);
    camera.position.set(0, -600, -2806); camera.rotation.set(.1,.3,0); camera.updateMatrixWorld(true);
    const player = new THREE.Object3D(); player.position.copy(camera.position);
    for (const lane of [0, 1]) {
      const position = replacementPosition(new THREE.Vector3(), player, camera, lane).project(camera);
      assert.ok(Math.abs(position.x) > 1, 'replacement starts beyond a side of the screen');
    }
  }
});

test('hidden background combat cannot destroy fighters and reset clears pending fire', () => {
  const source = { side: 'rebel', alive: true, position: new THREE.Vector3() };
  const target = { side: 'empire', alive: true, position: new THREE.Vector3(0, 0, -100) };
  const shot = { visible: false, position: new THREE.Vector3() }, hits = [];
  const fire = createDecorativeDogfightFire({ shots: [shot], period: 4, duration: .4, stagger: 0, onHit: victim => hits.push(victim) });
  fire.step(0, 0, source, target, false); fire.step(0, .4, source, target, false); fire.step(0, .45, source, target, false);
  assert.equal(hits.length, 0);
  fire.reset(); fire.step(0, 0, source, target, true); fire.reset(); fire.step(0, .45, source, target, true);
  assert.equal(hits.length, 0, 'old projectiles cannot land after a reset');
});

test('offscreen targets do not consume a visible destruction opportunity', () => {
  const source = { side: 'rebel', alive: true, position: new THREE.Vector3() };
  const target = { side: 'empire', alive: true, position: new THREE.Vector3(0, 0, -100), onScreen: false };
  const shot = { visible: false, position: new THREE.Vector3() }, hits = [];
  const fire = createDecorativeDogfightFire({ shots: [shot], period: 4, duration: .4, stagger: 0, cooldown: 30, canHit: victim => victim.onScreen, onHit: victim => hits.push(victim) });
  fire.step(0, 0, source, target, true); fire.step(0, .4, source, target, true); fire.step(0, .45, source, target, true);
  assert.equal(hits.length, 0, 'an unseen target stays alive');
  target.onScreen = true;
  fire.step(0, 4, source, target, true); fire.step(0, 4.4, source, target, true); fire.step(0, 4.45, source, target, true);
  assert.deepEqual(hits, [target], 'the missed opportunity does not start the cooldown');
});

test('the player can witness occasional background explosions and replacements', () => {
  const player = new THREE.Object3D(); player.position.set(0, -600, -2806);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, .1, 50000);
  camera.position.copy(player.position).add(new THREE.Vector3(0, 12, 30));
  camera.lookAt(player.position.clone().add(new THREE.Vector3(0, 0, -100))); camera.updateMatrixWorld(true);
  let explosions = 0, replacements = 0;
  for (const create of [options => createAmbientSquadrons(options), options => createBackgroundBattle({ ...options, xwing: model(), tie: model(), frigate: model() })]) {
    const destroyed = new Set(), battle = create({ player, camera, onFighterDestroyed: () => { explosions++; } });
    battle.group.visible = true;
    for (let frame = 1; frame <= 3600; frame++) {
      battle.update(frame * .05, .05);
      for (const fighter of battle.fighters) {
        if (!fighter.alive) destroyed.add(fighter);
        else if (destroyed.delete(fighter)) replacements++;
      }
    }
  }
  assert.ok(explosions >= 3, `${explosions} visible explosions during three minutes`);
  assert.ok(replacements >= 2, 'destroyed background fighters are replaced');
});

for (const [name, create] of [
  ['ambient squadrons', options => createAmbientSquadrons(options)],
  ['nearby dogfight', options => createBackgroundBattle({ ...options, xwing: model(), tie: model(), frigate: model() })]
]) test(`${name} exchange fire, lose fighters, and bring replacements into the fight`, () => {
  const player = new THREE.Object3D(), destroyed = [];
  const battle = create({ player, onFighterDestroyed: (position, side) => destroyed.push({ position, side }) });
  battle.group.visible = true;
  const hitSides = new Set(), recovered = new Set(), previouslyDead = new Set();
  let visibleShots = 0, movingShots = 0;
  const prior = new Map();
  for (let frame = 1; frame <= 1800; frame++) {
    battle.update(frame * .05, .05);
    for (const shot of battle.shots) if (shot.visible) {
      visibleShots++;
      assert.ok(battle.fighters.includes(shot.target), 'decorative shots target only their own fighters');
      assert.notEqual(shot.sourceSide, shot.target.side, 'shots target the opposing faction');
      if (prior.has(shot) && prior.get(shot).distanceTo(shot.position) > .01) movingShots++;
      prior.set(shot, shot.position.clone());
    } else prior.delete(shot);
    for (const fighter of battle.fighters) {
      if (!fighter.alive) { previouslyDead.add(fighter); hitSides.add(fighter.side); }
      else if (previouslyDead.has(fighter)) recovered.add(fighter.side);
    }
  }
  assert.ok(visibleShots > 10 && movingShots > 0, 'lasers travel visibly');
  assert.deepEqual([...hitSides].sort(), ['empire', 'rebel']);
  assert.deepEqual([...recovered].sort(), ['empire', 'rebel']);
  assert.ok(destroyed.length > 0 && destroyed.length <= 30, 'explosions are bounded');
  assert.equal(player.position.length(), 0, 'background combat does not affect the player');
});


test('all nearby fighters can exchange fire with their assigned opponent', () => {
  const player=new THREE.Object3D(),battle=createBackgroundBattle({player,xwing:model(),tie:model(),frigate:model()});
  const [rebelA,rebelB,tieA,tieB]=battle.fighters;
  rebelA.position.set(0,0,0);tieA.position.set(0,0,-100);rebelB.position.set(300,0,0);tieB.position.set(300,0,-100);
  for(const fighter of [rebelA,rebelB])fighter.velocity.set(0,0,-100);
  for(const fighter of [tieA,tieB])fighter.velocity.set(0,0,100);
  const seen=new Set();
  for(let i=0;i<200;i++) {battle.update(i*.05,0);battle.shots.forEach((shot,index)=>{if(shot.visible)seen.add(index)});}
  assert.deepEqual([...seen].sort(),[0,1,2,3], 'both pilots on both sides get a firing opportunity');
});
