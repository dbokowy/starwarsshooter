import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createAlliedSquadron } from '../src/allied-squadron.js';

const camera = new THREE.PerspectiveCamera(70, 16 / 9, .1, 2000);
camera.position.set(0,0,0); camera.lookAt(0,0,-1); camera.updateMatrixWorld(true);
const W=1280,H=720,M=36;

test('off-screen marker follows all four screen edges, including targets behind the camera', async () => {
  const { getAllyEdgeIndicator } = await import('../src/ally-indicators.js');
  assert.equal(getAllyEdgeIndicator(camera,new THREE.Vector3(0,0,-100),W,H,M),null);
  for(const [world,edge] of [[new THREE.Vector3(200,0,-100),'right'],[new THREE.Vector3(-200,0,-100),'left'],[new THREE.Vector3(0,200,-100),'top'],[new THREE.Vector3(0,-200,-100),'bottom'],[new THREE.Vector3(10,0,100),'right'],[new THREE.Vector3(-10,0,100),'left'],[new THREE.Vector3(0,0,100),'bottom']]){
    const result=getAllyEdgeIndicator(camera,world,W,H,M); assert.ok(result,edge);
    assert.ok(result.x>=M && result.x<=W-M && result.y>=M && result.y<=H-M);
    if(edge==='right')assert.ok(Math.abs(result.x-(W-M))<.01);
    if(edge==='left')assert.ok(Math.abs(result.x-M)<.01);
    if(edge==='top')assert.ok(Math.abs(result.y-M)<.01);
    if(edge==='bottom')assert.ok(Math.abs(result.y-(H-M))<.01);
    assert.ok(Number.isFinite(result.angle));
  }
});

test('the marker responds to camera rotation and stays finite directly behind or beside it', async () => {
  const { getAllyEdgeIndicator } = await import('../src/ally-indicators.js');
  const rotated=new THREE.PerspectiveCamera(70,16/9,.1,2000);rotated.rotation.y=-Math.PI/2;rotated.updateMatrixWorld(true);
  assert.equal(getAllyEdgeIndicator(rotated,new THREE.Vector3(100,0,0),W,H,M),null);
  for(const v of [new THREE.Vector3(-100,0,0),new THREE.Vector3(0,0,0),new THREE.Vector3(0,0,-100)]){
    const result=getAllyEdgeIndicator(rotated,v,W,H,M);assert.ok(result&&[result.x,result.y,result.angle].every(Number.isFinite));
  }
});

test('indicator identity survives the loss of the first of two deployed wingmen', () => {
  const scene=new THREE.Scene(),player=new THREE.Object3D(),model=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial());
  const allies=createAlliedSquadron({scene,player,model,getTargets:()=>[],hitTarget:()=>{}});
  assert.equal(typeof allies.getIndicatorTargets,'function');
  const targets=allies.getIndicatorTargets();assert.equal(targets.length,2);assert.ok(targets.every(t=>!t.active));
  allies.setEncounter(2,3);allies.update(.05,1);
  assert.deepEqual(targets.map(t=>[t.index,t.active]),[[0,true],[1,true]]);
  allies.takeDamage(targets[0].root,100);
  assert.deepEqual(targets.map(t=>[t.index,t.active]),[[0,false],[1,true]]);
  allies.setEncounter(1,1);assert.ok(targets.every(t=>!t.active));
});


test('a living wingman behind the player keeps a bearing even when the chase camera sees it', async () => {
  const { getAllyEdgeIndicator, isAllyBehindPlayer } = await import('../src/ally-indicators.js');
  const playerPosition = new THREE.Vector3(0, 0, -50);
  const playerRotation = new THREE.Quaternion();
  const behind = new THREE.Vector3(-15, 0, -35);
  const ahead = new THREE.Vector3(-15, 0, -70);
  assert.equal(isAllyBehindPlayer(playerPosition, playerRotation, behind), true);
  assert.equal(isAllyBehindPlayer(playerPosition, playerRotation, ahead), false);
  assert.equal(getAllyEdgeIndicator(camera, behind, W, H, M), null, 'behind player can still be in camera view');
  const marker = getAllyEdgeIndicator(camera, behind, W, H, M, true);
  assert.ok(marker && Math.abs(marker.x - M) < .01, 'forced marker points to the bearing');
  const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0), Math.PI / 2);
  assert.equal(isAllyBehindPlayer(playerPosition, turned, playerPosition.clone().add(new THREE.Vector3(20,0,0))), true);
});
