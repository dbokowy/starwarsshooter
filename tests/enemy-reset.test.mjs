import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import { updateEnemyVisuals } from '../src/enemy-visuals.js';

test('free flight hides and freezes active enemies and clears hostile shots without losing their state', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), squad = new EnemySquadron({}, scene, '', {}, false);
    const model = new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    squad.prefabs[EnemyType.Fighter] = { scene: model, size: new THREE.Vector3(12,12,12) };
    squad.ensurePrefabs = async () => {}; squad.createHitFlash = () => new THREE.Sprite();
    const player = { root: new THREE.Object3D() };
    await squad.reset(1, player); squad.setActive(true);
    const enemy = squad.enemies[0], health = enemy.health, position = enemy.root.position.clone();
    const shot = new THREE.Object3D(); scene.add(shot); squad.bullets.push({ mesh: shot });
    squad.setFreeFlight(true);
    assert.equal(enemy.root.visible, false); assert.equal(squad.getAllyTargets().length, 0);
    assert.equal(squad.bullets.length, 0); assert.equal(shot.parent, null);
    squad.update(.5, player, new THREE.PerspectiveCamera(), [], 1000, () => {}, () => {}, false);
    assert.ok(enemy.root.position.equals(position)); assert.equal(enemy.health, health);
    squad.setFreeFlight(false); squad.setActive(true);
    assert.equal(enemy.root.visible, true); assert.equal(squad.getAllyTargets().length, 1);
    assert.equal(enemy.health, health);
  } finally { await server.close(); }
});

test('arrival presentation advances enemies without firing or resolving hits', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const model = new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    squad.prefabs[EnemyType.Fighter] = { scene: model, size: new THREE.Vector3(12,12,12) };
    squad.ensurePrefabs = async () => {}; squad.createHitFlash = () => new THREE.Sprite();
    const player = { root: new THREE.Object3D() };
    await squad.reset(1, player); squad.setActive(true);
    let combatCalls = 0;
    for (const method of ['tryShoot', 'updateBullets', 'handleEnemyHitsPlayer', 'handleEnemyHitsAllies', 'handlePlayerHitsEnemies']) squad[method] = () => { combatCalls++; };
    squad.update(.5, player, new THREE.PerspectiveCamera(), [], 1000, () => {}, () => {}, false, [], false, () => {}, true);
    assert.ok(squad.enemies[0].approachProgress > 0, 'formation keeps flying during the presentation');
    assert.equal(combatCalls, 0, 'combat and projectile collision stay paused');
    squad.update(.1, player, new THREE.PerspectiveCamera(), [], 1100, () => {}, () => {}, false);
    assert.ok(combatCalls > 0, 'combat resumes afterwards');
  } finally { await server.close(); }
});

test('destroyed active enemies request the brighter cloud flash', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    let options;
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    squad.explosions = { trigger: (_pos, _scale, _forward, opts) => { options = opts; } };
    const root = new THREE.Object3D(); squad.scene.add(root);
    squad.destroyEnemy({ root, boundingRadius: 10 });
    assert.equal(options?.brightCloud, true);
    assert.equal(root.parent, null);
  } finally { await server.close(); }
});

test('torpedoes destroy fighters in one hit and a full-health Lambda in two', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},new THREE.Scene(),'',{},false), destroyed=[];
    squad.setActive(true);squad.destroyEnemy=()=>{};squad.updateHealthFill=()=>{};squad.updateShieldFill=()=>{};
    const fighter={root:new THREE.Object3D(),type:EnemyType.AlphaWing,health:12,shield:12,archetype:{health:12},boundingRadius:8};
    const shuttle={root:new THREE.Object3D(),type:EnemyType.Shuttle,health:18,shield:18,archetype:{health:18},boundingRadius:12};
    squad.enemies.push(fighter,shuttle);
    assert.equal(squad.hitByTorpedo(fighter.root,t=>destroyed.push(t)),true);
    assert.deepEqual(destroyed,[EnemyType.AlphaWing]);assert.equal(squad.enemies.length,1);
    assert.equal(squad.hitByTorpedo(shuttle.root,t=>destroyed.push(t)),false);
    assert.equal(shuttle.shield,0);assert.equal(shuttle.health,9);
    assert.equal(squad.hitByTorpedo(shuttle.root,t=>destroyed.push(t)),true);
    assert.deepEqual(destroyed,[EnemyType.AlphaWing,EnemyType.Shuttle]);assert.equal(squad.enemies.length,0);
    assert.equal(squad.hitByTorpedo(shuttle.root,t=>destroyed.push(t)),false,'a destroyed target is counted once');
  } finally {await server.close()}
});

test('one torpedo blast damages nearby active enemies once, respects cover and preserves Lambda durability', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},new THREE.Scene(),'',{},false), destroyed=[];
    squad.setActive(true);squad.destroyEnemy=()=>{};squad.updateHealthFill=()=>{};squad.updateShieldFill=()=>{};
    const make=(type,x)=>{const root=new THREE.Object3D();root.position.x=x;return {root,type,health:18,shield:18,archetype:{health:18},boundingRadius:8};};
    const direct=make(EnemyType.Fighter,0),near=make(EnemyType.Interceptor,30),shuttle=make(EnemyType.Shuttle,45),covered=make(EnemyType.Fighter,-40),far=make(EnemyType.Fighter,200);
    squad.enemies.push(direct,near,shuttle,covered,far);
    const onDestroyed=type=>destroyed.push(type), blocked=(_from,to)=>to.x<0;
    const result=squad.hitByTorpedoBlast(new THREE.Vector3(),onDestroyed,{directTarget:direct.root,isBlocked:blocked});
    assert.equal(result.directDestroyed,true);assert.equal(result.affected,3);
    assert.deepEqual(destroyed,[EnemyType.Fighter,EnemyType.Interceptor]);
    assert.equal(shuttle.health,9);assert.equal(shuttle.shield,0,'a blast counts as one torpedo hit on the boss');
    assert.ok(squad.enemies.includes(covered),'cover blocks collateral damage');
    assert.ok(squad.enemies.includes(far),'ships beyond the blast radius survive');
    assert.equal(squad.enemies.length,3,'each destroyed ship is removed once');
    squad.hitByTorpedoBlast(new THREE.Vector3(),onDestroyed,{isBlocked:blocked});
    assert.ok(!squad.enemies.includes(shuttle),'a second independent blast destroys the damaged boss');
    assert.equal(destroyed.filter(t=>t===EnemyType.Shuttle).length,1);
    squad.setActive(false);
    assert.equal(squad.hitByTorpedoBlast(new THREE.Vector3(),onDestroyed).affected,0,'inactive waves are protected');
    squad.setActive(true);squad.enemies.length=0;
    squad.enemies.push(make(EnemyType.Fighter,0),make(EnemyType.Fighter,20),make(EnemyType.Fighter,40));
    const remaining=[];
    squad.hitByTorpedoBlast(new THREE.Vector3(),()=>remaining.push(squad.getCount()));
    assert.deepEqual(remaining,[2,1,0],'wave progression sees every destruction once and zero only on the last');
  } finally {await server.close()}
});

test('active enemy guns aim within the forward 180 degrees but never shoot behind', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    for (const type of [EnemyType.Fighter, EnemyType.Patrol, EnemyType.Interceptor, EnemyType.AlphaWing, EnemyType.Shuttle]) {
      for (const [direction, allowed] of [
        [new THREE.Vector3(0,0,-1), true], [new THREE.Vector3(1,0,-.01), true],
        [new THREE.Vector3(-1,0,0), true], [new THREE.Vector3(0,1,-.01), true],
        [new THREE.Vector3(1,0,.01), false], [new THREE.Vector3(0,0,1), false]
      ]) for (const continuingBurst of [false, true]) {
        const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false), root = new THREE.Object3D();
        root.position.set(80,30,-120); root.rotation.set(.3,.7,-.2);
        const enemy = {root, type, archetype:squad.archetypes[type], approachProgress:1,
          justArrived:false, arrivalGraceUntil:0, burstShotsLeft:continuingBurst?2:0, nextBurstShotAt:0, lastShot:0, fireDelay:0};
        const desired = direction.clone().normalize().applyQuaternion(root.quaternion);
        const target = root.position.clone().addScaledVector(desired,500);
        squad.tryShoot(enemy, target, 10000);
        assert.equal(squad.bullets.length > 0, allowed, `${type} angle ${direction.toArray()} burst ${continuingBurst}`);
        if (allowed) for (const bullet of squad.bullets) {
          const velocity = bullet.velocity.clone().normalize();
          const forward = new THREE.Vector3(0,0,-1).applyQuaternion(root.quaternion);
          assert.ok(velocity.dot(forward) >= -1e-12, 'the shot never travels backwards');
          assert.ok(velocity.dot(desired) > .99999, 'the shot actually aims toward the target');
          assert.ok(Math.abs(bullet.velocity.length()-enemy.archetype.bulletSpeed)<1e-8, 'projectile speed is preserved');
        }
      }
    }
  } finally { await server.close(); }
});

test('enemy burst stops shooting when its target moves behind the fighter', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const root = new THREE.Object3D();
    const enemy = {root, type: EnemyType.Fighter, archetype: squad.archetypes[EnemyType.Fighter], approachProgress: 1,
      justArrived: false, arrivalGraceUntil: 0, burstShotsLeft: 2, nextBurstShotAt: 0, lastShot: 0, fireDelay: 0};
    squad.tryShoot(enemy, new THREE.Vector3(0, 0, 100), 10000);
    assert.equal(squad.bullets.length, 0, 'a continuing burst cannot shoot backwards');
    squad.tryShoot(enemy, root.position.clone(), 10000);
    assert.equal(squad.bullets.length, 0, 'an overlapping target does not create a zero-direction projectile');
  } finally { await server.close(); }
});

test('the newly arrived Lambda supplies a close-up and pauses the wave during its presentation', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const root = new THREE.Object3D(); root.position.set(40, 10, -300);
    const shuttle = { type: EnemyType.Shuttle, root, approachProgress: 1, justArrived: true, focusLocked: false, idleUntil: 0, velocity: new THREE.Vector3(0,0,-10), boundingRadius: 20 };
    squad.enemies.push(shuttle);
    const focus = squad.triggerNewTypeFocus(1000, 4000, [EnemyType.Shuttle]);
    assert.equal(focus.type, EnemyType.Shuttle);
    assert.ok(focus.lookTarget.equals(root.position));
    assert.ok(focus.cameraPos.distanceTo(root.position) > 70 && focus.cameraPos.distanceTo(root.position) < 90);
    assert.equal(shuttle.idleUntil, 5000); assert.equal(shuttle.velocity.length(), 0);
    assert.equal(squad.triggerNewTypeFocus(1100, 4000, [EnemyType.Shuttle]), null);
  } finally { await server.close(); }
});

test('a queued Lambda close-up holds the formation until the complete presentation finishes', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},new THREE.Scene(),'',{},false), root=new THREE.Object3D();
    const shuttle={type:EnemyType.Shuttle,root,approachProgress:1,justArrived:true,focusLocked:false,idleUntil:0,velocity:new THREE.Vector3(),boundingRadius:20};
    const escort={root:new THREE.Object3D(),idleUntil:0,velocity:new THREE.Vector3(),justArrived:true};
    squad.enemies.push(shuttle,escort);
    const focus=squad.triggerNewTypeFocus(1000,4000,[EnemyType.Shuttle],1700);
    assert.ok(focus);
    assert.equal(shuttle.idleUntil,6700);
    assert.equal(escort.idleUntil,6700);
  } finally { await server.close(); }
});

test('Lambda presentation frames the rendered model even when its geometry is offset from the root', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const root = new THREE.Object3D(); root.position.set(40, 10, -300);
    const model = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(20, 40, 12), new THREE.MeshBasicMaterial());
    mesh.position.set(0, -12, 4); model.add(mesh); root.add(model);
    const shuttle = { type: EnemyType.Shuttle, root, approachProgress: 1, justArrived: true, focusLocked: false, idleUntil: 0, velocity: new THREE.Vector3(), boundingRadius: 24 };
    squad.enemies.push(shuttle);
    const focus = squad.triggerNewTypeFocus(1000, 4000, [EnemyType.Shuttle]);
    const center = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
    assert.ok(focus.lookTarget.distanceTo(center) < 0.001);
    assert.ok(focus.cameraPos.distanceTo(center) >= 24 * 3.5);
  } finally { await server.close(); }
});

test('Lambda presentation frames its current position after a fast approach', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const scene=new THREE.Scene(), squad=new EnemySquadron({},scene,'',{},false), root=new THREE.Object3D(), model=new THREE.Group();
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(20,40,12),new THREE.MeshBasicMaterial());
    mesh.position.set(0,-12,4); model.add(mesh); root.add(model); scene.add(root);
    root.position.set(20,50,-1500); scene.updateMatrixWorld(true);
    root.position.set(120,70,-400);
    const shuttle={type:EnemyType.Shuttle,root,approachProgress:1,justArrived:true,focusLocked:false,idleUntil:0,velocity:new THREE.Vector3(),boundingRadius:24};
    squad.enemies.push(shuttle);
    const focus=squad.triggerNewTypeFocus(1000,4000,[EnemyType.Shuttle]);
    assert.ok(focus.lookTarget.distanceTo(new THREE.Vector3(120,58,-396))<.001, 'camera targets the current model position rather than the previous frame');
  } finally { await server.close(); }
});

test('Lambda approaches and is presented upright even when flying almost directly toward the player', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    for (const target of [new THREE.Vector3(10,30,1500), new THREE.Vector3(-40,-80,1400), new THREE.Vector3(400,60,1300)]) {
      const squad=new EnemySquadron({},new THREE.Scene(),'',{},false), root=new THREE.Object3D();
      const model=new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(10,20,10),new THREE.MeshBasicMaterial())); root.add(model);
      const enemy={type:EnemyType.Shuttle,root,model,velocity:new THREE.Vector3(),approachProgress:1,
        justArrived:true,focusLocked:false,idleUntil:0,boundingRadius:12};
      squad.enemies.push(enemy);
      for (let i=0;i<180;i++) squad.updateOrientation(enemy,target);
      const up=new THREE.Vector3(0,1,0).applyQuaternion(root.quaternion);
      const forward=new THREE.Vector3(0,0,-1).applyQuaternion(root.quaternion);
      assert.ok(up.y>.95, 'the top wing stays above the lower wings');
      assert.ok(forward.dot(target.clone().normalize())>.999, 'the nose still points toward the target');
      const focus=squad.triggerNewTypeFocus(1000,4000,[EnemyType.Shuttle]);
      assert.ok(focus && focus.cameraUp.y>.95, 'the presentation camera also keeps the shuttle upright');
    }
  } finally { await server.close(); }
});

test('the original Lambda model has one upper and two lower wings in the upright frame', () => {
  const glb=readFileSync(new URL('../public/assets/imperial-lambda-class-shuttle.glb', import.meta.url));
  const gltf=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString('utf8')), locations={};
  function walk(index,parent) {
    const node=gltf.nodes[index], local=node.matrix?new THREE.Matrix4().fromArray(node.matrix):new THREE.Matrix4().compose(
      new THREE.Vector3().fromArray(node.translation??[0,0,0]),new THREE.Quaternion().fromArray(node.rotation??[0,0,0,1]),new THREE.Vector3().fromArray(node.scale??[1,1,1]));
    const world=parent.clone().multiply(local);
    if(['Shutlle','upper_wing','lower_wing','lower_wing01'].includes(node.name)) locations[node.name]=new THREE.Vector3().setFromMatrixPosition(world);
    for (const child of node.children??[]) walk(child,world);
  }
  for (const root of gltf.scenes[gltf.scene??0].nodes) walk(root,new THREE.Matrix4());
  assert.ok(locations.upper_wing.y > locations.Shutlle.y);
  assert.ok(locations.lower_wing.y < locations.Shutlle.y && locations.lower_wing01.y < locations.Shutlle.y);
});

test('active level-two enemies leave intermittent acceleration wakes that clear on reset', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), squad = new EnemySquadron({}, scene, '', {}, false);
    const model = new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    squad.prefabs[EnemyType.Patrol] = { scene: model, size: new THREE.Vector3(12,12,12) };
    squad.ensurePrefabs = async () => {}; squad.createHitFlash = () => new THREE.Sprite();
    const player = { root: new THREE.Object3D() }, camera = new THREE.PerspectiveCamera(70, 1, .1, 10000);
    await squad.reset(1, player, undefined, 0, false, EnemyType.Patrol, true);
    squad.setActive(true);
    squad.enemies[0].root.position.set(0,0,-200);
    squad.enemies[0].approachProgress = 1;
    let speed = 80;
    squad.updateMovement = e => { e.velocity.set(0,0,-speed); e.root.position.z -= speed * .05; };
    squad.updateOrientation = () => {}; squad.updateHitFlash = () => {}; squad.tryShoot = () => {};
    squad.updateBullets = () => {}; squad.handleEnemyHitsPlayer = () => {}; squad.handleEnemyHitsAllies = () => {}; squad.handlePlayerHitsEnemies = () => {};
    const tick = i => squad.update(.05, player, camera, [], i*50, () => {}, () => {}, false, [], true);
    tick(0); speed = 160; for (let i=1;i<5;i++) tick(i);
    const wake = scene.getObjectByName('enemy-combat-trails');
    assert.ok(wake && wake.geometry.drawRange.count > 0);
    for (let i=5;i<40;i++) tick(i);
    assert.equal(wake.geometry.drawRange.count, 0, 'steady flight does not leave a permanent ribbon');
    await squad.reset(1, player, undefined, 0, false, EnemyType.Patrol, true);
    assert.equal(wake.geometry.drawRange.count, 0);
  } finally { await server.close(); }
});

test('the final level-two wave has a shuttle and eight escorts, including two shielded fighters', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const model = new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    for (const type of [EnemyType.Patrol, EnemyType.AlphaWing, EnemyType.Shuttle, EnemyType.Interceptor]) squad.prefabs[type] = { scene: model, size: new THREE.Vector3(12, 12, 12) };
    squad.ensurePrefabs = async () => {}; squad.createHitFlash = () => new THREE.Sprite();
    const player = { root: new THREE.Object3D() };
    await squad.reset(4, player, undefined, 2, false, EnemyType.Patrol, true,
      { center: new THREE.Vector3(0, 0, -6000), radius: 4000 }, true);
    const ships = squad.enemies;
    assert.equal(ships.length, 9);
    assert.equal(ships.filter(e => e.type === EnemyType.Shuttle).length, 1);
    assert.equal(ships.filter(e => e.type === EnemyType.Patrol).length, 4);
    assert.equal(ships.filter(e => e.type === EnemyType.Interceptor).length, 2);
    assert.equal(ships.filter(e => e.type === EnemyType.AlphaWing && e.shield > 0).length, 2);
    assert.equal(squad.archetypes[EnemyType.Shuttle].sizeTarget, squad.archetypes[EnemyType.Patrol].sizeTarget * 2);
    assert.ok(ships.find(e => e.type === EnemyType.Shuttle).health > ships.find(e => e.type === EnemyType.Patrol).health);
    const leader = ships.find(e => e.type === EnemyType.Shuttle);
    assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(leader.root.quaternion).y > .95, 'Lambda starts the approach upright');
    updateEnemyVisuals(leader.model,leader.root,leader.velocity,leader.visualState,1/60);
    assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(leader.model.quaternion).y > .95, 'flight animation keeps the upper wing above the hull');
    assert.ok(new THREE.Vector3(0,0,-1).applyQuaternion(leader.model.quaternion).z < -.95, 'Lambda nose points along its forward flight axis');
    assert.equal(new Set(ships.map(e => e.formationOffset.toArray().join(','))).size, 9, 'all craft have their own formation slot');
    squad.updateMovement(leader, 2, player.root.position, [], false, true);
    for (const escort of ships.filter(e => e !== leader)) {
      squad.updateMovement(escort, 2, player.root.position, [], false, true);
      assert.ok(escort.root.position.distanceTo(leader.root.position) < 160, 'escorts stay near the shuttle during approach');
    }
  } finally { await server.close(); }
});

test('all level-two waves approach with visible spacing, including after the lead ship is lost', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const { levelTwoWave } = await import('../src/level-flow.js');
    const scene = new THREE.Scene(), squad = new EnemySquadron({}, scene, '', {}, false);
    const model = new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    for (const type of [EnemyType.Patrol, EnemyType.AlphaWing, EnemyType.Shuttle, EnemyType.Interceptor]) squad.prefabs[type] = { scene: model, size: new THREE.Vector3(12, 12, 12) };
    squad.ensurePrefabs = async () => {}; squad.createHitFlash = () => new THREE.Sprite();
    const player = { root: new THREE.Object3D() }, station = { center: new THREE.Vector3(0, -1800, -8500), radius: 4000 };
    for (const playerPosition of [new THREE.Vector3(0, -600, -2833), new THREE.Vector3(2400, 800, -3100)]) {
      player.root.position.copy(playerPosition);
      const direction = playerPosition.clone().sub(station.center).normalize();
      for (let wave = 1; wave <= 6; wave++) {
        const encounter = levelTwoWave(wave);
        await squad.reset(encounter.fighters, player, undefined, encounter.interceptors, encounter.includeAlpha, EnemyType.Patrol, true, station, encounter.includeShuttle ?? false);
        const expected = [[3,1,0,0],[3,2,0,0],[4,2,0,0],[4,3,0,0],[4,3,1,0],[4,2,2,1]][wave-1];
        for (const [index,type] of [EnemyType.Patrol,EnemyType.Interceptor,EnemyType.AlphaWing,EnemyType.Shuttle].entries())
          assert.equal(squad.enemies.filter(enemy=>enemy.type===type).length,expected[index],`wave ${wave} contains the intended ${type} count`);
        const verifySpacing = () => {
          for (let i = 0; i < squad.enemies.length; i++) for (let j = i + 1; j < squad.enemies.length; j++) {
            const separation = squad.enemies[i].root.position.clone().sub(squad.enemies[j].root.position);
            separation.addScaledVector(direction, -separation.dot(direction));
            assert.ok(separation.length() >= 35, `wave ${wave} maintains separation in the viewing plane`);
          }
        };
        verifySpacing();
        const stepDuration = squad.enemies[0].approachDuration * .95 / 24;
        for (let step = 0; step < 24; step++) {
          if (step === 10 && wave === 6) { scene.remove(squad.enemies[0].root); squad.enemies.shift(); }
          for (let i = squad.enemies.length - 1; i >= 0; i--) squad.updateMovement(squad.enemies[i], stepDuration, player.root.position, [], false, true);
          verifySpacing();
        }
      }
    }
  } finally { await server.close(); }
});

test('level-two waves emerge visibly from the Death Star surface and reach the player', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), squad = new EnemySquadron({}, scene, '', {}, false);
    const originalMaterial = new THREE.MeshBasicMaterial({ fog: true });
    const model = new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), originalMaterial));
    squad.prefabs[EnemyType.Patrol] = { scene: model, size: new THREE.Vector3(12, 12, 12) };
    squad.ensurePrefabs = async () => {};
    squad.createHitFlash = () => new THREE.Sprite();
    const player = { root: new THREE.Object3D() };
    const station = { center: new THREE.Vector3(0, -1800, -8500), radius: 4000 };
    for (const pos of [new THREE.Vector3(0, -600, -2833), new THREE.Vector3(2000, 100, -3200)]) {
      player.root.position.copy(pos);
      player.root.quaternion.setFromEuler(new THREE.Euler(0, Math.PI, 0));
      assert.equal(await squad.reset(3, player, undefined, 0, false, EnemyType.Patrol, true, station), true);
      const enemy = squad.enemies[0], start = enemy.root.position.clone();
      assert.ok(Math.abs(start.distanceTo(station.center) - station.radius) < 150, 'starts just outside the station surface');
      assert.ok(start.distanceTo(player.root.position) > 500, 'starts far from the player');
      const surfaceDirection = start.clone().sub(station.center).normalize();
      assert.ok(surfaceDirection.dot(player.root.position.clone().sub(station.center).normalize()) > .999, 'uses the player-facing surface even after turning');
      assert.equal(enemy.model.children[0].material.fog, false, 'distant fighters remain visible through scene fog');
      assert.equal(originalMaterial.fog, true, 'the shared first-level prefab is unchanged');
      const formerDuration = THREE.MathUtils.clamp(start.clone().sub(enemy.approachOffset).distanceTo(player.root.position) / 350, 5, 9);
      assert.ok(Math.abs(enemy.approachDuration - formerDuration / 4 / 1.1) < 1e-8, 'level-two approach is ten percent faster');
      assert.equal(squad.getWaveApproachDuration(), enemy.approachDuration, 'camera timing follows the actual wave duration');
      squad.updateMovement(enemy, enemy.approachDuration / 2, player.root.position, [], false, true);
      assert.ok(Math.abs(enemy.approachProgress - .5) < 1e-8, 'half the new duration reaches half the approach');
      assert.ok(enemy.root.position.distanceTo(player.root.position) < start.distanceTo(player.root.position), 'flies towards the player');
      squad.updateMovement(enemy, enemy.approachDuration / 2, player.root.position, [], false, true);
      assert.equal(enemy.approachProgress, 1, 'the wave reaches combat in bounded time');
      assert.ok(enemy.root.position.distanceTo(player.root.position) < 250);
    }
    assert.equal(await squad.reset(1, player, undefined, 0, false, EnemyType.Patrol), true);
    assert.ok(Math.abs(squad.enemies[0].approachDuration - 3 / 1.1) < 1e-8, 'level-one approach is ten percent faster');
    assert.ok(Math.abs(squad.getWaveApproachDuration() - 3 / 1.1) < 1e-8, 'the duration also reflects the first level');
  } finally { await server.close(); }
});

test('enemy projectiles report actual damage when hitting an escort', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene(), squad = new EnemySquadron({}, scene, '', {}, false);
    const escort = new THREE.Object3D(), laser = new THREE.Object3D();
    escort.position.set(15, 2, -40); laser.position.copy(escort.position); scene.add(laser);
    squad.bullets.push({ mesh: laser, velocity: new THREE.Vector3(), life: 1, damage: 2 });
    const hits = [];
    squad.handleEnemyHitsAllies([escort], (root, damage) => hits.push({ root, damage }));
    assert.deepEqual(hits, [{ root: escort, damage: 2 }]);
    assert.equal(squad.bullets.length, 0); assert.equal(laser.parent, null);
    const fast = new THREE.Object3D(); fast.position.copy(escort.position).add(new THREE.Vector3(12, 0, 0)); scene.add(fast);
    squad.bullets.push({ mesh: fast, velocity: new THREE.Vector3(40, 0, 0), life: 1, damage: 1 });
    squad.handleEnemyHitsAllies([escort], (root, damage) => hits.push({ root, damage }), .5);
    assert.equal(hits.length, 2, 'fast lasers cannot skip over an escort in a long frame');
    assert.equal(hits[1].damage, 1);
  } finally { await server.close(); }
});

test('level-two combat steers active enemies closer without changing level one', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const makeEnemy = () => ({root: new THREE.Object3D(), velocity: new THREE.Vector3(), orbitAngle: 0, radiusOffset: 0,
      wanderPhase: 0, wanderSpeed: 0, formationOffset: new THREE.Vector3(), approachProgress: 1, arrivalGraceUntil: 1,
      archetype: {speedTarget: 100, maxAccel: 10000, maxSpeed: 1000, collisionFailChance: 0}});
    const normal = makeEnemy(), close = makeEnemy();
    normal.root.position.z = close.root.position.z = -180;
    squad.updateMovement(normal, 0.1, new THREE.Vector3(), [], false, false);
    squad.updateMovement(close, 0.1, new THREE.Vector3(), [], false, true);
    assert.ok(close.velocity.x < normal.velocity.x - 5, 'level-two steering heads toward a smaller orbit');
    assert.ok(close.velocity.z > 0, 'the enemy still approaches the player');
  } finally { await server.close(); }
});

test('active enemies can pursue an escort without changing the level-one target', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const player = {root: new THREE.Object3D()}, escort = new THREE.Object3D(); escort.position.set(45, 5, -70);
    squad.enemies.push({root: new THREE.Object3D(), approachProgress: 1, justArrived: false, idleUntil: 0, healthBar: {group: new THREE.Group()}});
    squad.setActive(true);
    const targets = [];
    squad.updateMovement = (_enemy, _dt, target) => targets.push(target.clone());
    squad.updateOrientation = () => {}; squad.updateHitFlash = () => {}; squad.tryShoot = () => {};
    squad.updateBullets = () => {}; squad.handleEnemyHitsPlayer = () => {}; squad.handlePlayerHitsEnemies = () => {};
    squad.update(0.1, player, new THREE.PerspectiveCamera(), [], 10000, () => {}, () => {}, false);
    squad.update(0.1, player, new THREE.PerspectiveCamera(), [], 10000, () => {}, () => {}, false, [escort]);
    assert.ok(targets[0].equals(player.root.position), 'without escorts enemies still attack the player');
    assert.ok(targets[1].equals(escort.position), 'an assigned enemy pursues an active escort');
  } finally { await server.close(); }
});

test('a slower, older wave cannot overwrite a newer enemy reset', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const player = { root: new THREE.Object3D() };
    let release, calls = 0;
    squad.ensurePrefabs = () => ++calls === 1 ? new Promise(resolve => { release = resolve; }) : Promise.resolve();
    const stale = squad.reset(0, player);
    const fresh = squad.reset(0, player);
    assert.equal(await fresh, true);
    release();
    assert.equal(await stale, false);
  } finally {
    await server.close();
  }
});

test('ally hits damage real active enemies, including shields, and advance victory once', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const squad = new EnemySquadron({}, new THREE.Scene(), '', {}, false);
    const root = new THREE.Object3D();
    const enemy = { root, type: EnemyType.Patrol, shield: 1, health: 1, hitFlashTimer: 0 };
    squad.enemies.push(enemy);
    squad.updateShieldFill = () => {};
    squad.updateHealthFill = () => {};
    squad.destroyEnemy = () => {};
    let destroyed = 0;
    const onDestroyed = () => { destroyed++; };
    squad.hitByAlly(root, onDestroyed);
    assert.equal(enemy.shield, 1, 'inactive enemy cannot be hit');
    squad.setActive(true);
    squad.hitByAlly(root, onDestroyed);
    assert.equal(enemy.shield, 0);
    assert.equal(enemy.health, 1);
    squad.hitByAlly(root, onDestroyed);
    assert.equal(destroyed, 1);
    assert.equal(squad.getCount(), 0);
    squad.hitByAlly(root, onDestroyed);
    assert.equal(destroyed, 1, 'a stale shot cannot finish a wave twice');
  } finally {
    await server.close();
  }
});

test('active fighters start shared smoke only below half hull health and clear it on loss or reset', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const scene=new THREE.Scene(), squad=new EnemySquadron({}, scene, '', {trigger() {}}, false), root=new THREE.Group();
    const enemy={root,type:EnemyType.Patrol,health:4,shield:1,archetype:{health:4},boundingRadius:7,hitFlashTimer:0};
    scene.add(root);squad.enemies.push(enemy);squad.updateHealthFill=()=>{};squad.updateShieldFill=()=>{};squad.setActive(true);
    squad.damageEnemy(0,()=>{});assert.equal(enemy.health,4);assert.equal(squad.damageSmoke,undefined,'shield damage does not create smoke');
    squad.damageEnemy(0,()=>{});squad.damageEnemy(0,()=>{});
    assert.equal(enemy.health,2);assert.equal(squad.damageSmoke,undefined,'half hull health is not above 50% damage');
    squad.damageEnemy(0,()=>{});assert.ok(squad.damageSmoke,'smoke is allocated lazily for damaged fighters');
    for(let i=0;i<8;i++){root.position.z-=2;squad.damageSmoke.update(squad.enemies,.1)}
    assert.equal(squad.damageSmoke.points.visible,true);
    squad.damageEnemy(0,()=>{});assert.equal(squad.damageSmoke.points.visible,false,'destroyed fighter clears its particles');
    enemy.health=1;for(let i=0;i<8;i++)squad.damageSmoke.update([enemy],.1);assert.equal(squad.damageSmoke.points.visible,true);
    squad.setActive(false);assert.equal(squad.damageSmoke.points.visible,false);
    squad.init=async()=>true;await squad.reset(0,{root:new THREE.Group()});assert.equal(squad.damageSmoke.points.geometry.drawRange.count,0);
  } finally { await server.close(); }
});

test('destroying an active enemy reports its position, scale and motion to the debris effect', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');const scene=new THREE.Scene(),events=[];
    const squad=new EnemySquadron({},scene,'',{trigger(){}},false,(position,radius,velocity,type)=>events.push({position:position.clone(),radius,velocity:velocity.clone(),type}));
    const root=new THREE.Group(),velocity=new THREE.Vector3(2,3,-4);root.position.set(12,45,-120);scene.add(root);
    squad.destroyEnemy({root,boundingRadius:7,velocity,type:EnemyType.Shuttle});
    assert.equal(events.length,1);assert.deepEqual(events[0].position.toArray(),[12,45,-120]);assert.equal(events[0].radius,7);assert.deepEqual(events[0].velocity.toArray(),[2,3,-4]);assert.equal(events[0].type,EnemyType.Shuttle);
  } finally {await server.close();}
});

test('arriving wave fighters leave bounded blue wakes on both levels during their presentation', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    for (const secondLevel of [false,true]) {
      const scene=new THREE.Scene(), squad=new EnemySquadron({},scene,'',{},false), model=new THREE.Group();
      model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));
      squad.prefabs[EnemyType.Fighter]={scene:model,size:new THREE.Vector3(12,12,12)};
      squad.ensurePrefabs=async()=>{};squad.createHitFlash=()=>new THREE.Sprite();
      const player={root:new THREE.Object3D()}, camera=new THREE.PerspectiveCamera(70,1,.1,10000);
      camera.position.set(0,0,secondLevel?0:900);camera.lookAt(0,0,secondLevel?-1000:0);camera.updateMatrixWorld(true);
      await squad.reset(1,player,undefined,0,false,EnemyType.Fighter,secondLevel,secondLevel?{center:new THREE.Vector3(0,0,-1400),radius:700}:undefined);
      squad.setActive(true);let visible=0, verifiedColor=false;
      for(let i=0;i<30 && squad.enemies[0].approachProgress<.95;i++) {
        squad.update(.05,player,camera,[],i*50,()=>{},()=>{},false,[],secondLevel,()=>{},true);
        const lines=scene.getObjectByName('enemy-combat-trails');if(!lines)continue;
        assert.ok(lines.geometry.drawRange.count<=16*16,'one bounded shared trail pool');
        if(lines.geometry.drawRange.count){visible++;const color=lines.geometry.getAttribute('color');verifiedColor ||= color.getZ(0)>color.getX(0)*1.1;}
      }
      assert.ok(visible>=3 && verifiedColor,`level ${secondLevel?2:1}: visible blue arrival trails, got ${visible}`);
      assert.equal(squad.enemies[0].velocity.length(),0,'arrival physics velocity is unchanged');
      await squad.reset(0,player);assert.equal(scene.getObjectByName('enemy-combat-trails').geometry.drawRange.count,0,'reset removes arrival trails');
    }
  } finally {await server.close()}
});

test('first-level formation launches beside its original distant destroyer slightly faster', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const scene=new THREE.Scene(),squad=new EnemySquadron({},scene,'',{},false),model=new THREE.Group(),original=new THREE.MeshBasicMaterial({fog:true});
    model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),original));squad.prefabs[EnemyType.Fighter]={scene:model,size:new THREE.Vector3(12,12,12)};
    squad.ensurePrefabs=async()=>{};squad.createHitFlash=()=>new THREE.Sprite();
    const player={root:new THREE.Object3D()},origin=new THREE.Vector3(20000,-120,7000);
    await squad.reset(2,player,origin,0,false);
    for(const enemy of squad.enemies) {
      assert.ok(enemy.approachStart.distanceTo(origin)<130,'every fighter begins beside the destroyer');
      assert.ok(Math.abs(enemy.approachDuration - 3 / 1.1) < 1e-8);
      assert.ok(enemy.approachStart.distanceTo(player.root.position)/enemy.approachDuration>6000,'flight covers the original long distance quickly');
      assert.equal(enemy.model.children[0].material.fog,false,'distant arrivals remain visible through space fog');
    }
    assert.equal(original.fog,true,'shared prefab remains unchanged');
  } finally {await server.close()}
});


test('arriving fighters and shuttle face the wave camera throughout the approach', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const {waveArrivalView}=await import('../src/wave-arrival-camera.js');
    for (const secondLevel of [false,true]) {
      const scene=new THREE.Scene(), squad=new EnemySquadron({},scene,'',{},false), model=new THREE.Group();
      model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));
      for(const type of Object.values(EnemyType)) squad.prefabs[type]={scene:model,size:new THREE.Vector3(12,12,12)};
      squad.ensurePrefabs=async()=>{};squad.createHitFlash=()=>new THREE.Sprite();
      const player={root:new THREE.Object3D()}, camera=new THREE.PerspectiveCamera(70,1,.1,25000);
      await squad.reset(2,player,secondLevel?undefined:new THREE.Vector3(20000,-120,7000),1,false,EnemyType.Fighter,secondLevel,secondLevel?{center:new THREE.Vector3(0,0,-8000),radius:4000}:undefined,secondLevel);
      for(const enemy of squad.enemies) {
        const heading=new THREE.Vector3(0,0,-1).applyQuaternion(enemy.root.quaternion);
        assert.ok(heading.dot(enemy.approachTarget.clone().sub(enemy.approachStart).normalize())>.99,'models start facing the direction of their approach');
      }
      camera.position.copy(waveArrivalView(squad.getEnemyRoots(),player.root.position).cameraPos);camera.updateMatrixWorld(true);
      squad.setActive(true);
      for(let i=0;i<30 && squad.enemies[0].approachProgress<.94;i++) {
        squad.update(.05,player,camera,[],i*50,()=>{},()=>{},false,[],secondLevel,()=>{},true);
        for(const enemy of squad.enemies) {
          const heading=new THREE.Vector3(0,0,-1).applyQuaternion(enemy.root.quaternion);
          const towardCamera=camera.position.clone().sub(enemy.root.position).normalize();
          assert.ok(heading.dot(towardCamera)>.995,`level ${secondLevel?2:1}: ship faces camera during arrival`);
          assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(enemy.root.quaternion).y>.9,'the ships stay upright');
        }
      }
    }
  } finally {await server.close()}
});

test('first-level destroyer approach keeps a separated formation in front of the player and holds it for the group shot', async () => {
  const {waveArrivalView} = await import('../src/wave-arrival-camera.js');
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const scene=new THREE.Scene(), squad=new EnemySquadron({},scene,'',{},false), model=new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));
    squad.prefabs[EnemyType.Fighter]={scene:model,size:new THREE.Vector3(12,12,12)};
    squad.ensurePrefabs=async()=>{};squad.createHitFlash=()=>new THREE.Sprite();
    const player={root:new THREE.Object3D()}, origin=new THREE.Vector3(20000,-120,7000);
    await squad.reset(3,player,origin);squad.setActive(true);
    const roots=squad.getEnemyRoots(), camera=new THREE.PerspectiveCamera(44,16/9,3,50000);
    const view=waveArrivalView(roots,player.root.position);camera.position.copy(view.cameraPos);
    for(let i=0;i<60;i++) squad.update(.05,player,camera,[],1000+i*50,()=>{},()=>{},false,[],false,()=>{},true,undefined,true);
    assert.ok(squad.enemies.every(e=>e.approachProgress===1));
    const positions=roots.map(r=>r.position.clone());
    for(let i=0;i<positions.length;i++)for(let j=i+1;j<positions.length;j++) assert.ok(positions[i].distanceTo(positions[j])>=40,'ships remain distinct in formation');
    const center=positions.reduce((a,p)=>a.add(p),new THREE.Vector3()).multiplyScalar(1/positions.length);
    assert.ok(center.distanceTo(player.root.position)<200,'formation finishes close to the player');
    for(let i=0;i<10;i++) squad.update(.05,player,camera,[],4000+i*50,()=>{},()=>{},false,[],false,()=>{},true,undefined,true);
    roots.forEach((root,i)=>assert.ok(root.position.distanceTo(positions[i])<.001,'arrived ships remain in the group shot'));
  } finally { await server.close(); }
});

test('expanded first-level formations spawn the intended fighters and stay separated', async () => {
  const {debugWave}=await import('../src/level-flow.js');
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},new THREE.Scene(),'',{},false),model=new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));
    for(const type of [EnemyType.Fighter,EnemyType.Interceptor,EnemyType.AlphaWing])squad.prefabs[type]={scene:model,size:new THREE.Vector3(12,12,12)};
    squad.ensurePrefabs=async()=>{};squad.createHitFlash=()=>new THREE.Sprite();
    const player={root:new THREE.Object3D()},origin=new THREE.Vector3(20000,-120,7000);
    for(const [wave,counts] of [[4,[3,2,0]],[5,[3,3,0]],[6,[3,3,1]]]) {
      const e=debugWave(1,wave);await squad.reset(e.fighters,player,origin,e.interceptors,e.includeAlpha);
      for(const [i,type] of [EnemyType.Fighter,EnemyType.Interceptor,EnemyType.AlphaWing].entries())
        assert.equal(squad.enemies.filter(ship=>ship.type===type).length,counts[i],`wave ${wave}: ${type}`);
      const roots=squad.getEnemyRoots();
      for(let i=0;i<roots.length;i++)for(let j=i+1;j<roots.length;j++)
        assert.ok(roots[i].position.distanceTo(roots[j].position)>=35,`wave ${wave} ships do not overlap`);
    }
  } finally {await server.close()}
});
