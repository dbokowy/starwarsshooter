import * as THREE from 'three';

// Gameplay fire is separate from the decorative exchange between capital ships.
export function createCapitalDefense({ scene, getImperials, getRebels, getFighters, getMuzzle, hitObstacle = () => null,
  getStation = () => null, onFighterHit = () => {}, onObstacleHit = () => {}, onVolley = () => {}, onWarning = () => {}, getAimMultiplier = () => 1, random = Math.random }) {
  const group = new THREE.Group(); group.name = 'capital-defense'; scene.add(group);
  const geometry = new THREE.CylinderGeometry(3.2, 3.2, 74, 8), glowGeometry = new THREE.CylinderGeometry(8, 8, 90, 8);
  const colors = { imperial: 0xcaffbc, rebel: 0xffc7ba }, glowColors = { imperial: 0x55ff6b, rebel: 0xff5142 };
  const materials = Object.fromEntries(Object.keys(colors).map(faction => [faction, {
    core: new THREE.MeshBasicMaterial({ color: colors[faction], fog:false, toneMapped:false }),
    glow: new THREE.MeshBasicMaterial({ color: glowColors[faction], fog:false, toneMapped:false, transparent:true, opacity:.33, depthWrite:false, blending:THREE.AdditiveBlending })
  }]));
  const shots = Array.from({length: 72}, () => {
    const node = new THREE.Group();
    const core = new THREE.Mesh(geometry, materials.imperial.core), glow = new THREE.Mesh(glowGeometry, materials.imperial.glow);
    node.add(glow, core); node.visible=false; group.add(node);
    return { node, core, glow, active:false, position:new THREE.Vector3(), direction:new THREE.Vector3(), distance:0, maxDistance:0, faction:'', source:'' };
  });
  const states = new Map(), previous = new Map(), pending = [], hitThisFrame = new Set();
  const up = new THREE.Vector3(0,1,0), muzzle = new THREE.Vector3(), aim = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();
  const dir = new THREE.Vector3(), right = new THREE.Vector3(), vertical = new THREE.Vector3(), relative = new THREE.Vector3(), relativeMove = new THREE.Vector3();
  const contact = new THREE.Vector3();
  const speed = 2500, radius = 3.5; let warning = false, warningSource = '', stationTargetIndex = 0;
  function setWarning(value, source = '') { if (warning !== value || warningSource !== source) { warning = value; warningSource = source; onWarning(value, source); } }
  const stationInterval = wave => (16 + random()*10) * (wave >= 4 ? .75 : 1);
  function reset() {
    for (const shot of shots) { shot.active=false; shot.node.visible=false; }
    pending.length=0; states.clear(); previous.clear(); stationTargetIndex=0; group.visible=false; setWarning(false);
  }
  function stationMuzzle(source, point, out, slot) {
    const normal=point.clone().sub(source.position).normalize();
    if(normal.lengthSq()<1e-8)normal.set(0,0,1);
    const side=new THREE.Vector3().crossVectors(normal,up);
    if(side.lengthSq()<1e-8)side.set(1,0,0);else side.normalize();
    const vertical=new THREE.Vector3().crossVectors(side,normal).normalize();
    return out.copy(normal).addScaledVector(side,(slot%2 ? 1 : -1)*.025).addScaledVector(vertical,(slot<2 ? 1 : -1)*.018)
      .normalize().multiplyScalar(source.radius).add(source.position);
  }
  function pair(source, point, faction, salvo) {
    if(shots.filter(shot=>!shot.active).length<2)return 0;
    let count=0;
    for (let i=0;i<2;i++) {
      const shot=shots.find(s=>!s.active); if(!shot)break;
      if (source.kind==='station') stationMuzzle(source,point,muzzle,salvo*2+i);
      else if (!getMuzzle(source, point, muzzle, salvo*2+i)) continue;
      shot.position.copy(muzzle); shot.direction.subVectors(point,muzzle);
      const distance=shot.direction.length(); if(distance<1)continue;
      shot.direction.multiplyScalar(1/distance);shot.distance=0;shot.maxDistance=distance+1200;shot.active=true;shot.faction=faction;shot.source=source.kind==='station'?'station':'cruiser';
      shot.core.material=materials[faction].core;shot.glow.material=materials[faction].glow;
      shot.node.position.copy(muzzle);shot.node.quaternion.setFromUnitVectors(up,shot.direction);shot.node.visible=true;count++;
    }
    if(count){group.visible=true;onVolley({ position:muzzle.clone(), target:point.clone(), faction, salvo, shots:count, source:source.kind==='station'?'station':'cruiser' });}
    return count;
  }
  function fireAt(source, point, faction) {
    if(!pair(source,point,faction,0))return false;
    pending.push({source, point:point.clone(), faction, wait:.32, next:1});return true;
  }
  function inRange(source, craft) { return craft.root.position.distanceTo(source.position) <= source.size*.5+1800; }
  function pickTarget(source, faction, fighters) {
    if(source.kind==='station') {
      const candidates=fighters.filter(c=>c.faction==='rebel' && (c.kind==='player' || c.kind==='ally'));
      return candidates[stationTargetIndex % candidates.length] ?? null;
    }
    if(faction==='rebel' && !fighters.some(c=>c.faction==='rebel' && inRange(source,c)))return null;
    let best=null, nearest=Infinity;
    for(const craft of fighters) {
      if(craft.faction===faction || !inRange(source,craft))continue;
      const distance=source.position.distanceToSquared(craft.root.position);
      if(distance<nearest){nearest=distance;best=craft;}
    }
    return best;
  }
  function intersection(a,b,oldPos,newPos,r) {
    relative.subVectors(a,oldPos);relativeMove.subVectors(b,a).sub(dir.subVectors(newPos,oldPos));
    const c=relative.lengthSq()-r*r;if(c<=0)return 0;const aa=relativeMove.lengthSq();if(aa<1e-12)return Infinity;
    const bb=2*relative.dot(relativeMove),disc=bb*bb-4*aa*c;if(disc<0)return Infinity;
    const t=(-bb-Math.sqrt(disc))/(2*aa);return t>=0&&t<=1?t:Infinity;
  }
  function update(delta,{enabled=true,paused=false,imperialEnabled=true,stationWave=0,stationEnabled=null}={}) {
    if(!enabled){if(shots.some(s=>s.active)||states.size||pending.length)reset();else setWarning(false);return;}
    if(paused){group.visible=false;setWarning(false);return;}
    const dt=Math.min(Math.max(Number.isFinite(delta)?delta:0,0),.1), fighters=getFighters();
    const station=(stationEnabled ?? (imperialEnabled && stationWave>=3)) ? getStation() : null;
    const sources=[...(imperialEnabled ? getImperials() : []).map(ship=>({ship,faction:'imperial'})),...getRebels().map(ship=>({ship,faction:'rebel'})),...(station?[{ship:station,faction:'imperial'}]:[])];
    for(const source of states.keys())if(source.kind==='station' && source!==station)states.delete(source);
    for(let i=pending.length-1;i>=0;i--){const volley=pending[i];if((!imperialEnabled && volley.faction==='imperial' && volley.source.kind!=='station') || (volley.source.kind==='station' && volley.source!==station)){pending.splice(i,1);continue;}volley.wait-=dt;if(volley.wait<=0){
      if(pair(volley.source,volley.point,volley.faction,volley.next%2)===2){
        volley.next++;if(volley.next>=6)pending.splice(i,1);else volley.wait=volley.next%2?.32:1.15;
      }else volley.wait=.1;
    }}
    for(const {ship,faction} of sources){
      const target=pickTarget(ship,faction,fighters);if(!target){states.delete(ship);continue;}
      let state=states.get(ship);if(!state){state={wait:ship.kind==='station'?stationInterval(stationWave):2+random()*3};states.set(ship,state);}
      if(pending.some(volley=>volley.source===ship))continue;
      state.wait-=dt;if(state.wait>0)continue;
      dir.subVectors(target.root.position,ship.position).normalize();right.crossVectors(dir,up);if(right.lengthSq()<1e-8)right.set(1,0,0);else right.normalize();vertical.crossVectors(dir,right).normalize();
      const miss=(random()<.12 ? 2+random()*10 : 55+random()*120)*getAimMultiplier(), angle=random()*Math.PI*2;
      aim.copy(target.root.position).addScaledVector(right,Math.cos(angle)*miss).addScaledVector(vertical,Math.sin(angle)*miss);
      if(fireAt(ship,aim,faction)){state.wait=ship.kind==='station'?stationInterval(stationWave):16+random()*10;if(ship.kind==='station')stationTargetIndex++;}else state.wait=2;
    }
    hitThisFrame.clear(); let warn=false;
    for(const shot of shots){
      if(!shot.active)continue;from.copy(shot.position);to.copy(from).addScaledVector(shot.direction,speed*dt);
      if((!imperialEnabled && shot.faction==='imperial' && shot.source!=='station') || (shot.source==='station' && !station)){shot.active=false;shot.node.visible=false;continue;}
      let hit=null,best=Infinity;
      for(const craft of fighters){if(hitThisFrame.has(craft.root))continue;const old=previous.get(craft.root)??craft.root.position;
        const t=intersection(from,to,old,craft.root.position,(craft.radius??8)+radius);if(t<best){best=t;hit=craft;}}
      contact.copy(to);if(hit)contact.lerpVectors(from,to,best);
      const obstacle=hitObstacle(from,contact,radius);
      if(obstacle){shot.active=false;shot.node.visible=false;onObstacleHit(obstacle);continue;}
      if(hit){shot.position.copy(contact);shot.active=false;shot.node.visible=false;hitThisFrame.add(hit.root);onFighterHit(hit);continue;}
      shot.position.copy(to);shot.node.position.copy(to);shot.distance+=speed*dt;if(shot.distance>=shot.maxDistance){shot.active=false;shot.node.visible=false;}
      const player=fighters.find(c=>c.kind==='player');
      if(shot.active && shot.faction==='imperial' && shot.source!=='station' && player && dir.subVectors(player.root.position,shot.position).dot(shot.direction)>0 && dir.lengthSq()<6500*6500) warn=true;
    }
    const live=new Set();for(const craft of fighters){live.add(craft.root);let pos=previous.get(craft.root);if(!pos){pos=new THREE.Vector3();previous.set(craft.root,pos);}pos.copy(craft.root.position);}
    for(const root of previous.keys())if(!live.has(root))previous.delete(root);
    const stationWarn=shots.some(s=>s.active && s.source==='station');
    group.visible=shots.some(s=>s.active);warn &&= group.visible;setWarning(warn||stationWarn,stationWarn?'station':warn?'cruiser':'');
  }
  return { group, shots, fireAt, update, reset };
}
