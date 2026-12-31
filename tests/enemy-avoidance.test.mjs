import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
import { createDebrisField } from '../src/debris-field.js';
import * as debris from '../src/debris-field.js';

test('enemy pilots anticipate obstacles according to difficulty without steering around hazards behind them', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron}=await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},new THREE.Scene(),'',{},false);
    const pilot=()=>({root:new THREE.Object3D(),velocity:new THREE.Vector3(0,0,-170),orbitAngle:0,radiusOffset:0,
      wanderPhase:0,wanderSpeed:0,formationOffset:new THREE.Vector3(),approachProgress:1,arrivalGraceUntil:1,
      boundingRadius:7,health:3,archetype:{health:3,speedTarget:170,maxAccel:130,maxSpeed:230,collisionFailChance:0}});
    const hazard={position:new THREE.Vector3(12,0,-130),radius:25,hazard:true};
    const simulate=(level,obstacles)=>{squad.setDifficulty(level);const e=pilot();squad.updateMovement(e,.1,new THREE.Vector3(0,0,-1000),obstacles);return e.velocity.clone()};
    const baseline=simulate('normal',[]),easy=simulate('easy',[hazard]),normal=simulate('normal',[hazard]),hard=simulate('hard',[hazard]);
    assert.ok(normal.x < easy.x-1,'normal pilots start turning sooner');
    const distant={...hazard,position:new THREE.Vector3(12,0,-220)};
    assert.ok(simulate('hard',[distant]).x < simulate('normal',[distant]).x-1,'hard pilots anticipate more distant hazards');
    assert.ok(hard.x < baseline.x-1,'hard pilots steer around an approaching hazard');
    assert.ok(normal.x < baseline.x-1,'normal difficulty avoids an obstacle before reaching the old short-range buffer');
    assert.ok(simulate('hard',[{...hazard,position:new THREE.Vector3(12,0,130)}]).distanceTo(baseline)<1e-8,'obstacles behind the ship do not trigger prediction');
    const crashes=(level,predictive=true)=>{
      squad.setDifficulty(level);let count=0;
      for(let x=-25;x<=25;x+=5)for(let z=-500;z<=-150;z+=50){
        const e=pilot();e.velocity.z=-230;
        const obstacle={position:new THREE.Vector3(x,0,z),radius:25,hazard:predictive};
        for(let i=0;i<90;i++){
          const previous=e.root.position.clone();squad.updateMovement(e,.05,new THREE.Vector3(0,0,-1000),[obstacle]);
          if(new THREE.Line3(previous,e.root.position).closestPointToPoint(obstacle.position,true,new THREE.Vector3()).distanceTo(obstacle.position)<32){count++;break}
        }
      }
      return count;
    };
    const old=crashes('normal',false), low=crashes('easy'), mid=crashes('normal'), high=crashes('hard');
    assert.ok(mid<old,`normal improves on the old short-range steering (${mid} vs ${old})`);
    assert.ok(high<mid&&mid<low,`hard < normal < easy collisions: ${high}, ${mid}, ${low}`);
  } finally {await server.close()}
});

test('only rendered and undestroyed wreck debris become avoidance hazards', () => {
  const player=new THREE.Object3D(), camera=new THREE.PerspectiveCamera(70,1,.1,1000);
  const model=new THREE.Group();model.add(new THREE.Mesh(new THREE.BoxGeometry(2,1,3),new THREE.MeshBasicMaterial()));
  const field=createDebrisField({models:new Map([['tie-wing',model]]),player,camera,seed:42});
  for(const item of field.instances)item.position.set(10000,10000,10000);
  const item=field.instances[0];item.position.set(0,0,-100);camera.lookAt(item.position);camera.updateMatrixWorld(true);
  field.group.visible=true;field.update(0);
  assert.equal(typeof debris.appendRenderedDebrisObstacles,'function');
  const hazards=[];debris.appendRenderedDebrisObstacles(hazards,field);
  assert.equal(hazards.length,1);assert.equal(hazards[0].position,item.position);assert.equal(hazards[0].hazard,true);
  field.destroy(item);const after=[];debris.appendRenderedDebrisObstacles(after,field);assert.equal(after.length,0);
});
