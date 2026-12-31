import * as THREE from 'three';
import { segmentSphereContactTime } from './swept-sphere.js';
import { createFighterTrails } from './fighter-trails.js';

const MAX_AMMO = 2, MAX_RANGE = 1800, MIN_SPEED = 360, TURN_RATE = 4.5, LOCK_TIME = 2;
const forwardAxis = new THREE.Vector3(0, 0, -1), origin = new THREE.Vector3();

// Acquisition uses the actual projected reticle in pixels, with a small bounded
// allowance for a target's silhouette rather than a screen-wide magnet.
export function createTorpedoSystem({scene, player, camera, getTargets, onHit, isBlocked = () => false, onBlocked = () => {}, onEvasion = () => {}, onFire = () => {}, random = Math.random}) {
  let level=1, count=0, locked=null, enabled=false, asset=null, lockTime=0, flashTime=0, suppressed=null, trails=null;
  const reticlePosition=new THREE.Vector3();
  const shots=[], point=new THREE.Vector3(), forward=new THREE.Vector3(), projected=new THREE.Vector3();
  const relativeFrom=new THREE.Vector3(), relativeTo=new THREE.Vector3(), desired=new THREE.Vector3();
  const impactPoint=new THREE.Vector3(), probePoint=new THREE.Vector3();
  function clearShots() { for (const shot of shots) { shot.active=false; shot.root.visible=false; shot.target=null; shot.alive=false; } trails?.reset(); }
  function setLevel(next) { level=next;count=level===2?MAX_AMMO:0;locked=null;lockTime=0;flashTime=0;suppressed=null;enabled=false;clearShots(); }
  function setCount(next) { count=level===2 && Number.isFinite(next) ? Math.min(MAX_AMMO,Math.max(0,Math.floor(next))) : 0; }
  function setAsset(next) {
    if (asset) return;
    asset=next;
    for(let i=0;i<MAX_AMMO;i++) {
      const effect=asset.create({engine:true,trail:true});effect.root.scale.setScalar(6);effect.root.visible=false;scene.add(effect.root);
      shots.push({...effect,active:false,target:null,direction:new THREE.Vector3(),lastTarget:new THREE.Vector3(),previous:new THREE.Vector3(),velocity:new THREE.Vector3(),position:effect.root.position,alive:false,continuous:true,trailOffset:1,age:0,speed:MIN_SPEED});
    }
    trails=createFighterTrails({fighters:shots,group:scene});
  }
  function acquire(targets,crosshair,width,height) {
    camera.updateWorldMatrix(true,false);
    forward.copy(forwardAxis).applyQuaternion(player.quaternion);
    let best=null, bestDistance=Infinity;
    for(const target of targets) {
      if(!target.root.visible) continue;
      point.copy(target.root.position).sub(player.position);
      const distance=point.length();
      if(distance<10||distance>MAX_RANGE||point.dot(forward)<=0)continue;
      projected.copy(target.root.position).project(camera);
      if(projected.z < -1 || projected.z > 1)continue;
      const dx=(projected.x-crosshair.x)*width*.5, dy=(projected.y-crosshair.y)*height*.5;
      const pixels=Math.hypot(dx,dy), allowance=Math.min(24,(target.boundingRadius||8)*height/(2*distance*Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))));
      if(pixels<=45+allowance && pixels<bestDistance){best=target.root;bestDistance=pixels;}
    }
    return best;
  }
  function update({delta,enabled:canPlay,crosshair,width,height}) {
    enabled=level===2 && !!canPlay;
    if(!enabled){locked=null;lockTime=0;flashTime=0;suppressed=null;for(const shot of shots)if(shot.active)shot.root.visible=false;trails?.reset();return;}
    const targets=getTargets();
    const dt=Math.min(.1,Math.max(0,Number.isFinite(delta)?delta:0));
    const candidate=count>0 ? acquire(targets,crosshair,width,height) : null;
    if(suppressed && candidate!==suppressed) suppressed=null;
    if(flashTime>0) flashTime=Math.max(0,flashTime-dt);
    if(locked) {
      lockTime=Math.max(0,lockTime-dt);
      if(targets.some(t=>t.root===locked && t.root.visible)) reticlePosition.copy(locked.position);
      else if(flashTime<=0) {suppressed=locked;locked=null;lockTime=0;}
      if(lockTime<=0 && flashTime<=0){suppressed=locked;locked=null;}
    }
    if(!locked && flashTime<=0 && candidate && candidate!==suppressed){locked=candidate;lockTime=LOCK_TIME;reticlePosition.copy(candidate.position);}
    for(const shot of shots) {
      if(!shot.active)continue;
      shot.root.visible=true;
      const target=targets.find(item=>item.root===shot.target);
      if(!target || !target.root.visible){shot.active=false;shot.alive=false;shot.root.visible=false;continue;}
      shot.age+=dt;
      shot.previous.copy(shot.root.position);
      desired.copy(target.root.position).sub(shot.root.position).normalize();
      shot.direction.lerp(desired,1-Math.exp(-TURN_RATE*dt)).normalize();
      shot.speed=Math.max(MIN_SPEED, (target.velocity?.length?.() || 0)*1.5);
      shot.velocity.copy(shot.direction).multiplyScalar(shot.speed);
      shot.root.position.addScaledVector(shot.direction,shot.speed*dt);
      shot.root.quaternion.setFromUnitVectors(forwardAxis,shot.direction);
      shot.update(shot.age);
      relativeFrom.copy(shot.previous).sub(shot.lastTarget);
      relativeTo.copy(shot.root.position).sub(target.root.position);
      shot.lastTarget.copy(target.root.position);
      const contact=segmentSphereContactTime(relativeFrom,relativeTo,origin,(target.boundingRadius||8)+2);
      impactPoint.lerpVectors(shot.previous,shot.root.position,contact ?? 1);
      if(isBlocked(shot.previous,impactPoint,1.5)){
        // Find the near side of the obstruction, so its geometry can shield
        // ships behind it from the resulting blast.
        let low=0, high=contact ?? 1;
        for(let i=0;i<10;i++) {
          const middle=(low+high)*.5;
          probePoint.lerpVectors(shot.previous,shot.root.position,middle);
          if(isBlocked(shot.previous,probePoint,1.5)) high=middle; else low=middle;
        }
        impactPoint.lerpVectors(shot.previous,shot.root.position,low);
        shot.active=false;shot.alive=false;shot.root.visible=false;onBlocked(impactPoint.clone());continue;
      }
      if(contact !== null){
        shot.active=false;shot.alive=false;shot.root.visible=false;onHit(target.root,impactPoint.clone());continue;
      }
      if(shot.age>=25){shot.active=false;shot.alive=false;shot.root.visible=false;}
    }
    trails?.update(dt);
  }
  function fire() {
    if(!enabled||!locked||count<=0||!asset||!getTargets().some(target=>target.root===locked))return false;
    const shot=shots.find(item=>!item.active);if(!shot)return false;
    shot.target=locked;shot.active=true;shot.alive=true;shot.age=0;shot.root.visible=true;
    flashTime=LOCK_TIME;lockTime=LOCK_TIME;reticlePosition.copy(locked.position);
    shot.direction.copy(forwardAxis).applyQuaternion(player.quaternion).normalize();
    shot.root.position.set(shots.indexOf(shot)===0 ? -2.2 : 2.2,-.8,-8).applyQuaternion(player.quaternion).add(player.position);
    shot.root.quaternion.setFromUnitVectors(forwardAxis,shot.direction);
    shot.lastTarget.copy(locked.position);shot.velocity.copy(shot.direction).multiplyScalar(MIN_SPEED);trails?.seed(shot);
    if(random()<.15) onEvasion(locked,shot.root.position.clone());
    count--;onFire();return true;
  }
  return {setLevel,setCount,setAsset,update,fire,clearShots,shots,get count(){return count},get lock(){return locked && getTargets().some(target=>target.root===locked && target.root.visible) ? locked : null},get reticleTarget(){return locked ? reticlePosition : null},get flashing(){return flashTime>0},get trails(){return trails},get ready(){return !!asset}};
}
