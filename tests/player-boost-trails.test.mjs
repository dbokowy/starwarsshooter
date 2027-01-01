import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

test('boost leaves feathered curved ribbons while staying attached and bounded', async () => {
  const { createPlayerBoostTrails } = await import('../src/player-boost-trails.js');
  const scene = new THREE.Scene(), root = new THREE.Object3D(); scene.add(root);
  const tip = new THREE.Vector3(3, 1, -3), trails = createPlayerBoostTrails({ scene, root, wingtips: [tip] });
  for (let i=0; i<=60; i++) {
    const t=i/60; root.position.set(65*t*t, 0, -180*t); root.rotation.y=-.35*t;
    trails.update(1/60,true);
  }
  const g=trails.group.geometry, p=g.getAttribute('position');
  assert.ok(trails.group.isMesh, 'the wake is a feathered ribbon');
  assert.ok(g.drawRange.count >= 24, 'turns have enough segments to bend');
  const points=[]; for (let i=0;i<g.drawRange.count;i++) points.push(new THREE.Vector3().fromBufferAttribute(p,i));
  root.updateWorldMatrix(true,false);
  const head=tip.clone().applyMatrix4(root.matrixWorld);
  assert.ok(points.some(point=>point.distanceTo(head)<.001),'the head still reaches the cannon');
  assert.ok(Math.max(...points.map(point=>point.distanceTo(head)))<=16.1,'the wake is bounded even at high speed');
  assert.ok(new Set(points.map(point=>point.x.toFixed(2))).size>=3,'its shape records the turn in world space');
  assert.ok(points[0].distanceTo(points[1]) > 0 && points[0].distanceTo(points[1]) <= .15, 'the ribbon is narrow but has visible width');
});

test('wake heads remain attached to transformed cannon anchors between history samples', async () => {
  const { createPlayerBoostTrails } = await import('../src/player-boost-trails.js');
  const scene = new THREE.Scene(), root = new THREE.Object3D(); scene.add(root);
  const tips = [new THREE.Vector3(-6, 2, -3), new THREE.Vector3(7, -2, -3)];
  const trails = createPlayerBoostTrails({ scene, root, wingtips: tips });
  trails.update(.04, true);
  root.position.set(3, 1, -8); root.rotation.y = .3;
  trails.update(.01, true); // Below the history sampling interval.
  root.updateWorldMatrix(true, false);
  const geometry = trails.group.geometry, position = geometry.getAttribute('position');
  assert.ok(geometry.drawRange.count >= 4, 'both anchors have a live segment');
  for (const tip of tips) {
    const expected = tip.clone().applyMatrix4(root.matrixWorld);
    let found = false;
    for (let i = 0; i < geometry.drawRange.count; i++) {
      if (new THREE.Vector3().fromBufferAttribute(position, i).distanceTo(expected) < .0001) found = true;
    }
    assert.ok(found, 'wake reaches the current world position of the cannon');
  }
});

test('turbo wakes stay short and thin even at full turbo speed and retain their curved history', async () => {
  const {createPlayerBoostTrails}=await import('../src/player-boost-trails.js');
  const scene=new THREE.Scene(),root=new THREE.Object3D();scene.add(root);
  const tip=new THREE.Vector3(7,2,-3), trail=createPlayerBoostTrails({scene,root,wingtips:[tip]});
  for(let i=0;i<60;i++){
    root.rotation.y=i*.008;root.position.x+=Math.sin(root.rotation.y)*-675/60;root.position.z+=Math.cos(root.rotation.y)*-675/60;
    trail.update(1/60,true,1,{maxLength:16});
  }
  root.updateWorldMatrix(true,false);const head=tip.clone().applyMatrix4(root.matrixWorld);
  const g=trail.group.geometry,p=g.getAttribute('position'),points=[];
  for(let i=0;i<g.drawRange.count;i++)points.push(new THREE.Vector3().fromBufferAttribute(p,i));
  assert.ok(points.length>=24,'at least two segments retain a curved wake');
  assert.ok(trail.group.isMesh,'turbo uses feathered ribbons');
  assert.ok(points[0].distanceTo(points[1])<=.15,'turbo ribbon remains narrow');
  assert.ok(Math.max(...points.map(point=>point.distanceTo(head)))<=16.1,'turbo flight history is bounded in world space');
  assert.ok(new Set(points.map(point=>point.z.toFixed(2))).size>=3,'wake retains multiple history positions');
});

test('dedicated wingtip anchors do not alter the weapons muzzle positions', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  const old=globalThis.document;
  try{
    globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
    const {PlayerController}=await server.ssrLoadModule('/src/player.ts');
    const muzzle=[new THREE.Vector3(8,1,-3)], wingtip=[new THREE.Vector3(6,2,-5)];
    const config={baseSpeed:4.6,boostMultiplier:26,maxHealth:100,strafeSpeed:18,flameOffsets:[new THREE.Vector3(0,0,5)],muzzleOffsets:muzzle,wingtipOffsets:wingtip};
    const scene=new THREE.Scene(),player=new PlayerController({},scene,config,{minZ:-5000,maxZ:5000,minX:-5000,maxX:5000,minY:-5000,maxY:5000},{});
    player.root.position.set(0,0,0);player.boostWingTrails.update(.04,true);player.root.position.z=-5;player.boostWingTrails.update(.04,true);
    const p=player.boostWingTrails.group.geometry.getAttribute('position');
    assert.ok(new THREE.Vector3().fromBufferAttribute(p,0).distanceTo(new THREE.Vector3(6,2,-10))<.001,'wake starts at dedicated model tip');
    const escort=new THREE.Group(); scene.add(escort); const effects=player.createAlliedEffects(escort);
    effects.update(100,0,.04); escort.position.z=-5; effects.update(100,.04,.04);
    const allied=scene.getObjectByName('allied-boost-wing-trails').geometry.getAttribute('position');
    assert.ok(new THREE.Vector3().fromBufferAttribute(allied,0).distanceTo(new THREE.Vector3(6,2,-10))<.001,'escort uses the same dedicated rear anchor');
    assert.deepEqual(config.muzzleOffsets[0].toArray(),[8,1,-3],'laser muzzle is unchanged');
  }finally{globalThis.document=old;await server.close()}
});

test('player and escort wake origins use cannon offsets rather than engine offsets', async () => {
  const server = await createServer({configFile:false, server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom'});
  const originalDocument = globalThis.document;
  try {
    globalThis.document = {createElement: () => ({getContext: () => ({createRadialGradient: () => ({addColorStop(){}}),fillRect(){}})})};
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const tips = [new THREE.Vector3(-6, 2, -3), new THREE.Vector3(7, -2, -3)];
    const config = {baseSpeed:4.6,boostMultiplier:26,maxHealth:100,strafeSpeed:18,flameOffsets:[new THREE.Vector3(0,0,5)],muzzleOffsets:tips};
    const scene = new THREE.Scene(), player = new PlayerController({},scene,config,{minZ:-5000,maxZ:5000,minX:-5000,maxX:5000,minY:-5000,maxY:5000},{});
    player.root.position.set(0,0,0); player.root.updateWorldMatrix(true, false);
    player.boostWingTrails.update(.04, true); player.root.position.z = -5; player.boostWingTrails.update(.04, true);
    const position = player.boostWingTrails.group.geometry.getAttribute('position');
    assert.equal(position.getZ(0), -8, 'trail starts at the cannon, not the engines');
    const escort = new THREE.Group(); scene.add(escort);
    const effects = player.createAlliedEffects(escort);
    effects.update(100, 0, .04); escort.position.z = -5; effects.update(100, .04, .04);
    assert.equal(scene.getObjectByName('allied-boost-wing-trails').geometry.getAttribute('position').getZ(0), -8, 'escort shares the correct anchors');
  } finally { globalThis.document=originalDocument; await server.close(); }
});

test('boost wakes use four distinct wingtips, follow motion and clear immediately when disabled', async () => {
  const { createPlayerBoostTrails } = await import('../src/player-boost-trails.js');
  const scene = new THREE.Scene(), root = new THREE.Object3D(); scene.add(root);
  const tips = [new THREE.Vector3(-6, 2, 4), new THREE.Vector3(-6, -2, 4), new THREE.Vector3(7, 2, 4), new THREE.Vector3(7, -2, 4)];
  const trails = createPlayerBoostTrails({ scene, root, wingtips: tips });
  for (let i=0; i<10; i++) { root.position.z -= 5; trails.update(.05, false); }
  assert.equal(trails.group.geometry.drawRange.count, 0, 'no wake without boost');
  for (let i=0; i<5; i++) { root.position.z -= 5; trails.update(.05, true); }
  const geometry = trails.group.geometry, position = geometry.getAttribute('position');
  assert.ok(geometry.drawRange.count >= 8 && geometry.drawRange.count <= 4 * 9 * 12);
  const colors = geometry.getAttribute('color');
  for (let i=0; i<geometry.drawRange.count; i++) assert.ok(colors.getZ(i)===0 || colors.getZ(i) > colors.getX(i) * 1.1, 'player and escort wingtip wakes are blue or fade to black');
  const found = new Set();
  for (let i=0; i<geometry.drawRange.count; i++) found.add(`${position.getX(i)},${position.getY(i)}`);
  for (const tip of tips) assert.ok(found.has(`${tip.x},${tip.y}`), 'each wingtip has a wake');
  trails.update(.05, false); assert.equal(geometry.drawRange.count, 0);
  root.position.set(2000,0,0); trails.update(.05, true);
  assert.equal(geometry.drawRange.count, 0, 'reactivation does not bridge an old position');
  root.position.z -= 5; trails.update(.05, true); assert.ok(geometry.drawRange.count > 0);
  trails.reset(); assert.equal(geometry.drawRange.count, 0);
});

test('the player emits shorter and fainter wakes at maximum cruise, full wakes in overboost, and clears them on death', async () => {
  const server = await createServer({configFile:false, server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom'});
  const originalDocument = globalThis.document;
  try {
    globalThis.document = {createElement: () => ({width:0,height:0,getContext: () => ({createRadialGradient: () => ({addColorStop(){}}),fillRect(){}})})};
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const tips=[new THREE.Vector3(-6,2,-3),new THREE.Vector3(-6,-2,-3),new THREE.Vector3(7,2,-3),new THREE.Vector3(7,-2,-3)];
    const config={baseSpeed:4.6,boostMultiplier:26.0869565217,maxHealth:100,strafeSpeed:18,flameOffsets:tips,muzzleOffsets:tips};
    const scene=new THREE.Scene(), area={minZ:-5000,maxZ:5200,minX:-12000,maxX:12000,minY:-5200,maxY:5200};
    const player=new PlayerController({},scene,config,area,{}); player.model = new THREE.Object3D(); player.root.add(player.model);
    const input={boost:true,overboost:false}; player.currentSpeed=30;
    const lines=scene.getObjectByName('player-boost-wing-trails');
    assert.ok(lines);
    for(let i=0;i<5;i++)player.update(.05,input);
    assert.equal(lines.geometry.drawRange.count,0,'wakes do not appear before reaching high cruise speed');
    player.currentSpeed=110;
    for(let i=0;i<5;i++)player.update(.05,input);
    assert.ok(lines.geometry.drawRange.count>0 && lines.geometry.drawRange.count<=4*4*12, 'maximum cruise emits shorter wakes');
    const wakeLength=()=>{const p=lines.geometry.getAttribute('position'),n=lines.geometry.drawRange.count/4;return new THREE.Vector3().fromBufferAttribute(p,0).distanceTo(new THREE.Vector3().fromBufferAttribute(p,n-1));};
    const cruiseLength=wakeLength();
    assert.ok(lines.material.opacity > 0 && lines.material.opacity < .38, 'maximum cruise wakes are fainter');
    input.overboost=true; player.currentSpeed=4.6; player.update(.05,input);
    assert.equal(lines.geometry.drawRange.count,0,'smug nie ma przy ma?ej pr?dko?ci');
    player.currentSpeed=140;
    for(let i=0;i<15;i++)player.update(.05,input);
    assert.ok(lines.geometry.drawRange.count>0,'overboost emits wakes');
    assert.ok(wakeLength()>cruiseLength, 'overboost retains a longer wake than cruise');
    assert.equal(lines.material.opacity,.38,'overboost retains full wake brightness');
    input.overboost=false; player.update(.05,input);
    assert.ok(lines.geometry.drawRange.count>0 && lines.geometry.drawRange.count<=4*4*12, 'returning to cruise restores shorter wakes');
    input.boost=false; player.update(.05,input);
    assert.equal(lines.geometry.drawRange.count,0,'releasing acceleration removes wakes');
    input.boost=true; input.overboost=true; for(let i=0;i<5;i++)player.update(.05,input);
    player.destroy(); assert.equal(lines.geometry.drawRange.count,0,'destroyed ship leaves no wakes');
  } finally { globalThis.document=originalDocument; await server.close(); }
});

test('presentation pauses translation and rotation without changing saved speed, then flight resumes', async () => {
  const server = await createServer({configFile:false, server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom'});
  const originalDocument = globalThis.document;
  try {
    globalThis.document = {body:{classList:{add(){},remove(){}}},createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
    const {PlayerController} = await server.ssrLoadModule('/src/player.ts');
    const scene = new THREE.Scene(), config = {baseSpeed:4.6,boostMultiplier:26,maxHealth:100,strafeSpeed:18,flameOffsets:[],muzzleOffsets:[]};
    const p = new PlayerController({},scene,config,{minZ:-5000,maxZ:5000,minX:-5000,maxX:5000,minY:-5000,maxY:5000},{});
    p.model=new THREE.Object3D();p.root.add(p.model);p.currentSpeed=90;
    const pos=p.root.position.clone(),orientation=p.root.quaternion.clone();
    for(let i=0;i<20;i++)p.pauseForPresentation(.05);
    assert.ok(p.root.position.equals(pos) && p.root.quaternion.equals(orientation));
    assert.equal(p.currentSpeed,90,'saved flight speed is preserved');
    const input={yawLeft:true,yawRight:false,strafeLeft:false,strafeRight:true,pitchUp:false,pitchDown:false,up:false,down:false,boost:false,overboost:false,rollLeft:false,rollRight:false};
    p.update(.1,input);
    assert.ok(p.root.position.distanceTo(pos)>1, 'movement resumes afterwards');
  } finally {globalThis.document=originalDocument;await server.close();}
});

test('player model omits rigid wingtip cylinders while keeping curved wakes and engine flames', async () => {
  const server = await createServer({configFile:false, server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom'});
  const originalDocument = globalThis.document;
  try {
    globalThis.document = {createElement: () => ({width:0,height:0,getContext: () => ({createRadialGradient: () => ({addColorStop(){}}),fillRect(){}})})};
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const tips=[new THREE.Vector3(-6,2,4.8),new THREE.Vector3(-6,-2,4.8),new THREE.Vector3(7,2,4.8),new THREE.Vector3(7,-2,4.8)];
    const scene=new THREE.Scene(), loader={load:(_path,done)=>done({scene:new THREE.Group()})};
    const config={baseSpeed:4.6,boostMultiplier:26.0869565217,maxHealth:100,strafeSpeed:18,flameOffsets:tips,muzzleOffsets:tips};
    const player=new PlayerController(loader,scene,config,{minZ:-5000,maxZ:5000,minX:-5000,maxX:5000,minY:-5000,maxY:5000},{});
    await player.loadModel('test',new THREE.Euler(),1);
    player.currentSpeed=160;
    for(let i=0;i<5;i++){player.update(.05,{boost:true,overboost:true});player.updateFlames(i*.05);}
    const rigid=player.root.children.filter(node=>node.isMesh && node.geometry.type==='CylinderGeometry' && node.geometry.parameters.height===4.2);
    assert.equal(rigid.length,0,'old rigid cylinders do not attach to player');
    assert.equal(player.root.children.filter(node=>node.isGroup && node.userData.offset).length,4,'engine flames remain');
    assert.ok(scene.getObjectByName('player-boost-wing-trails').geometry.drawRange.count>0,'curved wakes remain');
  } finally {globalThis.document=originalDocument; await server.close();}
});
