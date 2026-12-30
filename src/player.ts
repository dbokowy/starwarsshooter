import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Bullet, InputState, PlayArea, PlayerConfig } from './types.js';
import { EngineFlames } from './effects.js';
import { createPlayerBoostTrails } from './player-boost-trails.js';
import { createElectricDamage } from './electric-damage.js';
import { createPlayerDamageVisuals } from './player-damage-visuals.js';

export type PlayerState = {
  root: THREE.Object3D;
  model?: THREE.Object3D;
  currentSpeed: number;
  health: number;
  bullets: Bullet[];
};

export class PlayerController {
  readonly root: THREE.Object3D = new THREE.Object3D();
  model?: THREE.Object3D;
  currentSpeed: number;
  health: number;
  readonly bullets: Bullet[] = [];
  readonly collisionRadius = 6.5;
  private baseModelPosition = new THREE.Vector3();
  private readonly startPosition = new THREE.Vector3(0, 0, 40);
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpMove = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private lastShot = 0;
  private readonly engineFlames: EngineFlames;
  private readonly boostWingTrails: ReturnType<typeof createPlayerBoostTrails>;
  private readonly electricDamage = createElectricDamage({ root: this.root, size: 8, spatial: true });
  private readonly damageVisuals: ReturnType<typeof createPlayerDamageVisuals>;
  private fireBuffer: AudioBuffer | null = null;
  private destroyed = false;
  private rolling = false;
  private rollTime = 0;
  private readonly rollDuration = 0.55;
  private rollDir = 1;
  private rollLatch = false;
  private readonly rollDashSpeed = 140;
  private readonly rollCooldownMs = 1000;
  private rollSound: AudioBuffer | null = null;
  private rollAudio: THREE.Audio | null = null;
  private lastRollTimestamp = -Infinity;
  private boostSound?: AudioBuffer;
  private boostSource: THREE.Audio | null = null;
  private boostAudio: THREE.Audio | null = null;
  private accelSound?: AudioBuffer;
  private accelSource: THREE.Audio | null = null;
  private accelAudio: THREE.Audio | null = null;
  private boostActive = false;
  private boostPressedLast = false;
  private boostPlayedThisHold = false;
  private normalBoostPlayedThisHold = false;
  private readonly laserCoreGeometry = new THREE.BoxGeometry(0.1, 0.1, 5.2);
  private readonly laserGlowGeometry = new THREE.BoxGeometry(0.42, 0.42, 5.8);
  private readonly laserCoreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe7d9, // hot white-red core
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  private readonly laserGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0xff1a00, // saturated red glow
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  private hitFlash?: THREE.Mesh;
  private hitFlashTimer = 0;
  private readonly hitFlashDuration = 0.35;
  private shieldFlash?: THREE.Sprite;
  private shieldFlashTimer = 0;
  private readonly shieldFlashDuration = 0.6;
  private hitSoundBuffer: AudioBuffer | null = null;
  private shieldRegenSoundBuffer: AudioBuffer | null = null;
  private wingTrails: THREE.Mesh[] = [];
  private readonly trailsEnabled = true;
  private trailsVisible = true;
  private turnLean = 0;
  private verticalLean = 0;
  private readonly trailJitterFreq = 3.2;
  private readonly trailJitterAmp = 0.08;
  private readonly trailVisibilityThreshold = 0.5; // fraction of top speed
  private readonly trailMinLength = 0.6;
  private readonly trailMaxLength = 1.6;
  private readonly trailMaxOpacity = 0.6;

  constructor(
    private readonly loader: GLTFLoader,
    private readonly scene: THREE.Scene,
    private readonly config: PlayerConfig,
    private readonly playArea: PlayArea,
    private readonly listener: THREE.AudioListener
  ) {
    this.currentSpeed = config.baseSpeed;
    this.health = config.maxHealth;
    this.engineFlames = new EngineFlames(this.root, config.flameOffsets);
    const wingtipZ = config.flameOffsets[0]?.z ?? 4.8;
    const wingtips = (config.muzzleOffsets ?? []).map(offset => offset.clone().setZ(wingtipZ));
    this.boostWingTrails = createPlayerBoostTrails({ scene, root: this.root, wingtips });
    this.root.rotation.order = 'YXZ'; // keep pitch intuitive after yaw
    this.root.position.copy(this.startPosition);
    this.scene.add(this.root);
    this.damageVisuals = createPlayerDamageVisuals({ scene: this.scene, root: this.root });
  }

  setFireSound(buffer: AudioBuffer): void {
    this.fireBuffer = buffer;
  }

  private handleBoostAudio(input: Pick<InputState, 'boost' | 'overboost'>): void {
    const boostDown = input.boost;
    const risingEdge = boostDown && !this.boostPressedLast;
    const normalBoostActive = boostDown && !input.overboost;
    const overboostActive = input.overboost;

    if (!boostDown) {
      if (this.boostSource) {
        this.boostSource.stop();
        this.boostSource = null;
      }
      if (this.accelSource) {
        this.accelSource.stop();
        this.accelSource = null;
      }
      this.boostPlayedThisHold = false;
      this.normalBoostPlayedThisHold = false;
      this.boostPressedLast = false;
      return;
    }

    if (overboostActive) {
      if (this.boostSource) {
        this.boostSource.stop();
        this.boostSource = null;
      }
      this.normalBoostPlayedThisHold = false;
      if (risingEdge && !this.boostPlayedThisHold && this.accelSound && this.accelAudio) {
        this.accelAudio.setVolume(0.6);
        this.accelAudio.setPlaybackRate(1.0);
        try {
          this.accelAudio.stop();
        } catch {
          /* ignore */
        }
        this.accelAudio.offset = 1.0;
        this.accelAudio.play();
        this.accelSource = this.accelAudio;
        this.boostPlayedThisHold = true;
        this.accelAudio.source?.addEventListener('ended', () => {
          if (this.accelSource === this.accelAudio) {
            this.accelSource = null;
          }
        });
      }
    } else if (normalBoostActive) {
      if (this.accelSource) {
        this.accelSource.stop();
        this.accelSource = null;
      }
      if (risingEdge && !this.normalBoostPlayedThisHold && this.boostSound && this.boostAudio) {
        this.boostAudio.setVolume(0.5);
        this.boostAudio.setPlaybackRate(1.0);
        const offset = 0.7; // start at 0.7s into clip
        try {
          this.boostAudio.stop();
        } catch {
          /* ignore */
        }
        this.boostAudio.offset = offset;
        this.boostAudio.play();
        this.boostSource = this.boostAudio;
        this.normalBoostPlayedThisHold = true;
        this.boostAudio.source?.addEventListener('ended', () => {
          if (this.boostSource === this.boostAudio) {
            this.boostSource = null;
          }
        });
      }
      this.boostPlayedThisHold = false;
    }
    this.boostPressedLast = boostDown;
  }

  setHitSound(buffer: AudioBuffer): void {
    this.hitSoundBuffer = buffer;
  }

  setShieldRegenSound(buffer: AudioBuffer): void {
    this.shieldRegenSoundBuffer = buffer;
  }

  setBoostSound(buffer: AudioBuffer): void {
    this.boostSound = buffer;
    this.boostAudio = new THREE.Audio(this.listener);
    this.boostAudio.setBuffer(buffer);
  }

  setAccelerateSound(buffer: AudioBuffer): void {
    this.accelSound = buffer;
    this.accelAudio = new THREE.Audio(this.listener);
    this.accelAudio.setBuffer(buffer);
  }
  setRollSound(buffer: AudioBuffer): void {
    this.rollSound = buffer;
    this.rollAudio = new THREE.Audio(this.listener);
    this.rollAudio.setBuffer(buffer);
  }

  fullyHeal(): void {
    const wasBelowMax = this.health < this.config.maxHealth;
    this.health = this.config.maxHealth;
    this.electricDamage.setDamaged(false);
    this.damageVisuals.setHealth(1);
    this.hitFlashTimer = 0;
    if (wasBelowMax) {
      this.shieldFlashTimer = this.shieldFlashDuration;
    }
    if (wasBelowMax && this.shieldRegenSoundBuffer) {
      const regenSound = new THREE.Audio(this.listener);
      regenSound.setBuffer(this.shieldRegenSoundBuffer);
      regenSound.setVolume(0.6);
      regenSound.play();
    }
  }

  async loadModel(path: string, rotation: THREE.Euler, scale: number, positionOffset: THREE.Vector3 = new THREE.Vector3(0, 0, 0)): Promise<void> {
    const model = await this.load(path);
    this.model = model;
    model.scale.setScalar(scale);
    model.rotation.copy(rotation);
    model.userData.baseRotation = model.rotation.clone();
    model.position.copy(positionOffset);
    this.baseModelPosition.copy(model.position);
    this.root.add(model);
    this.damageVisuals.attachModel(model);
    this.damageVisuals.setHealth(this.health / this.config.maxHealth);
    this.engineFlames.attach(); // keep previous relative offsets (parented to root)
    this.addHitFlash();
    this.addShieldFlash();
    this.addWingTrails();
  }

  update(delta: number, input: InputState): void {
    if (!this.model || this.destroyed) return;

    this.updateSpeed(delta, input);
    this.handleBoostAudio(input);
    this.handleRollInput(input);
    this.updateTransform(delta, input);
    this.clampToPlayArea();
    this.damageVisuals.update(delta);
    const highSpeed = this.currentSpeed >= this.config.baseSpeed * this.config.boostMultiplier * .9;
    const fullWake = input.overboost && highSpeed;
    const cruiseWake = input.boost && !input.overboost && highSpeed;
    this.boostWingTrails.update(delta, this.trailsVisible && (fullWake || cruiseWake), fullWake ? 1 : .5);
  }

  pauseForPresentation(delta: number): void {
    if (!this.model || this.destroyed) return;
    this.handleBoostAudio({ boost: false, overboost: false });
    this.boostWingTrails.update(delta, false);
    this.damageVisuals.update(delta);
  }

  updateBullets(delta: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const bullet = this.bullets[i];
      bullet.mesh.position.addScaledVector(bullet.velocity, delta);
      bullet.life -= delta;

      if (bullet.life <= 0) {
        this.scene.remove(bullet.mesh);
        this.bullets.splice(i, 1);
      }
    }
  }

  updateFlames(time: number): void {
    if (this.destroyed) return;
    this.engineFlames.update(
      this.currentSpeed,
      this.config.baseSpeed,
      this.config.boostMultiplier,
      time,
      this.getRollBend(),
      this.turnLean,
      this.verticalLean
    );
    this.updateWingTrails();
  }

  updateModelSway(time: number): void {
    if (!this.model || !this.model.userData.baseRotation) return;
    this.model.rotation.copy(this.model.userData.baseRotation);
    this.updateHitFlash();
    this.updateShieldFlash();
  }

  shoot(now: number): void {
    if (!this.model || this.destroyed) return;
    if (now - this.lastShot < 160) return;
    this.lastShot = now;

    this.config.muzzleOffsets.forEach(offset => {
      const core = new THREE.Mesh(this.laserCoreGeometry, this.laserCoreMaterial);
      const glow = new THREE.Mesh(this.laserGlowGeometry, this.laserGlowMaterial);
      const laser = new THREE.Group();
      laser.add(core);
      laser.add(glow);

      const worldOffset = offset.clone().applyQuaternion(this.root.quaternion);
      laser.position.copy(this.root.position).add(worldOffset);
      laser.quaternion.copy(this.root.quaternion);
      laser.position.add(new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.quaternion));

      const velocity = new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.quaternion).multiplyScalar(320);

      this.bullets.push({ mesh: laser, velocity, life: 2 });
      this.scene.add(laser);

      if (this.fireBuffer) {
        const laserSound = new THREE.Audio(this.listener);
        laserSound.setBuffer(this.fireBuffer);
        laserSound.setVolume(0.3); // 50% quieter
        laserSound.play();
      }
    });
  }

  takeDamage(amount: number): boolean {
    if (this.destroyed) return false;
    this.health = Math.max(0, this.health - amount);
    this.damageVisuals.setHealth(this.health / this.config.maxHealth);
    this.electricDamage.setSeverity((1 - this.health / this.config.maxHealth) / .75);
    this.electricDamage.setDamaged(this.health > 0 && this.health < this.config.maxHealth);
    this.hitFlashTimer = this.hitFlashDuration;
    if (this.hitSoundBuffer) {
      const hitSound = new THREE.Audio(this.listener);
      hitSound.setBuffer(this.hitSoundBuffer);
      hitSound.setVolume(0.55);
      hitSound.play();
    }
    if (this.health === 0) {
      this.destroy();
      return true;
    }
    return false;
  }

  getBoostRegenRatio(): number {
    return THREE.MathUtils.clamp(0, 0, 1);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.health = 0;
    this.damageVisuals.setHealth(0);
    this.electricDamage.setDamaged(false);
    this.currentSpeed = 0;
    this.setShipVisible(false);
  }

  reset(): void {
    this.destroyed = false;
    this.boostWingTrails.reset();
    this.health = this.config.maxHealth;
    this.damageVisuals.setHealth(1);
    this.electricDamage.setDamaged(false);
    this.currentSpeed = this.config.baseSpeed;
    this.turnLean = 0;
    this.verticalLean = 0;
    this.root.position.copy(this.startPosition);
    this.root.rotation.set(0, 0, 0);
    this.setShipVisible(true);
    this.rolling = false;
    this.rollTime = 0;
    this.rollLatch = false;
    this.hitFlashTimer = 0;
    this.boostPressedLast = false;
    this.boostPlayedThisHold = false;
    this.normalBoostPlayedThisHold = false;
    if (this.model && this.model.userData.baseRotation) {
      this.model.rotation.copy(this.model.userData.baseRotation);
    }
    // clear player bullets
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      this.scene.remove(this.bullets[i].mesh);
    }
    this.bullets.length = 0;
  }

  setShipVisible(visible: boolean): void {
    this.damageVisuals.setHealth(visible && !this.destroyed ? this.health / this.config.maxHealth : 1);
    this.electricDamage.setDamaged(visible && !this.destroyed && this.health > 0 && this.health < this.config.maxHealth);
    if (this.model) {
      this.model.visible = visible;
    }
    this.engineFlames.setVisible(visible);
    this.setTrailVisibility(visible);
    if (!visible) this.boostWingTrails.reset();
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  isRolling(): boolean {
    return this.rolling;
  }

  private handleRollInput(input: InputState): void {
    const rollHeld = input.rollLeft || input.rollRight;
    if (!rollHeld) {
      this.rollLatch = false; // allow next roll after releasing keys
    }
    if (this.rolling || this.rollLatch) return;
    const now = performance.now();
    if (now - this.lastRollTimestamp < this.rollCooldownMs) return;
    if (rollHeld) {
      this.startRoll(input.rollLeft ? 1 : -1); // swap to match intended Q/E directions
      this.rollLatch = true;
      this.lastRollTimestamp = now;
    }
  }

  private startRoll(direction: number): void {
    this.rolling = true;
    this.rollDir = direction;
    this.rollTime = 0;
    document.body.classList.add('roll-blur');

    if (this.rollSound && this.rollAudio) {
      this.rollAudio.setVolume(0.55);
      this.rollAudio.setPlaybackRate(2.0);
      const offset = 0.7; // start at 0.7s into clip
      try {
        this.rollAudio.stop();
      } catch {
        /* ignore */
      }
      this.rollAudio.offset = offset;
      this.rollAudio.play(); // fire immediately on key press
    }
  }

  private getRollBend(): number {
    if (!this.rolling) return 0;
    const t = Math.min(1, this.rollTime / this.rollDuration);
    return -this.rollDir * 0.5 * Math.sin(t * Math.PI);
  }

  private addHitFlash(): void {
    const material = new THREE.SpriteMaterial({
      map: this.getHitFlashTexture(),
      color: 0x66caff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false
    });
    const flash = new THREE.Sprite(material);
    const size = 5.1; // 50% larger hit flash
    flash.scale.set(size, size, 1);
    flash.name = 'hit-flash';
    flash.renderOrder = 50;
    this.root.add(flash);
    this.hitFlash = flash;
  }

  private addShieldFlash(): void {
    const material = new THREE.SpriteMaterial({
      map: this.getShieldFlashTexture(),
      color: 0x6cc6ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false
    });
    const flash = new THREE.Sprite(material);
    const size = 9.4; // larger surface bloom for shield regen
    flash.scale.set(size, size, 1);
    flash.name = 'shield-flash';
    flash.renderOrder = 45;
    this.root.add(flash);
    this.shieldFlash = flash;
  }

  private updateHitFlash(): void {
    if (!this.hitFlash) return;
    if (this.hitFlashTimer <= 0) {
      this.hitFlash.visible = false;
      return;
    }
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - 1 / 60);
    const t = 1 - this.hitFlashTimer / this.hitFlashDuration;
    const material = this.hitFlash.material as THREE.SpriteMaterial;
    const opacity = THREE.MathUtils.lerp(0.7, 0, t);
    material.opacity = opacity;
    this.hitFlash.visible = opacity > 0;

    this.tmpDir.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    this.hitFlash.position.copy(this.tmpDir).multiplyScalar(2.2);
    this.hitFlash.lookAt(this.hitFlash.position.clone().add(this.tmpDir));
  }

  private updateShieldFlash(): void {
    if (!this.shieldFlash) return;
    if (this.shieldFlashTimer <= 0) {
      this.shieldFlash.visible = false;
      return;
    }
    this.shieldFlashTimer = Math.max(0, this.shieldFlashTimer - 1 / 60);
    const t = 1 - this.shieldFlashTimer / this.shieldFlashDuration;
    const material = this.shieldFlash.material as THREE.SpriteMaterial;
    const opacity = THREE.MathUtils.lerp(0.7, 0, t);
    material.opacity = opacity;
    this.shieldFlash.visible = opacity > 0;

    this.tmpDir.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    this.shieldFlash.position.copy(this.tmpDir).multiplyScalar(2.6);
    this.shieldFlash.lookAt(this.shieldFlash.position.clone().add(this.tmpDir));
  }

  private getHitFlashTexture(): THREE.Texture {
    if (this.hitFlashTexture) return this.hitFlashTexture;
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const gradient = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.5);
      gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
      gradient.addColorStop(0.35, 'rgba(102,202,255,0.45)');
      gradient.addColorStop(1, 'rgba(102,202,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
    }
    this.hitFlashTexture = new THREE.CanvasTexture(canvas);
    this.hitFlashTexture.minFilter = THREE.LinearFilter;
    this.hitFlashTexture.magFilter = THREE.LinearFilter;
    this.hitFlashTexture.wrapS = this.hitFlashTexture.wrapT = THREE.ClampToEdgeWrapping;
    return this.hitFlashTexture;
  }

  private getShieldFlashTexture(): THREE.Texture {
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const gradient = ctx.createRadialGradient(size / 2, size / 2, size * 0.15, size / 2, size / 2, size * 0.6);
      gradient.addColorStop(0, 'rgba(170,230,255,0.95)');
      gradient.addColorStop(0.35, 'rgba(108,198,255,0.5)');
      gradient.addColorStop(1, 'rgba(108,198,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  }

  private addWingTrails(): void {
    if (!this.trailsEnabled) return;
    const trailGeometry = new THREE.CylinderGeometry(0.0087, 0.0043, 4.2, 8, 1, true); // slim trails as before
    const trailMaterial = new THREE.MeshBasicMaterial({
      color: 0x63d8ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    const offsets = [
      new THREE.Vector3(7.4, -0.25, 4.8), // right lower
      new THREE.Vector3(-5.3, 2.7, 4.8), // left upper
      new THREE.Vector3(7.4, 2, 4.8), // right upper
      new THREE.Vector3(-5.6, -0.45, 4.8) // left lower
    ];

    offsets.forEach(offset => {
      const trail = new THREE.Mesh(trailGeometry, trailMaterial.clone());
      trail.rotation.x = -Math.PI / 2; // flip 180 deg so tip faces forward, base at thruster
      trail.position.copy(offset);
      trail.renderOrder = 12;
      this.root.add(trail);
      this.wingTrails.push(trail);
    });
  }

  private setTrailVisibility(visible: boolean): void {
    this.trailsVisible = visible;
    this.wingTrails.forEach(trail => {
      trail.visible = visible;
      const mat = trail.material as THREE.MeshBasicMaterial;
      if (!visible) mat.opacity = 0;
    });
  }

  private updateWingTrails(): void {
    if (!this.trailsEnabled) return;
    if (!this.trailsVisible) return;
    if (!this.wingTrails.length) return;
    this.updateTrailMeshes(this.wingTrails, this.currentSpeed, performance.now() * 0.001);
  }

  // Escorts reuse the player's own flame implementation and trail geometry.
  createAlliedEffects(parent: THREE.Object3D): { update: (speed: number, time: number, delta?: number) => void; reset: () => void } {
    const flames = new EngineFlames(parent, this.config.flameOffsets);
    flames.attach();
    const wingtipZ = this.config.flameOffsets[0]?.z ?? 4.8;
    const wingtips = (this.config.muzzleOffsets ?? this.config.flameOffsets).map(offset => offset.clone().setZ(wingtipZ));
    const boostWakes = createPlayerBoostTrails({ scene: this.scene, root: parent, wingtips });
    boostWakes.group.name = 'allied-boost-wing-trails';
    const trails = this.wingTrails.map(original => {
      const trail = original.clone();
      trail.material = (original.material as THREE.Material).clone();
      trail.name = 'allied-engine-trail';
      trail.visible = false;
      parent.add(trail);
      return trail;
    });
    return { update: (speed, time, delta = 0) => {
      flames.update(speed, this.config.baseSpeed, this.config.boostMultiplier, time);
      this.updateTrailMeshes(trails, speed, time);
      boostWakes.update(delta, speed > 75);
    }, reset: () => boostWakes.reset() };
  }

  // Share the same flame and trail geometry across the decorative fighters.
  createBackgroundEffects(roots: THREE.Object3D[], parent: THREE.Object3D, frame: THREE.Matrix4): { update: (speeds: number[], time: number) => void } {
    const template = new THREE.Group();
    const flames = new EngineFlames(template, this.config.flameOffsets);
    flames.attach();
    const flameGroups = template.children as THREE.Group[];
    const trails = this.wingTrails.map(original => {
      const trail = original.clone();
      trail.material = (original.material as THREE.Material).clone();
      return trail;
    });
    const sources = [flameGroups[0].children[0] as THREE.Mesh, flameGroups[0].children[1] as THREE.Mesh, trails[0]];
    const names = ['background-engine-glow', 'background-engine-core', 'background-engine-trail'];
    const meshes = sources.map((source, i) => {
      const mesh = new THREE.InstancedMesh(source.geometry, source.material, roots.length * 4);
      mesh.name = names[i]; mesh.renderOrder = source.renderOrder; mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(mesh);
      return mesh;
    });
    const combined = new THREE.Matrix4(), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    return { update: (speeds, time) => {
      const speed = speeds.reduce((max, value, i) => roots[i].visible ? Math.max(max, value) : max, 0);
      flames.update(speed, this.config.baseSpeed, this.config.boostMultiplier, time);
      this.updateTrailMeshes(trails, speed, time);
      roots.forEach((root, i) => {
        root.updateMatrix();
        const speedRatio = THREE.MathUtils.clamp((speeds[i] - this.config.baseSpeed * 0.5) / (this.config.baseSpeed * this.config.boostMultiplier - this.config.baseSpeed * 0.5), 0, 1);
        const ramp = THREE.MathUtils.clamp((speedRatio - this.trailVisibilityThreshold) / (1 - this.trailVisibilityThreshold), 0, 1);
        for (let j = 0; j < 4; j++) {
          flameGroups[j].updateMatrix(); trails[j].updateMatrix();
          const parts = [flameGroups[j].children[0] as THREE.Mesh, flameGroups[j].children[1] as THREE.Mesh, trails[j]];
          parts.forEach((part, k) => {
            if (!root.visible || (k === 2 && ramp * this.trailMaxOpacity <= 0.02)) { meshes[k].setMatrixAt(i * 4 + j, hidden); return; }
            if (k === 2) part.scale.z = THREE.MathUtils.lerp(this.trailMinLength, this.trailMaxLength, ramp) * (1 + this.trailJitterAmp * Math.sin(time * this.trailJitterFreq + j * 1.4));
            part.updateMatrix();
            combined.copy(root.matrix).multiply(frame);
            if (k < 2) combined.multiply(flameGroups[j].matrix);
            meshes[k].setMatrixAt(i * 4 + j, combined.multiply(part.matrix));
          });
        }
      });
      meshes.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; });
    } };
  }

  private updateTrailMeshes(trails: THREE.Mesh[], speed: number, t: number): void {
    const speedRatio = THREE.MathUtils.clamp(
      (speed - this.config.baseSpeed * 0.5) / (this.config.baseSpeed * this.config.boostMultiplier - this.config.baseSpeed * 0.5),
      0,
      1
    );
    const ramp = THREE.MathUtils.clamp((speedRatio - this.trailVisibilityThreshold) / (1 - this.trailVisibilityThreshold), 0, 1); // start showing >50% speed
    const opacity = THREE.MathUtils.lerp(0, this.trailMaxOpacity, ramp);
    const baseLength = THREE.MathUtils.lerp(this.trailMinLength, this.trailMaxLength, ramp);
    trails.forEach((trail, idx) => {
      const mat = trail.material as THREE.MeshBasicMaterial;
      mat.opacity = opacity;
      trail.scale.setScalar(1);
      const jitter = 1 + this.trailJitterAmp * Math.sin(t * this.trailJitterFreq + idx * 1.4); // subtle dynamic length change
      trail.scale.z = baseLength * jitter;
      trail.visible = mat.opacity > 0.02;
    });
  }

  private async load(path: string): Promise<THREE.Object3D> {
    return new Promise((resolve, reject) => {
      this.loader.load(
        path,
        gltf => {
          gltf.scene.traverse(child => {
            if ('isMesh' in child && child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          resolve(gltf.scene);
        },
        undefined,
        error => reject(error)
      );
    });
  }

  private updateSpeed(delta: number, input: InputState): void {
    const targetSpeed = input.overboost ? 180 : input.boost ? 120 : this.config.baseSpeed;
    const isDecel = targetSpeed < this.currentSpeed;
    const accelRate = isDecel ? 1.8 : 0.9; // quicker slowdown, moderate accel up
    const baseSmoothing = 1 - Math.exp(-accelRate * delta);
    const easeOut = 1 - Math.pow(1 - baseSmoothing, 2.2);
    this.currentSpeed = THREE.MathUtils.lerp(this.currentSpeed, targetSpeed, easeOut);
  }

  private updateTransform(delta: number, input: InputState): void {
    this.tmpForward.set(0, 0, -1).applyQuaternion(this.root.quaternion).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.root.quaternion).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.root.quaternion).normalize();

    this.tmpMove.set(0, 0, 0);
    this.tmpMove.addScaledVector(this.tmpForward, this.currentSpeed);
    this.tmpMove.addScaledVector(
      this.tmpRight,
      this.config.strafeSpeed * ((input.strafeRight ? 1 : 0) - (input.strafeLeft ? 1 : 0))
    );
    this.tmpMove.addScaledVector(this.tmpUp, this.config.strafeSpeed * ((input.up ? 1 : 0) - (input.down ? 1 : 0)));
    if (this.rolling) {
      const t = Math.min(1, this.rollTime / this.rollDuration);
      const dash = Math.sin(Math.PI * t); // peak mid-roll
      this.tmpMove.addScaledVector(this.tmpRight, this.rollDir * this.rollDashSpeed * dash);
    }

    this.root.position.addScaledVector(this.tmpMove, delta);

    const yawIntent = (input.yawRight ? 1 : 0) - (input.yawLeft ? 1 : 0);
    const pitchIntent = (input.pitchUp ? 1 : 0) - (input.pitchDown ? 1 : 0);
    const verticalIntent = THREE.MathUtils.clamp(pitchIntent, -1, 1); // flame length tied to W/S input, not motion direction

    const yawTarget = this.root.rotation.y + yawIntent * -delta * 2.59; // more responsive yaw
    const pitchTargetUnclamped = this.root.rotation.x + pitchIntent * delta * 2.1;
    const maxPitch = Math.PI / 3 + THREE.MathUtils.degToRad(15); // allow an extra 15 deg up/down
    const pitchTarget = THREE.MathUtils.clamp(pitchTargetUnclamped, -maxPitch, maxPitch);

    const yawSmooth = 1 - Math.exp(-16.8 * delta); // faster blend toward target yaw
    const pitchSmooth = 1 - Math.exp(-11.2 * delta);
    this.root.rotation.y = THREE.MathUtils.lerp(this.root.rotation.y, yawTarget, yawSmooth);
    this.root.rotation.x = THREE.MathUtils.lerp(this.root.rotation.x, pitchTarget, pitchSmooth);

    const targetRoll = THREE.MathUtils.clamp(
      ((input.yawLeft ? 1 : 0) - (input.yawRight ? 1 : 0)) * 1,
      -Math.PI / 3,
      Math.PI / 3
    ); // allow up to ~60 deg bank

    if (this.rolling) {
      this.rollTime += delta;
      const t = Math.min(1, this.rollTime / this.rollDuration);
      const rollExtra = this.rollDir * Math.PI * 2 * t; // exact 360 deg
      this.root.rotation.z = targetRoll + rollExtra;
      if (t >= 1) {
        this.rolling = false;
        this.rollTime = 0;
        this.root.rotation.z = targetRoll; // end exactly at baseline
        document.body.classList.remove('roll-blur');
      }
    } else {
      const rollSmooth = 1 - Math.exp(-8 * delta);
      this.root.rotation.z = THREE.MathUtils.lerp(this.root.rotation.z, targetRoll, rollSmooth); // slower roll easing for smoother banking
    }

    const rollLean = this.rolling ? -this.rollDir : 0; // right roll -> positive lean
    const desiredLean = THREE.MathUtils.clamp(yawIntent * 0.8 + rollLean * 0.7, -1, 1);
    const leanSmooth = 1 - Math.exp(-4 * delta);
    this.turnLean = THREE.MathUtils.lerp(this.turnLean, desiredLean, leanSmooth);

    const verticalSmooth = 1 - Math.exp(-10 * delta);
    this.verticalLean = THREE.MathUtils.lerp(this.verticalLean, verticalIntent, verticalSmooth);
  }

  private clampToPlayArea(): void {
    this.root.position.z = Math.max(this.playArea.minZ, Math.min(this.playArea.maxZ, this.root.position.z));
    this.root.position.x = Math.max(this.playArea.minX, Math.min(this.playArea.maxX, this.root.position.x));
    this.root.position.y = Math.max(this.playArea.minY, Math.min(this.playArea.maxY, this.root.position.y));
  }
}


