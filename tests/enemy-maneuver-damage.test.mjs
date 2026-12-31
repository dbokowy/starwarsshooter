import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

test('only heavily damaged active enemies have small bounded steering interruptions', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},new THREE.Scene(),'',{},false), target=new THREE.Vector3(10,20,-200);
    function make(health, progress=1) {
      let calls=0;
      const enemy={type:EnemyType.Fighter,root:new THREE.Object3D(),velocity:new THREE.Vector3(0,0,-80),
        archetype:{...squad.archetypes[EnemyType.Fighter],health:10}, health,shield:5,
        orbitAngle:.2,radiusOffset:0,wanderPhase:.2,wanderSpeed:.2,formationOffset:new THREE.Vector3(),
        approachProgress:progress,approachDuration:2,approachStart:new THREE.Vector3(),approachTarget:new THREE.Vector3(),
        arrivalGraceUntil:1, maneuverDamage:{update:(_dt,ratio)=>{calls++;return {intensity:ratio<.4?1:0,engineIndex:0}}}};
      return {enemy,calls:()=>calls};
    }
    function move(sample,paused=false){squad.updateMovement(sample.enemy,.1,target,[],false,false,paused);}
    const normal=make(10),borderline=make(4),damaged=make(3),paused=make(3),arriving=make(3,0);
    [normal,borderline,damaged].forEach(sample=>move(sample));move(paused,true);move(arriving,true);
    assert.ok(normal.enemy.root.position.distanceTo(borderline.enemy.root.position)<1e-8,'exactly 60% damage has no penalty');
    const drift=normal.enemy.root.position.distanceTo(damaged.enemy.root.position);
    assert.ok(drift>.005 && drift<1,`damage creates a subtle deviation, got ${drift}`);
    assert.ok(normal.enemy.root.position.distanceTo(paused.enemy.root.position)<1e-8,'presentations retain their normal trajectory');
    assert.equal(paused.calls(),0,'malfunctions do not advance while paused');assert.equal(arriving.calls(),0,'arrivals are unaffected');
    assert.ok(damaged.enemy.velocity.length()<=damaged.enemy.archetype.maxSpeed,'speed remains bounded');
  } finally {await server.close()}
});

test('a real damage fault starts intermittently and clears as the hull recovers', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},new THREE.Scene(),'',{},false), archetype={...squad.archetypes[EnemyType.Fighter],health:10};
    const enemy={type:EnemyType.Fighter,root:new THREE.Object3D(),velocity:new THREE.Vector3(0,0,-80),archetype,health:3,
      orbitAngle:.2,radiusOffset:0,wanderPhase:.2,wanderSpeed:.2,formationOffset:new THREE.Vector3(),approachProgress:1,arrivalGraceUntil:1};
    let peak=0;
    for(let i=0;i<200;i++){squad.updateMovement(enemy,.1,new THREE.Vector3(10,20,-200),[]);peak=Math.max(peak,enemy.maneuverDamage?.state.intensity??0);}
    assert.ok(peak>.5,'the real controller produces a brief interruption');
    enemy.health=4;squad.updateMovement(enemy,.1,new THREE.Vector3(10,20,-200),[]);
    assert.equal(enemy.maneuverDamage.state.intensity,0,'repair to the threshold clears the fault');
  } finally {await server.close()}
});


test('a torpedo evasion produces a bounded lateral maneuver and expires', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},new THREE.Scene(),'',{},false);
    function make(){return {type:EnemyType.Fighter,root:new THREE.Object3D(),velocity:new THREE.Vector3(0,0,-80),
      archetype:squad.archetypes[EnemyType.Fighter],health:4,orbitAngle:.2,radiusOffset:0,wanderPhase:.2,wanderSpeed:.2,
      formationOffset:new THREE.Vector3(),approachProgress:1,arrivalGraceUntil:1};}
    const evader=make(), control=make();evader.root.position.z=-100;control.root.position.z=-100;
    squad.enemies.push(evader);squad.requestTorpedoEvasion(evader.root,new THREE.Vector3());
    assert.ok(evader.torpedoDodge);const d=evader.torpedoDodge.direction.clone();assert.ok(Math.abs(d.z)<.001);
    squad.enemies.length=0;const target=new THREE.Vector3(0,0,-300);
    squad.updateMovement(evader,.1,target,[],false,false,false);squad.updateMovement(control,.1,target,[],false,false,false);
    assert.ok(evader.root.position.distanceTo(control.root.position)>.01);
    for(let i=0;i<20;i++)squad.updateMovement(evader,.1,target,[],false,false,false);
    assert.ok(evader.torpedoDodge.remaining<=0);assert.ok(evader.velocity.length()<=evader.archetype.maxSpeed);
  } finally {await server.close()}
});
