import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

type ExplosionInstance = {
  container: THREE.Group;
  model: THREE.Object3D;
  mixer?: THREE.AnimationMixer;
  materials: THREE.Material[];
  flash: THREE.Sprite;
  fire: THREE.Sprite;
  ring: THREE.Sprite;
  sparks: THREE.LineSegments;
  velocities: Float32Array;
  radius: number;
  intensity: number;
  age: number;
  duration: number;
};

// A small fixed set of smooth textures is shared by every explosion.
let fireTexture: THREE.DataTexture | null = null;
let ringTexture: THREE.DataTexture | null = null;
function makeTexture(ring: boolean): THREE.DataTexture {
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = (x + .5) / size * 2 - 1, py = (y + .5) / size * 2 - 1;
    const r = Math.hypot(px, py), edge = Math.max(0, 1 - r);
    const alpha = ring ? Math.exp(-Math.pow((r - .57) / .11, 2)) * edge * 2 : Math.exp(-3.2 * r * r) * edge * edge;
    const i = (y * size + x) * 4;
    data[i] = 255; data[i + 1] = Math.round(245 - Math.min(1, r) * 95); data[i + 2] = Math.round(225 - Math.min(1, r) * 175);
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
    opts?: { scaleMultiplier?: number; intensity?: number }): void {
    if (!this.sparkBase) return;
    if (this.active.length >= 12) this.remove(0);
    const radius = Math.max(.1, scale * (opts?.scaleMultiplier ?? 1));
    const intensity = THREE.MathUtils.clamp(opts?.intensity ?? 1, 0, 1);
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
        mat.color?.setHex(0xff8050); mat.emissive?.setHex(0xff4b18); mat.opacity = intensity;
        materials.push(mat); return mat;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(makeMaterial) : makeMaterial(mesh.material);
    });
    container.add(model);
    const flash = sprite('explosion-flash', 0xfff5dc);
    const fire = sprite('explosion-fire', 0xffaa62);
    const ring = sprite('explosion-ring', 0xffaa6b, true);
    container.add(fire, ring, flash);

    const count = 40, positions = new Float32Array(count * 6), velocities = new Float32Array(count * 3);
    const colors = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const dir = new THREE.Vector3(THREE.MathUtils.randFloatSpread(2), THREE.MathUtils.randFloatSpread(2), THREE.MathUtils.randFloatSpread(2)).normalize();
      dir.multiplyScalar(radius * THREE.MathUtils.randFloat(.8, 3.2));
      velocities.set([dir.x, dir.y, dir.z], i * 3);
      colors.set([1, .9, .65, .9, .23, .04], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const sparks = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    sparks.name = 'explosion-sparks'; sparks.frustumCulled = false; sparks.renderOrder = 31; container.add(sparks);

    const mixer = this.sparkAnimations.length ? new THREE.AnimationMixer(model) : undefined;
    if (mixer) for (const clip of this.sparkAnimations) { const action = mixer.clipAction(clip, model); action.reset(); action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; action.play(); }
    this.scene.add(container);
    this.active.push({ container, model, mixer, materials, flash, fire, ring, sparks, velocities, radius, intensity, age: 0, duration: 1.2 });
    this.animate(this.active[this.active.length - 1], 0);
    if (this.soundBuffer) { const sound = new THREE.Audio(this.listener); sound.setBuffer(this.soundBuffer); sound.setVolume(1); sound.play(); }
  }

  update(delta: number): void {
    const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const entry = this.active[i]; entry.age += dt; entry.mixer?.update(dt);
      if (entry.age >= entry.duration) { this.remove(i); continue; }
      this.animate(entry, entry.age / entry.duration);
    }
  }

  private animate(entry: ExplosionInstance, t: number): void {
    const { radius, intensity, flash, fire, ring, model, sparks, velocities } = entry;
    const bloom = 1 - Math.exp(-t * 13), fade = 1 - THREE.MathUtils.smoothstep(t, .35, 1);
    model.scale.setScalar(radius / this.modelExtent * (.22 + bloom * 2.2));
    for (const mat of entry.materials) mat.opacity = intensity * fade * .8;
    flash.scale.setScalar(radius * (1.3 + bloom * 1.4));
    (flash.material as THREE.SpriteMaterial).opacity = intensity * Math.pow(1 - THREE.MathUtils.smoothstep(t, .02, .27), 2);
    fire.scale.setScalar(radius * (1.4 + bloom * 4.0));
    (fire.material as THREE.SpriteMaterial).opacity = intensity * fade * .85;
    ring.scale.setScalar(radius * (1.1 + bloom * 5.2));
    (ring.material as THREE.SpriteMaterial).opacity = intensity * .52 * Math.pow(1 - t, 2);
    const attr = sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const travel = (1 - Math.exp(-t * 2.6)) * radius * 2.1;
    for (let i = 0; i < velocities.length / 3; i++) {
      const x = velocities[i * 3] / radius, y = velocities[i * 3 + 1] / radius, z = velocities[i * 3 + 2] / radius;
      attr.setXYZ(i * 2, x * travel, y * travel, z * travel);
      const tail = Math.max(0, travel - radius * (.15 + .35 * (1 - t)));
      attr.setXYZ(i * 2 + 1, x * tail, y * tail, z * tail);
    }
    attr.needsUpdate = true;
    (sparks.material as THREE.LineBasicMaterial).opacity = intensity * Math.pow(1 - t, 1.7);
  }

  private remove(index: number): void {
    const entry = this.active[index];
    entry.mixer?.stopAllAction(); entry.mixer?.uncacheRoot(entry.model);
    for (const mat of entry.materials) mat.dispose();
    for (const layer of [entry.flash, entry.fire, entry.ring]) layer.material.dispose();
    entry.sparks.geometry.dispose(); (entry.sparks.material as THREE.Material).dispose();
    this.scene.remove(entry.container); this.active.splice(index, 1);
  }

  private load(path: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }> {
    return new Promise((resolve, reject) => this.loader.load(path, gltf => resolve({ scene: gltf.scene, animations: gltf.animations ?? [] }), undefined, reject));
  }
  setSoundBuffer(buffer: AudioBuffer): void { this.soundBuffer = buffer; }
}
