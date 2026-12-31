import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as debrisModule from '../src/explosion-debris.js';
const {createExplosionDebris} = debrisModule;

const fakeModel=()=>{const group=new THREE.Group();group.add(new THREE.Mesh(new THREE.BoxGeometry(2,1,3),new THREE.MeshStandardMaterial()));return group;};

test('destroyed fighters release varied individual non-colliding fragments', async()=>{
  const scene=new THREE.Scene(),models=new Map(),loads=[];
  const effect=createExplosionDebris({scene,getModel:async key=>{loads.push(key);if(!models.has(key))models.set(key,fakeModel());return models.get(key);},random:()=>.5});
  await effect.preload();assert.deepEqual(loads.sort(),['armor-shard','avionics-box','cockpit-console','debris-girder','debris-plating','maneuvering-thruster','tie-wing','x-wing']);
  const origin=new THREE.Vector3(100,50,-300);effect.spawn(origin,8,new THREE.Vector3(0,0,-15));effect.update(.1);
  assert.equal(effect.group.userData.playerCollision,false);assert.equal(effect.group.children.length,8);
  assert.equal(effect.group.children.reduce((sum,m)=>sum+m.count,0),6,'six independent pieces');
  assert.equal(effect.pieces.length,6);assert(effect.pieces.every(p=>p.size>0&&p.size<=6.4));
  assert(effect.pieces.every(p=>p.position.distanceTo(origin)<20));
  const before=effect.pieces[0].position.clone();effect.update(1);assert(before.distanceTo(effect.pieces[0].position)>0,'pieces drift independently');
  assert(effect.group.children.every(mesh=>[...models.values()].some(model=>model.children[0].geometry===mesh.geometry)),'model geometry is shared');
  effect.clear();assert.equal(effect.pieces.length,0);assert(effect.group.children.every(m=>m.count===0));
});

test('fragments have a bounded pool and expire without lingering collision objects', async()=>{
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:async()=>fakeModel(),random:()=>.37});await effect.preload();
  for(let i=0;i<100;i++)effect.spawn(new THREE.Vector3(i,0,0),8,new THREE.Vector3());
  assert.ok(effect.pieces.length<=48);effect.update(20);
  assert.equal(effect.pieces.length,0);assert(effect.group.children.every(m=>m.count===0));
});

test('an explosion during loading is kept briefly and uses the same in-flight load', async()=>{
  const models=new Map();let calls=0,releases=[];
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:key=>{calls++;return new Promise(resolve=>releases.push(()=>{if(!models.has(key))models.set(key,fakeModel());resolve(models.get(key));}));}});
  const pending=effect.preload();effect.spawn(new THREE.Vector3(),8,new THREE.Vector3());
  assert.equal(calls,8);releases.forEach(release=>release());await pending;effect.update(.1);
  assert.equal(calls,8);assert.equal(effect.pieces.length,6);assert.equal(effect.group.children.reduce((n,m)=>n+m.count,0),6);
});


test('destroyed X-wings leave X-wing fragments rather than TIE wings in the same bounded pool', async()=>{
  const scene = new THREE.Scene(), effect=createExplosionDebris({scene,getModel:async()=>fakeModel(),random:()=>.5});
  await effect.preload(); const origin=new THREE.Vector3(12,5,-25), velocity=new THREE.Vector3(0,0,-80);
  effect.spawn(origin,8,velocity,'x-wing'); effect.update(.1);
  assert.equal(effect.pieces.length,6);
  assert.equal(effect.pieces[0].key,'x-wing');
  assert.deepEqual(effect.pieces.map(p=>p.key),['x-wing','cockpit-console','maneuvering-thruster','debris-plating','armor-shard','avionics-box']);
  assert.ok(effect.pieces.every(piece=>piece.key!=='tie-wing'));
  assert.equal(effect.group.children.find(mesh=>mesh.name==='explosion-debris-x-wing').count,1);
  assert.equal(effect.group.children.find(mesh=>mesh.name==='explosion-debris-tie-wing').count,0);
  assert.equal(effect.group.userData.playerCollision,false);
  for(let i=0;i<30;i++) effect.spawn(origin,8,velocity,i%2?'x-wing':'tie-wing');
  assert.ok(effect.pieces.length<=48,'the existing global limit also applies to mixed bursts');
  effect.update(20); assert.equal(effect.pieces.length,0);
});

test('all fighters scatter individual fragments forcefully in three dimensions', async()=>{
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:async()=>fakeModel(),random:()=>.5});
  await effect.preload();effect.spawn(new THREE.Vector3(),8,new THREE.Vector3(),'tie-wing');
  for (const kind of ['tie-wing','x-wing']) {
    effect.clear();effect.spawn(new THREE.Vector3(),8,new THREE.Vector3(0,0,-500),kind);
    assert.equal(effect.pieces.length,6);assert.ok(effect.pieces.every(p=>p.key!=='textured-field'));
    assert.equal(new Set(effect.pieces.map(p=>p.key)).size,6,'each piece uses its own model');
    const directions=effect.pieces.map(p=>p.position.clone().normalize());
    for (const axis of ['x','y','z']) {
      assert.ok(directions.some(d=>d[axis]>.15),`positive ${axis}`);
      assert.ok(directions.some(d=>d[axis]<-.15),`negative ${axis}`);
    }
    for (const piece of effect.pieces) {
      assert.ok(piece.velocity.length()>20,'rapid ejection even with inherited motion');
      assert.ok(piece.velocity.dot(piece.position)>0,'inherited motion cannot reverse a piece');
    }
    const before=effect.pieces.map(p=>p.position.clone());effect.update(.5);
    assert.ok(effect.pieces.every((p,i)=>p.position.distanceTo(before[i])>10));
  }
});


test('nearby decorative fighters leave side-appropriate fragments, while distant fights stay bounded', async()=>{
  assert.equal(typeof debrisModule.createBackgroundFighterExplosion,'function');
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:async()=>fakeModel(),random:()=>.5});
  await effect.preload();const events=[], camera=new THREE.Object3D();
  const onDestroyed=debrisModule.createBackgroundFighterExplosion({camera,explosions:{trigger:(...args)=>events.push(args)},debris:effect});
  onDestroyed(new THREE.Vector3(0,0,-300),'rebel');assert.equal(effect.pieces.length,6);
  assert.ok(effect.pieces.some(piece=>piece.key==='x-wing'));
  onDestroyed(new THREE.Vector3(0,0,-500),'empire');assert.equal(effect.pieces.length,12);
  assert.ok(effect.pieces.some(piece=>piece.key==='tie-wing'));
  onDestroyed(new THREE.Vector3(0,0,-3000),'empire');assert.equal(effect.pieces.length,12);
  assert.equal(events.length,3,'distant explosions retain their existing visuals');
});


test('a destroyed shuttle uses neutral hull parts instead of unrelated fighter wings', async()=>{
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:async()=>fakeModel(),random:()=>.5});
  await effect.preload();effect.spawn(new THREE.Vector3(),12,new THREE.Vector3(),'generic');
  assert.equal(effect.pieces.length,6);
  assert.ok(effect.pieces.every(p=>!['x-wing','tie-wing','textured-field'].includes(p.key)));
});


test('mobile keeps debris bounded even during many overlapping explosions', async()=>{
  const effect=createExplosionDebris({scene:new THREE.Scene(),getModel:async()=>fakeModel(),random:()=>.5,mobile:true});
  await effect.preload();for(let i=0;i<50;i++)effect.spawn(new THREE.Vector3(i,0,0),8,null,i%2?'x-wing':'tie-wing');
  assert.ok(effect.pieces.length<=30);effect.update(.1);
  assert.equal(effect.group.children.reduce((sum,mesh)=>sum+mesh.count,0),effect.pieces.length);
  effect.update(30);assert.equal(effect.pieces.length,0);
});


test('off-screen fragments keep moving but do not consume rendering work', async()=>{
  const camera=new THREE.PerspectiveCamera(70,1,.1,5000);camera.lookAt(0,0,-1);camera.updateProjectionMatrix();
  const effect=createExplosionDebris({scene:new THREE.Scene(),camera,getModel:async()=>fakeModel(),random:()=>.5});
  await effect.preload();effect.spawn(new THREE.Vector3(0,0,-100),8,new THREE.Vector3(),'x-wing');effect.update(.1);
  assert.equal(effect.group.children.reduce((sum,mesh)=>sum+mesh.count,0),6);
  const position=effect.pieces[0].position.clone();camera.lookAt(0,0,1);effect.update(.1);
  assert.equal(effect.group.children.reduce((sum,mesh)=>sum+mesh.count,0),0);
  assert.ok(effect.pieces[0].position.distanceTo(position)>1,'simulation continues outside view');
  camera.lookAt(0,0,-1);effect.update(.1);
  assert.equal(effect.group.children.reduce((sum,mesh)=>sum+mesh.count,0),6);
});
