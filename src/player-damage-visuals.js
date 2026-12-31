import * as THREE from 'three';

// Small pooled world-space puffs and surface-local scorch marks; neither
// modifies the model's textures or affects collisions or flight.
export function createPlayerDamageVisuals({ scene, root, smokeName = 'player-damage-smoke' }) {
  const capacity = 48, positions = new Float32Array(capacity * 3), sizes = new Float32Array(capacity), alphas = new Float32Array(capacity);
  const particles = Array.from({length: capacity}, () => ({position:new THREE.Vector3(), age:Infinity, life:2.6, drift:new THREE.Vector3()}));
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, n] of [['position',positions,3],['particleSize',sizes,1],['particleAlpha',alphas,1]])
    geometry.setAttribute(name,new THREE.BufferAttribute(data,n).setUsage(THREE.DynamicDrawUsage));
  geometry.setDrawRange(0,0);
  const smokeMaterial = new THREE.ShaderMaterial({
    uniforms:{pointMultiplier:{value:500}},
    vertexShader:`uniform float pointMultiplier; attribute float particleSize; attribute float particleAlpha; varying float vAlpha;
      void main(){ vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_PointSize=clamp(particleSize*pointMultiplier/max(1.0,-p.z),1.0,100.0); vAlpha=particleAlpha; }`,
    fragmentShader:`varying float vAlpha; void main(){ vec2 p=gl_PointCoord*2.0-1.0; float r=length(p); float rough=1.0+0.12*sin(p.x*13.0)*sin(p.y*11.0); float a=1.0-smoothstep(0.25,1.0,r*rough); vec3 ash=mix(vec3(0.035,0.038,0.045),vec3(0.18,0.18,0.19),smoothstep(0.25,0.95,r)); gl_FragColor=vec4(ash,a*vAlpha); }`,
    transparent:true,depthWrite:false,depthTest:true,fog:false
  });
  const smoke=new THREE.Points(geometry,smokeMaterial);smoke.name=smokeName;smoke.frustumCulled=false;smoke.visible=false;scene.add(smoke);
  const viewport=new THREE.Vector2(); smoke.onBeforeRender=(renderer,_scene,camera)=>{renderer.getDrawingBufferSize(viewport);smokeMaterial.uniforms.pointMultiplier.value=viewport.y*.5*camera.projectionMatrix.elements[5];};
  let health=1, elapsed=0, head=0, serial=0, scars=null;
  const origin=new THREE.Vector3(), matrix=new THREE.Matrix4(), local=new THREE.Vector3(), normal=new THREE.Vector3(), quaternion=new THREE.Quaternion(), inverseRoot=new THREE.Quaternion(), scale=new THREE.Vector3();
  function clearSmoke(){for(const p of particles)p.age=Infinity;geometry.setDrawRange(0,0);smoke.visible=false;elapsed=0;}
  function setHealth(value){health=THREE.MathUtils.clamp(Number.isFinite(value)?value:1,0,1);if(scars)scars.count=Math.ceil((1-health)*scars.userData.maxMarks);if(health>.5 || health<=0)clearSmoke();}
  function attachModel(model){
    if(scars){scars.removeFromParent();scars.geometry.dispose();scars.material.dispose();scars=null;}
    root.updateWorldMatrix(true,true);
    const box=new THREE.Box3().setFromObject(model), dimensions=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
    if(box.isEmpty())return;
    const ray=new THREE.Raycaster(), marks=[];
    for(const z of [-.32,-.1,.12,.32]) for(const x of [-.34,-.16,.16,.34]){
      ray.set(new THREE.Vector3(center.x+dimensions.x*x,box.max.y+5,center.z+dimensions.z*z),new THREE.Vector3(0,-1,0));
      const hit=ray.intersectObject(model,true)[0];if(hit?.face)marks.push(hit);
    }
    if(!marks.length)return;
    const material=new THREE.ShaderMaterial({vertexShader:`varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}`,
      fragmentShader:`varying vec2 vUv; void main(){vec2 p=vUv*2.0-1.0; float r=length(p)*(1.0+0.18*sin(p.x*17.0)*sin(p.y*13.0)); float a=1.0-smoothstep(0.25,1.0,r); gl_FragColor=vec4(0.025,0.021,0.018,a*0.75);}`,
      transparent:true,depthWrite:false,depthTest:true,polygonOffset:true,polygonOffsetFactor:-2,side:THREE.DoubleSide});
    scars=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),material,marks.length);scars.name='player-laser-scars';scars.frustumCulled=false;scars.userData.maxMarks=marks.length;
    root.getWorldQuaternion(inverseRoot).invert();
    marks.forEach((hit,i)=>{
      normal.copy(hit.face.normal).applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
      local.copy(hit.point).addScaledVector(normal,.025);root.worldToLocal(local);
      quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),normal).premultiply(inverseRoot);
      const width=.5+(i%3)*.17;scale.set(width,width*.7,1);matrix.compose(local,quaternion,scale);scars.setMatrixAt(i,matrix);
    });
    scars.instanceMatrix.needsUpdate=true;root.add(scars);setHealth(health);
  }
  function update(delta){
    if(health>.5 || health<=0)return;
    const dt=Math.min(Math.max(Number.isFinite(delta)?delta:0,0),.1);elapsed+=dt;
    // At 50% damage use the previous emission rate; double it near destruction.
    const interval=.09 / (1 + THREE.MathUtils.clamp((.5-health)*2,0,1));
    let emitted=0;
    while(elapsed>=interval && emitted++<3){elapsed-=interval;const p=particles[head++%capacity],n=serial++;
      root.updateWorldMatrix(true,false);origin.set(.8,1,4.7).applyMatrix4(root.matrixWorld);p.position.copy(origin);p.age=0;p.life=2.2+(n%5)*.12;
      p.drift.set(Math.sin(n*2.31)*1.1,1+((n%4)*.3),Math.cos(n*1.77)*.6);
    }
    let count=0;
    for(const p of particles){if(p.age>=p.life)continue;p.age+=dt;if(p.age>=p.life)continue;p.position.addScaledVector(p.drift,dt);
      const t=p.age/p.life,i=count*3;positions[i]=p.position.x;positions[i+1]=p.position.y;positions[i+2]=p.position.z;
      sizes[count]=3+t*10;alphas[count]=Math.sin(Math.PI*t)*.72;count++;}
    geometry.setDrawRange(0,count);geometry.attributes.position.needsUpdate=true;geometry.attributes.particleSize.needsUpdate=true;geometry.attributes.particleAlpha.needsUpdate=true;smoke.visible=count>0;
  }
  function dispose(){clearSmoke();smoke.removeFromParent();geometry.dispose();smokeMaterial.dispose();if(scars){scars.removeFromParent();scars.geometry.dispose();scars.material.dispose();scars=null;}}
  return {attachModel,setHealth,update,dispose};
}
