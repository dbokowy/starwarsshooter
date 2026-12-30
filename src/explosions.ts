import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createLegacyEnemyExplosion } from './legacy-enemy-explosion.js';
import { createFireParticles } from './fire-particles.js';

type ExplosionInstance = {
  container: THREE.Group;
  model: THREE.Object3D;
  mixer?: THREE.AnimationMixer;
  materials: THREE.Material[];
  core: THREE.Mesh;
  flash: THREE.Sprite;
  fire: THREE.Sprite;
  ring: THREE.Sprite;
  sparks: THREE.LineSegments;
  debris: THREE.InstancedMesh;
  velocities: Float32Array;
  radius: number;
  intensity: number;
  brightCloud: boolean;
  naturalImpact: boolean;
  age: number;
  duration: number;
  particleFire: ReturnType<typeof createFireParticles>;
};

// A small fixed set of smooth textures is shared by every explosion.
let fireTexture: THREE.DataTexture | null = null;
let ringTexture: THREE.DataTexture | null = null;
let coreGeometry: THREE.SphereGeometry | null = null;
let debrisGeometry: THREE.TetrahedronGeometry | null = null;
const debrisMatrix = new THREE.Matrix4(), debrisPosition = new THREE.Vector3(), debrisScale = new THREE.Vector3();
const debrisRotation = new THREE.Quaternion(), debrisEuler = new THREE.Euler();
// Continuous, deterministic noise gives expanding ejecta structure without loading a texture.
function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const hash = (a: number, b: number) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), u),
    THREE.MathUtils.lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v);
}
function makeTexture(ring: boolean): THREE.DataTexture {
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = (x + .5) / size * 2 - 1, py = (y + .5) / size * 2 - 1;
    const r = Math.hypot(px, py), edge = Math.max(0, 1 - r);
    const detail = ring ? 0 : .65 * valueNoise(px * 4 + 8.3, py * 4 + 2.7) + .35 * valueNoise(px * 11 + 3.1, py * 11 + 7.9);
    const alpha = ring ? Math.exp(-Math.pow((r - .57) / .14, 2)) * edge * 2 : Math.exp(-1.3 * r * r) * edge * (0.12 + .88 * detail);
    const i = (y * size + x) * 4;
    data[i] = 255; data[i + 1] = Math.round(255 - Math.min(1, r) * 8); data[i + 2] = Math.round(255 - Math.min(1, r) * 40);
    data[i + 3] = Math.round(255 * Math.min(1, alpha));
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  return texture;
}
function texture(ring: boolean): THREE.DataTexture {
  if (ring) return ringTexture ??= makeTexture(true);
  return fireTexture ??= makeTexture(false);
}
function sprite(name: string, color: number, ring = false): THREE.Sprite {
  const material = new THREE.SpriteMaterial({ map: texture(ring), color, transparent: true,
    opacity: 0, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  const result = new THREE.Sprite(material); result.name = name; result.renderOrder = 30; result.frustumCulled = false;
  return result;
}

export class ExplosionManager {
  private sparkBase: THREE.Object3D | null = null;
  private sparkAnimations: THREE.AnimationClip[] = [];
  private modelExtent = 1;
  private readonly active: ExplosionInstance[] = [];
  private readonly enemyActive: ReturnType<typeof createLegacyEnemyExplosion>[] = [];
  private soundBuffer: AudioBuffer | null = null;

  constructor(
    private readonly loader: GLTFLoader,
    private readonly scene: THREE.Scene,
    private readonly assetsPath: string,
    private readonly listener: THREE.AudioListener,
    _anisotropy: number = 8
  ) {}

  async init(): Promise<void> {
    const spark = await this.load(`${this.assetsPath}/sparksexplosion/scene.gltf`);
    this.sparkBase = spark.scene;
    this.sparkAnimations = spark.animations ?? [];
    const size = new THREE.Box3().setFromObject(spark.scene).getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.y, size.z);
    this.modelExtent = Number.isFinite(extent) && extent > .0001 ? extent : 1;
  }

  trigger(position: THREE.Vector3, scale = 16, forward?: THREE.Vector3,
    opts?: { scaleMultiplier?: number; intensity?: number; silent?: boolean; brightCloud?: boolean; naturalImpact?: boolean }): void {
    if (!this.sparkBase) return;
    if (this.active.length + this.enemyActive.length >= 12) {
      if (this.enemyActive.length) this.enemyActive.shift()?.dispose(); else this.remove(0);
    }
    const radius = Math.max(.1, scale * (opts?.scaleMultiplier ?? 1));
    const intensity = THREE.MathUtils.clamp(opts?.intensity ?? 1, 0, 1);
    if (opts?.brightCloud && !opts?.naturalImpact) {
      const location = position.clone();
      if (forward && forward.lengthSq() > .0001) location.addScaledVector(forward.clone().normalize(), Math.max(scale * .6, 6));
      const enemy = createLegacyEnemyExplosion(this.sparkBase, this.sparkAnimations, location, radius, intensity);
      this.scene.add(enemy.container); this.enemyActive.push(enemy);
      if (this.soundBuffer && !opts?.silent) { const sound = new THREE.Audio(this.listener); sound.setBuffer(this.soundBuffer); sound.setVolume(1); sound.play(); }
      return;
    }
    const goldenCore = !!opts?.brightCloud && !opts?.naturalImpact;
    const container = new THREE.Group(); container.name = 'explosion'; container.position.copy(position);
    if (forward && forward.lengthSq() > .0001) container.position.addScaledVector(forward.clone().normalize(), Math.max(scale * .6, 6));

    const model = clone(this.sparkBase); model.name = 'explosion-model';
    const materials: THREE.Material[] = [];
    model.traverse(obj => {
      obj.frustumCulled = false;
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      const makeMaterial = (source: THREE.Material): THREE.Material => {
        const mat = source.clone() as THREE.Material & { color?: THREE.Color; emissive?: THREE.Color; fog?: boolean };
        mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.fog = false;
        mat.color?.setHex(0xfff9ea); mat.emissive?.setHex(0xfff1c6); mat.opacity = intensity;
        materials.push(mat); return mat;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(makeMaterial) : makeMaterial(mesh.material);
    });
    container.add(model);
    const flash = sprite('explosion-flash', 0xfffffc);
    const fire = sprite('explosion-fire', goldenCore ? 0xfff1de : 0xfff5de);
    const ring = sprite('explosion-ring', 0xfff8de, true);
    const core = new THREE.Mesh(coreGeometry ??= new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({
      color: 0xfffff8, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false, toneMapped: false
    }));
    const coreMaterial = core.material as THREE.MeshBasicMaterial;
    coreMaterial.customProgramCacheKey = () => goldenCore ? 'enemy-golden-core-v1' : 'explosion-core-standard-v1';
    coreMaterial.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoreNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoreNormal = normalize(normalMatrix * normal);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoreNormal;')
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 diffuseColor = vec4( diffuse, opacity );
          float facing = clamp(normalize(vCoreNormal).z, 0.0, 1.0);
          ${goldenCore ? `vec3 goldenRadiance = mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.97, 0.80), pow(facing, 1.3));
          float surfaceVariation = 0.95 + 0.05 * sin(vCoreNormal.x * 17.0 + vCoreNormal.y * 11.0) * sin(vCoreNormal.y * 19.0);
          diffuseColor.rgb *= goldenRadiance * surfaceVariation;
          diffuseColor.a *= pow(facing, 2.0);` : `diffuseColor.rgb *= mix(vec3(1.0, 0.94, 0.76), vec3(1.0, 1.0, 0.98), pow(facing, 1.8));
          diffuseColor.a *= pow(facing, 2.4);`}`);
    };
    core.name = 'explosion-core'; core.renderOrder = 29; core.frustumCulled = false;
    container.add(core, fire, ring, flash);
    const particleFire = createFireParticles({ count: opts?.naturalImpact ? 24 : 40, radius: radius * (opts?.naturalImpact ? .65 : 1.2), mode: 'burst', intensity: intensity * (opts?.naturalImpact ? .55 : 1) });
    particleFire.points.name = 'explosion-particle-fire'; particleFire.points.renderOrder = 30; container.add(particleFire.points);

    const count = 16, positions = new Float32Array(count * 6), velocities = new Float32Array(count * 3);
    const colors = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const dir = new THREE.Vector3(THREE.MathUtils.randFloatSpread(2), THREE.MathUtils.randFloatSpread(2), THREE.MathUtils.randFloatSpread(2)).normalize();
      dir.multiplyScalar(radius * THREE.MathUtils.randFloat(.5, 2.4));
      velocities.set([dir.x, dir.y, dir.z], i * 3);
      colors.set([1, 1, .96, 1, .94, .72], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const sparks = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    sparks.name = 'explosion-sparks'; sparks.frustumCulled = false; sparks.renderOrder = 31; container.add(sparks);

    const debris = new THREE.InstancedMesh(debrisGeometry ??= new THREE.TetrahedronGeometry(1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }), 10);
    debris.name = 'explosion-debris'; debris.frustumCulled = false; debris.renderOrder = 29;
    debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < debris.count; i++) debris.setColorAt(i, new THREE.Color(i % 3 === 0 ? 0xd3cfc0 : 0x92979c));
    container.add(debris);

    const mixer = this.sparkAnimations.length ? new THREE.AnimationMixer(model) : undefined;
    if (mixer) for (const clip of this.sparkAnimations) { const action = mixer.clipAction(clip, model); action.reset(); action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; action.play(); }
    this.scene.add(container);
    this.active.push({ container, model, mixer, materials, core, flash, fire, ring, sparks, debris, velocities, radius, intensity, brightCloud: opts?.brightCloud ?? false, naturalImpact: opts?.naturalImpact ?? false, age: 0, duration: 1.2, particleFire });
    this.animate(this.active[this.active.length - 1], 0);
    if (this.soundBuffer && !opts?.silent) { const sound = new THREE.Audio(this.listener); sound.setBuffer(this.soundBuffer); sound.setVolume(1); sound.play(); }
  }

  update(delta: number): void {
    const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    for (let i = this.enemyActive.length - 1; i >= 0; i--) {
      if (this.enemyActive[i].update(dt)) { this.enemyActive[i].dispose(); this.enemyActive.splice(i, 1); }
    }
    for (let i = this.active.length - 1; i >= 0; i--) {
      const entry = this.active[i]; entry.age += dt; entry.mixer?.update(dt);
      if (entry.age >= entry.duration) { this.remove(i); continue; }
      this.animate(entry, entry.age / entry.duration);
    }
  }

  private animate(entry: ExplosionInstance, t: number): void {
    const { radius, intensity, brightCloud, naturalImpact, core, flash, fire, ring, model, sparks, debris, velocities } = entry;
    entry.particleFire.update(entry.age);
    const bloom = 1 - Math.exp(-t * 13), fade = 1 - THREE.MathUtils.smoothstep(t, .28, 1);
    const goldenCore = brightCloud && !naturalImpact;
    model.scale.setScalar(radius / this.modelExtent * (.22 + bloom * (goldenCore ? 1.05 : 1.35)));
    for (const mat of entry.materials) mat.opacity = intensity * fade * .42;
    core.scale.setScalar(radius * (naturalImpact ? .09 + bloom * .17 : .18 + bloom * .34));
    (core.material as THREE.MeshBasicMaterial).opacity = intensity * (naturalImpact ? .5 : goldenCore ? .96 : .82) *
      (1 - THREE.MathUtils.smoothstep(t, naturalImpact ? .08 : goldenCore ? .28 : .18, naturalImpact ? .32 : goldenCore ? .7 : .5));
    flash.scale.setScalar(radius * (1.1 + bloom * (goldenCore ? .9 : 1.2)));
    (flash.material as THREE.SpriteMaterial).opacity = intensity * (naturalImpact ? .4 : goldenCore ? .56 : .7) * Math.pow(1 - THREE.MathUtils.smoothstep(t, .02, .20), 2);
    fire.scale.setScalar(radius * (1.4 + bloom * (goldenCore ? 2.45 : 3.0)));
    (fire.material as THREE.SpriteMaterial).rotation = t * .24;
    const cloudFlash = brightCloud ? .43 * (1 - THREE.MathUtils.smoothstep(t, .08, .28)) : 0;
    (fire.material as THREE.SpriteMaterial).opacity = intensity * fade * ((naturalImpact ? .30 : .48) + cloudFlash);
    ring.scale.setScalar(radius * (1.1 + bloom * 3.1));
    (ring.material as THREE.SpriteMaterial).opacity = intensity * (naturalImpact ? .008 : .035) * Math.pow(1 - t, 2);
    const attr = sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const travel = (1 - Math.exp(-t * 2.6)) * radius * 1.6;
    for (let i = 0; i < velocities.length / 3; i++) {
      const x = velocities[i * 3] / radius, y = velocities[i * 3 + 1] / radius, z = velocities[i * 3 + 2] / radius;
      attr.setXYZ(i * 2, x * travel, y * travel, z * travel);
      const tail = Math.max(0, travel - radius * (.04 + .09 * (1 - t)) * (.5 + (i % 5) * .24));
      attr.setXYZ(i * 2 + 1, x * tail, y * tail, z * tail);
    }
    attr.needsUpdate = true;
    (sparks.material as THREE.LineBasicMaterial).opacity = intensity * (goldenCore ? .7 : 1) * Math.pow(1 - t, 1.7);
    for (let i = 0; i < debris.count; i++) {
      debrisPosition.set(velocities[i * 3], velocities[i * 3 + 1], velocities[i * 3 + 2]).multiplyScalar(travel / radius * .85);
      const size = radius * (.045 + (i % 4) * .012);
      debrisScale.set(size, size * (.35 + (i % 3) * .15), size * .7);
      debrisEuler.set(t * (2 + i * .3), i * 1.7 + t * 3, i * .8 - t * (1 + i * .2));
      debrisMatrix.compose(debrisPosition, debrisRotation.setFromEuler(debrisEuler), debrisScale);
      debris.setMatrixAt(i, debrisMatrix);
    }
    debris.instanceMatrix.needsUpdate = true;
    (debris.material as THREE.MeshBasicMaterial).opacity = intensity * .9 * (1 - THREE.MathUtils.smoothstep(t, .5, 1));
  }

  private remove(index: number): void {
    const entry = this.active[index];
    entry.mixer?.stopAllAction(); entry.mixer?.uncacheRoot(entry.model);
    for (const mat of entry.materials) mat.dispose();
    entry.particleFire.dispose();
    for (const layer of [entry.core, entry.flash, entry.fire, entry.ring]) (layer.material as THREE.Material).dispose();
    entry.sparks.geometry.dispose(); (entry.sparks.material as THREE.Material).dispose();
    (entry.debris.material as THREE.Material).dispose();
    this.scene.remove(entry.container); this.active.splice(index, 1);
  }

  private load(path: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }> {
    return new Promise((resolve, reject) => this.loader.load(path, gltf => resolve({ scene: gltf.scene, animations: gltf.animations ?? [] }), undefined, reject));
  }
  setSoundBuffer(buffer: AudioBuffer): void { this.soundBuffer = buffer; }
}
