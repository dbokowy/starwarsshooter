import {
  CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Mesh, PlaneGeometry, ShaderMaterial, Vector3
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const forward = new Vector3(0, 0, -1)

// The projected axis of the exhaust determines its apparent length.
// The halo remains circular when the player looks straight into the nozzle.
function makePlume() {
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: CustomBlending,
    blendSrc: OneFactor, blendDst: OneFactor,
    blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
    toneMapped: false,
    vertexShader: `
      varying vec2 uvPoint;
      varying float span;
      void main(){
        vec4 start = modelViewMatrix * vec4(0.,0.,0.,1.);
        vec4 end = modelViewMatrix * vec4(0.,0.,.89,1.);
        float sz = length(modelViewMatrix[0].xyz);
        vec2 vec = (end.xy - start.xy) / sz;
        span = length(vec);
        vec2 axis = span > .00001 ? vec / span : vec2(1.,0.);
        uvPoint = vec2(mix(-.27, span+.27, uv.x), (uv.y-.5)*.54);
        float fraction=clamp(uvPoint.x / max(.002,span),0.,1.);
        vec4 view=start;
        view.xy += (axis * uvPoint.x + vec2(-axis.y,axis.x) * uvPoint.y)*sz;
        view.z += (end.z-start.z)*fraction;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec2 uvPoint;
      varying float span;
      void main(){
        float x=uvPoint.x, y=uvPoint.y;
        float d=length(uvPoint);
        float t=clamp(x/max(.003,span),0.,1.);
        float w=abs(y)/(.006+.056*(1.-t));
        float jet=smoothstep(-.02,.02,x)*pow(1.-t,1.42)*smoothstep(.0,.13,span);
        vec3 col=vec3(1.,.026,.156)*(.52*exp(-145.*d*d)+jet*exp(-.6*w*w));
        col+=vec3(1.,.28,.6)*(1.3*exp(-290.*d*d)+jet*exp(-1.6*w*w));
        col+=vec3(1.,.82,.74)*(exp(-880.*d*d)+jet*exp(-9.*w*w));
        col *= 1.0-smoothstep(.19,.255,abs(y));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
        gl_FragColor.a=min(1.,max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)));
      }`
  })
  const plume=new Mesh(new PlaneGeometry(1,1,16,1),mat)
  plume.name='IonTrail'
  plume.frustumCulled=false
  plume.renderOrder=2
  return plume
}

// Load once per variant. Instances share textures, geometry and shader resources.
export async function loadP07({lite=false, url}={}) {
  if (!url) throw new Error('A local P-07 asset URL is required')
  const gltf=await new GLTFLoader().loadAsync(url)
  const template=gltf.scene.getObjectByName('Torpedo')
  if(!template?.getObjectByName('Exhaust') || !template.getObjectByName('Ignition')) {
    throw new Error('Expected the P-07 torpedo asset')
  }
  let source
  function create({engine=true, trail=true}={}) {
    const root=template.clone()
    const exhaust=root.getObjectByName('Exhaust')
    const ignition=root.getObjectByName('Ignition')
    let plume
    if(trail) {
      source ??= makePlume()
      plume=source.clone()
      exhaust.add(plume)
    }
    function setEngine(on) {
      ignition.visible=Boolean(on)
      if(plume)plume.visible=Boolean(on)
    }
    function setDirection(direction) {
      if(direction.lengthSq()===0)throw new Error('Direction cannot be zero')
      root.quaternion.setFromUnitVectors(forward,direction.clone().normalize())
    }
    // Elapsed seconds. Only the local plume pulses. The game controls movement.
    function update(time) {
      if(plume && plume.visible)plume.scale.z=1+.031*Math.sin(time*28)+.018*Math.cos(time*43)
    }
    setEngine(engine)
    return {root,exhaust,ignition,plume,setDirection,setEngine,update}
  }
  // Release only after removing all instances of this variant.
  function dispose() {
    const maps=new Set()
    template.traverse(o=>{
      if(!o.isMesh)return
      o.geometry.dispose()
      for(const value of Object.values(o.material))if(value?.isTexture)maps.add(value)
      o.material.dispose()
    })
    for(const tex of maps){tex.dispose();tex.image?.close?.()}
    source?.geometry.dispose()
    source?.material.dispose()
  }
  return {create,dispose}
}
