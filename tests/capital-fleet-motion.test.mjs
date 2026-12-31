import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCapitalFleetMotion } from '../src/capital-fleet-motion.js';
import * as fleetMotion from '../src/capital-fleet-motion.js';
import { LEVEL_TWO_CAPITAL_LAYOUT as layout, createImperialCapitalShips, createBackgroundBattle, createRebelCapitalShip } from '../src/background-battle.js';

const all = () => [...layout.imperial.map((s,i)=>({...s,id:`imperial-${i}`})),
  ...layout.frigates.map((s,i)=>({...s,id:`frigate-${i}`})),...layout.additional.map(s=>({...s,id:s.key}))];
const cruiseSpeed = 4.6 * 26.0869565217 * .16;

test('capital ships fly at sixteen percent of maximum non-boost cruise speed, independent of the player', () => {
  const maxCruiseSpeed = 4.6 * 26.0869565217;
  assert.ok(Math.abs(fleetMotion.capitalFleetSpeed(maxCruiseSpeed) - 19.2) < 1e-8);
  assert.equal(fleetMotion.capitalFleetSpeed(NaN), 0);
  const entry = all()[0], position = entry.position.clone();
  const motion = createCapitalFleetMotion([entry], fleetMotion.capitalFleetSpeed(maxCruiseSpeed));
  motion.register({id:entry.id,position,quaternion:new THREE.Quaternion(),forward:new THREE.Vector3(0,0,1),onUpdate:()=>{}});
  for (const playerSpeed of [4.6, 120, 180, 0, 60]) {
    const before = position.clone(); motion.update(.1);
    assert.ok(Math.abs(position.distanceTo(before) / .1 - 19.2) < 1e-6, `fixed cruise while player moves at ${playerSpeed}`);
  }
});

test('all capital ships fly forward at their cruise speed with gentle pitch and inertia', () => {
  const entries=all(), motion=createCapitalFleetMotion(entries,cruiseSpeed), ships=[];
  for (const [i,entry] of entries.entries()) {
    const position=entry.position.clone(), quaternion=new THREE.Quaternion(), forward=new THREE.Vector3(0,0,1);
    motion.register({id:entry.id,position,quaternion,forward,onUpdate:()=>{}});
    ships.push({position,quaternion,forward,initial:position.clone(),id:entry.id});
  }
  let priorDirection=null, maxTurn=0;
  for(let n=0;n<2000;n++) {
    const before=ships.map(s=>s.position.clone());motion.update(.1);
    for(let i=0;i<ships.length;i++) {
      const direction=ships[i].position.clone().sub(before[i]).normalize();
      assert.ok(Math.abs(ships[i].position.distanceTo(before[i])/.1-cruiseSpeed)<.001,'actual speed matches fleet cruise speed');
      const bow=ships[i].forward.clone().applyQuaternion(ships[i].quaternion);
      assert.ok(bow.dot(direction)>.99999,'bows follow the direction of travel');
      assert.ok(Math.abs(Math.asin(bow.y))<=THREE.MathUtils.degToRad(5)+1e-6,'pitch stays within five degrees');
      if(i===0&&priorDirection)maxTurn=Math.max(maxTurn,priorDirection.angleTo(direction));
      if(i===0)priorDirection=direction;
    }
  }
  assert.ok(ships.every(s=>s.position.distanceTo(s.initial)>300),'every hull has flown a meaningful distance');
  assert.ok(maxTurn>0 && maxTurn<THREE.MathUtils.degToRad(.2),'turning is gradual');
});

test('capital ship heading remains near its original course over a long flight', () => {
  const entry=all()[0], position=entry.position.clone(), quaternion=new THREE.Quaternion(), forward=new THREE.Vector3(0,0,1);
  const motion=createCapitalFleetMotion([entry],cruiseSpeed);
  motion.register({id:entry.id,position,quaternion,forward,onUpdate:()=>{}});
  for(let n=0;n<20000;n++) {
    motion.update(.1);
    const bow=forward.clone().applyQuaternion(quaternion).normalize();
    assert.ok(bow.angleTo(forward) < THREE.MathUtils.degToRad(7), 'no orbit or barrel roll');
    assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(quaternion).y > .99, 'no barrel roll');
  }
});

test('yaw and pitch never add a roll around the ship bow', () => {
  const entry=all()[0], position=entry.position.clone(), quaternion=new THREE.Quaternion();
  const forward=new THREE.Vector3(.6,0,.8).normalize(), worldUp=new THREE.Vector3(0,1,0);
  const originalRight=worldUp.clone().cross(forward).normalize();
  const motion=createCapitalFleetMotion([entry],cruiseSpeed);
  motion.register({id:entry.id,position,quaternion,forward,onUpdate:()=>{}});
  for(let n=0;n<8000;n++) {
    motion.update(.1);
    const bow=forward.clone().applyQuaternion(quaternion).normalize();
    const actualRight=originalRight.clone().applyQuaternion(quaternion).normalize();
    const levelRight=worldUp.clone().cross(bow).normalize();
    assert.ok(actualRight.distanceTo(levelRight)<1e-8, 'no twist around the forward axis');
  }
});

test('opposing capital ships steer gently to retain clearance without changing speed', () => {
  const entries=[{id:'a',position:new THREE.Vector3(-1000,0,0),size:200},{id:'b',position:new THREE.Vector3(1000,0,0),size:200}];
  const speed=19.2, motion=createCapitalFleetMotion(entries,speed), ships=entries.map(e=>({position:e.position.clone(),quaternion:new THREE.Quaternion()}));
  motion.register({id:'a',...ships[0],forward:new THREE.Vector3(1,0,0),onUpdate:()=>{}});
  motion.register({id:'b',...ships[1],forward:new THREE.Vector3(-1,0,0),onUpdate:()=>{}});
  let previous=null, maxTurn=0;
  for(let n=0;n<3500;n++){
    const before=ships.map(s=>s.position.clone());motion.update(.1);
    for(let i=0;i<ships.length;i++) assert.ok(Math.abs(ships[i].position.distanceTo(before[i])/.1-speed)<1e-7, 'speed is constant');
    const heading=ships[0].position.clone().sub(before[0]).normalize();if(previous)maxTurn=Math.max(maxTurn,previous.angleTo(heading));previous=heading;
    assert.ok(ships[0].position.distanceTo(ships[1].position)>=220,'ships retain their clearance');
  }
  assert.ok(maxTurn<THREE.MathUtils.degToRad(.2),'avoidance turns smoothly');
});

test('separate flight paths keep every large hull apart and clear of the Death Star and flight corridor', () => {
  const entries=all(), motion=createCapitalFleetMotion(entries,cruiseSpeed), ships=[];
  for(const entry of entries) {
    const position=entry.position.clone(), quaternion=new THREE.Quaternion();
    motion.register({id:entry.id,position,quaternion,forward:new THREE.Vector3(0,0,1),onUpdate:()=>{}});
    ships.push({...entry,position});
  }
  const station=new THREE.Vector3(0,-1800,-8500);
  for(let n=0;n<18000;n++) {
    motion.update(.1);
    if(n%50)continue;
    for(let i=0;i<ships.length;i++) {
      const a=ships[i];
      assert.ok(Math.abs(a.position.x)>a.size*.5+150,'central corridor remains clear');
      assert.ok(a.position.distanceTo(station)>a.size*Math.sqrt(3)/2+4250,'hulls remain clear of station');
      for(let j=i+1;j<ships.length;j++) assert.ok(a.position.distanceTo(ships[j].position)>(a.size+ships[j].size)*.55,'hulls maintain clearance');
    }
  }
});

test('reset and late registration preserve the initial pose and deterministic paths', () => {
  const entries=all(), motion=createCapitalFleetMotion(entries,cruiseSpeed), e=entries[0], position=e.position.clone();
  const quaternion=new THREE.Quaternion(), forward=new THREE.Vector3(0,0,1);
  motion.update(3);motion.register({id:e.id,position,quaternion,forward,onUpdate:()=>{}});
  assert.ok(position.equals(e.position),'a late-loaded ship does not jump');
  for(let i=0;i<50;i++)motion.update(.1);
  const first=position.clone();motion.reset();assert.ok(position.distanceTo(e.position)<1e-9);
  for(let i=0;i<50;i++)motion.update(.1);
  assert.ok(position.distanceTo(first)<1e-9);
});

test('all three rendered capital ship types face their own direction of travel', () => {
  const entries=all(), motion=createCapitalFleetMotion(entries,cruiseSpeed);
  const model=()=>new THREE.Mesh(new THREE.BoxGeometry(2,1,3),new THREE.MeshStandardMaterial());
  const imperial=createImperialCapitalShips(model(),model());
  const frigate=createBackgroundBattle({xwing:model(),tie:model(),frigate:model()}).capitalShips[0];
  const rebel=createRebelCapitalShip(model(),layout.additional[0]);
  const ships=imperial.ships.map(ship=>({id:`imperial-${ship.layoutIndex}`,ship,bow:new THREE.Vector3(1,0,0)}));
  ships.push({id:'frigate-0',ship:frigate,bow:new THREE.Vector3(0,0,1)});
  ships.push({id:layout.additional[0].key,ship:{position:rebel.group.position,orientation:rebel.group.quaternion,
    forward:rebel.bow.clone().applyQuaternion(rebel.group.quaternion),applyPose:()=>{}},bow:rebel.bow});
  for(const {id,ship} of ships) motion.register({id,position:ship.position,quaternion:ship.orientation,forward:ship.forward,onUpdate:ship.applyPose});
  for(let n=0;n<100;n++) {
    const before=ships.map(({ship})=>ship.position.clone());motion.update(.1);
    for(let i=0;i<ships.length;i++) {
      const {ship,bow}=ships[i], velocity=ship.position.clone().sub(before[i]).normalize();
      assert.ok(bow.clone().applyQuaternion(ship.orientation).normalize().dot(velocity)>.99999,`${ships[i].id} faces forward`);
    }
  }
});

test('rendered capital hulls do not roll during a long mixed-fleet update', () => {
  const scene=new THREE.Scene(), entries=all(), motion=createCapitalFleetMotion(entries,cruiseSpeed);
  const model=()=>new THREE.Mesh(new THREE.BoxGeometry(2,1,3),new THREE.MeshStandardMaterial());
  const imperial=createImperialCapitalShips(model()), battle=createBackgroundBattle({xwing:model(),tie:model(),frigate:model()});
  scene.add(imperial.group,battle.group);
  const ships=imperial.ships.map(ship=>({id:`imperial-${ship.layoutIndex}`,ship}));
  ships.push({id:'frigate-0',ship:battle.capitalShips[0]});
  for(const def of layout.additional){
    const rebel=createRebelCapitalShip(model(),def);scene.add(rebel.group);
    ships.push({id:def.key,ship:{position:rebel.group.position,orientation:rebel.group.quaternion,
      forward:rebel.bow.clone().applyQuaternion(rebel.group.quaternion),surfaceMeshes:[rebel.group],applyPose:()=>{}}});
  }
  const up=new THREE.Vector3(0,1,0),temp=new THREE.Matrix4(),instance=new THREE.Matrix4();
  const rendered = ship => {
    const mesh=ship.surfaceMeshes[0];mesh.updateWorldMatrix(true,true);
    if(mesh.isInstancedMesh){mesh.getMatrixAt(ship.surfaceInstanceId??0,instance);temp.multiplyMatrices(mesh.matrixWorld,instance);}else temp.copy(mesh.matrixWorld);
    const q=new THREE.Quaternion();temp.decompose(new THREE.Vector3(),q,new THREE.Vector3());return q.normalize();
  };
  for(const item of ships){
    const s=item.ship;motion.register({id:item.id,position:s.position,quaternion:s.orientation,forward:s.forward,onUpdate:s.applyPose});
    item.base=rendered(s);item.forward=s.forward.clone().setY(0).normalize();item.right=up.clone().cross(item.forward).normalize();
  }
  for(let n=0;n<2400;n++){
    motion.update(.1);if(n%10)continue;
    battle.update(n*.1,.1);scene.updateMatrixWorld(true);
    for(const item of ships){
      const current=rendered(item.ship), delta=current.clone().multiply(item.base.clone().invert());
      assert.ok(item.base.angleTo(current)<THREE.MathUtils.degToRad(4),`${item.id} stays close to its initial pose`);
      const bow=item.forward.clone().applyQuaternion(delta).normalize();
      const right=item.right.clone().applyQuaternion(delta).normalize(), levelRight=up.clone().cross(bow).normalize();
      assert.ok(right.distanceTo(levelRight)<.00001,`${item.id} has no accumulated roll`);
    }
  }
});
