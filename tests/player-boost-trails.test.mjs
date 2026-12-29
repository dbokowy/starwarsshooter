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
  const found = new Set();
  for (let i=0; i<geometry.drawRange.count; i++) found.add(`${position.getX(i)},${position.getY(i)}`);
  for (const tip of tips) assert.ok(found.has(`${tip.x},${tip.y}`), 'each wingtip has a wake');
  trails.update(.05, false); assert.equal(geometry.drawRange.count, 0);
  root.position.set(2000,0,0); trails.update(.05, true);
  assert.equal(geometry.drawRange.count, 0, 'reactivation does not bridge an old position');
  root.position.z -= 5; trails.update(.05, true); assert.ok(geometry.drawRange.count > 0);
  trails.reset(); assert.equal(geometry.drawRange.count, 0);
});

test('the player emits wakes only in high-speed overboost, and clears them on death', async () => {
  const server = await createServer({configFile:false, server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom'});
  const originalDocument = globalThis.document;
  try {
    globalThis.document = {createElement: () => ({width:0,height:0,getContext: () => ({createRadialGradient: () => ({addColorStop(){}}),fillRect(){}})})};
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const tips=[new THREE.Vector3(-6,2,-3),new THREE.Vector3(-6,-2,-3),new THREE.Vector3(7,2,-3),new THREE.Vector3(7,-2,-3)];
    const config={baseSpeed:4.6,boostMultiplier:26.0869565217,maxHealth:100,strafeSpeed:18,flameOffsets:tips,muzzleOffsets:tips};
    const scene=new THREE.Scene(), area={minZ:-5000,maxZ:5200,minX:-12000,maxX:12000,minY:-5200,maxY:5200};
    const player=new PlayerController({},scene,config,area,{}); player.model = new THREE.Object3D(); player.root.add(player.model);
    const input={boost:true,overboost:false}; player.currentSpeed=145;
    const lines=scene.getObjectByName('player-boost-wing-trails');
    assert.ok(lines);
    for(let i=0;i<5;i++)player.update(.05,input);
    assert.equal(lines.geometry.drawRange.count,0,'regular boost has no wingtip wakes');
    input.overboost=true; player.currentSpeed=4.6; player.update(.05,input);
    assert.equal(lines.geometry.drawRange.count,0,'smug nie ma przy ma?ej pr?dko?ci');
    player.currentSpeed=140;
    for(let i=0;i<5;i++)player.update(.05,input);
    assert.ok(lines.geometry.drawRange.count>0,'overboost emits wakes');
    input.overboost=false; player.update(.05,input);
    assert.equal(lines.geometry.drawRange.count,0,'releasing overboost removes wakes');
    input.overboost=true; for(let i=0;i<5;i++)player.update(.05,input);
    player.destroy(); assert.equal(lines.geometry.drawRange.count,0,'destroyed ship leaves no wakes');
  } finally { globalThis.document=originalDocument; await server.close(); }
});
