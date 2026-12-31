import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createServer } from 'vite';

test('allied engines reuse the player flames and independent copies of its trails', async () => {
  const server = await createServer({configFile:false, server:{middlewareMode:true, hmr:false, watch:null}, appType:'custom'});
  const originalDocument = globalThis.document;
  try {
    globalThis.document = {createElement: () => ({width:0, height:0, getContext: () => ({
      createRadialGradient: () => ({addColorStop(){}}), fillRect(){}
    })})};
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const offsets = [new THREE.Vector3(-0.58,2.1,4.8), new THREE.Vector3(-0.7,-0.2,4.8),
      new THREE.Vector3(2.3,2,4.8), new THREE.Vector3(2.4,-0.2,4.8)];
    const player = new PlayerController({}, new THREE.Scene(), {baseSpeed:4.6, boostMultiplier:26.0869565217, maxHealth:100, flameOffsets:offsets}, {}, {});
    player.wingTrails = offsets.map(position => {const mesh=new THREE.Mesh(new THREE.CylinderGeometry(0.01,0.005,4.2),new THREE.MeshBasicMaterial({transparent:true,opacity:0}));mesh.position.copy(position);return mesh;});
    const root = new THREE.Group(), effects = player.createAlliedEffects(root);
    player.scene.add(root);
    effects.update(110, 1);
    const trails = root.children.filter(node => node.name === 'allied-engine-trail');
    const flames = root.children.filter(node => node.isGroup && node.userData.offset);
    assert.equal(trails.length, 4); assert.equal(flames.length, 4);
    trails.forEach((trail, i) => {assert.equal(trail.geometry, player.wingTrails[i].geometry);assert.notEqual(trail.material, player.wingTrails[i].material);assert.ok(trail.visible && trail.material.opacity > 0);});
    flames.forEach((flame, i) => {assert.ok(flame.position.equals(offsets[i]));assert.ok(flame.children.some(node => node.isPoints));});
    effects.update(110, 1, .05, {engineIndex:1,intensity:1});
    const failed=flames[1].children[1].material.color;
    assert.ok(failed.r > failed.b * 1.5, 'the damaged engine briefly turns red');
    effects.reset();
    assert.ok(flames[1].children[1].material.color.b > flames[1].children[1].material.color.r, 'reset restores the normal exhaust');
    effects.update(110, 1);
    const spark = flames[0].children.find(node => node.isPoints);
    const snapshot = Array.from(spark.geometry.attributes.position.array), originalScale = flames[0].scale.clone();
    effects.update(110, 1);
    assert.deepEqual(Array.from(spark.geometry.attributes.position.array), snapshot, 'particles are stable for the same time');
    assert.ok(flames[0].scale.equals(originalScale), 'engine flicker is smooth and reproducible');
    const wake = player.scene.getObjectByName('allied-boost-wing-trails');
    assert.ok(wake, 'escorts share the player-style wingtip effect');
    for (let i=0; i<5; i++) { root.position.z -= 5; effects.update(85, 1+i*.05, .05); }
    assert.ok(wake.geometry.drawRange.count >= 8, 'all four wingtips leave wakes at the actual regroup speed');
    effects.update(70, 2, .05); assert.equal(wake.geometry.drawRange.count, 0, 'wakes stop at cruising speed');
    effects.reset(); assert.equal(wake.geometry.drawRange.count, 0);
    const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <dithering_fragment>'};
    flames[0].children[1].material.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /vFlameUv/, 'engine core uses soft axial falloff');
    const batch = new THREE.Group(), pilots = [new THREE.Object3D(), new THREE.Object3D()];
    pilots[0].position.x = -20; pilots[1].position.x = 20;
    const skirmishEffects = player.createBackgroundEffects(pilots, batch, new THREE.Matrix4());
    skirmishEffects.update([120,120], 1);
    const meshes = batch.children.filter(node => node.isInstancedMesh);
    assert.equal(meshes.length, 3, 'all glow, core and trails use only three instanced draws');
    assert.ok(meshes.every(mesh => mesh.count === 8));
    assert.equal(meshes.find(mesh => mesh.name === 'background-engine-trail').geometry, player.wingTrails[0].geometry);
    skirmishEffects.update([120,0], 1.5);
    const trailMesh = meshes.find(mesh => mesh.name === 'background-engine-trail');
    const matrix = new THREE.Matrix4(), trailPosition = new THREE.Vector3(), trailRotation = new THREE.Quaternion(), trailScale = new THREE.Vector3();
    trailMesh.getMatrixAt(0, matrix); matrix.decompose(trailPosition, trailRotation, trailScale);
    assert.ok(trailScale.length() > 0, 'accelerating fighter leaves a trail');
    trailMesh.getMatrixAt(4, matrix); matrix.decompose(trailPosition, trailRotation, trailScale);
    assert.equal(trailScale.length(), 0, 'a slowed fighter does not inherit another fighter’s trail');
    pilots[1].visible = false; skirmishEffects.update([120,120], 2);
    const hidden = new THREE.Matrix4(), pos = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
    meshes[0].getMatrixAt(4, hidden); hidden.decompose(pos, rotation, scale);
    assert.equal(scale.length(), 0, 'a shot-down fighter has no visible thrusters');
  } finally { globalThis.document = originalDocument; await server.close(); }
});
