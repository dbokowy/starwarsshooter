import * as THREE from 'three';
import { segmentSphereContactTime } from './swept-sphere.js';

const MAX_AMMO = 2, MAX_RANGE = 1800, SPEED = 520, TURN_RATE = 3.2;
const forwardAxis = new THREE.Vector3(0, 0, -1), origin = new THREE.Vector3();

// Acquisition uses the actual projected reticle in pixels, with a small bounded
// allowance for a target's silhouette rather than a screen-wide magnet.
export function createTorpedoSystem({scene, player, camera, getTargets, onHit, isBlocked = () => false, onBlocked = () => {}}) {
  let level=1, count=0, locked=null, enabled=false, asset=null;
  const shots=[], point=new THREE.Vector3(), forward=new THREE.Vector3(), projected=new THREE.Vector3();
  const relativeFrom=new THREE.Vector3(), relativeTo=new THREE.Vector3(), desired=new THREE.Vector3();
  const impactPoint=new THREE.Vector3(), probePoint=new THREE.Vector3();
  function clearShots() { for (const shot of shots) { shot.active=false; shot.root.visible=false; shot.target=null; } }
  function setLevel(next) { level=next;count=level===2?MAX_AMMO:0;locked=null;enabled=false;clearShots(); }
  function setCount(next) { count=level===2 && Number.isFinite(next) ? Math.min(MAX_AMMO,Math.max(0,Math.floor(next))) : 0; }
  function setAsset(next) {
    if (asset) return;
    asset=next;
    for(let i=0;i<MAX_AMMO;i++) {
      const effect=asset.create({engine:true,trail:true});effect.root.scale.setScalar(2.4);effect.root.visible=false;scene.add(effect.root);
      shots.push({...effect,active:false,target:null,direction:new THREE.Vector3(),lastTarget:new THREE.Vector3(),previous:new THREE.Vector3(),age:0});
    }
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
    if(!enabled){locked=null;for(const shot of shots)if(shot.active)shot.root.visible=false;return;}
    const targets=getTargets();
    locked=acquire(targets,crosshair,width,height);
    const dt=Math.min(.1,Math.max(0,Number.isFinite(delta)?delta:0));
    for(const shot of shots) {
      if(!shot.active)continue;
      shot.root.visible=true;
      const target=targets.find(item=>item.root===shot.target);
      if(!target || !target.root.visible){shot.active=false;shot.root.visible=false;continue;}
      shot.age+=dt;
      shot.previous.copy(shot.root.position);
      desired.copy(target.root.position).sub(shot.root.position).normalize();
      shot.direction.lerp(desired,1-Math.exp(-TURN_RATE*dt)).normalize();
      shot.root.position.addScaledVector(shot.direction,SPEED*dt);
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
        shot.active=false;shot.root.visible=false;onBlocked(impactPoint.clone());continue;
      }
      if(contact !== null){
        shot.active=false;shot.root.visible=false;onHit(target.root,impactPoint.clone());continue;
      }
      if(shot.age>=8){shot.active=false;shot.root.visible=false;}
    }
  }
  function fire() {
    if(!enabled||!locked||count<=0||!asset||!getTargets().some(target=>target.root===locked))return false;
    const shot=shots.find(item=>!item.active);if(!shot)return false;
    shot.target=locked;shot.active=true;shot.age=0;shot.root.visible=true;
    shot.direction.copy(forwardAxis).applyQuaternion(player.quaternion).normalize();
    shot.root.position.copy(player.position).addScaledVector(shot.direction,8);
    shot.root.quaternion.setFromUnitVectors(forwardAxis,shot.direction);
    shot.lastTarget.copy(locked.position);count--;return true;
  }
  return {setLevel,setCount,setAsset,update,fire,clearShots,shots,get count(){return count},get lock(){return locked},get ready(){return !!asset}};
}
