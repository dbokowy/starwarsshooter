import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createCapitalCollisions} from '../src/capital-collision.js';
import {createWreckEnemyCollisions} from '../src/wreck-encounter.js';

const v=(x,y,z)=>new THREE.Vector3(x,y,z);
function makeShip() {
  const scene=new THREE.Scene(), group=new THREE.Group(), mesh=new THREE.Mesh(new THREE.BoxGeometry(30,10,120),new THREE.MeshBasicMaterial());
  scene.add(group);group.add(mesh);group.updateMatrixWorld(true);
  return {scene,group,ship:{position:group.position,orientation:group.quaternion,size:120,surfaceMeshes:[group]}};
}

test('moving fighter paths hit the actual rendered hull but miss empty space',async()=>{
  const {ship}=makeShip(), system=createCapitalCollisions({getShips:()=>[ship]});await system.prepare();system.snapshot();
  assert.ok(system.hitSegment(v(0,0,100),v(0,0,-100),1),'a fast fighter cannot tunnel through the hull');
  assert.equal(system.hitSegment(v(60,0,100),v(60,0,-100),1),false,'empty space is not solid');
  assert.ok(system.hitSegment(v(16,0,100),v(16,0,-100),2),'fighter radius reaches a nearby hull edge');
  assert.ok(system.hitSegment(v(0,0,60.5),v(0,0,60.5),1),'a stationary fighter touching the hull collides');
});

test('collision follows ship translation and orientation, including a moving hull hitting a stationary fighter',async()=>{
  const {ship,group}=makeShip(), system=createCapitalCollisions({getShips:()=>[ship]});
  await system.prepare();group.position.set(-100,0,0);system.snapshot();group.position.set(100,0,0);
  assert.ok(system.hitSegment(v(0,0,0),v(0,0,0),1),'relative motion includes the moving capital hull');
  group.position.set(0,0,0);group.rotation.y=Math.PI/2;system.snapshot();
  assert.ok(system.hitSegment(v(80,0,0),v(-80,0,0),1),'rotated hull remains collidable');
  assert.equal(system.hitSegment(v(0,0,50),v(0,0,40),1),false,'previous orientation is not a permanent invisible obstacle');
});

test('only the selected instance is collidable and distant ships skip geometry tests',async()=>{
  const scene=new THREE.Scene(), mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(20,20,20),new THREE.MeshBasicMaterial(),2);
  scene.add(mesh);mesh.setMatrixAt(0,new THREE.Matrix4().makeTranslation(0,0,0));mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(500,0,0));mesh.updateMatrixWorld(true);
  const ship={position:v(0,0,0),orientation:new THREE.Quaternion(),size:40,surfaceMeshes:[mesh],surfaceInstanceId:0};
  const system=createCapitalCollisions({getShips:()=>[ship]});await system.prepare();system.snapshot();
  assert.ok(system.hitSegment(v(0,0,50),v(0,0,-50),1));
  assert.equal(system.hitSegment(v(500,0,50),v(500,0,-50),1),false);
  const before=system.stats.narrowPhase;system.hitSegment(v(10000,0,0),v(10000,0,100),1);
  assert.equal(system.stats.narrowPhase,before,'distant models avoid triangle tests');
});

test('shared hull geometry is indexed once and preparation can be interrupted safely',async()=>{
  const {ship,group}=makeShip(),secondGroup=group.clone(),second={position:secondGroup.position,orientation:secondGroup.quaternion,size:120,surfaceMeshes:[secondGroup]};
  const system=createCapitalCollisions({getShips:()=>[ship,second]});
  assert.equal(await system.prepare({isActive:()=>false}),false);assert.equal(system.stats.geometryCount,0);
  assert.equal(await system.prepare(),true);assert.equal(system.stats.geometryCount,1);
  const triangles=system.stats.triangleCount;await system.prepare();
  assert.equal(system.stats.geometryCount,1);assert.equal(system.stats.triangleCount,triangles);
});

test('active enemy collision destroys and counts once while cinematic arrivals remain protected',async()=>{
  const {ship}=makeShip(), hulls=createCapitalCollisions({getShips:()=>[ship]});await hulls.prepare();hulls.snapshot();
  const active=new THREE.Object3D(),arriving=new THREE.Object3D();active.position.z=100;arriving.position.z=100;
  let roots=[active,arriving];const destroyed=[];
  const enemies={getEnemyRoots:()=>roots,getCollisionRadius:()=>2,isEnemyArrivingByRoot:root=>root===arriving,
    destroyEnemyByRoot:root=>{if(!roots.includes(root))return null;roots=roots.filter(x=>x!==root);return 'fighter';}};
  const encounters=createWreckEnemyCollisions();encounters.snapshot(enemies);active.position.z=-100;arriving.position.z=-100;
  encounters.resolve(enemies,hulls.hitSegment,type=>destroyed.push(type));
  assert.deepEqual(destroyed,['fighter']);assert.deepEqual(roots,[arriving]);
  encounters.resolve(enemies,hulls.hitSegment,type=>destroyed.push(type));assert.equal(destroyed.length,1);
});
