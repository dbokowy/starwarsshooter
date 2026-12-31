import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Bullet } from './types.js';
import { createFighterLaser } from './fighter-laser.js';
import { PlayerController } from './player.js';
import { ExplosionManager } from './explosions.js';
import { getApproachOrigin } from './enemy-approach.js';
import { createEnemyVisualState, updateEnemyVisuals } from './enemy-visuals.js';
import { createFighterTrails } from './fighter-trails.js';
import { createElectricDamage } from './electric-damage.js';
import { createEnemyDamageSmoke } from './enemy-damage-smoke.js';
import { createEngineMalfunction } from './player-engine-malfunction.js';
import { createEnemyImpact } from './combat-feedback.js';
import { applyAimSpread } from './enemy-aim.js';
import { createStatusMark } from './ship-identification.js';
import { batchStaticEnemyMeshes } from './enemy-batching.js';

type EnemyShip = {
  type: EnemyType;
  archetype: EnemyArchetype;
  root: THREE.Object3D;
  model: THREE.Object3D;
  visualState: ReturnType<typeof createEnemyVisualState>;
  velocity: THREE.Vector3;
  orbitAngle: number;
  radiusOffset: number;
  wanderPhase: number;
  wanderSpeed: number;
  formationOffset: THREE.Vector3;
  approachProgress: number;
  approachDuration: number;
  approachStart: THREE.Vector3;
  approachTarget: THREE.Vector3;
  approachOffset?: THREE.Vector3;
  approachFocusOffset?: THREE.Vector3;
  arrivalGraceUntil: number;
  health: number;
  electricDamage?: ReturnType<typeof createElectricDamage>;
  maneuverDamage?: ReturnType<typeof createEngineMalfunction>;
  shield: number;
  shieldMax: number;
  lastShot: number;
  fireDelay: number;
  burstShotsLeft: number;
  nextBurstShotAt: number;
  healthBar: { group: THREE.Object3D; fill: THREE.Mesh };
  shieldBar?: { group: THREE.Object3D; fill: THREE.Mesh };
  boundingRadius: number;
  impactEffect?: ReturnType<typeof createEnemyImpact>;
  idleUntil: number;
  focusLocked: boolean;
  torpedoDodge?: { direction: THREE.Vector3; remaining: number };
  justArrived: boolean;
  arrivalTimestamp: number;
  arrivalSoundPlayed: boolean;
  arrivalSoundDelayMs: number;
  arrivalSoundDelayUntil?: number;
};

export type Obstacle = {
  position: THREE.Vector3;
  radius: number;
  hazard?: boolean;
};

type LoadedModel = {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  size: THREE.Vector3;
};

type StationApproach = { center: THREE.Vector3; radius: number };

export enum EnemyType {
  Fighter = 'fighter',
  Patrol = 'patrol',
  Interceptor = 'interceptor',
  AlphaWing = 'alpha-wing',
  Shuttle = 'shuttle'
}

type EnemyArchetype = {
  modelPath: string;
  muzzleOffsets: THREE.Vector3[];
  bulletSpeed: number;
  bulletLife: number;
  fireDelayRange: [number, number];
  damageMultiplier: number;
  health: number;
  speedTarget: number;
  maxSpeed: number;
  maxAccel: number;
  aimSpread: number;
  wanderSpeedRange: [number, number];
  collisionFailChance: number;
  sizeTarget: number;
};

// Keep the shuttle's dorsal wing above the hull even when its nose points +Z.
function uprightShuttleOrientation(direction: THREE.Vector3): THREE.Quaternion {
  const rotation = new THREE.Matrix4().lookAt(new THREE.Vector3(), direction, new THREE.Vector3(0, 1, 0));
  return new THREE.Quaternion().setFromRotationMatrix(rotation);
}

export class EnemySquadron {
  private readonly enemies: EnemyShip[] = [];
  private readonly clearSkyMaterials = new Map<THREE.Material, THREE.Material>();
  private readonly bullets: Bullet[] = [];
  private readonly combatTrailSlots = Array.from({ length: 16 }, () => ({
    alive: false, side: 'empire', root: new THREE.Object3D(), position: new THREE.Vector3(),
    velocity: new THREE.Vector3(), trailVelocity: new THREE.Vector3(), previousPosition: new THREE.Vector3(),
    hasPreviousPosition: false, continuous: false, suppressBurst: false, arrivalTail: 0,
    shortArrival: false, arrivalTrailAlpha: 0, lastArrivalVelocity: new THREE.Vector3(),
    owner: null as EnemyShip | null
  }));
  private combatTrails?: ReturnType<typeof createFighterTrails>;
  private damageSmoke?: ReturnType<typeof createEnemyDamageSmoke>;
  private prefabs: Partial<Record<EnemyType, LoadedModel>> = {};
  private readonly archetypes: Record<EnemyType, EnemyArchetype> = {
    [EnemyType.Fighter]: {
      modelPath: 'tie_fighter_-_star_wars/scene.gltf',
      muzzleOffsets: [new THREE.Vector3(1.8, -0.2, -2.6), new THREE.Vector3(-1.8, -0.2, -2.6)],
      bulletSpeed: 260,
      bulletLife: 4,
      fireDelayRange: [800, 1350], // 2x less frequent fire
      damageMultiplier: 1,
      health: 3,
      speedTarget: 170,
      maxSpeed: 230,
      maxAccel: 130,
      aimSpread: 0.36, // half as accurate (wider spread)
      wanderSpeedRange: [0.6, 1.4],
      collisionFailChance: 0.08,
      sizeTarget: 12
    },
    [EnemyType.Patrol]: {
      modelPath: 'star_wars_tieln_fighter/scene.gltf',
      muzzleOffsets: [new THREE.Vector3(1.8, -0.2, -2.6), new THREE.Vector3(-1.8, -0.2, -2.6)],
      bulletSpeed: 275, bulletLife: 4, fireDelayRange: [700, 1200], damageMultiplier: 1,
      health: 4, speedTarget: 190, maxSpeed: 250, maxAccel: 145, aimSpread: 0.32,
      wanderSpeedRange: [0.7, 1.5], collisionFailChance: 0.06, sizeTarget: 12
    },
    [EnemyType.Interceptor]: {
      modelPath: 'star_wars_tiein_interceptor/scene.gltf',
      muzzleOffsets: [
        new THREE.Vector3(1.6, 0.2, -2.4),
        new THREE.Vector3(-1.6, 0.2, -2.4),
        new THREE.Vector3(1.6, -0.3, -2.4),
        new THREE.Vector3(-1.6, -0.3, -2.4)
      ],
      bulletSpeed: 270,
      bulletLife: 4,
      fireDelayRange: [700, 1200], // 2x less frequent fire
      damageMultiplier: 1,
      health: 3,
      speedTarget: 170 * 1.2,
      maxSpeed: 230 * 1.2,
      maxAccel: 130 * 1.2,
      aimSpread: 0.28, // half as accurate (wider spread)
      wanderSpeedRange: [0.9, 1.6],
      collisionFailChance: 0.04,
      sizeTarget: 12
    },
    [EnemyType.Shuttle]: {
      modelPath: 'imperial-lambda-class-shuttle.glb',
      muzzleOffsets: [new THREE.Vector3(2.8, 0, -4), new THREE.Vector3(-2.8, 0, -4)],
      bulletSpeed: 260, bulletLife: 4, fireDelayRange: [800, 1250], damageMultiplier: 1.5,
      health: 18, speedTarget: 115, maxSpeed: 165, maxAccel: 85, aimSpread: 0.3,
      wanderSpeedRange: [0.4, 0.8], collisionFailChance: 0.03, sizeTarget: 24
    },
    [EnemyType.AlphaWing]: {
      modelPath: 'tie_advanced_x1_vaders_tie_-_star_wars/scene.gltf',
      muzzleOffsets: [
        new THREE.Vector3(1.7, 0.25, -2.6),
        new THREE.Vector3(-1.7, 0.25, -2.6),
        new THREE.Vector3(1.7, -0.35, -2.6),
        new THREE.Vector3(-1.7, -0.35, -2.6)
      ],
      bulletSpeed: 260,
      bulletLife: 4,
      fireDelayRange: [900, 1400],
      damageMultiplier: 2,
      health: 12,
      speedTarget: 170,
      maxSpeed: 230,
      maxAccel: 130,
      aimSpread: 0.36,
      wanderSpeedRange: [0.6, 1.4],
      collisionFailChance: 0.08,
      sizeTarget: 18
    }
  };
  private fireEnabled = true;
  private aimSpread = 0;
  private avoidanceDifficulty: 'easy' | 'normal' | 'hard' = 'normal';
  private readonly avoidanceRadius = 22;
  private readonly obstacleBuffer = 30;
  private readonly healthBarWidth = 7.2; // 50% longer than before
  private readonly hitboxMultiplier: number; // extra radius: 60% mobile, 30% desktop
  private readonly approachDuration = 3 / 1.1; // slightly faster flight from the destroyer
  private active = false;
  private enemyFireSound?: AudioBuffer;
  private enemyArrivalSound?: AudioBuffer;
  private enemyHitSound?: AudioBuffer;
  private listener?: THREE.AudioListener;
  private waveFireHoldUntil = 0;
  private resetVersion = 0;
  private readonly arrivalSoundLeadMs = 2000; // play arrival sfx ~2s before reaching formation
  private readonly burstIntervalRange: [number, number] = [180, 260];
  private readonly arrivalSoundStaggerMs = 450; // wider stagger between ships to avoid overlap
  private readonly justArrivedWindowMs = 5000;
  private readonly tmpWander = new THREE.Vector3();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpVecD = new THREE.Vector3();
  private readonly allyBulletSegment = new THREE.Line3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpQuatA = new THREE.Quaternion();
  private readonly tmpQuatB = new THREE.Quaternion();

  constructor(
    private readonly loader: GLTFLoader,
    private readonly scene: THREE.Scene,
    private readonly assetsPath: string,
    private readonly explosions: ExplosionManager,
    isMobile: boolean,
    private readonly onDestructionDebris: (position: THREE.Vector3, radius: number, velocity?: THREE.Vector3, type?: EnemyType) => void = () => {}
  ) {
    this.hitboxMultiplier = isMobile ? 0.6 : 0.3;
  }

  setAudio(listener: THREE.AudioListener, fireSound: AudioBuffer, arrivalSound?: AudioBuffer, hitSound?: AudioBuffer): void {
    this.listener = listener;
    this.enemyFireSound = fireSound;
    this.enemyArrivalSound = arrivalSound;
    this.enemyHitSound = hitSound;
  }

  async init(
    count: number,
    player: PlayerController,
    formationOrigin?: THREE.Vector3,
    interceptors: number = 0,
    includeAlpha: boolean = false,
    fighterType: EnemyType.Fighter | EnemyType.Patrol = EnemyType.Fighter,
    approachFromFront: boolean = false,
    stationApproach?: StationApproach,
    includeShuttle = false,
    resetVersion: number = this.resetVersion
  ): Promise<boolean> {
    const spawnTypes = this.buildSpawnList(count, interceptors, includeAlpha, fighterType, includeShuttle);
    await this.ensurePrefabs(spawnTypes);
    if (resetVersion !== this.resetVersion) return false;
    this.waveFireHoldUntil = performance.now() + 5000; // 5s grace after wave begins
    const total = spawnTypes.length;

    const spawnDistance = this.archetypes[EnemyType.Fighter].speedTarget * 3; // retain the original fallback origin
    const origin = stationApproach
      ? (() => {
          const dir = this.tmpVecA.copy(player.root.position).sub(stationApproach.center);
          if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
          return this.tmpVecB.copy(stationApproach.center).add(dir.normalize().multiplyScalar(stationApproach.radius + 80));
        })()
      : formationOrigin
      ? (() => {
          const dir = this.tmpVecA.copy(player.root.position).sub(formationOrigin).normalize();
          return this.tmpVecB.copy(formationOrigin).add(dir.multiplyScalar(80)); // spawn just ahead of destroyer toward player
        })()
      : getApproachOrigin(player.root.position, player.root.quaternion, spawnDistance, approachFromFront);
    // Keep level-two formations separated across the viewing plane throughout the approach.
    const approachDirection = new THREE.Vector3().subVectors(player.root.position, origin);
    if (approachDirection.lengthSq() < 0.0001) approachDirection.set(0, 0, 1);
    approachDirection.normalize();
    const approachRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), approachDirection);
    const approachFocusOffset = approachDirection.clone().multiplyScalar(-120);
    const formationApproach = !!stationApproach || !!formationOrigin;
    const waveApproachDuration = THREE.MathUtils.clamp(origin.distanceTo(player.root.position) / 350, 5, 9) / 4 / 1.1;
    const spreadOffsets = [
      [0, 0], [34, 28], [-34, 28], [68, 0], [-68, 0],
      [34, -42], [-34, -42], [68, -80], [-68, -80]
    ];
    const formationOffsets =
      includeAlpha && count === 0 && interceptors >= 2
        ? [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(16, 0, -12),
            new THREE.Vector3(-16, 0, -12)
          ]
        : [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(14, 2, -12),
            new THREE.Vector3(-14, 2, -12),
            new THREE.Vector3(22, 0, -22),
            new THREE.Vector3(-22, 0, -22),
            new THREE.Vector3(34, 3, -34),
            new THREE.Vector3(-34, 3, -34),
            new THREE.Vector3(0, -5, -42),
            new THREE.Vector3(0, -8, -56)
          ];

    for (let i = 0; i < total; i += 1) {
      const type = spawnTypes[i] ?? EnemyType.Fighter;
      const archetype = this.archetypes[type];
      const prefab = this.prefabs[type]!;
      const baseRadius = Math.max(prefab.size.x, prefab.size.y, prefab.size.z) * 0.6;

      const root = new THREE.Object3D();
      const model = clone(prefab.scene);
      if (stationApproach || formationOrigin) {
        model.traverse(node => {
          const mesh = node as THREE.Mesh;
          if (!mesh.isMesh || !mesh.material) return;
          const withoutFog = (material: THREE.Material): THREE.Material => {
            let copy = this.clearSkyMaterials.get(material);
            if (!copy) {
              copy = material.clone();
              (copy as THREE.Material & { fog: boolean }).fog = false;
              this.clearSkyMaterials.set(material, copy);
            }
            return copy;
          };
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map(withoutFog) : withoutFog(mesh.material);
        });
      }
      // Lambda's source already faces -Z; rotating it like a TIE reverses it
      // and its bank animation then turns the model upside down.
      if (type !== EnemyType.Shuttle) model.rotateY(Math.PI);
      root.add(model);
      root.userData.enemyType = type;
      // Include any offset of the model from its root (notably the shuttle).
      const presentationBounds = new THREE.Box3().setFromObject(model);
      const presentationSphere = presentationBounds.getBoundingSphere(new THREE.Sphere());
      root.userData.presentationRadius = presentationBounds.isEmpty()
        ? prefab.size.length() * .5 : presentationSphere.center.length() + presentationSphere.radius;
      const impactEffect = createEnemyImpact({ root, radius: baseRadius });

      const angle = (i / Math.max(1, total)) * Math.PI * 2;
      const radius = 130 + Math.random() * 50;
      const formationOffset = formationOffsets[i % formationOffsets.length].clone();
      const spread = spreadOffsets[i % spreadOffsets.length];
      const approachOffset = formationApproach
        ? new THREE.Vector3(spread[0], spread[1], 0).applyQuaternion(approachRotation)
        : formationOffset;

      const targetPos = player.root.position
        .clone()
        .add(
          new THREE.Vector3(Math.cos(angle), Math.sin(angle * 1.4) * 0.35, Math.sin(angle))
            .normalize()
            .multiplyScalar(radius)
        )
        .add(formationOffset);
      if (formationApproach) targetPos.copy(player.root.position).add(approachFocusOffset).add(approachOffset);

      const startPos = origin.clone().add(approachOffset);
      root.position.copy(startPos);
      const initialHeading = targetPos.clone().sub(startPos).normalize();
      root.quaternion.copy(uprightShuttleOrientation(initialHeading.lengthSq() > 0 ? initialHeading : approachDirection));

      const healthBar = this.createHealthBar(baseRadius);
      root.add(healthBar.group);
      const shieldMax = type === EnemyType.AlphaWing || type === EnemyType.Shuttle ? archetype.health : 0;
      const shieldBar = shieldMax > 0 ? this.createShieldBar(baseRadius) : undefined;
      if (shieldBar) root.add(shieldBar.group);

      this.scene.add(root);
      this.enemies.push({
        type,
        archetype,
        root,
        model,
        visualState: createEnemyVisualState(),
        velocity: new THREE.Vector3(),
        orbitAngle: angle,
        radiusOffset: THREE.MathUtils.randFloatSpread(24),
        wanderPhase: Math.random() * Math.PI * 2,
        wanderSpeed: THREE.MathUtils.randFloat(archetype.wanderSpeedRange[0], archetype.wanderSpeedRange[1]),
        formationOffset,
        approachProgress: 0,
        approachDuration: stationApproach ? waveApproachDuration : this.approachDuration,
        approachStart: startPos,
        approachTarget: targetPos,
        approachOffset: formationApproach ? approachOffset : undefined,
        approachFocusOffset: formationApproach ? approachFocusOffset : undefined,
        arrivalGraceUntil: 0,
        arrivalSoundPlayed: false,
        arrivalSoundDelayMs: i * this.arrivalSoundStaggerMs + Math.random() * 300,
        health: archetype.health,
        shield: shieldMax,
        shieldMax,
        lastShot: performance.now() - Math.random() * 600,
        fireDelay: THREE.MathUtils.randFloat(archetype.fireDelayRange[0], archetype.fireDelayRange[1]),
        burstShotsLeft: 0,
        nextBurstShotAt: 0,
        healthBar,
        shieldBar,
        boundingRadius: baseRadius,
        impactEffect,
        idleUntil: 0,
        focusLocked: false,
        justArrived: false,
        arrivalTimestamp: 0
      });
    }
    return true;
  }

  cancelPendingReset(): void {
    this.resetVersion += 1;
  }

  async reset(
    count: number,
    player: PlayerController,
    formationOrigin?: THREE.Vector3,
    interceptors: number = 0,
    includeAlpha: boolean = false,
    fighterType: EnemyType.Fighter | EnemyType.Patrol = EnemyType.Fighter,
    approachFromFront: boolean = false,
    stationApproach?: StationApproach,
    includeShuttle = false
  ): Promise<boolean> {
    const resetVersion = ++this.resetVersion;
    this.combatTrails?.reset();
    this.damageSmoke?.clear();
    this.combatTrailSlots.forEach(slot => { slot.owner = null; slot.alive = false; slot.continuous = false; slot.arrivalTail = 0; slot.hasPreviousPosition = false; });
    // remove existing enemies
    this.enemies.forEach(e => {
      e.electricDamage?.dispose();
      e.impactEffect?.dispose();
      this.scene.remove(e.root);
    });
    this.enemies.length = 0;
    // remove enemy bullets
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      this.scene.remove(this.bullets[i].mesh);
    }
    this.bullets.length = 0;
    this.active = false;
    return this.init(count, player, formationOrigin, interceptors, includeAlpha, fighterType, approachFromFront, stationApproach, includeShuttle, resetVersion);
  }

  private playArrivalSound(enemy: EnemyShip): void {
    if (!this.enemyArrivalSound || !this.listener) return;
    if (enemy.arrivalSoundPlayed) return;
    const now = performance.now();
    if (!enemy.arrivalSoundDelayUntil) {
      enemy.arrivalSoundDelayUntil = now + enemy.arrivalSoundDelayMs;
      return;
    }
    if (now < enemy.arrivalSoundDelayUntil) return;
    const audio = new THREE.PositionalAudio(this.listener);
    audio.setBuffer(this.enemyArrivalSound);
    audio.setRefDistance(140);
    audio.setMaxDistance(900);
    audio.setVolume(0.7);
    enemy.root.add(audio);
    audio.position.set(0, 0, 0);
    audio.play();
    enemy.arrivalSoundPlayed = true;
  }

  update(
    delta: number,
    player: PlayerController,
    camera: THREE.Camera,
    obstacles: Obstacle[],
    now: number,
    onPlayerHit: (damageMultiplier?: number) => void,
    onEnemyDestroyed: (type: EnemyType) => void,
    showBars: boolean,
    escorts: readonly THREE.Object3D[] = [],
    closeCombat = false,
    onAllyHit: (escort: THREE.Object3D, damage: number) => void = () => {},
    combatPaused = false,
    projectileBlocked?: (from: THREE.Vector3, to: THREE.Vector3) => boolean,
    holdArrived = false
  ): void {
    if (!this.active) return;
    const playerPos = player.root.position;

    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      const escort = enemy.approachProgress >= 1 && escorts.length && i % 3 === 0
        ? escorts[Math.floor(i / 3) % escorts.length]
        : undefined;
      const attackPos = escort && escort.position.distanceToSquared(playerPos) < 450 * 450 ? escort.position : playerPos;
      if (enemy.justArrived && enemy.arrivalTimestamp > 0 && now - enemy.arrivalTimestamp > this.justArrivedWindowMs) {
        enemy.justArrived = false;
      }
      const isIdle = enemy.idleUntil > now;
      if (!isIdle && !(holdArrived && enemy.approachProgress >= 1)) {
        const wasApproaching = enemy.approachProgress < 1;
        this.updateMovement(enemy, delta, attackPos, obstacles, attackPos !== playerPos, closeCombat, combatPaused);
        this.updateOrientation(enemy, attackPos, combatPaused && wasApproaching ? camera.position : undefined);
        if (enemy.model && enemy.visualState) updateEnemyVisuals(enemy.model, enemy.root, enemy.velocity, enemy.visualState, delta);
      }
      if (showBars) {
        this.updateHealthBar(enemy, camera, playerPos);
      } else {
        enemy.healthBar.group.visible = false;
        if (enemy.shieldBar) enemy.shieldBar.group.visible = false;
      }
      enemy.impactEffect?.update(delta, camera);
      if (!isIdle && !combatPaused) {
        this.tryShoot(enemy, attackPos, now);
      }
    }

    if (!combatPaused) {
      this.updateBullets(delta, projectileBlocked);
      this.handleEnemyHitsPlayer(player, onPlayerHit);
      this.handleEnemyHitsAllies(escorts, onAllyHit, delta);
      this.handlePlayerHitsEnemies(player, onEnemyDestroyed);
    }
    this.damageSmoke?.update(this.enemies, delta);
    const approaching = this.enemies.some(enemy => enemy.approachProgress < 1);
    const trailingArrival = this.combatTrailSlots.some(slot => slot.continuous || slot.arrivalTail > 0);
    if (closeCombat || approaching || trailingArrival) {
      if (!this.combatTrails) {
        this.combatTrails = createFighterTrails({ fighters: this.combatTrailSlots, group: this.scene, camera, maxDistance: 2500 });
        this.combatTrails.group.name = 'enemy-combat-trails';
      }
      this.combatTrailSlots.forEach((slot, index) => {
        const enemy = this.enemies[index] ?? null;
        if (slot.owner !== enemy) {
          this.combatTrails?.clear(slot); slot.hasPreviousPosition = false; slot.continuous = false; slot.arrivalTail = 0;
          slot.shortArrival = false; slot.lastArrivalVelocity.set(0, 0, 0);
        }
        slot.owner = enemy;
        const arriving = !!enemy && enemy.approachProgress < 1;
        if (slot.continuous && !arriving && enemy) slot.arrivalTail = .48;
        else slot.arrivalTail = Math.max(0, slot.arrivalTail - delta);
        slot.continuous = arriving;
        slot.shortArrival = arriving || slot.arrivalTail > 0;
        slot.arrivalTrailAlpha = arriving ? 1 : slot.arrivalTail / .48;
        slot.suppressBurst = !closeCombat || slot.arrivalTail > 0;
        slot.alive = !!enemy && (closeCombat || arriving || slot.arrivalTail > 0);
        if (enemy) {
          slot.root = enemy.root; slot.position = enemy.root.position;
          if (arriving && slot.hasPreviousPosition && delta > 0) {
            slot.trailVelocity.subVectors(enemy.root.position, slot.previousPosition).multiplyScalar(1 / delta);
            slot.lastArrivalVelocity.copy(slot.trailVelocity);
            slot.velocity = slot.trailVelocity;
          } else if (slot.arrivalTail > 0) slot.velocity = slot.lastArrivalVelocity;
          else slot.velocity = enemy.velocity;
          slot.previousPosition.copy(enemy.root.position); slot.hasPreviousPosition = true;
        }
      });
      this.combatTrails.update(delta);
    } else this.combatTrails?.reset();
  }

  private updateMovement(enemy: EnemyShip, delta: number, playerPos: THREE.Vector3, obstacles: Obstacle[], chasingEscort = false, closeCombat = false, combatPaused = false): void {
    const orbitRadius = chasingEscort ? 55 : closeCombat ? 78 : 110;
    enemy.orbitAngle += delta * 0.55;
    enemy.wanderPhase += delta * enemy.wanderSpeed;

    const wander = this.tmpWander.set(
      Math.sin(enemy.wanderPhase * 1.3) * 26,
      Math.cos(enemy.wanderPhase * 0.9) * 18,
      Math.cos(enemy.wanderPhase * 1.1) * 26
    );

    const baseTarget = this.tmpVecA
      .set(Math.cos(enemy.orbitAngle), Math.sin(enemy.orbitAngle * 1.4) * 0.35, Math.sin(enemy.orbitAngle))
      .normalize()
      .multiplyScalar(orbitRadius + enemy.radiusOffset)
      .add(playerPos)
      .add(enemy.formationOffset);

    // Approach phase from origin to baseTarget over approachDuration
    if (enemy.approachProgress < 1) {
      if (enemy.approachOffset && enemy.approachFocusOffset) {
        enemy.approachTarget.copy(playerPos).add(enemy.approachFocusOffset).add(enemy.approachOffset);
      } else {
        enemy.approachTarget.copy(baseTarget);
      }
      const prevProgress = enemy.approachProgress;
      const duration = enemy.approachDuration ?? this.approachDuration;
      enemy.approachProgress = Math.min(1, enemy.approachProgress + delta / duration);
      if (prevProgress < 1 && enemy.approachProgress >= 1) {
        enemy.justArrived = true;
        enemy.arrivalTimestamp = performance.now();
      }
      const eased = THREE.MathUtils.smootherstep(enemy.approachProgress, 0, 1);
      enemy.root.position.lerpVectors(enemy.approachStart, enemy.approachTarget, eased);
      enemy.velocity.set(0, 0, 0);
      const soundThreshold = Math.max(0, 1 - this.arrivalSoundLeadMs / (duration * 1000));
      if (enemy.approachProgress >= soundThreshold) {
        this.playArrivalSound(enemy);
      }
      return;
    }
    if (enemy.arrivalGraceUntil === 0) {
      enemy.arrivalGraceUntil = performance.now() + 3000; // grace period before first attack after arrival
      this.playArrivalSound(enemy);
    }

    const desiredPos = this.tmpVecB.copy(baseTarget).add(wander);

    const desiredVel = desiredPos.sub(enemy.root.position).normalize().multiplyScalar(enemy.archetype.speedTarget);

    const avoidance = new THREE.Vector3();
    const profile = {
      easy: { horizon: .55, strength: .22, failure: 1.25 },
      normal: { horizon: .78, strength: .4, failure: .65 },
      hard: { horizon: 1.4, strength: .85, failure: .3 }
    }[this.avoidanceDifficulty];
    const heading = enemy.velocity.lengthSq() > 25 ? enemy.velocity.clone().normalize() : desiredVel.clone().normalize();
    const lookahead = Math.max(enemy.velocity.length(), enemy.archetype.speedTarget * .7) * profile.horizon;
    let asteroidPush = 0;
    this.enemies.forEach(other => {
      if (other === enemy) return;
      const offset = this.tmpVecC.copy(enemy.root.position).sub(other.root.position);
      const dist = offset.length();
      if (dist < this.avoidanceRadius && dist > 0.0001) {
        avoidance.add(offset.normalize().multiplyScalar((this.avoidanceRadius - dist) * 2));
      }
    });

    obstacles.forEach(obstacle => {
      const offset = this.tmpVecD.copy(enemy.root.position).sub(obstacle.position);
      const dist = offset.length();
      const safeDist = obstacle.radius + this.obstacleBuffer;
      if (dist < safeDist && dist > 0.001) {
        const strength = (safeDist - dist) * 2.2; // softer push so sometimes they fail to dodge
        avoidance.add(offset.normalize().multiplyScalar(strength));
        asteroidPush += 1;
      }
      if (!obstacle.hazard || dist > lookahead + obstacle.radius + 45) return;
      const relative = obstacle.position.clone().sub(enemy.root.position);
      const ahead = relative.dot(heading);
      if (ahead <= 0 || ahead >= lookahead) return;
      const away = heading.clone().multiplyScalar(ahead).sub(relative);
      const lateral = away.length();
      const clearance = obstacle.radius + (enemy.boundingRadius || 6) + 12;
      if (lateral >= clearance) return;
      if (lateral < .001) {
        away.crossVectors(heading, this.worldUp);
        if (away.lengthSq() < .001) away.set(1, 0, 0);
      }
      const urgency = (1 - ahead / lookahead * .45) * (1 - lateral / clearance * .35);
      avoidance.addScaledVector(away.normalize(), enemy.archetype.speedTarget * profile.strength * urgency);
    });

    if (asteroidPush > 0 && Math.random() < enemy.archetype.collisionFailChance * profile.failure) {
      avoidance.multiplyScalar(0.35); // occasional intentional failure to dodge
    }

    // Intermittent, brief steering faults affect only hulls below 40% health.
    // The existing controller provides independent irregular timing per ship.
    const healthRatio = enemy.health / enemy.archetype.health;
    if (!combatPaused && healthRatio > 0 && healthRatio < .4) enemy.maneuverDamage ??= createEngineMalfunction(2);
    const fault = !combatPaused ? enemy.maneuverDamage?.update(delta, healthRatio) : undefined;
    const intensity = fault?.intensity ?? 0;
    if (enemy.torpedoDodge && enemy.torpedoDodge.remaining > 0) {
      enemy.torpedoDodge.remaining -= delta;
      avoidance.addScaledVector(enemy.torpedoDodge.direction, enemy.archetype.speedTarget * 1.4);
    }
    const steer = desiredVel.add(avoidance).sub(enemy.velocity);
    steer.clampLength(0, enemy.archetype.maxAccel * delta * (1 - intensity * .15));
    enemy.velocity.add(steer);
    if (intensity > 0) {
      const direction = fault!.engineIndex === 0 ? -1 : 1;
      this.tmpVecD.set(direction, 0, 0).applyQuaternion(enemy.root.quaternion);
      enemy.velocity.addScaledVector(this.tmpVecD, enemy.archetype.maxAccel * delta * intensity * .05);
    }
    enemy.velocity.clampLength(0, enemy.archetype.maxSpeed);

    enemy.root.position.addScaledVector(enemy.velocity, delta);
  }

  private updateOrientation(enemy: EnemyShip, playerPos: THREE.Vector3, arrivalCamera?: THREE.Vector3): void {
    if (arrivalCamera) {
      const towardCamera = arrivalCamera.clone().sub(enemy.root.position);
      if (towardCamera.lengthSq() > 1e-8) enemy.root.quaternion.copy(uprightShuttleOrientation(towardCamera.normalize()));
      return;
    }
    const forward = enemy.velocity.lengthSq() > 1e-4 ? enemy.velocity.clone().normalize() : playerPos.clone().sub(enemy.root.position).normalize();
    const lookDir = forward.clone().multiplyScalar(0.7).add(playerPos.clone().sub(enemy.root.position).normalize().multiplyScalar(0.3)).normalize();
    if (lookDir.lengthSq() < 1e-8) return;
    const targetQuat = enemy.type === EnemyType.Shuttle
      ? uprightShuttleOrientation(lookDir)
      : new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), lookDir);
    enemy.root.quaternion.slerp(targetQuat, 0.12);
  }

  triggerNewTypeFocus(
    now: number,
    focusMs: number,
    pendingTypes: EnemyType[],
    waitBeforeFocusMs = 0
  ): { type: EnemyType; lookTarget: THREE.Vector3; cameraPos: THREE.Vector3; cameraUp: THREE.Vector3 } | null {
    for (const enemy of this.enemies) {
      if (!pendingTypes.includes(enemy.type)) continue;
      if (enemy.focusLocked || enemy.approachProgress < 1 || !enemy.justArrived) return null;

      const focusUntil = now + focusMs + Math.max(0, waitBeforeFocusMs);
      const focusGroup = this.enemies;
      focusGroup.forEach(member => {
        member.focusLocked = true;
        member.idleUntil = Math.max(member.idleUntil, focusUntil);
        member.justArrived = false;
        member.velocity.set(0, 0, 0);
      });

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(enemy.root.quaternion).normalize();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(enemy.root.quaternion).normalize();
      const lookTarget = enemy.root.position.clone();
      if (enemy.type === EnemyType.Shuttle && enemy.root.children[0]) {
        // The approach moves the root before rendering; refresh its world matrix
        // so the close-up cannot frame the preceding frame's position.
        enemy.root.updateWorldMatrix(true, true);
        const modelBounds = new THREE.Box3().setFromObject(enemy.root.children[0]);
        if (!modelBounds.isEmpty()) modelBounds.getCenter(lookTarget);
      }
      const frontDistance = enemy.boundingRadius * (enemy.type === EnemyType.Shuttle ? 3.8 : 2.3);
      const upOffset = enemy.boundingRadius * 0.22;
      const cameraPos = lookTarget.clone().add(forward.multiplyScalar(frontDistance)).add(new THREE.Vector3(0, upOffset, 0));
      return { type: enemy.type, lookTarget, cameraPos, cameraUp: up };
    }
    return null;
  }

  private tryShoot(enemy: EnemyShip, playerPos: THREE.Vector3, now: number): void {
    if (!this.fireEnabled) return;
    if (enemy.approachProgress < 1) return; // don't fire until in position
    if (enemy.type === EnemyType.AlphaWing && enemy.justArrived) return;
    if (now < this.waveFireHoldUntil) return; // pause fire for first seconds of each wave
    if (enemy.arrivalGraceUntil && now < enemy.arrivalGraceUntil) return; // grace window right after arrival

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(enemy.root.quaternion).normalize();
    const toPlayer = playerPos.clone().sub(enemy.root.position);
    if (toPlayer.lengthSq() < 1e-12) return;
    toPlayer.normalize();
    const forwardComponent = forward.dot(toPlayer);
    // Include the 90-degree boundary despite floating-point rounding; never aim behind it.
    if (forwardComponent < -1e-10) return;
    if (forwardComponent < 0) toPlayer.addScaledVector(forward, -forwardComponent).normalize();
    if (enemy.burstShotsLeft > 0) {
      if (now < enemy.nextBurstShotAt) return;
      this.spawnLaser(enemy, forward, applyAimSpread(toPlayer, forward, this.aimSpread), playerPos);
      enemy.burstShotsLeft -= 1;
      enemy.nextBurstShotAt = now + THREE.MathUtils.randFloat(this.burstIntervalRange[0], this.burstIntervalRange[1]);
      if (enemy.burstShotsLeft <= 0) {
        enemy.lastShot = now;
        enemy.fireDelay = THREE.MathUtils.randFloat(enemy.archetype.fireDelayRange[0], enemy.archetype.fireDelayRange[1]);
      }
      return;
    }

    const timeSinceLast = now - enemy.lastShot;
    if (timeSinceLast < enemy.fireDelay) return;

    enemy.burstShotsLeft = THREE.MathUtils.randInt(2, 3);
    enemy.nextBurstShotAt = now;
    this.spawnLaser(enemy, forward, applyAimSpread(toPlayer, forward, this.aimSpread), playerPos);
    enemy.burstShotsLeft -= 1;
    enemy.nextBurstShotAt = now + THREE.MathUtils.randFloat(this.burstIntervalRange[0], this.burstIntervalRange[1]);
  }

  setFireEnabled(enabled: boolean): void {
    this.fireEnabled = enabled;
  }

  setAimSpread(spread: number): void {
    this.aimSpread = Number.isFinite(spread) ? THREE.MathUtils.clamp(spread, 0, .3) : 0;
  }

  setDifficulty(level: string): void {
    this.avoidanceDifficulty = level === 'easy' || level === 'hard' ? level : 'normal';
  }

  shiftTimers(milliseconds: number): void {
    if (!(milliseconds > 0)) return;
    if (this.waveFireHoldUntil > 0) this.waveFireHoldUntil += milliseconds;
    for (const enemy of this.enemies) {
      enemy.lastShot += milliseconds;
      for (const key of ['idleUntil', 'arrivalGraceUntil', 'arrivalTimestamp', 'arrivalSoundDelayUntil', 'nextBurstShotAt'] as const) {
        const value = enemy[key];
        if (typeof value === 'number' && value > 0) enemy[key] = value + milliseconds;
      }
    }
  }

  setFreeFlight(enabled: boolean): void {
    this.enemies.forEach(enemy => { enemy.root.visible = !enabled; });
    if (!enabled) return;
    this.setActive(false);
    for (const bullet of this.bullets) this.scene.remove(bullet.mesh);
    this.bullets.length = 0;
  }

  setActive(active: boolean): void {
    this.active = active;
    if (!active) this.combatTrails?.reset();
    if (!active) this.damageSmoke?.clear();
  }

  requestTorpedoEvasion(root: THREE.Object3D, launchPosition: THREE.Vector3): void {
    const enemy = this.enemies.find(item => item.root === root);
    if (!enemy) return;
    const incoming = new THREE.Vector3().subVectors(root.position, launchPosition).normalize();
    const lateral = new THREE.Vector3().crossVectors(incoming, new THREE.Vector3(0, 1, 0));
    if (lateral.lengthSq() < 1e-6) lateral.set(1, 0, 0);
    lateral.normalize().multiplyScalar(Math.random() < .5 ? -1 : 1);
    enemy.torpedoDodge = { direction: lateral, remaining: 1.6 };
  }

  getAllyTargets(): readonly EnemyShip[] {
    return this.active ? this.enemies : [];
  }

  getProjectileMeshes(): THREE.Object3D[] {
    return this.bullets.map(bullet => bullet.mesh);
  }

  hitByAlly(root: THREE.Object3D, onEnemyDestroyed: (type: EnemyType) => void, hitPoint?: THREE.Vector3): void {
    if (!this.active) return;
    const index = this.enemies.findIndex(enemy => enemy.root === root);
    if (index >= 0) this.damageEnemy(index, onEnemyDestroyed, hitPoint);
  }

  // Return true only when this impact actually destroyed an active enemy.
  hitByTorpedo(root: THREE.Object3D, onEnemyDestroyed: (type: EnemyType) => void, hitPoint?: THREE.Vector3): boolean {
    if (!this.active) return false;
    const index = this.enemies.findIndex(enemy => enemy.root === root);
    if (index < 0) return false;
    const enemy = this.enemies[index];
    if (enemy.type === EnemyType.Shuttle) {
      enemy.shield = 0;
      enemy.health = Math.max(0, enemy.health - enemy.archetype.health / 2);
      this.updateShieldFill(enemy); this.updateHealthFill(enemy);
      if (enemy.health > 0) {
        enemy.electricDamage ??= createElectricDamage({ root: enemy.root, size: enemy.boundingRadius * .85 });
        enemy.electricDamage.setSeverity((1 - enemy.health / enemy.archetype.health) / .75);
        enemy.electricDamage.setDamaged(true);
        enemy.impactEffect?.trigger(hitPoint, false);
        return false;
      }
    }
    this.destroyEnemy(enemy);
    this.enemies.splice(index, 1);
    onEnemyDestroyed(enemy.type);
    return true;
  }

  hitByTorpedoBlast(point: THREE.Vector3, onEnemyDestroyed: (type: EnemyType) => void,
    options: { directTarget?: THREE.Object3D, isBlocked?: (from: THREE.Vector3, to: THREE.Vector3, radius: number) => boolean } = {}): { affected: number, directDestroyed: boolean } {
    if (!this.active) return { affected: 0, directDestroyed: false };
    const radius = 75;
    // Take a snapshot before removal: each active enemy may be hit only once.
    const targets = this.enemies.filter(enemy => enemy.root === options.directTarget ||
      (enemy.root.visible && enemy.root.position.distanceToSquared(point) <= radius * radius &&
        !options.isBlocked?.(point, enemy.root.position, 0)));
    let affected = 0, directDestroyed = false;
    for (const enemy of targets) {
      if (!this.enemies.includes(enemy)) continue;
      const direct = enemy.root === options.directTarget;
      const destroyed = this.hitByTorpedo(enemy.root, onEnemyDestroyed, direct ? point : enemy.root.position);
      if (direct) directDestroyed = destroyed;
      affected++;
    }
    return { affected, directDestroyed };
  }

  debugExplodeOne(): EnemyType | null {
    if (!this.enemies.length) return null;
    const enemy = this.enemies[0];
    this.destroyEnemy(enemy);
    this.enemies.splice(0, 1);
    return enemy.type;
  }

  private spawnLaser(enemy: EnemyShip, forward: THREE.Vector3, shotDirection: THREE.Vector3, playerPos: THREE.Vector3): void {
    enemy.archetype.muzzleOffsets.forEach(offset => {
      const laser = createFighterLaser('imperial');

      const worldOffset = offset.clone().applyQuaternion(enemy.root.quaternion);
      laser.position.copy(enemy.root.position).add(worldOffset);
      laser.position.add(forward.clone().multiplyScalar(1.4));

      const aimDir = shotDirection.clone();
      laser.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), aimDir); // align beam to travel direction
      const velocity = aimDir.multiplyScalar(enemy.archetype.bulletSpeed);

      this.bullets.push({
        mesh: laser,
        velocity,
        life: enemy.archetype.bulletLife,
        damage: enemy.archetype.damageMultiplier
      });
      this.scene.add(laser);

      if (this.enemyFireSound && this.listener) {
        const snd = new THREE.Audio(this.listener);
        snd.setBuffer(this.enemyFireSound);
        const distance = enemy.root.position.distanceTo(playerPos);
        const volume = THREE.MathUtils.clamp((0.7 - distance / 500) * 3, 0.24, 1); // 3x louder overall
        snd.setVolume(volume);
        snd.setPlaybackRate(0.9 + Math.random() * 0.2);
        snd.play();
      }
    });
  }

  private updateBullets(delta: number, blocked?: (from: THREE.Vector3, to: THREE.Vector3) => boolean): void {
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const bullet = this.bullets[i];
      this.tmpVecA.copy(bullet.mesh.position);
      bullet.mesh.position.addScaledVector(bullet.velocity, delta);
      bullet.life -= delta;
      if (bullet.life <= 0 || blocked?.(this.tmpVecA, bullet.mesh.position)) {
        this.scene.remove(bullet.mesh);
        this.bullets.splice(i, 1);
      }
    }
  }

  private handleEnemyHitsPlayer(player: PlayerController, onPlayerHit: (damageMultiplier?: number) => void): void {
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const bullet = this.bullets[i];
      const hitRadius = player.collisionRadius + 2.0;
      if (bullet.mesh.position.distanceTo(player.root.position) <= hitRadius) {
        if (player.isRolling() && Math.random() < 0.7) {
          continue;
        }
        this.scene.remove(bullet.mesh);
        this.bullets.splice(i, 1);
        onPlayerHit(bullet.damage ?? 1);
      }
    }
  }

  private handleEnemyHitsAllies(escorts: readonly THREE.Object3D[], onAllyHit: (escort: THREE.Object3D, damage: number) => void, delta = 0): void {
    if (!escorts.length) return;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const bullet = this.bullets[i];
      this.allyBulletSegment.set(this.tmpVecA.copy(bullet.mesh.position).addScaledVector(bullet.velocity, -Math.max(0, delta)), bullet.mesh.position);
      const stationary = this.allyBulletSegment.distanceSq() < 1e-10;
      const escort = escorts.find(item => (stationary ? bullet.mesh.position : this.allyBulletSegment.closestPointToPoint(item.position, true, this.tmpVecB)).distanceToSquared(item.position) < 8 * 8);
      if (escort) {
        this.scene.remove(bullet.mesh);
        this.bullets.splice(i, 1);
        onAllyHit(escort, bullet.damage ?? 1);
      }
    }
  }

  private handlePlayerHitsEnemies(player: PlayerController, onEnemyDestroyed: (type: EnemyType) => void): void {
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      for (let j = player.bullets.length - 1; j >= 0; j -= 1) {
        const bullet = player.bullets[j];
        const distSq = bullet.mesh.position.distanceToSquared(enemy.root.position);
        const hitRadius = enemy.boundingRadius * (1 + this.hitboxMultiplier);
        const hitRadiusSq = hitRadius * hitRadius;
        if (distSq <= hitRadiusSq) {
          this.scene.remove(bullet.mesh);
          player.bullets.splice(j, 1);
          this.damageEnemy(i, onEnemyDestroyed, bullet.mesh.position);
          break;
        }
      }
    }
  }

  private damageEnemy(index: number, onEnemyDestroyed: (type: EnemyType) => void, hitPoint?: THREE.Vector3): void {
    const enemy = this.enemies[index];
    const shielded = enemy.shield > 0;
    if (shielded) {
      enemy.shield = Math.max(0, enemy.shield - 1);
      this.updateShieldFill(enemy);
    } else {
      enemy.health -= 1;
      this.updateHealthFill(enemy);
      if (enemy.health > 0 && enemy.health < enemy.archetype.health) {
        enemy.electricDamage ??= createElectricDamage({ root: enemy.root, size: enemy.boundingRadius * .85 });
        enemy.electricDamage.setSeverity((1 - enemy.health / enemy.archetype.health) / .75);
        enemy.electricDamage.setDamaged(true);
      }
      if (enemy.type !== EnemyType.Shuttle && enemy.health > 0 && enemy.health < enemy.archetype.health * .5) {
        this.damageSmoke ??= createEnemyDamageSmoke({ scene: this.scene });
      }
    }
    if (enemy.health > 0) enemy.impactEffect?.trigger(hitPoint, shielded);
    if (enemy.health <= 0) {
      this.destroyEnemy(enemy);
      this.enemies.splice(index, 1);
      onEnemyDestroyed(enemy.type);
    } else if (this.enemyHitSound && this.listener) {
      const snd = new THREE.Audio(this.listener);
      snd.setBuffer(this.enemyHitSound);
      snd.setVolume(0.75);
      snd.setPlaybackRate(1.0 + Math.random() * 0.1);
      snd.play();
    }
  }

  private destroyEnemy(enemy: EnemyShip): void {
    enemy.electricDamage?.dispose();
    enemy.impactEffect?.dispose();
    this.damageSmoke?.remove(enemy);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(enemy.root.quaternion);
    this.explosions.trigger(enemy.root.position, enemy.boundingRadius * 1.6, forward, { brightCloud: true });
    this.onDestructionDebris(enemy.root.position, enemy.boundingRadius, enemy.velocity, enemy.type);
    this.scene.remove(enemy.root);
  }

  private updateHealthBar(enemy: EnemyShip, camera: THREE.Camera, target: THREE.Vector3): void {
    const baseY = enemy.boundingRadius * 0.8 + 2.2;
    enemy.healthBar.group.visible = true;
    enemy.healthBar.group.position.setY(baseY);
    if (!camera.up.equals(this.worldUp)) {
      this.tmpQuatA.copy(camera.quaternion);
      this.tmpQuatB.copy(enemy.root.quaternion).invert();
      enemy.healthBar.group.quaternion.copy(this.tmpQuatB.multiply(this.tmpQuatA));
      enemy.healthBar.group.rotateY(Math.PI);
    } else {
      enemy.healthBar.group.lookAt(target);
    }
    this.updateHealthFill(enemy);
    if (enemy.shieldBar) {
      enemy.shieldBar.group.visible = true;
      enemy.shieldBar.group.position.setY(baseY + 1.4);
      if (!camera.up.equals(this.worldUp)) {
        this.tmpQuatA.copy(camera.quaternion);
        this.tmpQuatB.copy(enemy.root.quaternion).invert();
        enemy.shieldBar.group.quaternion.copy(this.tmpQuatB.multiply(this.tmpQuatA));
        enemy.shieldBar.group.rotateY(Math.PI);
      } else {
        enemy.shieldBar.group.lookAt(target);
      }
      this.updateShieldFill(enemy);
    }
  }

  private updateHealthFill(enemy: EnemyShip): void {
    const pct = THREE.MathUtils.clamp(enemy.health / enemy.archetype.health, 0, 1);
    enemy.healthBar.fill.scale.x = pct;
    enemy.healthBar.fill.position.x = -((1 - pct) * this.healthBarWidth) / 2;
  }

  private updateShieldFill(enemy: EnemyShip): void {
    if (!enemy.shieldBar) return;
    const pct = enemy.shieldMax > 0 ? THREE.MathUtils.clamp(enemy.shield / enemy.shieldMax, 0, 1) : 0;
    enemy.shieldBar.fill.scale.x = pct;
    enemy.shieldBar.fill.position.x = -((1 - pct) * this.healthBarWidth) / 2;
    // Keep an empty shield track visible so it cannot be confused with hull health.
  }

  private createHealthBar(radius: number): { group: THREE.Object3D; fill: THREE.Mesh } {
    const barGroup = new THREE.Group();
    barGroup.name = 'enemy-health-bar';
    const bgGeom = new THREE.PlaneGeometry(this.healthBarWidth + 1.2, 1.0); // thicker backdrop
    const fillGeom = new THREE.PlaneGeometry(this.healthBarWidth, 0.68); // double thickness, longer fill

    const bgMat = new THREE.MeshBasicMaterial({ color: 0x0a1b2c, transparent: true, opacity: 0.75, depthWrite: false });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.95, depthWrite: false });

    const bg = new THREE.Mesh(bgGeom, bgMat);
    const fill = new THREE.Mesh(fillGeom, fillMat);
    fill.position.z = 0.01;

    barGroup.add(bg);
    barGroup.add(fill);
    const mark = createStatusMark('K', 'enemy'); mark.position.x = -this.healthBarWidth / 2 - 1.1; barGroup.add(mark);
    barGroup.position.set(0, radius * 0.8 + 4.4, 0);
    barGroup.renderOrder = 10;

    return { group: barGroup, fill };
  }

  private createShieldBar(radius: number): { group: THREE.Object3D; fill: THREE.Mesh } {
    const barGroup = new THREE.Group();
    barGroup.name = 'enemy-shield-bar';
    const bgGeom = new THREE.PlaneGeometry(this.healthBarWidth + 1.2, 0.9);
    const fillGeom = new THREE.PlaneGeometry(this.healthBarWidth, 0.58);

    const bgMat = new THREE.MeshBasicMaterial({ color: 0x0b1d3a, transparent: true, opacity: 0.7, depthWrite: false });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0xffc15c, transparent: true, opacity: 0.95, depthWrite: false });

    const bg = new THREE.Mesh(bgGeom, bgMat);
    const fill = new THREE.Mesh(fillGeom, fillMat);
    fill.position.z = 0.01;

    barGroup.add(bg);
    barGroup.add(fill);
    const mark = createStatusMark('T', 'shield'); mark.position.x = -this.healthBarWidth / 2 - 1.1; barGroup.add(mark);
    barGroup.position.set(0, radius * 0.8 + 5.8, 0);
    barGroup.renderOrder = 11;

    return { group: barGroup, fill };
  }

  async preloadLevelTwo(): Promise<void> {
    await this.ensurePrefabs([EnemyType.Patrol, EnemyType.Interceptor, EnemyType.AlphaWing, EnemyType.Shuttle]);
  }

  private async ensurePrefabs(types: EnemyType[]): Promise<void> {
    await Promise.all(
      [...new Set(types)].map(async type => {
        if (!this.prefabs[type]) {
          this.prefabs[type] = await this.loadPrefabForType(type);
        }
      })
    );
  }

  private buildSpawnList(fighters: number, interceptors: number, includeAlpha: boolean, fighterType: EnemyType.Fighter | EnemyType.Patrol, includeShuttle = false): EnemyType[] {
    const list: EnemyType[] = [];
    if (includeShuttle) list.push(EnemyType.Shuttle, EnemyType.AlphaWing, EnemyType.AlphaWing);
    if (includeAlpha) {
      list.push(EnemyType.AlphaWing);
      const alphaInterceptCount = Math.min(2, interceptors);
      for (let i = 0; i < alphaInterceptCount; i += 1) {
        list.push(EnemyType.Interceptor);
      }
      interceptors = Math.max(0, interceptors - alphaInterceptCount);
      fighters = Math.max(0, fighters - 1);
    }
    for (let i = 0; i < fighters; i += 1) list.push(fighterType);
    for (let i = 0; i < interceptors; i += 1) list.push(EnemyType.Interceptor);
    return list;
  }

  private async loadPrefabForType(type: EnemyType): Promise<LoadedModel> {
    const archetype = this.archetypes[type];
    const model = await this.loadModel(`${this.assetsPath}/${archetype.modelPath}`);
    const size = new THREE.Vector3();
    new THREE.Box3().setFromObject(model.scene).getSize(size);

    const maxDim = Math.max(size.x, size.y, size.z);
    const scale = maxDim > 0 ? archetype.sizeTarget / maxDim : 1;
    model.scene.scale.setScalar(scale);
    this.brightenModel(model.scene, type);
    batchStaticEnemyMeshes(model.scene, model.animations);

    const scaledSize = size.multiplyScalar(scale);
    return { scene: model.scene, animations: model.animations, size: scaledSize };
  }

  private brightenModel(root: THREE.Object3D, type: EnemyType): void {
    root.traverse(obj => {
      if ('material' in obj && obj.material) {
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        materials.forEach(mat => {
          if (type === EnemyType.AlphaWing) {
            const matName = 'name' in mat && mat.name ? mat.name.toLowerCase() : '';
            const isGlass =
              matName.includes('glass') ||
              matName.includes('window') ||
              matName.includes('cockpit') ||
              matName.includes('canopy');
            if (isGlass) {
              if ('color' in mat && mat.color) {
                mat.color.setHex(0x0b0d12);
              }
              if ('emissive' in mat) {
                mat.emissive?.setHex(0x000000);
                mat.emissiveIntensity = 0;
              }
              if ('transparent' in mat) {
                (mat as THREE.MeshStandardMaterial).transparent = true;
                (mat as THREE.MeshStandardMaterial).opacity = 0.55;
              }
            } else if ('color' in mat && mat.color) {
              if ((mat as THREE.MeshStandardMaterial).map) {
                mat.color.multiplyScalar(1.0);
              } else {
                mat.color.setRGB(0.46, 0.46, 0.46);
              }
            }
            if ('emissive' in mat && !isGlass) {
              mat.emissive?.setHex(0x333333);
              mat.emissiveIntensity = 0.28;
            }
          } else if (type === EnemyType.Interceptor) {
            const matName = 'name' in mat && mat.name ? mat.name.toLowerCase() : '';
            const isGlass =
              matName.includes('glass') ||
              matName.includes('window') ||
              matName.includes('cockpit') ||
              matName.includes('canopy');
            const hasMap = (mat as THREE.MeshStandardMaterial).map;
            if (isGlass) {
              if ('color' in mat && mat.color) {
                mat.color.setHex(0x0a0c12);
              }
              if ('emissive' in mat) {
                mat.emissive?.setHex(0x000000);
                mat.emissiveIntensity = 0;
              }
              if ('transparent' in mat) {
                (mat as THREE.MeshStandardMaterial).transparent = true;
                (mat as THREE.MeshStandardMaterial).opacity = 0.45;
              }
            } else if ('color' in mat && mat.color) {
              if (hasMap) {
                mat.color.setRGB(1, 1, 1);
              } else {
                mat.color.setRGB(0.45, 0.45, 0.45); // lighter dark grey
              }
            }
            if ('emissive' in mat) {
              if (!isGlass && hasMap) {
                mat.emissive?.setHex(0x000000);
                mat.emissiveIntensity = 0;
              } else if (!isGlass) {
                mat.emissive?.setHex(0x222222);
                mat.emissiveIntensity = 0.22;
              }
            }
            if (hasMap) {
              const stdMat = mat as THREE.MeshStandardMaterial;
              stdMat.metalness = 0.2;
              stdMat.roughness = 0.75;
            }
          } else {
            const hasMap = (mat as THREE.MeshStandardMaterial).map;
            if ('color' in mat && mat.color) {
              if (hasMap) {
                mat.color.setRGB(1.1, 1.1, 1.1);
              } else {
                mat.color.multiplyScalar(0.7); // darken enemy hulls ~30%
              }
            }
            if ('emissive' in mat) {
              if (hasMap) {
                mat.emissive?.setHex(0x1a1a1a);
                mat.emissiveIntensity = 0.18;
              } else {
                mat.emissive?.copy((mat.color ?? new THREE.Color(0xffffff)).clone().multiplyScalar(0.6));
                mat.emissiveIntensity = 0.6;
              }
            }
            if (hasMap) {
              const stdMat = mat as THREE.MeshStandardMaterial;
              stdMat.metalness = 0.2;
              stdMat.roughness = 0.75;
            }
          }
          if ('needsUpdate' in mat) {
            (mat as THREE.Material).needsUpdate = true;
          }
        });
      }
    });
  }

  private loadModel(path: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }> {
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
          resolve({ scene: gltf.scene, animations: gltf.animations ?? [] });
        },
        undefined,
        error => reject(error)
      );
    });
  }

  getCount(): number {
    return this.enemies.length;
  }

  getEnemyRoots(): THREE.Object3D[] {
    return this.enemies.map(e => e.root);
  }

  getCollisionRadius(root: THREE.Object3D): number {
    return Math.max(3, (this.enemies.find(enemy => enemy.root === root)?.boundingRadius ?? 8) * .55);
  }

  getWaveApproachDuration(): number {
    return this.enemies.reduce((duration, enemy) => Math.max(duration, enemy.approachDuration), 0);
  }

  hasWaveArrived(): boolean {
    return this.enemies.length > 0 && this.enemies.every(enemy => enemy.approachProgress >= 1);
  }

  getEnemyTypes(): EnemyType[] {
    return this.enemies.map(e => e.type);
  }

  destroyEnemyByRoot(root: THREE.Object3D): EnemyType | null {
    const idx = this.enemies.findIndex(e => e.root === root);
    if (idx === -1) return null;
    const enemy = this.enemies[idx];
    this.destroyEnemy(enemy);
    this.enemies.splice(idx, 1);
    return enemy.type;
  }

  isEnemyArrivingByRoot(root: THREE.Object3D): boolean {
    const enemy = this.enemies.find(e => e.root === root);
    return enemy ? enemy.approachProgress < 1 : false;
  }
}

