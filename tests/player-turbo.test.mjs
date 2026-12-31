import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

test('turbo changes speed immediately, moves forward and clears on reset or destruction', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});const old=globalThis.document;
  try {
    globalThis.document={body:{classList:{add(){},remove(){}}},createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
    const {PlayerController}=await server.ssrLoadModule('/src/player.ts');
    const offsets=[new THREE.Vector3(-1,1,4),new THREE.Vector3(1,1,4),new THREE.Vector3(-1,-1,4),new THREE.Vector3(1,-1,4)];
    const cfg={baseSpeed:4.6,boostMultiplier:26,strafeSpeed:18,maxHealth:100,flameOffsets:offsets,muzzleOffsets:offsets};
    const p=new PlayerController({},new THREE.Scene(),cfg,{minZ:-5000,maxZ:5000,minX:-5000,maxX:5000,minY:-5000,maxY:5000},{});p.model=new THREE.Group();p.root.add(p.model);
    p.setTurboActive(true);assert.equal(p.currentSpeed,675);const z=p.root.position.z;p.update(.1,{});assert.ok(p.root.position.z < z-65);
    p.setTurboActive(false);p.update(.1,{});assert.ok(p.currentSpeed<675);p.setTurboActive(true);p.reset();assert.equal(p.currentSpeed,4.6);assert.equal(p.turboActive,false);
    p.setTurboActive(true);p.destroy();assert.equal(p.turboActive,false);
  } finally {globalThis.document=old;await server.close()}
});
