import * as THREE from 'three';

// Reusable projectiles form three brief series, each with two paired volleys.
export function createCruiserAttack({ scene, player, getDestroyer, getAsteroids, getAllies = () => [], onPlayerHit, onAsteroidHit, onAllyHit = () => {}, onWarning = () => {}, onVolley = () => {}, getAimMultiplier = () => 1, random = Math.random }) {
  const speed = 2500, hitRadius = 3.5, up = new THREE.Vector3(0, 1, 0);
  const group = new THREE.Group(); group.name = 'level-one-cruiser-shot'; group.visible = false; scene.add(group);
  const coreGeometry = new THREE.CylinderGeometry(3.2, 3.2, 74, 8), glowGeometry = new THREE.CylinderGeometry(8, 8, 90, 8);
  const coreMaterial = new THREE.MeshBasicMaterial({ color: 0xcaffbc, fog: false, toneMapped: false });
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0x55ff6b, transparent: true, opacity: .33, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  const shots = Array.from({length:12},()=>{
    const node=new THREE.Group(),core=new THREE.Mesh(coreGeometry,coreMaterial),glow=new THREE.Mesh(glowGeometry,glowMaterial);
    core.name='cruiser-shot-core';glow.name='cruiser-shot-glow';node.add(glow,core);node.visible=false;group.add(node);
    return {active:false,start:new THREE.Vector3(),position:new THREE.Vector3(),target:new THREE.Vector3(),direction:new THREE.Vector3(),distance:0,maxDistance:0,node};
  });
  const shot=shots[0], from=new THREE.Vector3(), end=new THREE.Vector3(), relative=new THREE.Vector3(), relativeDelta=new THREE.Vector3(), centerDelta=new THREE.Vector3();
  const aim=new THREE.Vector3(), center=new THREE.Vector3(), toward=new THREE.Vector3(),right=new THREE.Vector3(),perpendicular=new THREE.Vector3();
  const bounds=new THREE.Box3(), dimensions=new THREE.Vector3(), raycaster=new THREE.Raycaster(), vertex=new THREE.Vector3(), targetPoint=new THREE.Vector3();
  const previousAllies=new Map();
  let cachedSource=null, muzzles=[], countdown=0, running=false, warning=true, pending=null, elapsed=0;
  const api={group,shot,shots,update,reset,fireAt,onVolley};
  function setWarning(value){if(warning!==value){warning=value;onWarning(value)}}
  function reset(){
    shots.forEach(s=>{s.active=false;s.node.visible=false});previousAllies.clear();group.visible=false;countdown=16+random()*10;running=false;pending=null;setWarning(false);
  }
  function rememberAllies(allies){
    const live=new Set(allies);for(const root of previousAllies.keys())if(!live.has(root))previousAllies.delete(root);
    for(const root of allies){let position=previousAllies.get(root);if(!position){position=new THREE.Vector3();previousAllies.set(root,position)}position.copy(root.position)}
  }
  function muzzleFor(source,slot=0){
    if(cachedSource!==source){
      source.updateWorldMatrix(true,true);bounds.setFromObject(source);muzzles=[];
      if(bounds.isEmpty()){for(let i=0;i<4;i++)muzzles.push(source.getWorldPosition(new THREE.Vector3()))}
      else {
        bounds.getCenter(center);bounds.getSize(dimensions);
        const offsets=[[-.06,.02],[.06,.02],[-.16,-.03],[.16,-.03]];
        for(const [x,y] of offsets){
          targetPoint.copy(center);targetPoint.x+=dimensions.x*x;targetPoint.y+=dimensions.y*y;
          toward.subVectors(targetPoint,player.position);if(toward.lengthSq()<1e-8)toward.set(0,0,-1);
          raycaster.set(player.position,toward.normalize());const hits=raycaster.intersectObject(source,true);
          if(hits.length){muzzles.push(hits[0].point.clone());continue}
          let nearest=Infinity,best=null;
          source.traverse(object=>{const positions=object.isMesh&&object.geometry?.attributes?.position;if(!positions)return;
            const stride=Math.max(1,Math.ceil(positions.count/32768));for(let i=0;i<positions.count;i+=stride){vertex.fromBufferAttribute(positions,i).applyMatrix4(object.matrixWorld);
              const distance=vertex.distanceToSquared(targetPoint);if(distance<nearest){nearest=distance;best=vertex.clone()}}});
          muzzles.push(best||source.getWorldPosition(new THREE.Vector3()));
        }
      }
      cachedSource=source;
    }
    return muzzles[slot%4];
  }
  function launch(target,slot=0){
    const source=getDestroyer(),s=shots.find(item=>!item.active);if(!source||!source.visible||!s)return null;
    s.start.copy(muzzleFor(source,slot));s.position.copy(s.start);s.target.copy(target);s.direction.subVectors(s.target,s.start);
    const distance=s.direction.length();if(distance<1)return null;
    s.direction.multiplyScalar(1/distance);s.distance=0;s.maxDistance=distance+2800;s.active=true;
    s.node.position.copy(s.position);s.node.quaternion.setFromUnitVectors(up,s.direction);s.node.visible=true;group.visible=true;return s;
  }
  function fireAt(target){const s=launch(target,0);if(s)countdown=16+random()*10;return !!s}
  function shootPair(target,index){
    if(shots.filter(item=>!item.active).length<2)return false;
    const launched=[launch(target,index*2),launch(target,index*2+1)].filter(Boolean);
    if(launched.length)api.onVolley({time:elapsed,shots:launched.map(s=>({start:s.start.clone()}))});
    return launched.length===2;
  }
  function fire(){
    const source=getDestroyer();if(!source||!source.visible)return false;
    toward.subVectors(player.position,muzzleFor(source)).normalize();right.crossVectors(toward,up);if(right.lengthSq()<1e-8)right.set(1,0,0);else right.normalize();
    perpendicular.crossVectors(toward,right).normalize();
    const distance=(random()<.12?3+random()*12:65+random()*160)*getAimMultiplier(),angle=random()*Math.PI*2;
    aim.copy(player.position).addScaledVector(right,Math.cos(angle)*distance).addScaledVector(perpendicular,Math.sin(angle)*distance);
    if(!shootPair(aim,0))return false;
    pending={target:aim.clone(),wait:.32,next:1};countdown=16+random()*10;return true;
  }
  function intersectionTime(a,b,centerBefore,centerAfter,radius){
    relative.subVectors(a,centerBefore);centerDelta.subVectors(centerAfter,centerBefore);relativeDelta.subVectors(b,a).sub(centerDelta);
    const c=relative.lengthSq()-radius*radius;if(c<=0)return 0;const aa=relativeDelta.lengthSq();if(aa<1e-12)return Infinity;
    const bb=2*relative.dot(relativeDelta),discriminant=bb*bb-4*aa*c;if(discriminant<0)return Infinity;
    const t=(-bb-Math.sqrt(discriminant))/(2*aa);return t>=0&&t<=1?t:Infinity;
  }
  function update(delta,{enabled=true,paused=false,previousPlayerPosition=player.position,playerRadius=6.5}={}){
    if(!enabled){if(running||pending||shots.some(s=>s.active))reset();else setWarning(false);return}
    const allies=getAllies();running=true;if(paused){rememberAllies(allies);group.visible=false;setWarning(false);return}
    const dt=Math.min(Math.max(Number.isFinite(delta)?delta:0,0),.1);elapsed+=dt;
    if(pending){pending.wait-=dt;if(pending.wait<=0){
      if(shootPair(pending.target,pending.next%2)){
        pending.next++;if(pending.next>=6)pending=null;else pending.wait=pending.next%2?.32:1.15;
      }else pending.wait=.1;
    }}
    if(!pending)countdown-=dt;
    if(!pending&&!shots.some(s=>s.active)&&countdown<=0){if(!fire())countdown=2}
    let warn=false,hitPlayer=false;const hitAllies=new Set();
    for(const s of shots){
      if(!s.active)continue;s.node.visible=true;from.copy(s.position);end.copy(from).addScaledVector(s.direction,speed*dt);
      let hitTime=hitPlayer?Infinity:intersectionTime(from,end,previousPlayerPosition,player.position,Math.max(0,playerRadius)+hitRadius),hit=Number.isFinite(hitTime)?'player':null,hitAlly=null;
      for(const root of allies){if(hitAllies.has(root))continue;const time=intersectionTime(from,end,previousAllies.get(root)??root.position,root.position,8+hitRadius);if(time<hitTime){hitTime=time;hit='ally';hitAlly=root}}
      for(const asteroid of getAsteroids()){const time=intersectionTime(from,end,asteroid.mesh.position,asteroid.mesh.position,asteroid.radius+hitRadius);if(time<hitTime){hitTime=time;hit=asteroid}}
      if(hit){s.position.copy(from).lerp(end,hitTime);s.node.position.copy(s.position);s.active=false;s.node.visible=false;
        if(hit==='player'){hitPlayer=true;onPlayerHit(s.position)}else if(hit==='ally'){hitAllies.add(hitAlly);onAllyHit(hitAlly,s.position)}else onAsteroidHit(hit,s.position);continue}
      s.position.copy(end);s.distance+=speed*dt;s.node.position.copy(s.position);toward.subVectors(player.position,s.position);
      if(toward.dot(s.direction)>0&&toward.lengthSq()<6500*6500)warn=true;
      if(s.distance>=s.maxDistance){s.active=false;s.node.visible=false}
    }
    rememberAllies(allies);group.visible=shots.some(s=>s.active);setWarning(warn);
  }
  reset();return api;
}
