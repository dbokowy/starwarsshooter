import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createFireParticles } from './fire-particles.js';

let glowTexture: THREE.DataTexture | null = null;
let coreGeometry: THREE.SphereGeometry | null = null;

// Recreate the soft radial glow of the original effect without a canvas per hit.
function getGlowTexture(): THREE.DataTexture {
  if (glowTexture) return glowTexture;
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
    const i = (y * size + x) * 4;
    data[i] = 255; data[i + 1] = 255; data[i + 2] = 255;
    data[i + 3] = Math.round(255 * Math.pow(Math.max(0, 1 - r), 1.4));
  }
  glowTexture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  glowTexture.minFilter = THREE.LinearFilter; glowTexture.magFilter = THREE.LinearFilter;
  glowTexture.needsUpdate = true;
  return glowTexture;
}

export function createLegacyEnemyExplosion(base: THREE.Object3D, animations: THREE.AnimationClip[],
  position: THREE.Vector3, radius: number, intensity: number) {
  const container = new THREE.Group(); container.name = 'explosion'; container.position.copy(position);
  const model = clone(base); model.name = 'explosion-model';
  const materials: THREE.Material[] = [];
  model.traverse(object => {
    object.frustumCulled = false;
    const mesh = object as THREE.Mesh;
    if (!mesh.material) return;
    const prepare = (source: THREE.Material) => {
      const mat = source.clone() as THREE.Material & { color?: THREE.Color; emissive?: THREE.Color; fog?: boolean };
      mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.fog = false;
      mat.color?.setHex(0xffe267); mat.emissive?.setHex(0xffbd22); mat.opacity = intensity;
      materials.push(mat); return mat;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(prepare) : prepare(mesh.material);
  });
  model.renderOrder = 30; container.add(model);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xfff05c,
    transparent: true, opacity: .9 * intensity, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
  glow.name = 'explosion-fire'; glow.renderOrder = 31; glow.frustumCulled = false; container.add(glow);
  const core = new THREE.Mesh(coreGeometry ??= new THREE.SphereGeometry(.56, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff49b, transparent: true, opacity: .95 * intensity,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  core.material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoreNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoreNormal = normalize(normalMatrix * normal);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoreNormal;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( diffuse, opacity );
        float facing = clamp(normalize(vCoreNormal).z, 0.0, 1.0);
        diffuseColor.a *= pow(facing, 1.5);`);
  };
  core.name = 'explosion-core'; core.renderOrder = 32; container.add(core);
  const positions = new Float32Array(140 * 3);
  for (let i = 0; i < 140; i++) {
    const dir = new THREE.Vector3(THREE.MathUtils.randFloatSpread(2), THREE.MathUtils.randFloatSpread(2), THREE.MathUtils.randFloatSpread(2)).normalize();
    dir.multiplyScalar(Math.random() * .9);
    positions.set([dir.x, dir.y, dir.z], i * 3);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particles = new THREE.Points(geometry, new THREE.PointsMaterial({ map: getGlowTexture(), color: 0xffe677,
    size: 10, sizeAttenuation: true, transparent: true, opacity: .9 * intensity, depthWrite: false,
    depthTest: true, blending: THREE.AdditiveBlending, fog: false }));
  particles.name = 'explosion-particles'; particles.frustumCulled = false; particles.renderOrder = 29; container.add(particles);
  const particleFire = createFireParticles({ count: 48, radius: .72, mode: 'burst', intensity });
  particleFire.points.name = 'explosion-particle-fire'; particleFire.points.renderOrder = 30; container.add(particleFire.points);
  const mixer = animations.length ? new THREE.AnimationMixer(model) : undefined;
  if (mixer) for (const clip of animations) {
    const action = mixer.clipAction(clip, model); action.reset(); action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; action.play();
  }
  mixer?.update(0);
  let age = 0;
  function update(delta: number) {
    age += delta; mixer?.update(delta);
    particleFire.update(age);
    const t = Math.min(1, age / 1.2);
    const eased = THREE.MathUtils.smootherstep(Math.min(1, t / .45), 0, 1);
    container.scale.setScalar(THREE.MathUtils.lerp(radius * .07, radius * 2, eased));
    const fade = 1 - THREE.MathUtils.clamp((t - .6) / .4, 0, 1);
    for (const mat of materials) mat.opacity = intensity * fade;
    glow.material.opacity = .9 * intensity * (1 - t);
    glow.scale.setScalar(THREE.MathUtils.lerp(2.4, 3.2, t));
    core.material.opacity = .95 * intensity * (1 - THREE.MathUtils.smoothstep(t, .35, 1));
    particles.material.opacity = .8 * intensity * fade;
    particles.material.size = THREE.MathUtils.lerp(6, 12, fade);
    return age >= 1.2;
  }
  function dispose() {
    mixer?.stopAllAction(); mixer?.uncacheRoot(model);
    for (const mat of materials) mat.dispose();
    glow.material.dispose(); core.material.dispose(); geometry.dispose(); particles.material.dispose(); particleFire.dispose();
    container.removeFromParent();
  }
  update(0);
  return { container, update, dispose };
}
