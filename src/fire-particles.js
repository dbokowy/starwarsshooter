import * as THREE from 'three';

// Small, bounded Three.js particle effect. Buffers and materials belong to one
// effect; no per-frame geometries, images, lights, or external dependencies.
export function createFireParticles({ count = 48, radius = 10, mode = 'burst', anchors = [new THREE.Vector3()], intensity = 1 } = {}) {
  if (!anchors.length || !['burst', 'persistent'].includes(mode)) throw new Error('Invalid fire emitter');
  count = Math.max(1, Math.min(mode === 'persistent' ? 160 : 80, Math.floor(count)));
  const positions = new Float32Array(count * 3), sizes = new Float32Array(count), colors = new Float32Array(count * 4);
  const seeds = new Float32Array(count * 5), origins = new Float32Array(count * 3);
  let state = 0x7157badd;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 5; j++) seeds[i * 5 + j] = random();
    const anchor = anchors[i % anchors.length]; origins.set([anchor.x, anchor.y, anchor.z], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  const attr = (name, data, size) => geometry.setAttribute(name, new THREE.BufferAttribute(data, size).setUsage(THREE.DynamicDrawUsage));
  attr('position', positions, 3); attr('particleSize', sizes, 1); attr('particleColor', colors, 4);
  const material = new THREE.ShaderMaterial({
    uniforms: { pointMultiplier: { value: 500 } },
    vertexShader: `
      uniform float pointMultiplier;
      attribute float particleSize; attribute vec4 particleColor;
      varying vec4 vParticleColor;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        float worldScale = length(modelMatrix[0].xyz);
        gl_PointSize = clamp(particleSize * worldScale * pointMultiplier / max(1.0, -viewPosition.z), 1.0, 120.0);
        vParticleColor = particleColor;
      }`,
    fragmentShader: `
      varying vec4 vParticleColor;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = length(p);
        float irregular = 1.0 + 0.10 * sin(p.x * 17.0 + p.y * 11.0) * sin(p.y * 19.0 - p.x * 6.0);
        float shape = 1.0 - smoothstep(0.1, 1.0, r * irregular);
        gl_FragColor = vec4(vParticleColor.rgb, vParticleColor.a * shape * shape);
      }`,
    transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false
  });
  const points = new THREE.Points(geometry, material); points.name = 'fire-particles';
  points.frustumCulled = false;
  const viewport = new THREE.Vector2();
  // The projection's vertical scale handles camera FOV and device-pixel ratio.
  points.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(viewport);
    material.uniforms.pointMultiplier.value = viewport.y * .5 * camera.projectionMatrix.elements[5];
  };
  function update(time) {
    time = Math.max(0, Number.isFinite(time) ? time : 0);
    const burst = mode === 'burst';
    points.visible = !burst || time < 1.2;
    if (!points.visible) return;
    for (let i = 0; i < count; i++) {
      const a = i * 5, p = i * 3, c = i * 4;
      const life = burst ? 1.2 : 1.0 + seeds[a] * .8;
      const phase = burst ? Math.min(1, time / life) : ((time / life + seeds[a + 1]) % 1);
      const angle = seeds[a + 2] * Math.PI * 2, spread = .3 + seeds[a + 3] * .7;
      const travel = burst ? (1 - Math.exp(-phase * 2.4)) : phase;
      positions[p] = origins[p] + Math.cos(angle) * radius * spread * travel;
      positions[p + 1] = origins[p + 1] + (burst ? (seeds[a + 4] * 2 - 1) : .6 + seeds[a + 4] * .5) * radius * travel;
      positions[p + 2] = origins[p + 2] + Math.sin(angle) * radius * spread * travel;
      sizes[i] = radius * (burst ? .35 : .65) * (.55 + seeds[a]) * (.45 + phase * .8);
      const fade = Math.sin(Math.PI * phase) * Math.pow(1 - phase, .4) * intensity;
      colors[c] = 1; colors[c + 1] = .83 - phase * .30; colors[c + 2] = .46 - phase * .35; colors[c + 3] = fade * .56;
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.particleSize.needsUpdate = true;
    geometry.attributes.particleColor.needsUpdate = true;
  }
  function dispose() { points.removeFromParent(); geometry.dispose(); material.dispose(); }
  update(0);
  return { points, update, dispose };
}
