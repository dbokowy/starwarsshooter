import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createAlliedSquadron } from '../src/allied-squadron.js';

const makeModel = () => new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6), new THREE.MeshStandardMaterial());

test('wingmen have at least the configured player durability', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const squad = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {}, maxHealth: 100 });
  squad.setEncounter(2, 3);
  assert.ok(squad.getStatus().every(status => status.maxHealth >= 100 && status.health === status.maxHealth));
});

test('a wingman can shoot throughout the forward hemisphere but never behind it', () => {
  function shotAt(degrees) {
    const scene = new THREE.Scene(), player = new THREE.Object3D(), target = new THREE.Object3D();
    let targets = [];
    const squad = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => targets, hitTarget: () => {} });
    squad.setEncounter(2, 1);
    for (let t = 0; t < 3.2; t += .01) squad.update(.01, t);
    const ship = squad.getCombatRoots()[0], angle = THREE.MathUtils.degToRad(degrees);
    const direction = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle)).applyQuaternion(ship.quaternion);
    target.position.copy(ship.position).addScaledVector(direction, 300);
    targets = [{root:target,boundingRadius:6,velocity:new THREE.Vector3()}];
    for (let n = 0; n < 18; n++) {
      squad.update(.01, 3.2 + n*.01);
      const shot = squad.group.children.find(child => child.isMesh && child.visible && child.geometry.type === 'CylinderGeometry');
      if (shot) {
        const shotDirection = new THREE.Vector3(0,1,0).applyQuaternion(shot.quaternion);
        const nose = new THREE.Vector3(0,0,-1).applyQuaternion(ship.quaternion);
        assert.ok(shotDirection.dot(nose) >= 0, 'a fired shot never goes backwards');
        return true;
      }
    }
    return false;
  }
  for (const degrees of [-80, 0, 80]) assert.ok(shotAt(degrees), `can fire at ${degrees} degrees`);
  for (const degrees of [-120, 120]) assert.equal(shotAt(degrees), false, `cannot fire behind at ${degrees} degrees`);
});

test('a first-level wingman can pursue and destroy moving enemies at fast fighter speeds', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const targets = Array.from({length:3}, (_,i) => ({root:new THREE.Object3D(),velocity:new THREE.Vector3(),boundingRadius:6,health:3,phase:i*Math.PI*2/3}));
  let kills = 0, maxSpeed = 0;
  const squad = createAlliedSquadron({scene,player,model:makeModel(),getTargets:()=>targets,hitTarget:root=>{
    const index=targets.findIndex(target=>target.root===root);if(index>=0 && --targets[index].health===0){targets.splice(index,1);kills++;}
  }});
  squad.setEncounter(1,4);const root=squad.getCombatRoots()[0], previous=new THREE.Vector3(), dt=.02;
  for(let frame=0;frame<1750;frame++){
    const t=frame*dt;
    for(const enemy of targets){const a=t*.8+enemy.phase;enemy.root.position.set(Math.cos(a)*150,15*Math.sin(a*.7),-240+Math.sin(a)*110);
      enemy.velocity.set(-120*Math.sin(a),8.4*Math.cos(a*.7),88*Math.cos(a));}
    previous.copy(root.position);squad.update(dt,t);if(t>3.1)maxSpeed=Math.max(maxSpeed,root.position.distanceTo(previous)/dt);
  }
  assert.ok(kills >= 1, `destroys at least one moving fighter, got ${kills}`);
  assert.ok(maxSpeed >= 250 && maxSpeed <= 277, `combat speed approaches the fastest enemy's 276 without exceeding it: ${maxSpeed}`);
});

test('damaged wingmen leave separate bounded smoke trails and clear them on renewal or destruction', () => {
  const scene=new THREE.Scene(),player=new THREE.Object3D();
  const squad=createAlliedSquadron({scene,player,model:makeModel(),getTargets:()=>[],hitTarget:()=>{}});
  squad.setEncounter(2,3); const [first,second]=squad.getCombatRoots();
  squad.takeDamage(first,40);
  for(let t=0;t<1;t+=.05)squad.update(.05,t);
  assert.equal(scene.children.filter(node=>node.name==='allied-damage-smoke').length,0,'above half health no smoke is allocated');
  squad.takeDamage(first,10);
  for(let t=1;t<2;t+=.05){player.position.z-=3;squad.update(.05,t);}
  let smoke=scene.children.filter(node=>node.name==='allied-damage-smoke');
  assert.equal(smoke.length,1);assert.ok(smoke[0].visible && smoke[0].geometry.drawRange.count>0);
  assert.ok(smoke[0].geometry.drawRange.count<=48,'particle pool is bounded');
  squad.takeDamage(second,50);for(let t=2;t<2.5;t+=.05)squad.update(.05,t);
  smoke=scene.children.filter(node=>node.name==='allied-damage-smoke');assert.equal(smoke.length,2);assert.ok(smoke[1].visible);
  squad.takeDamage(first,100);assert.equal(smoke[0].visible,false,'destruction clears only the lost escort smoke');assert.equal(smoke[1].visible,true);
  squad.setEncounter(2,3);assert.ok(smoke.every(points=>!points.visible),'restoration clears both trails');
});

test('damaged wingmen suffer occasional individual engine faults and recover on renewal', () => {
  const scene=new THREE.Scene(),player=new THREE.Object3D(), effects=[];
  const squad=createAlliedSquadron({scene,player,model:makeModel(),getTargets:()=>[],hitTarget:()=>{},random:()=>.5,
    createEffects(root){const e={root,samples:[],resets:0};effects.push(e);return {update(_speed,_time,_delta,fault){e.samples.push({...fault});},reset(){e.resets++;}};}});
  squad.setEncounter(2,3);const [first,second]=squad.getCombatRoots();squad.takeDamage(first,70);squad.takeDamage(second,50);
  for(let t=0;t<7;t+=.05)squad.update(.05,t);
  assert.ok(effects[0].samples.some(f=>f.engineIndex>=0 && f.intensity>0),'severe damage triggers a visible failure');
  assert.ok(effects[1].samples.every(f=>f.engineIndex===-1 && f.intensity===0),'half damage has no engine failure');
  squad.setEncounter(2,3);effects.forEach(e=>e.samples.length=0);
  for(let t=7;t<9;t+=.05)squad.update(.05,t);
  assert.ok(effects.every(e=>e.samples.every(f=>f.engineIndex===-1 && f.intensity===0)),'restored fighters have no fault');
});

test('engine failures cause only a small temporary drift while wingmen follow', () => {
  function make() {
    const player=new THREE.Object3D(), samples=[];
    const squad=createAlliedSquadron({scene:new THREE.Scene(),player,model:makeModel(),getTargets:()=>[],hitTarget:()=>{},random:()=>.5,
      createEffects(){return {update(_speed,_time,_delta,fault){samples.push({...fault});}};}});
    squad.setEncounter(2,1);return {squad,root:squad.getCombatRoots()[0],samples};
  }
  const damaged=make(),healthy=make();
  for(let i=0;i<100;i++){damaged.squad.update(.05,i*.05);healthy.squad.update(.05,i*.05);}
  damaged.squad.takeDamage(damaged.root,70);
  let observed=false;
  for(let i=0;i<140;i++){
    const t=5+i*.05;damaged.squad.update(.05,t);healthy.squad.update(.05,t);
    if(damaged.samples.at(-1)?.intensity>.8){
      const deviation=damaged.root.position.distanceTo(healthy.root.position);
      assert.ok(deviation>.001 && deviation<1, `fault causes a bounded drift (${deviation})`);observed=true;break;
    }
  }
  assert.ok(observed);
});

test('battlefield cover blocks wingman shots before they hit targets', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), root = new THREE.Object3D();
  root.position.set(0, 0, -180);
  let hits = 0, checked = 0;
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [{root,boundingRadius:6}], hitTarget: () => { hits++; } });
  allies.setEncounter(2, 1);
  for (let t = 0; t < 12; t += .05) allies.update(.05, t, false, () => { checked++; return true; });
  assert.ok(checked > 0, 'the wingman fired at the target');
  assert.equal(hits, 0, 'cover blocks every shot');
  assert.equal(allies.activeShots, 0);
});

test('wingman projectiles and firing pause during a wave presentation', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D(), root = new THREE.Object3D();
  root.position.set(0, 0, -400);
  let targets = [], hits = 0;
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => targets, hitTarget: () => { hits++; } });
  allies.setEncounter(2, 1);
  for (let t = 0; t < 3.1; t += .01) allies.update(.01, t);
  targets = [{ root, boundingRadius: 6 }];
  let bolt;
  for (let t = 3.1; t < 15 && !bolt; t += .01) {
    allies.update(.01, t);
    bolt = allies.group.children.find(child => child.isMesh && child.visible && child.geometry.type === 'CylinderGeometry');
  }
  assert.ok(bolt);
  const position = bolt.position.clone(), count = allies.activeShots;
  for (let t = 15; t < 20; t += .05) allies.update(.05, t, true);
  assert.ok(bolt.position.equals(position), 'existing shots stay frozen');
  assert.equal(allies.activeShots, count, 'no new shots');
  assert.equal(hits, 0, 'no hits are resolved');
  allies.update(.05, 20);
  assert.ok(!bolt.position.equals(position), 'shots resume after the presentation');
});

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

test('wingman bolts fire into the forward hemisphere and fly straight when the target moves', () => {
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
  assert.ok(heading.dot(nose) > 0, 'the shot leaves in the forward hemisphere');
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
  allies.takeDamage(lost, 100); allies.setEncounter(2, 4); allies.update(.05, 5);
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

test('one wingman joins level one at wave four and level two retains its established roster', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const allies = createAlliedSquadron({ scene, player, model: makeModel(), getTargets: () => [], hitTarget: () => {} });
  assert.equal(allies.startIntro, undefined, 'level-one cameo cannot be started');
  for (const wave of [1, 2, 3]) {
    allies.setEncounter(1, wave); allies.update(.1, wave);
    assert.equal(allies.activeCount, 0); assert.equal(allies.group.visible, false);
    assert.equal(allies.getCombatRoots().length, 0);
  }
  for (const wave of [4,5,6]) {
    allies.setEncounter(1,wave); allies.update(.1,wave);
    assert.equal(allies.activeCount,1); assert.equal(allies.getCombatRoots().length,1);
  }
  allies.takeDamage(allies.getCombatRoots()[0],100); assert.equal(allies.getStatus()[0].alive,false);
  allies.setEncounter(1,6); assert.equal(allies.getStatus()[0].alive,true,'a destroyed wingman returns for the next encounter');
  allies.setEncounter(2, 1); allies.update(.1, 1);
  assert.equal(allies.activeCount, 1); assert.equal(allies.group.visible, true);
  allies.setEncounter(2, 3); assert.equal(allies.activeCount, 2);
  allies.setEncounter(1, 1); allies.update(.1, 2);
  assert.equal(allies.activeCount, 0); assert.equal(allies.group.visible, false);
  assert.equal(allies.activeShots, 0);
});

test('the first-level wingman stays in flight between waves and returns if destroyed', () => {
  const scene=new THREE.Scene(),player=new THREE.Object3D();
  const squad=createAlliedSquadron({scene,player,model:makeModel(),getTargets:()=>[],hitTarget:()=>{}});
  squad.setEncounter(1,4);for(let t=0;t<5;t+=.05)squad.update(.05,t);
  const root=squad.getCombatRoots()[0],before=root.position.clone();squad.takeDamage(root,40);
  squad.setEncounter(1,5);squad.update(.05,5);
  assert.ok(root.position.distanceTo(before)<15,'surviving wingman is not teleported');
  assert.equal(squad.getStatus()[0].health,100);
  squad.takeDamage(root,100);squad.setEncounter(1,6);squad.update(.05,5.1);
  assert.equal(squad.getStatus()[0].alive,true);assert.ok(root.position.z>40,'replacement arrives from behind');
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
  let closestCombat = Infinity, closestIdle = Infinity;
  for (let t = 0.1; t < 4; t += 0.1) {
    idle.allies.update(0.1, t); combat.allies.update(0.1, t);
    if (t >= 2.8) {
      closestCombat = Math.min(closestCombat, combat.root.position.distanceTo(enemy.position));
      closestIdle = Math.min(closestIdle, idle.root.position.distanceTo(enemy.position));
    }
  }
  assert.ok(closestCombat < closestIdle - 10, 'pilot closes on an active target after arriving');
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
  allies.group.traverse(child => { if (child.isLineSegments && child.geometry === line.geometry) lines++; });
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
  assert.ok(hits <= 12, 'escorts retain a bounded firing cadence');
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
  assert.ok(hits >= 1, 'a bolt reaches the target despite a long frame');
});


test('wingman hits report the projectile contact point for impact feedback', () => {
  const scene=new THREE.Scene(),player=new THREE.Object3D(),root=new THREE.Object3D();root.position.set(0,0,-180);
  let contact=null;const target={root,boundingRadius:6};
  const allies=createAlliedSquadron({scene,player,model:makeModel(),getTargets:()=>[target],hitTarget:(_root,_pilot,point)=>{contact=point.clone()}});
  allies.setEncounter(2,1);
  for(let t=0;t<20&&!contact;t+=.05)allies.update(.05,t);
  assert.ok(contact,'the escort hits the target');
  assert.ok(contact.distanceTo(root.position)<=target.boundingRadius*1.2+1e-6,'contact lies on the swept projectile path near the target');
});


test('each destroyed escort reports its own position and velocity once for explosion debris', () => {
  const player=new THREE.Object3D(), events=[];
  const squad=createAlliedSquadron({scene:new THREE.Scene(),player,model:makeModel(),getTargets:()=>[],hitTarget:()=>{},
    onDestroyed:(position,velocity)=>events.push({position,velocity})});
  squad.setEncounter(2,3);
  for(let i=0;i<100;i++){player.position.z-=1;squad.update(.03,i*.03);}
  const [first,second]=squad.getCombatRoots(); const expected=first.position.clone();
  squad.takeDamage(first,1000); squad.takeDamage(first,1000);
  assert.equal(events.length,1); assert.ok(events[0].position.distanceTo(expected)<1e-8);
  assert.ok(events[0].velocity?.isVector3); assert.ok(events[0].velocity.length()>0);
  const snapshot=events[0].velocity.clone(); squad.takeDamage(second,1000);
  assert.equal(events.length,2); assert.ok(events[0].velocity.distanceTo(snapshot)<1e-8);
});
