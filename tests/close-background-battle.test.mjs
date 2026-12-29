import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as THREE from 'three';
import {createBackgroundBattle} from '../src/background-battle.js';

const model=()=>new THREE.Mesh(new THREE.BoxGeometry(2,1,3),new THREE.MeshStandardMaterial());

test('background X-wings merge compatible parts into instanced draws',()=>{
  const xwing=new THREE.Group(), material=new THREE.MeshStandardMaterial();
  for(let i=0;i<3;i++){const part=new THREE.Mesh(new THREE.BoxGeometry(2,1,3),material);part.position.x=i*3;xwing.add(part);}
  const battle=createBackgroundBattle({xwing,tie:model(),frigate:model()});
  assert.equal(battle.group.children.filter(child=>child.isInstancedMesh).length,3,'one draw per fighter side and frigates for compatible materials');
});

test('nearby skirmish fighters move quickly and target only the opposing background side',()=>{
  const player=new THREE.Object3D(); player.position.set(0,0,40);
  const battle=createBackgroundBattle({xwing:model(),tie:model(),frigate:model(),player});
  assert.equal(battle.fighters.length,6);
  assert.ok(battle.fighters.every(f=>f.position.distanceTo(player.position)<1200));
  const initial=battle.fighters.map(f=>f.position.clone());
  for(let t=0.05;t<=2;t+=0.05)battle.update(t,0.05);
  assert.ok(battle.fighters.every((fighter,i)=>fighter.position.distanceTo(initial[i])>50));
  const ties=battle.fighters.filter(f=>f.side==='empire');
  assert.ok(ties.every(f=>battle.fighters.includes(f.target) && f.target.side==='rebel'));
  assert.ok(battle.fighters.every(f=>f.target!==player));
});

test('only player bullets can accidentally destroy a background fighter without wave effects',()=>{
  const player=new THREE.Object3D(), scene=new THREE.Scene(), destroyed=[];
  const battle=createBackgroundBattle({xwing:model(),tie:model(),frigate:model(),player,onFighterDestroyed:(position,side)=>destroyed.push({position,side})});
  scene.add(battle.group); battle.group.visible=true;
  const fighter=battle.fighters[0], shot=new THREE.Object3D();
  shot.position.copy(fighter.position).add(new THREE.Vector3(0,0,-12)); scene.add(shot);
  const bullets=[{mesh:shot,velocity:new THREE.Vector3(0,0,-320),life:1}];
  assert.equal(battle.hitPlayerBullets(bullets,0.1),1);
  assert.equal(bullets.length,0); assert.equal(shot.parent,null);
  assert.equal(fighter.alive,false); assert.equal(destroyed.length,1);
  assert.equal(battle.fighters.length,6,'destroying scenery does not change the active wave');
  const still = new THREE.Object3D(); still.position.copy(battle.fighters[1].position); scene.add(still);
  const stillBullets = [{mesh:still,velocity:new THREE.Vector3(),life:1}];
  assert.equal(battle.hitPlayerBullets(stillBullets,0),1,'a stationary point is also checked safely');
  battle.update(10,0.05);
  assert.equal(fighter.alive,true,'background traffic returns after a short delay');
});
