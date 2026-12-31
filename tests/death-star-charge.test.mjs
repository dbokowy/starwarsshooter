import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { createDeathStarCharge } from '../src/death-star-charge.js';

test('charging points sit on the original dish, pulse, and leave the model untouched', () => {
  const b=readFileSync('public/assets/death-star-original/source/DeathStar.fbx');
  const model=new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
  const box=new THREE.Box3().setFromObject(model),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
  const backdrop=new THREE.Group();model.position.sub(center);backdrop.add(model);backdrop.scale.setScalar(8000/Math.max(size.x,size.y,size.z));backdrop.position.set(0,2180,-8500);backdrop.updateMatrixWorld(true);
  const dish=model.getObjectByName('DeathStar_misa001'),geometry=dish.geometry,material=dish.material,children=model.children.length;
  const effect=createDeathStarCharge({backdrop,model});assert.ok(effect);
  assert.equal(model.children.length,children);assert.equal(dish.geometry,geometry);assert.equal(dish.material,material);
  assert.equal(effect.group.parent,backdrop);assert.equal(effect.group.children.length,1);
  const points=effect.group.children[0];assert.ok(points.isPoints);assert.equal(points.geometry.attributes.position.count,8);
  const positions=points.geometry.attributes.position,ray=new THREE.Raycaster(),p=new THREE.Vector3();
  for(let i=0;i<8;i++){
    p.fromBufferAttribute(positions,i);effect.group.localToWorld(p);
    ray.set(p.clone().add(new THREE.Vector3(0,0,5000)),new THREE.Vector3(0,0,-1));
    const hit=ray.intersectObject(model,true)[0];assert.equal(hit.object,dish);assert.ok(p.distanceTo(hit.point)<40,'a light is close to the visible surface');
  }
  assert.equal(points.material.depthTest,true);assert.equal(points.material.depthWrite,false);
  assert.match(points.material.fragmentShader,/gl_PointCoord/);effect.update(3);assert.equal(points.material.uniforms.time.value,3);
  backdrop.visible=false;assert.equal(effect.group.parent.visible,false);
  effect.dispose();assert.equal(effect.group.parent,null);
});
