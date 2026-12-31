import * as THREE from 'three';

// Two crossed sides and a front cap share one mesh and one draw per shot.
const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.Float32BufferAttribute([
  -.5, 0, -.5,  .5, 0, -.5,  .5, 0, .5,  -.5, 0, .5,
  0, -.5, -.5,  0, .5, -.5,  0, .5, .5,  0, -.5, .5,
  -.5, -.5, -.5,  .5, -.5, -.5,  .5, .5, -.5,  -.5, .5, -.5
], 3));
geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
  0,0, 1,0, 1,1, 0,1,  0,0, 1,0, 1,1, 0,1,  0,0, 1,0, 1,1, 0,1
], 2));
geometry.setAttribute('laserCap', new THREE.Float32BufferAttribute([0,0,0,0, 0,0,0,0, 1,1,1,1], 1));
geometry.setIndex([0,1,2, 0,2,3, 4,5,6, 4,6,7, 8,9,10, 8,10,11]);

function makeMaterial(color) {
  const material = new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(color) } },
    vertexShader: `attribute float laserCap; varying vec2 vUv; varying float vCap; varying float vCapFacing;
      void main() {
        vUv = uv; vCap = laserCap;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vCapFacing = abs(dot(normalize(mat3(modelViewMatrix) * vec3(0.0, 0.0, 1.0)), normalize(-mvPosition.xyz)));
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: `uniform vec3 tint; varying vec2 vUv; varying float vCap; varying float vCapFacing;
      void main() {
        vec2 p = (vUv - .5) * 2.0;
        float radius = mix(abs(p.x), length(p), vCap);
        float tip = mix(1.0 - smoothstep(.70, 1.0, abs(p.y)), 1.0, vCap);
        float halo = exp(-radius * radius * 3.5) * (1.0 - smoothstep(.84, 1.0, radius));
        float core = exp(-radius * radius * 95.0);
        float capVisibility = mix(1.0, smoothstep(.08, .3, vCapFacing), vCap);
        gl_FragColor = vec4(mix(tint, vec3(1.0), core * .82), min(1.0, halo * .42 + core * .8) * tip * capVisibility);
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, fog: false, toneMapped: false
  });
  material.forceSinglePass = true;
  return material;
}

const materials = { rebel: makeMaterial(0xff3820), imperial: makeMaterial(0x56ff36) };

export function createFighterLaser(faction) {
  const mesh = new THREE.Mesh(geometry, materials[faction]);
  mesh.name = 'fighter-laser';
  mesh.scale.set(.95, .95, faction === 'rebel' ? 6.2 : 5.4);
  return mesh;
}
