import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

test('boost wakes use four distinct wingtips, follow motion and clear immediately when disabled', async () => {
  const { createPlayerBoostTrails } = await import('../src/player-boost-trails.js');
  const scene = new THREE.Scene(), root = new THREE.Object3D(); scene.add(root);
  const tips = [new THREE.Vector3(-6, 2, 4), new THREE.Vector3(-6, -2, 4), new THREE.Vector3(7, 2, 4), new THREE.Vector3(7, -2, 4)];
  const trails = createPlayerBoostTrails({ scene, root, wingtips: tips });
  for (let i=0; i<10; i++) { root.position.z -= 5; trails.update(.05, false); }
  assert.equal(trails.group.geometry.drawRange.count, 0, 'no wake without boost');
  for (let i=0; i<5; i++) { root.position.z -= 5; trails.update(.05, true); }
  const geometry = trails.group.geometry, position = geometry.getAttribute('position');
  assert.ok(geometry.drawRange.count >= 8 && geometry.drawRange.count <= 40);
  const colors = geometry.getAttribute('color');
  for (let i=0; i<geometry.drawRange.count; i++) assert.ok(colors.getZ(i) > colors.getX(i) * 1.1, 'player and escort wingtip wakes are blue');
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
    assert.ok(lines.geometry.drawRange.count>0 && lines.geometry.drawRange.count<=16, 'maximum cruise emits shorter wakes');
    assert.ok(lines.material.opacity > 0 && lines.material.opacity < .38, 'maximum cruise wakes are fainter');
    input.overboost=true; player.currentSpeed=4.6; player.update(.05,input);
    assert.equal(lines.geometry.drawRange.count,0,'smug nie ma przy ma?ej pr?dko?ci');
    player.currentSpeed=140;
    for(let i=0;i<5;i++)player.update(.05,input);
    assert.ok(lines.geometry.drawRange.count>0,'overboost emits wakes');
    assert.ok(lines.geometry.drawRange.count>16, 'overboost retains the full wake length');
    assert.equal(lines.material.opacity,.38,'overboost retains full wake brightness');
    input.overboost=false; player.update(.05,input);
    assert.ok(lines.geometry.drawRange.count>0 && lines.geometry.drawRange.count<=16, 'returning to cruise restores shorter wakes');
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
