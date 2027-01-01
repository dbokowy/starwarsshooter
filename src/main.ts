import { createLevelMusic } from './level-music.js';
import { applyAudioLevels } from './audio-levels.js';
import { createSfxPreview } from './sfx-preview.js';
import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { AudioLoader, AudioListener } from 'three';
import { CAMERA_RIG, PLAY_AREA, LEVEL_TWO_PLAY_AREA, PLAYER_CONFIG, ASSETS_PATH } from './config.js';
import { createInputController } from './controls.js';
import { createCrosshairProjector } from './crosshair.js';
import { createCruiserAttack } from './cruiser-attack.js';
import { createCapitalDefense } from './capital-defense.js';
import { createSpaceDust, createStarfield, createSun, loadEnvironment, loadStarDestroyer, setupLights } from './environment.js';
import { setEnvironmentLightingLevel } from './environment-lighting.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { nextEncounter, levelTwoWave, debugWave, FIRST_WAVE_DELAY_MS, ALLY_REINFORCEMENT_LEAD_MS, allyCountForEncounter, reinforcementDelay, presentationTypes, presentationBlend, enemyPresentationCaption, createLives, resultRetryLevel, cruiserWaveUnlocked, deathStarWaveUnlocked, levelTwoImperialFireUnlocked } from './level-flow.js';
import { carryFlightCamera, FLIGHT_CAMERA_NEAR, flightCameraBlend, mobileFlightFov, moveFlightTowardBackdrop, resetFlightView } from './level-view.js';
import { createLevelIntro, firstLevelStartQuaternion } from './level-intro.js';
import { getLevelTwoLoadingTip, LEVEL_TWO_MIN_LOADING_MS, prepareLevelAssets } from './level-loading.js';
import { isEnemyPresentation, renderWithoutFrozenCombat } from './presentation-visibility.js';
import { createPowerups, TURBO_DURATION } from './powerups.js';
import { createAudioUnlock } from './audio-unlock.js';
import { createCapitalCollisions } from './capital-collision.js';
import { createTorpedoSystem } from './torpedoes.js';
import { createTorpedoLaunchSound } from './torpedo-launch-sound.js';
import { updateTorpedoAmmoHud } from './torpedo-hud.js';
import { createTorpedoPreloader } from './torpedo-preload.js';
import { loadP07 } from './p07-asset.mjs';
import { segmentHitsSphere } from './swept-sphere.js';
import { waveArrivalView, waveArrivalPhase, wavePresentationView, WAVE_ARRIVAL_FOV, flightCameraSettled } from './wave-arrival-camera.js';
import { createDeathStarLight, moveDeathStarLight, createLevelTwoFillLight, LEVEL_TWO_SUN_POSITION, LEVEL_TWO_LIGHT_POSITION, LEVEL_TWO_LIGHT_COLOR, LEVEL_TWO_LIGHT_INTENSITY, prepareLevelTwoSun, updateLevelTwoSunPosition, updateSunHalo } from './death-star.js';
import { bindOriginalMaterials, createBattleTracers, setDeathStarCloseup, placeDeathStarBackdrop, DEATH_STAR_REFERENCE_POSITION } from './death-star-original.js';
import { createDeathStarCharge } from './death-star-charge.js';
import { createBackgroundBattle, createImperialCapitalShips, createRebelCapitalShip, createCapitalFire, createCapitalHullExplosion, LEVEL_TWO_CAPITAL_LAYOUT } from './background-battle.js';
import { capitalFleetSpeed, createCapitalFleetMotion } from './capital-fleet-motion.js';
import { createAmbientSquadrons } from './ambient-squadrons.js';
import { createDebrisController, createDebrisProjectileHit, appendRenderedDebrisObstacles } from './debris-field.js';
import { createExplosionDebris, createBackgroundFighterExplosion } from './explosion-debris.js';
import { createDestroyedCapitalController } from './destroyed-capital.js';
import { createWreckEnemyCollisions } from './wreck-encounter.js';
import { createNebulaBackdrop } from './nebula-backdrop.js';
import { createAlliedSquadron } from './allied-squadron.js';
import { getAllyEdgeIndicator, isAllyBehindPlayer } from './ally-indicators.js';
import { createRadar } from './radar.js';
import { createGameMenu } from './game-menu.js';
import { defaultCampaign, validateCampaign, plannedWave, nextPlannedEncounter, encounterTypes } from './campaign-plan.js';
import { createCampaignEditor } from './campaign-editor.js';
import { createJsonStore } from './json-store.js';
import { createRunStats } from './game-score.js';
import { createScorePanel } from './score-panel.js';
import { createDebugActions } from './debug-actions.js';
import { loadSettings, saveSettings, normalizeSettings, difficultySpread, cruiserAimMultiplier } from './game-settings.js';
import { createSettingsPanel } from './settings-panel.js';
import { graphicsProfile } from './graphics-quality.js';
import { createPausableScheduler } from './pausable-scheduler.js';
import { scheduleWaveRetry } from './respawn-flow.js';
import { setElectricEffectsEnabled } from './electric-damage.js';
import { Hud } from './hud.js';
import { PlayerController } from './player.js';
import { CameraRigController } from './camera.js';
import { ExplosionManager } from './explosions.js';
import { EnemySquadron, EnemyType, Obstacle } from './enemy.js';

const IS_MOBILE = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0;
const cpuThreads = navigator.hardwareConcurrency ?? 0;
const IS_HIGH_END_MOBILE = IS_MOBILE && deviceMemory >= 6 && cpuThreads >= 8;
const loadingManager = new THREE.LoadingManager();
const renderer = createRenderer(IS_MOBILE);
const scene = createScene();
const battleTracers = createBattleTracers();
scene.add(battleTracers.group);
const deathStarLight = createDeathStarLight();
scene.add(deathStarLight, deathStarLight.target);
const levelTwoFillLight = createLevelTwoFillLight();
scene.add(levelTwoFillLight);
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, FLIGHT_CAMERA_NEAR, 25000);
const listener = new AudioListener();
camera.add(listener);
scene.add(camera);
const sfxPreview = createSfxPreview({ context: listener.context, createAudio: () => new THREE.Audio(listener) });
const presentationKeyLight = new THREE.SpotLight(0xffffff, 0, 620, Math.PI / 5, 0.35, 1.1);
const presentationFillLight = new THREE.PointLight(0xbfd7ff, 0, 520, 2);
const presentationRimLight = new THREE.PointLight(0xffffff, 0, 520, 2);
const introLight = new THREE.DirectionalLight(0xd5e9ff, 1.8);
introLight.visible = false;
scene.add(introLight, introLight.target);
presentationKeyLight.castShadow = false;
presentationFillLight.castShadow = false;
presentationRimLight.castShadow = false;
scene.add(presentationKeyLight);
scene.add(presentationKeyLight.target);
scene.add(presentationFillLight);
scene.add(presentationRimLight);
const clock = new THREE.Clock();
const loader = new GLTFLoader(loadingManager);
const audioLoader = new AudioLoader(loadingManager);
const bgMusicEl = new Audio();
let userInteracted = false;
const levelMusic = createLevelMusic({
  audio: bgMusicEl,
  urls: { 1: `${ASSETS_PATH}/darth-maul.ogg`, 2: `${ASSETS_PATH}/level-two-music.ogg` },
  onPlaying: () => removeGestureListeners(),
  onError: (error: unknown) => console.error('Music play error', error)
});
const gestureEvents = ['pointerdown', 'touchstart', 'touchend', 'click'];

let campaignPlan = defaultCampaign();
let activeRules = structuredClone(campaignPlan.maps[0].waves[0]);
const runStats = createRunStats();
let scorePanel: ReturnType<typeof createScorePanel> | null = null;
const player = new PlayerController(loader, scene, PLAYER_CONFIG, PLAY_AREA, listener);
player.onProjectileFired = () => { if (gameStarted && !freeFlight && !arrivalControlLocked) runStats.shot(); };
const debrisController = createDebrisController({ loader: new GLTFLoader(), scene, player: player.root, camera, assetPath: ASSETS_PATH, mobile: IS_MOBILE });
const explosionDebris = createExplosionDebris({ scene, camera, getModel: debrisController.getModel, mobile: IS_MOBILE });
const destroyedCapital = createDestroyedCapitalController({ loader: new GLTFLoader(), scene, player: player.root, assetPath: ASSETS_PATH, mobile: IS_MOBILE });
const wreckEnemyCollisions = createWreckEnemyCollisions();
const hitBattlefieldWreck = (from: THREE.Vector3, to: THREE.Vector3, radius = 0): boolean =>
  !!(debrisController.hitSegment(from, to, radius) || destroyedCapital.hitSegment(from, to, radius));
const nebulaBackdrop = createNebulaBackdrop({ scene, camera, loader: new GLTFLoader(), url: `${ASSETS_PATH}/space-nebula-hdri-panorama-360-skydome.glb` });
let debrisStartTimer: number | null = null;
const starfield = createStarfield(scene, IS_MOBILE ? 0.45 : 1);
const spaceDust = createSpaceDust(scene, IS_MOBILE ? 90 : 160);
let planet: THREE.Object3D | null = null;
let destroyer: THREE.Object3D | null = null;
let deathStar: THREE.Object3D | null = null;
let deathStarCharge: ReturnType<typeof createDeathStarCharge> = null;
const DEATH_STAR_RADIUS = 4000;
let levelTwoDestroyer: THREE.Object3D | null = null;
let levelTwoImperialShips: ReturnType<typeof createImperialCapitalShips>['ships'] | null = null;
let levelTwoDestroyerLoading: Promise<void> | null = null;
let backgroundBattle: ReturnType<typeof createBackgroundBattle> | null = null;
let capitalFire: ReturnType<typeof createCapitalFire> | null = null;
let ambientSquadrons: ReturnType<typeof createAmbientSquadrons> | null = null;
let backgroundBattleLoading: Promise<void> | null = null;
const extraRebelShips = new Map<string, THREE.Object3D>();
const extraRebelShipStates = new Map<string, any>();
const capitalMotion = createCapitalFleetMotion([
  ...LEVEL_TWO_CAPITAL_LAYOUT.imperial.map((ship: any, i: number) => ({ ...ship, id: `imperial-${i}` })),
  ...LEVEL_TWO_CAPITAL_LAYOUT.frigates.map((ship: any, i: number) => ({ ...ship, id: `frigate-${i}` })),
  ...LEVEL_TWO_CAPITAL_LAYOUT.additional.map((ship: any) => ({ ...ship, id: ship.key }))
], capitalFleetSpeed(PLAYER_CONFIG.baseSpeed * PLAYER_CONFIG.boostMultiplier));
let extraRebelShipsLoading: Promise<void> | null = null;
let alliedSquadron: ReturnType<typeof createAlliedSquadron> | null = null;
let levelTwoSun: THREE.Object3D | null = null;
let mainSunLight: THREE.DirectionalLight | null = null;
const levelOneLightPosition = new THREE.Vector3();
let level = 1;
const capitalCollisions = createCapitalCollisions({ getShips: () => {
  if (level !== 2) return [];
  const ships: any[] = levelTwoDestroyer?.visible ? [...(levelTwoImperialShips ?? [])] : [];
  if (backgroundBattle?.group.visible) ships.push(...backgroundBattle.capitalShips);
  for (const [key, ship] of extraRebelShipStates) if (extraRebelShips.get(key)?.visible) ships.push(ship);
  return ships;
} });
let levelTransition = false;
let levelLoading = false;
let deathStarCloseup = false;
let wreckCloseup = false;
let sun: THREE.Mesh | null = null;
type Asteroid = { mesh: THREE.Object3D; radius: number };
const asteroids: Asteroid[] = [];
const hitAllyProjectileAsteroid = (from: THREE.Vector3, to: THREE.Vector3): boolean =>
  asteroids.some(asteroid => segmentHitsSphere(from, to, asteroid.mesh.position, asteroid.radius));
type AsteroidPrefab = { scene: THREE.Object3D; radius: number };
const asteroidPrefabs: AsteroidPrefab[] = [];
let highlightAsteroids = false;
const cameraRigController = new CameraRigController(CAMERA_RIG, renderer.domElement);
const frustum = new THREE.Frustum();
const projScreenMatrix = new THREE.Matrix4();
const explosions = new ExplosionManager(loader, scene, ASSETS_PATH, listener, renderer.capabilities.getMaxAnisotropy());
const hitPlayerDebris = createDebrisProjectileHit({
  debris: debrisController, wreck: destroyedCapital,
  onDestroy: (item: any) => explosions.trigger(item.position, Math.min(80, Math.max(6, item.size * .7)))
});
const enemies = new EnemySquadron(loader, scene, ASSETS_PATH, explosions, IS_MOBILE,
  (position, radius, velocity, type) => explosionDebris.spawn(position, radius, velocity, type === EnemyType.Shuttle ? 'generic' : 'tie-wing'));
enemies.onPlayerLaserHit = (destroyed: boolean) => { runStats.hit(); if (destroyed) runStats.kill(); };
const cruiserWarning = document.getElementById('cruiser-warning') as HTMLElement | null;
const cruiserAttack = createCruiserAttack({
  scene, player: player.root, getDestroyer: () => destroyer, getAsteroids: () => asteroids,
  getAllies: () => alliedSquadron?.getCombatRoots() ?? [],
  getAimMultiplier: () => cruiserAimMultiplier(gameSettings.difficulty),
  onWarning: (visible: boolean) => { if (cruiserWarning) cruiserWarning.hidden = !visible; },
  onPlayerHit: () => {
    if (!immortal && !arrivalControlLocked && !respawnGrace && gameStarted && level === 1) handlePlayerDestroyed();
  },
  onAllyHit: (root: THREE.Object3D) => alliedSquadron?.takeDamage(root, 1000),
  onAsteroidHit: (asteroid: Asteroid) => {
    const index = asteroids.indexOf(asteroid);
    if (index < 0) return;
    explosions.trigger(asteroid.mesh.position, asteroid.radius * 1.4, undefined, { scaleMultiplier: 1 / 3, intensity: 1 });
    removeAsteroid(index);
  },
  onVolley: (event: { shots: Array<{ start: THREE.Vector3 }> }) => { if (event.shots[0]) playHeavyVolley(event.shots[0].start); }
});
const wreckShield = { kind: 'wreck' };
const stationDefenseSource = { kind: 'station', position: new THREE.Vector3(), radius: DEATH_STAR_RADIUS };
const capitalDefense = createCapitalDefense({
  scene,
  getStation: () => {
    if (!deathStar?.visible) return null;
    deathStar.getWorldPosition(stationDefenseSource.position);
    return stationDefenseSource;
  },
  getImperials: () => levelTwoDestroyer?.visible ? (levelTwoImperialShips ?? []) : [],
  getRebels: () => {
    const available = backgroundBattle?.group.visible ? [...backgroundBattle.capitalShips] : [];
    for (const [key, ship] of extraRebelShipStates) if (extraRebelShips.get(key)?.visible) available.push(ship);
    return available;
  },
  getFighters: () => [
    ...(!player.isDestroyed() ? [{ root: player.root, radius: player.collisionRadius, faction: 'rebel', kind: 'player' }] : []),
    ...(alliedSquadron?.getCombatRoots().map((root: THREE.Object3D) => ({ root, radius: 8, faction: 'rebel', kind: 'ally' })) ?? []),
    ...enemies.getAllyTargets().map((enemy: any) => ({ root: enemy.root, radius: enemies.getCollisionRadius(enemy.root), faction: 'imperial', kind: 'enemy' }))
  ],
  getMuzzle: (ship: any, target: THREE.Vector3, out: THREE.Vector3, slot: number) => capitalFire?.getCombatMuzzle(ship, target, out, slot) ?? false,
  getAimMultiplier: () => cruiserAimMultiplier(gameSettings.difficulty),
  hitObstacle: (from: THREE.Vector3, to: THREE.Vector3, radius: number) =>
    destroyedCapital.hitSegment(from, to, radius) ? wreckShield : debrisController.hitSegment(from, to, radius),
  onFighterHit: (craft: any) => {
    if (craft.kind === 'player') { if (!immortal && !respawnGrace && gameStarted) handlePlayerDestroyed(); }
    else if (craft.kind === 'ally') {
      alliedSquadron?.takeDamage(craft.root, 1000);
    } else {
      const type = enemies.destroyEnemyByRoot(craft.root);
      if (type) onEnemyDestroyed(type);
    }
  },
  onObstacleHit: (obstacle: any) => {
    if (obstacle !== wreckShield && debrisController.destroy(obstacle)) explosions.trigger(obstacle.position, obstacle.size * .7);
  },
  onWarning: (visible: boolean, source: string) => {
    if (!cruiserWarning) return;
    cruiserWarning.textContent = source === 'station' ? 'UWAGA: OSTRZAŁ GWIAZDY ŚMIERCI' : 'UWAGA: OSTRZAŁ KRĄŻOWNIKA';
    cruiserWarning.hidden = !visible;
  },
  onVolley: (event: { position: THREE.Vector3 }) => playHeavyVolley(event.position)
});
const prevPlayerPos = new THREE.Vector3();
const playerDrift = new THREE.Vector3();
const lastPlayerVelocity = new THREE.Vector3();
const tmpCamOffset = new THREE.Vector3();
const tmpLookTarget = new THREE.Vector3();
const tmpFlightLookTarget = new THREE.Vector3();
const muzzleAverage = PLAYER_CONFIG.muzzleOffsets.reduce((acc, v) => acc.add(v), new THREE.Vector3()).multiplyScalar(1 / PLAYER_CONFIG.muzzleOffsets.length);
const projectCrosshair = createCrosshairProjector(muzzleAverage);
let enemyFireSound: AudioBuffer | null = null;
let enemyArrivalSound: AudioBuffer | null = null;
let enemyHitSound: AudioBuffer | null = null;
let lastHeavyVolleySound = -Infinity;
function playHeavyVolley(position: THREE.Vector3): void {
  if (!enemyFireSound || listener.context.state !== 'running' || settingsOpen || !gameStarted) return;
  const now = performance.now();
  if (now - lastHeavyVolleySound < 240) return;
  lastHeavyVolleySound = now;
  const sound = new THREE.PositionalAudio(listener);
  sound.name = 'capital-volley-sound';
  sound.setBuffer(enemyFireSound); sound.setPlaybackRate(.48); sound.setVolume(.85);
  sound.setRefDistance(1800); sound.setMaxDistance(24000); sound.setRolloffFactor(1);
  sound.position.copy(position); scene.add(sound);
  const finish = sound.onEnded.bind(sound);
  sound.onEnded = () => { finish(); scene.remove(sound); };
  sound.play();
}
const setEnemyAudioIfReady = (): void => {
  if (enemyFireSound) {
    enemies.setAudio(listener, enemyFireSound, enemyArrivalSound ?? undefined, enemyHitSound ?? undefined);
  }
};

const enemyIconsContainer = document.getElementById('enemy-icons') as HTMLElement | null;
const enemyIconsEl = document.getElementById('enemy-icons-list') as HTMLElement | null;
const allyIconsContainer = document.getElementById('ally-icons') as HTMLElement | null;
const radarElement = document.getElementById('radar') as HTMLElement | null;
const radar = createRadar(radarElement);
const allySlots = Array.from(document.querySelectorAll<HTMLElement>('.ally-slot'));
const allyDirections = Array.from(document.querySelectorAll<HTMLElement>('.ally-direction'));
const allyIndicatorWorld = new THREE.Vector3();
type AllyStatus = { index: number; health: number; maxHealth: number; alive: boolean };
function updateAllyIcons(statuses: AllyStatus[]): void {
  if (allyIconsContainer) allyIconsContainer.hidden = statuses.length === 0;
  allySlots.forEach((slot, index) => {
    const status = statuses[index];
    slot.hidden = !status;
    if (!status) return;
    slot.classList.toggle('down', !status.alive);
    const fill = slot.querySelector<HTMLElement>('.ally-health-fill');
    const fraction = status.maxHealth > 0 ? THREE.MathUtils.clamp(status.health / status.maxHealth, 0, 1) : 0;
    if (fill) { fill.style.transform = `scaleX(${fraction})`; fill.classList.toggle('critical', fraction > 0 && fraction <= .25); }
    slot.setAttribute('aria-label', `Skrzydłowy ${index + 1}: ${status.alive ? `wytrzymałość ${status.health} z ${status.maxHealth}` : 'zestrzelony'}`);
    slot.title = slot.getAttribute('aria-label') ?? '';
  });
}
function onAllyHit(root: THREE.Object3D, damageMultiplier: number): void { alliedSquadron?.takeDamage(root, PLAYER_CONFIG.maxHealth * .05 * damageMultiplier); }
function updateAllyDirectionIndicators(): void {
  if (isWavePresentation()) { allyDirections.forEach(node => { node.hidden = true; }); return; }
  const targets = gameStarted && !player.isDestroyed() ? alliedSquadron?.getIndicatorTargets() : null;
  if (!targets) { allyDirections.forEach(node => { node.hidden = true; }); return; }
  camera.updateMatrixWorld();
  const rect = renderer.domElement.getBoundingClientRect();
  const hudRect = document.getElementById('hud')?.getBoundingClientRect();
  const panels = [enemyIconsContainer, allyIconsContainer, radarElement];
  const markerMargin = Math.min(52, rect.width / 4, rect.height / 4);
  let previousX = Infinity, previousY = Infinity;
  for (const target of targets) {
    const node = allyDirections[target.index]; if (!node) continue;
    if (!target.active) { node.hidden = true; continue; }
    target.root.getWorldPosition(allyIndicatorWorld);
    const behindPlayer = isAllyBehindPlayer(player.root.position, player.root.quaternion, allyIndicatorWorld);
    const marker = getAllyEdgeIndicator(camera, allyIndicatorWorld, rect.width, rect.height, markerMargin, behindPlayer);
    if (!marker) { node.hidden = true; continue; }
    let x = marker.x + rect.left, y = marker.y + rect.top;
    // Keep the small arrows out of the existing HUD panels.
    if (hudRect && y >= hudRect.top - 22 && x > hudRect.left - 22 && x < hudRect.right + 22) y = hudRect.top - 26;
    for (const panel of panels) {
      if (!panel || panel.hidden) continue;
      const area = panel.getBoundingClientRect();
      if (x > area.left - 22 && x < area.right + 22 && y > area.top - 22 && y < area.bottom + 22) y = Math.min(rect.bottom - markerMargin, area.bottom + 26);
    }
    // Keep two wingmen distinguishable when their bearings nearly coincide.
    if (Math.hypot(x - previousX, y - previousY) < 50) {
      if (marker.x <= markerMargin + 1 || marker.x >= rect.width - markerMargin - 1) {
        y = y + 52 <= rect.bottom - markerMargin ? y + 52 : y - 52;
      } else {
        x = x + 52 <= rect.right - markerMargin ? x + 52 : x - 52;
      }
    }
    previousX = x; previousY = y;
    node.style.left = `${x}px`; node.style.top = `${y}px`;
    const arrow = node.querySelector<HTMLElement>('.ally-direction-arrow');
    if (arrow) arrow.style.transform = `rotate(${marker.angle}rad)`;
    node.hidden = false;
  }
}
const hud = new Hud({
  healthBar: document.getElementById('health-bar'),
  speedBar: document.getElementById('speed-bar')
});
const turboStateEl = document.getElementById('turbo-state');
const turboHudEl = document.getElementById('turbo-hud');
const turboMeterEl = document.getElementById('turbo-meter-fill') as HTMLElement | null;
const mobileTurboEl = document.getElementById('mobile-turbo') as HTMLButtonElement | null;
const pickupNoticeEl = document.getElementById('pickup-notice');
const crosshairEl = document.getElementById('crosshair') as HTMLElement | null;
const loadingEl = document.getElementById('loading') as HTMLElement | null;
const loadingBarFill = document.querySelector('.loading-bar-fill') as HTMLElement | null;
const loadingTipEl = document.querySelector('.loading-tip') as HTMLElement | null;
const loadingTextEl = document.querySelector('.loading-text') as HTMLElement | null;
const loadingActions = document.querySelector('.loading-actions') as HTMLElement | null;
const loadingRetry = document.getElementById('loading-retry') as HTMLButtonElement | null;
const loadingBack = document.getElementById('loading-back') as HTMLButtonElement | null;
const LOADING_TIPS = [
  'TIE Advanced x1 jest lepiej wyposażony niż standardowe myśliwce wroga - posiada tarcze, wzmocniony kadłub i ciężkie działa laserowe',
  'Przy dużej liczbie wrogów dobrze jest schować się w pasie asteroidów',
  'Podczas manewru beczki mysliwce wroga maja 70% mniej szans na trafienie X-Winga',
  'Statki wroga typu TIE Interceptor sa szybsze i zwrotniejsze od myśliwców TIE Fighter',
  'Dwukrotne naciśnięcie klawisza przyspieszenia aktywuje krótkotrwały „boost” prędkości',
];
const MIN_LOADING_MS = 1000;
let loadingShownAt = performance.now();
let loadingHidden = false;
let loadingHideTimer: number | null = null;
const controlsModal = document.getElementById('controls-modal') as HTMLElement | null;
const controlsCloseBtn = document.getElementById('controls-close') as HTMLButtonElement | null;
const fpsEl = document.getElementById('dev-fps') as HTMLElement | null;
const debugPanel = document.getElementById('debug-toggles') as HTMLElement | null;
const debugFeedback = document.getElementById('debug-feedback') as HTMLElement | null;
const wreckViewBtn = document.getElementById('debug-wreck-view') as HTMLButtonElement | null;
let devUiVisible = false;
let forcedNextWave: number | null = null;
const toggleDevUi = (visible: boolean) => {
  devUiVisible = visible;
  if (debugPanel) debugPanel.style.display = visible ? 'flex' : 'none';
  if (immortalityBtn) immortalityBtn.style.display = visible ? 'inline-flex' : 'none';
  if (enemyFireBtn) enemyFireBtn.style.display = visible ? 'inline-flex' : 'none';
  if (enemyExplosionBtn) enemyExplosionBtn.style.display = visible ? 'inline-flex' : 'none';
  if (asteroidHighlightBtn) asteroidHighlightBtn.style.display = visible ? 'inline-flex' : 'none';
  if (asteroidExplosionBtn) asteroidExplosionBtn.style.display = visible ? 'inline-flex' : 'none';
  if (musicToggleBtn) musicToggleBtn.style.display = visible ? 'inline-flex' : 'none';
  if (nextWaveControls) nextWaveControls.style.display = visible ? 'inline-flex' : 'none';
  if (levelTwoBtn) levelTwoBtn.style.display = visible ? 'inline-flex' : 'none';
  if (deathStarCloseupBtn) deathStarCloseupBtn.style.display = visible && level === 2 ? 'inline-flex' : 'none';
  if (wreckViewBtn) wreckViewBtn.style.display = visible && level === 2 ? 'inline-flex' : 'none';
  if (fpsEl) fpsEl.style.display = visible ? 'block' : 'none';
};
const devToggleHandler = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement | null;
  if (!settingsOpen && event.code === 'KeyT' && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey && !target?.isContentEditable && !['INPUT', 'TEXTAREA'].includes(target?.tagName ?? '')) {
    toggleDevUi(!devUiVisible);
  }
};
const immortalityBtn = document.getElementById('toggle-immortal') as HTMLButtonElement | null;
const enemyFireBtn = document.getElementById('toggle-enemy-fire') as HTMLButtonElement | null;
const enemyExplosionBtn = document.getElementById('trigger-enemy-explosion') as HTMLButtonElement | null;
const asteroidHighlightBtn = document.getElementById('toggle-asteroid-highlight') as HTMLButtonElement | null;
const asteroidExplosionBtn = document.getElementById('trigger-asteroid-explosion') as HTMLButtonElement | null;
const musicToggleBtn = document.getElementById('toggle-music') as HTMLButtonElement | null;
const levelTwoBtn = document.getElementById('start-level-two') as HTMLButtonElement | null;
const deathStarCloseupBtn = document.getElementById('death-star-closeup') as HTMLButtonElement | null;
const nextWaveControls = document.getElementById('next-wave-controls') as HTMLDivElement | null;
const nextWaveSelect = document.getElementById('next-wave-select') as HTMLSelectElement | null;
const nextWaveBtn = document.getElementById('set-next-wave') as HTMLButtonElement | null;
const resultModal = document.getElementById('result-modal') as HTMLElement | null;
const resultMessage = document.getElementById('result-message') as HTMLElement | null;
const resultRetryBtn = document.getElementById('result-retry') as HTMLButtonElement | null;
const resultCampaignBtn = document.getElementById('result-campaign') as HTMLButtonElement | null;
const livesPanel = document.getElementById('player-lives');
const lifeIcons = Array.from(document.querySelectorAll<HTMLElement>('#player-lives .life-icon'));
const torpedoPanel = document.getElementById('torpedo-hud');
const torpedoIcons = Array.from(document.querySelectorAll<HTMLElement>('#torpedo-hud .torpedo-icon'));
const lives = createLives();
function updateLivesHud(): void {
  lifeIcons.forEach((icon, index) => icon.classList.toggle('down', index >= lives.remaining));
  livesPanel?.setAttribute('aria-label', `Życia: ${lives.remaining} z 3`);
}
const fullscreenBtn = document.getElementById('fullscreen-btn') as HTMLButtonElement | null;
let immortal = false;
let enemyFireEnabled = true;
let freeFlight = false;
let gameStarted = false;
let winPending = false;
let lastResultWasLoss = false;
let winTimer: number | null = null;
let regenTimer: number | null = null;
let allyReinforcementTimer: number | null = null;
let pendingRespawn: { cancel: () => void } | null = null;
let respawnGrace = false;
let debugWaveSequence = 0;
let firstWaveTimer: number | null = null;
let wave = 1;
let activeWave = 0;
let enemiesTotal = 0;
let enemiesDestroyed = 0;
let loopStarted = false;
let arrivalFocusUntil = 0;
let arrivalFocusTarget: THREE.Vector3 | null = null;
let arrivalFocusCamera: THREE.Vector3 | null = null;
let arrivalFocusUp: THREE.Vector3 | null = null;
let arrivalFocusQueued: { type: EnemyType; lookTarget: THREE.Vector3; cameraPos: THREE.Vector3; cameraUp: THREE.Vector3 } | null = null;
let presentedEnemyType: EnemyType | null = null;
const enemyCaption = document.getElementById('enemy-presentation-caption');
const enemyCaptionName = document.getElementById('enemy-presentation-name');
let followingWaveArrival = false;
let waveArrivalStarted = 0;
let waveArrivalDurationMs = 0;
let waveArrivalHoldUntil = 0;
const waveArrivalCamera = new THREE.Vector3();
let waveArrivalFov = WAVE_ARRIVAL_FOV;
let arrivalControlLocked = false;
let levelIntro: { sequence: ReturnType<typeof createLevelIntro>; elapsed: number; wingmanAdded: boolean; after: () => void } | null = null;
let afterIntroCameraReturn: (() => void) | null = null;
let showEnemyBars = true;
const seenEnemyTypes = new Set<EnemyType>();
let pendingFocusTypes: EnemyType[] = [];
const ARRIVAL_CAMERA_MS = 2500;
const ALPHA_FOCUS_MS = 4000;

const smoothedLook = new THREE.Vector3();
let pickupNoticeUntil = 0;
function showPickupNotice(message: string): void {
  if (!pickupNoticeEl) return;
  pickupNoticeEl.textContent = message; pickupNoticeEl.hidden = false; pickupNoticeUntil = performance.now() + 2600;
}
const torpedoLaunchSound = createTorpedoLaunchSound(() => new THREE.Audio(listener), () => listener.context.state === 'running');
const hitTorpedoObstacle = (from: THREE.Vector3, to: THREE.Vector3, radius: number): boolean =>
  level === 2 ? hitBattlefieldWreck(from, to, radius) : asteroids.some(ast => segmentHitsSphere(from, to, ast.mesh.position, ast.radius + radius));
const torpedoes = createTorpedoSystem({
  scene, player: player.root, camera,
  getTargets: () => enemies.getAllyTargets(),
  onEvasion: (target: THREE.Object3D, launch: THREE.Vector3) => enemies.requestTorpedoEvasion(target, launch),
  onFire: () => torpedoLaunchSound.play(),
  onHit: (target: THREE.Object3D, point: THREE.Vector3) => {
    enemies.hitByTorpedoBlast(point, onPlayerTorpedoDestroyed, { directTarget: target, isBlocked: hitTorpedoObstacle });
    explosions.trigger(point, 24, undefined, { scaleMultiplier: .7, intensity: 1 });
  },
  isBlocked: hitTorpedoObstacle,
  onBlocked: (point: THREE.Vector3) => {
    enemies.hitByTorpedoBlast(point, onPlayerTorpedoDestroyed, { isBlocked: hitTorpedoObstacle });
    explosions.trigger(point, 24, undefined, { scaleMultiplier: .7, intensity: 1 });
  }
});
const prepareTorpedoes = createTorpedoPreloader({ torpedoes,
  load: () => loadP07({lite: true, url: `${ASSETS_PATH}/p-07-lite.glb`}) });
let torpedoAccess = false;
function setTorpedoAccess(allowed: boolean, reset = false): void {
  if (reset || allowed !== torpedoAccess) { torpedoAccess = allowed; torpedoes.setLevel(allowed ? 2 : 1); }
  if (allowed) void prepareTorpedoes().catch((error: unknown) => console.warn('Nie udało się załadować torped:', error));
}
let hangarSupplyCache: { wreck: any; field: any; anchor: any } | null = null;
const powerups = createPowerups({ scene, player: player.root,
  isAvailable: (map: number, waveNumber: number) => waveNumber > 0 && !!activeRules.pickups,
  isMissilesAvailable: () => torpedoAccess,
  getFirstLevelSpawn: () => ({ position: startPosition,
    quaternion: firstLevelStartQuaternion(startPosition, planet?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, -2000, -12000)) }),
  getSupplyAnchors: () => {
    if (level !== 2) return [];
    const wreck = destroyedCapital.wreck, field = debrisController.field;
    if (!wreck || !field) return [];
    if (!hangarSupplyCache || hangarSupplyCache.wreck !== wreck || hangarSupplyCache.field !== field) {
      const positions = wreck.getHangarSupplyPositions((point: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3) => {
        const area = LEVEL_TWO_PLAY_AREA;
        return [point, from, to].every(p => p.x > area.minX + 30 && p.x < area.maxX - 30 &&
          p.y > area.minY + 30 && p.y < area.maxY - 30 && p.z > area.minZ + 30 && p.z < area.maxZ - 30) &&
          !debrisController.hitSegment(from, to, 18) && !capitalCollisions.hitSegment(from, to, 18);
      });
      hangarSupplyCache = { wreck, field, anchor: positions ? { id: 'wreck-hangar', pickupPositions: positions } : null };
    }
    return hangarSupplyCache.anchor ? [hangarSupplyCache.anchor] : [];
  },
  isSafe: (point: THREE.Vector3, radius: number) => {
    const area = level === 2 ? LEVEL_TWO_PLAY_AREA : PLAY_AREA;
    if (point.x < area.minX + 30 || point.x > area.maxX - 30 || point.y < area.minY + 30 || point.y > area.maxY - 30 || point.z < area.minZ + 30 || point.z > area.maxZ - 30) return false;
    if (level === 1) {
      if (asteroids.some(ast => ast.mesh.position.distanceToSquared(point) < (ast.radius + radius + 30) ** 2)) return false;
      if (planet && planet.position.distanceToSquared(point) < (1200 + radius) ** 2) return false;
      if (destroyer && destroyer.position.distanceToSquared(point) < (420 + radius) ** 2) return false;
    } else {
      if (debrisController.field?.instances.some((item: any) => !item.destroyed && item.position.distanceToSquared(point) < (item.size * .6 + radius + 20) ** 2)) return false;
      if (destroyedCapital.hitSegment(point, point, radius)) return false;
    }
    return true;
  },
  onShield: () => { if (player.health >= PLAYER_CONFIG.maxHealth || player.isDestroyed()) return false; player.fullyHeal(); showPickupNotice('Wytrzymałość odnowiona'); return true; },
  onTurboReady: () => showPickupNotice('Ładunek turbo gotowy'),
  onMissilesReady: () => showPickupNotice('Torpedy uzupełnione')
});
powerups.setTorpedoProvider({getCount: () => torpedoes.count, setCount: (value: number) => torpedoes.setCount(value)});
void powerups.loadModels(new GLTFLoader(), ASSETS_PATH);
function activateTurbo(): void {
  if (!gameStarted || player.isDestroyed() || levelLoading || levelTransition || settingsOpen || isWavePresentation()) return;
  if (powerups.activateTurbo()) {
    player.setTurboActive(true); showPickupNotice('Turbo aktywne'); updateTurboHud();
    hud.updateSpeed(player.currentSpeed, PLAYER_CONFIG.baseSpeed, PLAYER_CONFIG.boostMultiplier, player.getBoostRegenRatio(), true);
  }
}
function updateTurboHud(): void {
  const active = powerups.turbo.remaining > 0, ready = powerups.turbo.ready;
  const text = active ? 'AKTYWNE' : ready ? 'GOTOWE' : 'BRAK ŁADUNKU';
  if (turboStateEl && turboStateEl.textContent !== text) turboStateEl.textContent = text;
  turboHudEl?.classList.toggle('active', active); turboHudEl?.classList.toggle('ready', ready);
  if (turboMeterEl) turboMeterEl.style.width = `${100 * (active ? powerups.turbo.remaining / TURBO_DURATION : ready ? 1 : 0)}%`;
  if (mobileTurboEl) mobileTurboEl.disabled = !ready || isWavePresentation() || levelLoading;
  document.body.classList.toggle('turbo-active', active && !isWavePresentation() && !levelLoading && gameStarted);
  if (pickupNoticeEl && pickupNoticeUntil && performance.now() >= pickupNoticeUntil) { pickupNoticeEl.hidden = true; pickupNoticeUntil = 0; }
}
function resetPowerups(): void {
  hangarSupplyCache = null; powerups.reset(); player.setTurboActive(false); pickupNoticeUntil = 0;
  if (pickupNoticeEl) pickupNoticeEl.hidden = true;
  updateTurboHud();
}
function fireTorpedo(): void {
  if (!gameStarted || !torpedoAccess || freeFlight || settingsOpen || levelLoading || levelTransition || isWavePresentation() || player.isDestroyed()) return;
  if (torpedoes.fire()) updateTorpedoHud();
}
function updateTorpedoHud(): void {
  const mobile = document.getElementById('mobile-torpedo') as HTMLButtonElement | null;
  const locked = !!torpedoes.lock && torpedoes.count > 0 && torpedoes.ready;
  updateTorpedoAmmoHud({ panel: torpedoPanel, icons: torpedoIcons, level: torpedoAccess ? 2 : 1, count: torpedoes.count, assetPath: ASSETS_PATH });
  if (mobile) { mobile.hidden = !torpedoAccess; mobile.disabled = !locked || !gameStarted || isWavePresentation(); }
  crosshairEl?.classList.toggle('torpedo-locked', locked || torpedoes.flashing);
  crosshairEl?.classList.toggle('torpedo-fired', torpedoes.flashing);
}
const inputController = createInputController(renderer.domElement, () => { if (!arrivalControlLocked && !levelLoading) player.shoot(performance.now()); }, activateTurbo, fireTorpedo);
const waveScheduler = createPausableScheduler();
let settingsStorage: Storage | null = null;
try { settingsStorage = window.localStorage; } catch { /* settings remain available for this session */ }
const gameStore = createJsonStore({ storage: settingsStorage, getDirectory: () => navigator.storage?.getDirectory?.() });
let gameSettings = loadSettings(settingsStorage);
let settingsOpen = false, settingsPauseStarted = 0, totalSettingsPause = 0, settingsPauseCountsClock = false;
let settingsPanel: ReturnType<typeof createSettingsPanel> | null = null;
const settingsWaiters: Array<() => void> = [];
function waitForSettingsClose(): Promise<void> {
  return settingsOpen ? new Promise(resolve => settingsWaiters.push(resolve)) : Promise.resolve();
}
function isWavePresentation(): boolean {
  return isEnemyPresentation({ controlsLocked: arrivalControlLocked, introActive: !!levelIntro,
    returningFromIntro: !!afterIntroCameraReturn, focusCamera: !!arrivalFocusCamera,
    focusUntil: arrivalFocusUntil, now: performance.now() });
}
function updateEnemyCaption(now: number): void {
  const name = enemyPresentationCaption({ type: presentedEnemyType, now, until: arrivalFocusUntil,
    followingWave: followingWaveArrival, playing: gameStarted && !player.isDestroyed() && !levelIntro && !afterIntroCameraReturn,
    loading: levelLoading || levelTransition || !arrivalFocusCamera });
  if (enemyCaptionName && enemyCaptionName.textContent !== name) enemyCaptionName.textContent = name;
  if (enemyCaption) enemyCaption.hidden = !name;
}
function renderScene(): void {
  const enabled = isWavePresentation();
  renderWithoutFrozenCombat({ enabled, scene, playerRoot: player.root, allies: alliedSquadron?.group,
    playerBullets: player.bullets, enemyBullets: enabled ? enemies.getProjectileMeshes() : [], draw: renderWithLighting });
}
function renderWithLighting(): void {
  if (gameSettings.lighting === 1) { renderer.render(scene, camera); return; }
  const lights = scene.children.filter((child): child is THREE.Light => (child as THREE.Light).isLight);
  const original = lights.map(light => light.intensity);
  try { lights.forEach(light => { light.intensity *= gameSettings.lighting; }); renderer.render(scene, camera); }
  finally { lights.forEach((light, index) => { light.intensity = original[index]; }); }
}
function applyGameSettings(next = gameSettings, persist = true): void {
  gameSettings = normalizeSettings(next);
  if (radarElement && !gameSettings.radarVisible) radarElement.hidden = true;
  const profile = graphicsProfile(gameSettings.graphicsQuality);
  renderer.setPixelRatio((IS_MOBILE ? 1 : Math.min(2, window.devicePixelRatio || 1)) * profile.resolution);
  debrisController.setQuality(gameSettings.graphicsQuality);
  inputController.setBindings(gameSettings.bindings);
  enemies.setAimSpread(difficultySpread(gameSettings.difficulty));
  enemies.setDifficulty(gameSettings.difficulty);
  applyAudioLevels(listener, bgMusicEl, gameSettings);
  document.documentElement.style.setProperty('--scene-brightness', String(gameSettings.brightness));
  if (musicToggleBtn) {
    musicToggleBtn.classList.toggle('active', !gameSettings.musicMuted);
    musicToggleBtn.textContent = gameSettings.musicMuted ? 'Muzyka: OFF' : 'Muzyka: ON';
    musicToggleBtn.setAttribute('aria-pressed', String(!gameSettings.musicMuted));
  }
  if (persist) saveSettings(settingsStorage, gameSettings);
}
function pauseForPanel(): void {
  settingsOpen = true; player.setTurboAudioPaused(true); settingsPauseStarted = performance.now();
  settingsPauseCountsClock = loopStarted; waveScheduler.pause(); inputController.setEnabled(false);
}
function resumeFromPanel(): void {
  const duration = Math.max(0, performance.now() - settingsPauseStarted); if (settingsPauseCountsClock) totalSettingsPause += duration;
  if (arrivalFocusUntil > 0) arrivalFocusUntil += duration;
  if (followingWaveArrival) waveArrivalStarted += duration;
  if (waveArrivalHoldUntil > 0) waveArrivalHoldUntil += duration;
  enemies.shiftTimers(duration); settingsOpen = false; player.setTurboAudioPaused(!gameStarted || levelLoading || levelTransition || isWavePresentation());
  inputController.setEnabled(true); waveScheduler.resume(); settingsWaiters.splice(0).forEach(resolve => resolve());
}
function updateDebugWaveOptions(): void {
  if (!nextWaveSelect) return;
  const previous = Number(nextWaveSelect.value) || 1, count = campaignPlan.maps[level - 1].waves.length;
  nextWaveSelect.replaceChildren(...Array.from({ length: count }, (_, index) => {
    const option = document.createElement('option'); option.value = String(index + 1); option.textContent = String(index + 1); return option;
  }));
  nextWaveSelect.value = String(Math.min(previous, count));
}
function setupSettings(): void {
  createGameMenu({button: document.getElementById('menu-toggle'), menu: document.getElementById('game-menu'),
    wrapper: document.getElementById('fullscreen-button-wrapper'),
    canOpen: () => gameStarted && !settingsOpen && !levelLoading && !levelTransition,
    onOpen: pauseForPanel, onClose: resumeFromPanel,
    onRestart: () => { if (window.confirm('Rozpocząć kampanię od nowa? Obecny postęp zostanie utracony.')) void restartGame(); }
  });
  createCampaignEditor({ getPlan: () => campaignPlan, canOpen: () => !settingsOpen && !levelLoading && !levelTransition,
    onOpen: pauseForPanel, onClose: resumeFromPanel,
    onSave: async (plan: typeof campaignPlan) => {
      if (!await gameStore.save('waves', plan)) return false;
      campaignPlan = plan; updateDebugWaveOptions(); return true;
    }
  });
  settingsPanel = createSettingsPanel({ initial: gameSettings,
    onAudioPreview: (draft: typeof gameSettings, kind: string) => {
      applyAudioLevels(listener, bgMusicEl, draft);
      if (!draft.musicMuted && userInteracted && bgMusicEl.paused) playBackgroundMusic();
      if (kind === 'restore' || draft.sfxVolume === 0) sfxPreview.stop();
      else if (kind === 'sfx') void sfxPreview.play();
    },
    onChange: (next: typeof gameSettings) => {
      const wasMuted = gameSettings.musicMuted;
      applyGameSettings(next);
      // The game is paused behind the panel; redraw only when a setting changes.
      if (settingsOpen && loopStarted) renderScene();
      if (wasMuted && !gameSettings.musicMuted && userInteracted) playBackgroundMusic();
    },
    onOpen: pauseForPanel, onClose: resumeFromPanel
  });
  applyGameSettings(gameSettings, false);
}

const startPosition = new THREE.Vector3(0, 0, 40);
let loadingPct = 0;

function setIntroAllyBars(visible: boolean): void {
  alliedSquadron?.getCombatRoots().forEach(root => {
    const bar = root.getObjectByName('allied-health-bar');
    if (bar) bar.visible = visible;
  });
}

function cancelLevelIntro(): void {
  if (levelIntro) {
    const final = levelIntro.sequence.sample(levelIntro.sequence.duration);
    player.root.position.copy(final.position); player.root.quaternion.copy(final.quaternion);
    if (level === 2 && !levelIntro.wingmanAdded) alliedSquadron?.setEncounter(2, 1);
    resetFlightView(camera, player.root, smoothedLook, prevPlayerPos, CAMERA_RIG.cameraOffset, CAMERA_RIG.lookOffset);
  }
  levelIntro = null; afterIntroCameraReturn = null;
  setIntroAllyBars(true);
  introLight.visible = false;
}

function updateLevelIntro(delta: number): void {
  if (!levelIntro) return;
  const intro = levelIntro;
  intro.elapsed = Math.min(intro.sequence.duration, intro.elapsed + Math.max(0, delta));
  const view = intro.sequence.sample(intro.elapsed);
  player.root.position.copy(view.position); player.root.quaternion.copy(view.quaternion);
  if (view.showWingman && !intro.wingmanAdded) {
    alliedSquadron?.setEncounter(2, 1); intro.wingmanAdded = true;
    setIntroAllyBars(false);
  }
  camera.position.copy(view.cameraPosition); camera.up.set(0, 1, 0);
  smoothedLook.copy(view.lookTarget); camera.lookAt(smoothedLook);
  introLight.visible = true; introLight.position.copy(view.cameraPosition).add(new THREE.Vector3(0, 30, 0));
  introLight.target.position.copy(view.lookTarget);
  camera.fov = level === 2 ? WAVE_ARRIVAL_FOV : 52; camera.updateProjectionMatrix();
  if (view.phase === 'complete') { levelIntro = null; introLight.visible = false; afterIntroCameraReturn = intro.after; }
}

function setArrivalFocusFromEnemies(): void {
  presentedEnemyType = null;
  waveArrivalHoldUntil = 0;
  const roots = enemies.getEnemyRoots();
  followingWaveArrival = roots.length > 0;
  if (followingWaveArrival) {
    if (wreckCloseup) setWreckCloseup(false);
    if (deathStarCloseup) setCloseup(false);
    arrivalControlLocked = true;
    waveArrivalStarted = performance.now();
    waveArrivalDurationMs = Math.max(2300, Math.min(3000, enemies.getWaveApproachDuration() * 1000));
    const view = waveArrivalView(roots, player.root.position, 0, null, camera.aspect)!;
    waveArrivalCamera.copy(view.cameraPos);
    arrivalFocusTarget = view.lookTarget; arrivalFocusCamera = view.cameraPos; arrivalFocusUp = view.cameraUp;
    arrivalFocusUntil = waveArrivalStarted + waveArrivalDurationMs;
    camera.position.copy(view.cameraPos); camera.up.copy(view.cameraUp); camera.lookAt(view.lookTarget);
    waveArrivalFov = view.fov;
    smoothedLook.copy(view.lookTarget); camera.fov = view.fov; camera.updateProjectionMatrix();
    return;
  }
  if (!roots.length) {
    arrivalFocusTarget = destroyer ? destroyer.position.clone() : null;
    arrivalFocusCamera = null;
    arrivalFocusUp = null;
    arrivalFocusUntil = performance.now() + ARRIVAL_CAMERA_MS;
    return;
  }
  const centroid = roots.reduce((acc, obj) => acc.add(obj.position), new THREE.Vector3());
  centroid.multiplyScalar(1 / roots.length);
  arrivalFocusTarget = centroid;
  arrivalFocusCamera = null;
  arrivalFocusUp = null;
  arrivalFocusUntil = performance.now() + ARRIVAL_CAMERA_MS;
}

init();

loadingManager.onProgress = (_url, loaded, total) => {
  if (!loadingBarFill || !loadingEl || levelLoading) return;
  if (total > 0) {
    const pct = Math.min(100, (loaded / total) * 100);
    loadingPct = Math.max(loadingPct, pct); // never regress
    loadingBarFill.style.width = `${loadingPct}%`;
  }
};
loadingManager.onLoad = () => {
  if (levelLoading) return;
  loadingPct = 100;
  if (loadingBarFill) loadingBarFill.style.width = '100%';
};

async function init() {
  loadingShownAt = performance.now();
  document.body.classList.toggle('is-touch', IS_MOBILE);
  setRandomLoadingTip();
  toggleDevUi(false); // hide dev controls by default
  const sunPos = new THREE.Vector3(-13000, 1600, -9000); // further left, closer in front of planet
  // These assets have no ordering dependency; start loading them together.
  const coreAssets = Promise.all([
    loadEnvironment(loader, scene, ASSETS_PATH),
    !IS_MOBILE || IS_HIGH_END_MOBILE ? loadStarDestroyer(loader, scene, ASSETS_PATH) : Promise.resolve(null),
    spawnAsteroids(200),
    explosions.init(),
    player.loadModel(
      `${ASSETS_PATH}/x-wing-thruster-glow/scene.gltf`,
      new THREE.Euler(0.1745329, Math.PI / 12, -Math.PI / 18),
      0.9337123125,
      new THREE.Vector3(0, -2, 0)
    )
  ]);
  audioLoader.load(`${ASSETS_PATH}/xwing_shots.mp3`, buffer => {
    player.setFireSound(buffer);
    sfxPreview.setBuffer(buffer);
  });
  audioLoader.load(`${ASSETS_PATH}/tie-fighter-fire-1.mp3`, buffer => {
    enemyFireSound = buffer;
    setEnemyAudioIfReady();
  });
  audioLoader.load(`${ASSETS_PATH}/tie-arrival.ogg`, buffer => {
    enemyArrivalSound = buffer;
    setEnemyAudioIfReady();
  });
  audioLoader.load(`${ASSETS_PATH}/plasma_strike.mp3`, buffer => {
    player.setHitSound(buffer);
    enemyHitSound = buffer;
    if (!enemyFireSound) {
      enemyFireSound = buffer;
    }
    setEnemyAudioIfReady();
  });
  audioLoader.load(`${ASSETS_PATH}/shield_regeneration.mp3`, buffer => player.setShieldRegenSound(buffer));
  audioLoader.load(`${ASSETS_PATH}/xwing_boost.ogg`, buffer => player.setBoostSound(buffer));
  audioLoader.load(`${ASSETS_PATH}/torpedo-launch.wav`, buffer => torpedoLaunchSound.setBuffer(buffer));
  audioLoader.load(`${ASSETS_PATH}/xwing-turbo.wav`, buffer => player.setTurboSound(buffer));
  audioLoader.load(`${ASSETS_PATH}/xwing_accelerate.ogg`, buffer => player.setAccelerateSound(buffer));
  audioLoader.load(`${ASSETS_PATH}/xwing_pass.ogg`, buffer => player.setRollSound(buffer));
  audioLoader.load(`${ASSETS_PATH}/explosion-fx-2.ogg`, buffer => explosions.setSoundBuffer(buffer));
  [planet, destroyer] = await coreAssets;
  sun = (await createSun(scene, sunPos, 784, loader, ASSETS_PATH, planet)) as THREE.Mesh;
  mainSunLight = setupLights(scene, !IS_MOBILE, sunPos.clone().normalize());
  levelOneLightPosition.copy(mainSunLight.position);
  levelTwoSun = await createSun(scene, LEVEL_TWO_SUN_POSITION, 100);
  levelTwoSun.visible = false;
  prepareLevelTwoSun(levelTwoSun);
  const [storedCampaign, storedRanking] = await Promise.all([gameStore.load('waves'), gameStore.load('ranking')]);
  if (validateCampaign(storedCampaign).ok) campaignPlan = storedCampaign;
  activeRules = structuredClone(campaignPlan.maps[0].waves[0]);
  scorePanel = createScorePanel({ store: gameStore, entries: storedRanking ?? [] });
  setupSettings();
  updateDebugWaveOptions();
  loadBackgroundMusic();
  resetEnemyIcons([]); // enemy HUD appears when first wave spawns
  hideLoading();
  prevPlayerPos.copy(player.root.position);

  smoothedLook.copy(player.root.position).add(CAMERA_RIG.lookOffset);
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', devToggleHandler);
  bindToggles();
  loadingRetry?.addEventListener('click', () => { void startLevelTwo(); });
  loadingBack?.addEventListener('click', () => {
    if (levelTransition) return;
    if (loadingActions) loadingActions.hidden = true;
    void restartGame().finally(() => { levelLoading = false; hideLoading(); });
  });
  setupFullscreenToggle();
  onResize();
  renderScene(); // draw initial frame before gameplay starts
  showControlsModal();
}

function update() {
  const delta = clock.getDelta();
  const elapsed = Math.max(0, clock.getElapsedTime() - totalSettingsPause / 1000);
  const now = performance.now();
  updateEnemyCaption(now);
  player.setTurboAudioPaused(!gameStarted || settingsOpen || levelLoading || levelTransition || isWavePresentation());
  if (settingsOpen) return;
  if (levelLoading) return;
  const introWasActive = !!levelIntro;
  updateLevelIntro(delta);
  if (fpsEl && devUiVisible && delta > 0) {
    const fps = (1 / delta).toFixed(0);
    const speed = player.currentSpeed.toFixed(1);
    fpsEl.innerHTML = `${fps} fps<br/>${speed} u/s`;
  }

  if (arrivalControlLocked) player.pauseForPresentation(delta);
  else player.update(delta, inputController.state);
  if (level === 2) { capitalCollisions.snapshot(); capitalMotion.update(delta); }
  powerups.update({ delta, level, wave: activeWave, enabled: gameStarted && !player.isDestroyed() && !levelLoading && !levelTransition && !isWavePresentation(), previousPosition: prevPlayerPos });
  if (player.turboActive && powerups.turbo.remaining <= 0) player.setTurboActive(false);
  updateTurboHud();
  if (!arrivalControlLocked) player.updateBullets(delta, level === 2 ? hitPlayerDebris : undefined);
  if (gameStarted && !player.isDestroyed()) {
    if (level === 2 && !arrivalControlLocked && !freeFlight) wreckEnemyCollisions.snapshot(enemies);
    enemies.update(delta, player, camera, buildObstacles(), now, onPlayerHit, onEnemyDestroyed, showEnemyBars, alliedSquadron?.getCombatRoots(), level === 2, onAllyHit, arrivalControlLocked, level === 2 ? hitBattlefieldWreck : undefined, followingWaveArrival);
    if (level === 2 && !arrivalControlLocked && !freeFlight && gameStarted) wreckEnemyCollisions.resolve(enemies,
      (from: THREE.Vector3, to: THREE.Vector3, radius: number) => hitBattlefieldWreck(from, to, radius) || capitalCollisions.hitSegment(from, to, radius), onEnemyDestroyed);
    alliedSquadron?.update(delta, elapsed, arrivalControlLocked, level === 2 ? hitBattlefieldWreck : hitAllyProjectileAsteroid);
    if (followingWaveArrival) {
      const progress = (now - waveArrivalStarted) / waveArrivalDurationMs;
      const roots = enemies.getEnemyRoots();
      const phase = waveArrivalPhase({ level, now, arrivalEnd: waveArrivalStarted + waveArrivalDurationMs,
        holdUntil: waveArrivalHoldUntil, allArrived: enemies.hasWaveArrived(), hasShips: roots.length > 0 });
      waveArrivalHoldUntil = phase.holdUntil;
      arrivalFocusUntil = phase.focusUntil;
      const view = wavePresentationView({ roots, playerPosition: player.root.position, progress,
        cameraAnchor: waveArrivalCamera, aspect: camera.aspect, active: phase.active });
      if (view) {
        waveArrivalFov = view.fov;
        arrivalFocusTarget = view.lookTarget; arrivalFocusCamera = view.cameraPos; arrivalFocusUp = view.cameraUp;
      } else followingWaveArrival = false;
    }
    const typeFocusTarget = pendingFocusTypes.length && !followingWaveArrival && now >= arrivalFocusUntil
      ? enemies.triggerNewTypeFocus(now, ALPHA_FOCUS_MS, pendingFocusTypes)
      : null;
    if (typeFocusTarget) {
      pendingFocusTypes = pendingFocusTypes.filter(type => type !== typeFocusTarget.type);
      if (now < arrivalFocusUntil) {
        arrivalFocusQueued = typeFocusTarget;
      } else {
        presentedEnemyType = typeFocusTarget.type;
        arrivalFocusTarget = typeFocusTarget.lookTarget;
        arrivalFocusCamera = typeFocusTarget.cameraPos;
        arrivalFocusUp = typeFocusTarget.cameraUp;
        arrivalFocusUntil = now + ALPHA_FOCUS_MS;
      }
    }
    if (arrivalFocusQueued && now >= arrivalFocusUntil) {
      presentedEnemyType = arrivalFocusQueued.type;
      arrivalFocusTarget = arrivalFocusQueued.lookTarget;
      arrivalFocusCamera = arrivalFocusQueued.cameraPos;
      arrivalFocusUp = arrivalFocusQueued.cameraUp;
      arrivalFocusUntil = now + ALPHA_FOCUS_MS;
      arrivalFocusQueued = null;
    }
    const isPresenting = arrivalFocusTarget && arrivalFocusCamera && now < arrivalFocusUntil;
    showEnemyBars = !isPresenting;
  }
  updateEnemyCaption(now);
  updateCamera(delta);
  nebulaBackdrop.update();
  if (level === 2 && levelTwoSun) updateLevelTwoSunPosition(levelTwoSun, camera);
  player.updateFlames(elapsed * 2); // match prior timing scale
  player.updateModelSway(elapsed, delta);
  if (introWasActive) playerDrift.set(0, 0, 0);
  else playerDrift.copy(player.root.position).sub(prevPlayerPos);
  const playerVelocity = lastPlayerVelocity.copy(playerDrift).divideScalar(Math.max(delta, 0.0001));
  const playerForward = new THREE.Vector3(0, 0, -1).applyQuaternion(player.root.quaternion).normalize();
  spaceDust.update(delta, player.root.position, playerVelocity, playerForward);
  starfield.update(delta, playerDrift);
  if (level === 2 && battleTracers.group.visible) battleTracers.update(elapsed);
  if (level === 2) deathStarCharge?.update(elapsed);
  if (level === 2 && backgroundBattle) {
    backgroundBattle.update(elapsed, delta);
    if (gameStarted && !player.isDestroyed() && !arrivalControlLocked) backgroundBattle.hitPlayerBullets(player.bullets, delta);
  }
  if (level === 2 && capitalFire) capitalFire.update(elapsed, delta, { stationFireEnabled: activeWave > 0 && activeRules.barrage });
  if (level === 2) {
    debrisController.update(elapsed);
    destroyedCapital.update(elapsed);
    if (gameStarted && !player.isDestroyed() && !arrivalControlLocked && !freeFlight && !respawnGrace) {
      const wreck = debrisController.hitPlayer(prevPlayerPos, player.root.position, player.collisionRadius);
      if (wreck || destroyedCapital.hitSegment(prevPlayerPos, player.root.position, player.collisionRadius) ||
          capitalCollisions.hitSegment(prevPlayerPos, player.root.position, player.collisionRadius)) {
        explosions.trigger(wreck?.position ?? player.root.position, player.collisionRadius * 1.6);
        handlePlayerDestroyed(true);
        enemies.setActive(false);
      }
    }
  }
  if (level === 2 && ambientSquadrons) {
    ambientSquadrons.update(elapsed, delta);
    if (gameStarted && !player.isDestroyed() && !arrivalControlLocked) ambientSquadrons.hitPlayerBullets(player.bullets, delta);
  }
  cruiserAttack.update(delta, {
    enabled: level === 1 && activeWave > 0 && activeRules.barrage && gameStarted && !player.isDestroyed() && enemyFireEnabled && !freeFlight && !respawnGrace && (!resultModal || resultModal.classList.contains('hidden')),
    paused: arrivalControlLocked, previousPlayerPosition: prevPlayerPos, playerRadius: player.collisionRadius
  });
  capitalDefense.update(delta, {
    enabled: level === 2 && gameStarted && !player.isDestroyed() && !freeFlight && !respawnGrace && (!resultModal || resultModal.classList.contains('hidden')),
    paused: arrivalControlLocked, imperialEnabled: enemyFireEnabled && activeWave > 0 && activeRules.capitalDefense,
    stationWave: level === 2 ? activeWave : 0, stationEnabled: enemyFireEnabled && activeWave > 0 && activeRules.barrage
  });
  if (level === 1) {
    if (!arrivalControlLocked) {
      handleAsteroidBulletHits();
      if (!freeFlight) handleAsteroidCollisions(onEnemyDestroyed);
    }
  }
  updateSunHalo(level === 2 ? levelTwoSun : sun, camera, elapsed);
  prevPlayerPos.copy(player.root.position);
  if (planet) planet.rotation.y += delta * 0.005; // slower spin for backdrop planet
  updateCrosshair(delta);
  updateAllyDirectionIndicators();
  const landmarks: Array<{ position: THREE.Vector3; type: string }> = [];
  if (level === 1) {
    if (planet?.visible) landmarks.push({ position: planet.position, type: 'planet' });
    if (destroyer?.visible) landmarks.push({ position: destroyer.position, type: 'imperial' });
  } else {
    if (deathStar?.visible) landmarks.push({ position: deathStar.position, type: 'station' });
    if (destroyedCapital.wreck) landmarks.push({ position: destroyedCapital.wreck.group.position, type: 'wreck' });
    if (levelTwoDestroyer?.visible) for (const ship of levelTwoImperialShips ?? []) landmarks.push({ position: ship.position, type: 'imperial' });
    if (backgroundBattle?.group.visible) for (const ship of backgroundBattle.capitalShips) landmarks.push({ position: ship.position, type: 'rebel' });
    for (const [key, ship] of extraRebelShipStates) if (extraRebelShips.get(key)?.visible) landmarks.push({ position: ship.position, type: 'rebel' });
  }
  radar.update({ visible: gameSettings.radarVisible && gameStarted && !player.isDestroyed(), player: player.root,
    allies: alliedSquadron?.getIndicatorTargets().filter(target => target.active).map(target => target.root) ?? [],
    enemies: enemies.getEnemyRoots().filter(root => root.visible), landmarks, now });
  explosions.update(delta);
  explosionDebris.update(delta);

  hud.updateHealth(player.health, PLAYER_CONFIG.maxHealth);
  hud.updateSpeed(player.currentSpeed, PLAYER_CONFIG.baseSpeed, PLAYER_CONFIG.boostMultiplier, player.getBoostRegenRatio(), player.turboActive);

  renderScene();
}

function updateCamera(delta: number) {
  if (wreckCloseup && destroyedCapital.wreck) return;
  if (deathStarCloseup && deathStar) return;
  if (levelIntro) return;
  const rigOffsets = cameraRigController.getOffsets();
  const throttle = THREE.MathUtils.clamp(player.currentSpeed / (PLAYER_CONFIG.baseSpeed * PLAYER_CONFIG.boostMultiplier), 0, 1);

  // Pull camera back up to ~70% farther at max throttle.
  const basePullback = THREE.MathUtils.lerp(1, 1.7, throttle);
  const topSegment = THREE.MathUtils.clamp((throttle - 0.8) / 0.2, 0, 1);
  const cameraPullback = THREE.MathUtils.lerp(basePullback, basePullback * 2, topSegment); // double effect in last 20%
  const offset = tmpCamOffset.copy(rigOffsets.cameraOffset).multiplyScalar(cameraPullback);

  const desiredPosition = offset.applyQuaternion(player.root.quaternion).add(player.root.position);
  let cameraTargetPosition = desiredPosition;

  const now = performance.now();
  const flightLookTarget = tmpFlightLookTarget.copy(rigOffsets.lookOffset).applyQuaternion(player.root.quaternion).add(player.root.position);
  let lookTarget = tmpLookTarget.copy(flightLookTarget);
  if (arrivalFocusTarget && now < arrivalFocusUntil) {
    if (arrivalFocusCamera) {
      cameraTargetPosition = arrivalFocusCamera;
    }
    if (arrivalFocusUp) {
      camera.up.copy(arrivalFocusUp);
    } else {
      camera.up.set(0, 1, 0);
    }
    lookTarget = tmpLookTarget.copy(arrivalFocusTarget);
    if (arrivalFocusCamera) {
      presentationKeyLight.visible = true;
      presentationFillLight.visible = true;
      presentationRimLight.visible = true;
      presentationKeyLight.intensity = 3.2;
      presentationFillLight.intensity = 0.2;
      presentationRimLight.intensity = 0.7;
      presentationKeyLight.position.copy(lookTarget).add(new THREE.Vector3(0, 320, 30));
      presentationKeyLight.target.position.copy(lookTarget);
      presentationFillLight.position.copy(lookTarget).add(new THREE.Vector3(120, 40, 80));
      presentationRimLight.position.copy(lookTarget).add(new THREE.Vector3(0, 60, -160));
    } else {
      presentationKeyLight.visible = false;
      presentationFillLight.visible = false;
      presentationRimLight.visible = false;
      presentationKeyLight.intensity = 0;
      presentationFillLight.intensity = 0;
      presentationRimLight.intensity = 0;
    }
  } else {
    camera.up.set(0, 1, 0);
    presentationKeyLight.visible = false;
    presentationFillLight.visible = false;
    presentationRimLight.visible = false;
    presentationKeyLight.intensity = 0;
    presentationFillLight.intensity = 0;
    presentationRimLight.intensity = 0;
  }
  const focusing = !!arrivalFocusTarget && now < arrivalFocusUntil;
  if (!focusing && !arrivalControlLocked) carryFlightCamera(camera.position, smoothedLook, player.root.position, prevPlayerPos);
  const followBlend = followingWaveArrival && focusing
    ? 1 : (focusing || arrivalControlLocked ? presentationBlend(delta) : flightCameraBlend(.12, delta));
  camera.position.lerp(cameraTargetPosition, followBlend);
  // A close-up can move the camera a long way in one frame.  Interpolating a
  // world-space look point separately may leave it hundreds of units behind
  // the subject, so keep the subject centered throughout that camera move.
  if (focusing && arrivalFocusCamera) smoothedLook.copy(lookTarget);
  else smoothedLook.lerp(lookTarget, focusing || arrivalControlLocked ? Math.max(.2, followBlend) : flightCameraBlend(.2, delta));
  camera.lookAt(smoothedLook);

  // Dynamic FOV tied to throttle
  const baseFov = mobileFlightFov(70, camera.aspect, IS_MOBILE);
  const waveZoom = followingWaveArrival && now < arrivalFocusUntil;
  const targetFov = waveZoom ? waveArrivalFov : THREE.MathUtils.lerp(baseFov, baseFov + 10, throttle);
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, focusing || arrivalControlLocked ? followBlend : flightCameraBlend(.1, delta));
  if (waveZoom) camera.fov = Math.max(camera.fov, targetFov);
  if (arrivalControlLocked && !focusing && !arrivalFocusQueued && flightCameraSettled(camera, desiredPosition, smoothedLook, flightLookTarget, targetFov)) {
    camera.position.copy(desiredPosition); smoothedLook.copy(flightLookTarget); camera.lookAt(smoothedLook);
    camera.fov = targetFov; arrivalControlLocked = false;
    const after = afterIntroCameraReturn; afterIntroCameraReturn = null;
    if (after) { setIntroAllyBars(true); after(); }
  }
  camera.updateProjectionMatrix();

}

function updateCrosshair(delta: number) {
  if (!crosshairEl) return;
  crosshairEl.style.visibility = arrivalControlLocked ? 'hidden' : '';
  const projBase = projectCrosshair(player.root, camera);
  torpedoes.update({delta, enabled: gameStarted && torpedoAccess && !player.isDestroyed() && !freeFlight && !levelLoading && !levelTransition && !settingsOpen && !isWavePresentation(),
    crosshair: projBase, width: window.innerWidth, height: window.innerHeight});
  updateTorpedoHud();
  if (arrivalControlLocked) return;
  let aim = projBase;
  if (torpedoes.reticleTarget) {
    const target = torpedoes.reticleTarget.clone().project(camera);
    if (target.z >= -1 && target.z <= 1) { target.x = THREE.MathUtils.clamp(target.x, -.96, .96); target.y = THREE.MathUtils.clamp(target.y, -.96, .96); aim = target; }
  }
  const baseX = ((aim.x + 1) / 2) * 100;
  const baseY = ((-aim.y + 1) / 2) * 100;
  crosshairEl.style.left = `${baseX}%`;
  crosshairEl.style.top = `${baseY}%`;
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function createRenderer(isMobile: boolean): THREE.WebGLRenderer {
  const webgl = new THREE.WebGLRenderer({
    antialias: !isMobile,
    powerPreference: isMobile ? 'low-power' : 'high-performance'
  });
  webgl.setSize(window.innerWidth, window.innerHeight);
  webgl.setPixelRatio(isMobile ? 1 : Math.min(2, window.devicePixelRatio));
  webgl.outputColorSpace = THREE.SRGBColorSpace;
  webgl.shadowMap.enabled = !isMobile;
  webgl.toneMapping = THREE.ACESFilmicToneMapping;
  webgl.toneMappingExposure = 1.1;
  document.body.appendChild(webgl.domElement);
  return webgl;
}

function createScene(): THREE.Scene {
  const newScene = new THREE.Scene();
  newScene.background = new THREE.Color(0x000000);
  newScene.fog = new THREE.FogExp2(0x000000, 0.001);
  return newScene;
}


function playBackgroundMusic() {
  levelMusic.play(userInteracted);
}

const resumeMusicOnInteract = () => {
  userInteracted = true;
  loadBackgroundMusic();
  playBackgroundMusic();
};

function addGestureListeners() {
  gestureEvents.forEach(evt => {
    window.addEventListener(evt, resumeMusicOnInteract, { passive: true });
  });
}

function removeGestureListeners() {
  gestureEvents.forEach(evt => {
    window.removeEventListener(evt, resumeMusicOnInteract);
  });
}

addGestureListeners();
// Music can remove its own gesture listeners after playback starts; game SFX
// need an independent unlock, including a retry after browser interruption.
const unlockGameAudio = createAudioUnlock(listener.context);
for (const event of [...gestureEvents, 'keydown']) window.addEventListener(event, unlockGameAudio, { passive: true });

function loadBackgroundMusic() {
  levelMusic.start();
}

function hideLoading() {
  if (!loadingEl || loadingHidden) return;
  const elapsed = performance.now() - loadingShownAt;
  const delay = Math.max(0, MIN_LOADING_MS - elapsed);
  loadingHideTimer = window.setTimeout(() => {
    if (loadingHidden || levelLoading) return;
    loadingEl.classList.add('hidden');
    loadingHidden = true;
    loadingHideTimer = null;
  }, delay);
}

function setRandomLoadingTip(): void {
  if (!loadingTipEl || !LOADING_TIPS.length) return;
  const tip = LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)];
  loadingTipEl.textContent = tip;
}

function showControlsModal() {
  if (!controlsModal || !controlsCloseBtn) return;
  controlsModal.classList.remove('hidden');
  controlsCloseBtn.addEventListener('click', () => {
    controlsModal.classList.add('hidden');
    startGame();
  });
}

function onPlayerHit(damageMultiplier: number = 1): void {
  if (immortal || freeFlight || arrivalControlLocked || respawnGrace) return;
  const damage = PLAYER_CONFIG.maxHealth * 0.05 * damageMultiplier; // 1/20th of max
  const destroyed = player.takeDamage(damage);
  if (destroyed) {
    handlePlayerDestroyed();
  }
}

function buildObstacles(): Obstacle[] {
  const list: Obstacle[] = [{ position: player.root.position, radius: player.collisionRadius + 10 }];
  if (planet && level === 1) {
    list.push({ position: planet.position, radius: 1200 });
  }
  if (destroyer && level === 1) {
    list.push({ position: destroyer.position, radius: 420 });
  }
  if (level === 1) asteroids.forEach(ast => list.push({ position: ast.mesh.position, radius: ast.radius + 8, hazard: true }));
  if (level === 2) appendRenderedDebrisObstacles(list, debrisController.field);
  return list;
}

function resetEnemyIcons(types: EnemyType[]): void {
  if (enemyIconsContainer) {
    enemyIconsContainer.style.display = types.length ? 'flex' : 'none';
  }
  enemiesTotal = types.length;
  enemiesDestroyed = 0;
  pendingFocusTypes = presentationTypes(level, types, seenEnemyTypes);
  pendingFocusTypes.forEach(type => seenEnemyTypes.add(type));
  if (!enemyIconsEl) return;
  enemyIconsEl.innerHTML = '';
  types.forEach(type => {
    const icon = document.createElement('div');
    icon.className = 'enemy-icon';
    if (type === EnemyType.Interceptor) {
      icon.classList.add('interceptor');
    } else if (type === EnemyType.AlphaWing) {
      icon.classList.add('alpha');
    } else if (type === EnemyType.Shuttle) {
      icon.classList.add('shuttle');
    }
    enemyIconsEl.appendChild(icon);
  });
}

function markEnemyDestroyed(type: EnemyType): void {
  if (!enemyIconsEl || !enemiesTotal) return;
  const selector = type === EnemyType.Interceptor ? '.enemy-icon.interceptor:not(.down)'
    : type === EnemyType.AlphaWing ? '.enemy-icon.alpha:not(.down)'
    : type === EnemyType.Shuttle ? '.enemy-icon.shuttle:not(.down)'
    : '.enemy-icon:not(.interceptor):not(.alpha):not(.shuttle):not(.down)';
  const icon = enemyIconsEl.querySelector(selector) as HTMLElement | null;
  if (icon) {
    icon.classList.add('down');
  } else {
    const fallback = enemyIconsEl.querySelector('.enemy-icon:not(.down)') as HTMLElement | null;
    fallback?.classList.add('down');
  }
  enemiesDestroyed = Math.min(enemiesDestroyed + 1, enemiesTotal);
}

function onEnemyDestroyed(type: EnemyType): void {
  if (freeFlight) return;
  markEnemyDestroyed(type);
  if (enemies.getCount() === 0 && !winPending && !player.isDestroyed()) {
    advanceWave();
  }
}
function onPlayerTorpedoDestroyed(type: EnemyType): void { runStats.kill(); onEnemyDestroyed(type); }

function configuredWave(map: number, number: number) { return plannedWave(campaignPlan, map, number); }
async function resetConfiguredEnemies(map: number, rule: typeof activeRules): Promise<boolean> {
  if (rule.torpedoes) await prepareTorpedoes();
  return enemies.reset(rule.fighters, player, map === 1 ? destroyer?.position : undefined,
    rule.interceptors, rule.advanced > 0, map === 2 ? EnemyType.Patrol : EnemyType.Fighter,
    map === 2, map === 2 ? getDeathStarApproach() : undefined, rule.shuttles > 0,
    encounterTypes(rule, map) as EnemyType[]);
}
function activateWaveRules(map: number, rule: typeof activeRules): void {
  activeRules = structuredClone(rule);
  setTorpedoAccess(rule.torpedoes);
  enemies.setFireEnabled(enemyFireEnabled && rule.enemyFire);
}

function ensureAlliedSquadron(): void {
  if (alliedSquadron || !player.model) return;
  alliedSquadron = createAlliedSquadron({
    scene, player: player.root, model: player.model,
    maxHealth: PLAYER_CONFIG.maxHealth,
    getTargets: () => enemies.getAllyTargets(),
    hitTarget: (target: THREE.Object3D, _pilot: number, impact: THREE.Vector3) => enemies.hitByAlly(target, onEnemyDestroyed, impact),
    createEffects: (root: THREE.Object3D) => player.createAlliedEffects(root),
    camera, onStatusChange: updateAllyIcons,
    onDestroyed: (position: THREE.Vector3, velocity: THREE.Vector3) => {
      explosions.trigger(position, 13);
      explosionDebris.spawn(position, 8, velocity, 'x-wing');
    }
  });
}

function startGame(): void {
  cancelLevelIntro();
  cruiserAttack.reset();
  activeWave = 0;
  explosionDebris.clear();
  void explosionDebris.preload();
  arrivalControlLocked = false;
  arrivalFocusUntil = 0; followingWaveArrival = false; arrivalFocusTarget = null; arrivalFocusCamera = null; arrivalFocusUp = null; arrivalFocusQueued = null;
  seenEnemyTypes.clear();
  pendingFocusTypes = [];
  forcedNextWave = null;
  if (nextWaveBtn) {
    nextWaveBtn.textContent = 'Nastepna fala: AUTO';
    nextWaveBtn.classList.remove('active');
  }
  gameStarted = true;
  if (!loopStarted) {
    clock.start(); // reset delta so first frame isn't huge
    renderer.setAnimationLoop(update);
    loopStarted = true;
  }
  clearWinTimer();
  enemies.setActive(false);
  enemies.setFireEnabled(false);
  if (firstWaveTimer !== null) {
    waveScheduler.clear(firstWaveTimer);
  }
  const firstSequence = debugWaveSequence;
  const queueFirstWave = () => { if (!freeFlight && firstSequence === debugWaveSequence && level === 1 && gameStarted)
    firstWaveTimer = waveScheduler.set(async () => {
    firstWaveTimer = null;
    const rule = configuredWave(1, 1); if (!rule) return;
    if (!await resetConfiguredEnemies(1, rule)) return;
    await waitForSettingsClose();
    if (freeFlight || firstSequence !== debugWaveSequence || level !== 1 || !gameStarted || player.isDestroyed()) return;
    activeWave = 1;
    activateWaveRules(1, rule);
    if (rule.wingmen) ensureAlliedSquadron();
    alliedSquadron?.setEncounter(1, 1, rule.wingmen);
    resetEnemyIcons(enemies.getEnemyTypes());
    enemies.setActive(true);
    enemies.setFireEnabled(enemyFireEnabled && rule.enemyFire);
    setArrivalFocusFromEnemies();
    }, firstRule.delaySeconds * 1000);
  };
  if (resultModal) resultModal.classList.add('hidden');
  winPending = false;
  wave = 1;
  const firstRule = configuredWave(1, 1)!;
  activeRules = structuredClone(firstRule); setTorpedoAccess(firstRule.torpedoes, true);
  if (firstRule.wingmen) ensureAlliedSquadron();
  alliedSquadron?.setEncounter(1, 1, firstRule.wingmen);
  const planetTarget = planet?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, -2000, -12000);
  player.root.quaternion.copy(firstLevelStartQuaternion(player.root.position, planetTarget));
  resetFlightView(camera, player.root, smoothedLook, prevPlayerPos, CAMERA_RIG.cameraOffset, CAMERA_RIG.lookOffset);
  queueFirstWave();
}

function showResult(text: string, isLoss: boolean): void {
  cruiserAttack.reset();
  lastResultWasLoss = isLoss;
  if (!resultModal || !resultMessage) return;
  resultMessage.textContent = text;
  scorePanel?.show(runStats.result(!isLoss));
  resultModal.classList.remove('hidden');
  if (resultRetryBtn) {
    resultRetryBtn.style.display = 'block';
    resultRetryBtn.textContent = isLoss ? 'Powtórz mapę' : 'Zagraj ponownie';
  }
  if (resultCampaignBtn) resultCampaignBtn.hidden = !isLoss;
  enemies.setActive(false);
  enemies.setFireEnabled(false);
  if (firstWaveTimer !== null) {
    waveScheduler.clear(firstWaveTimer);
    firstWaveTimer = null;
  }
}

function clearWinTimer(): void {
  debugWaveSequence++;
  pendingRespawn?.cancel(); pendingRespawn = null; respawnGrace = false;
  if (winTimer !== null) {
    waveScheduler.clear(winTimer);
    winTimer = null;
  }
  if (regenTimer !== null) {
    waveScheduler.clear(regenTimer);
    regenTimer = null;
  }
  if (allyReinforcementTimer !== null) {
    waveScheduler.clear(allyReinforcementTimer);
    allyReinforcementTimer = null;
  }
}

function bindToggles(): void {
  const freeFlightBtn = document.getElementById('toggle-free-flight') as HTMLButtonElement | null;
  freeFlightBtn?.addEventListener('click', () => {
    if (player.isDestroyed()) return;
    freeFlight = !freeFlight;
    freeFlightBtn.classList.toggle('active', freeFlight);
    freeFlightBtn.setAttribute('aria-pressed', String(freeFlight));
    freeFlightBtn.textContent = freeFlight ? 'Swobodny lot: ON' : 'Swobodny lot: OFF';
    if (freeFlight) {
      cancelLevelIntro();
      clearWinTimer();
      if (firstWaveTimer !== null) { waveScheduler.clear(firstWaveTimer); firstWaveTimer = null; }
      enemies.cancelPendingReset();
      enemies.setFireEnabled(false); enemies.setFreeFlight(true);
      cruiserAttack.reset();
      arrivalControlLocked = false; arrivalFocusUntil = 0; followingWaveArrival = false;
      arrivalFocusTarget = null; arrivalFocusCamera = null; arrivalFocusUp = null; arrivalFocusQueued = null;
      pendingFocusTypes = []; showEnemyBars = true;
      if (enemyIconsContainer) enemyIconsContainer.style.display = 'none';
      setDebugFeedback('Swobodny lot: walka i fale wstrzymane.');
    } else {
      enemies.setFreeFlight(false);
      if (gameStarted && !player.isDestroyed() && !levelLoading && !levelTransition) {
        if (enemies.getCount()) {
          enemies.setActive(true); enemies.setFireEnabled(enemyFireEnabled && activeRules.enemyFire);
          if (enemyIconsContainer) enemyIconsContainer.style.display = 'flex';
        } else {
          void jumpToDebugWave(wave);
        }
      }
      setDebugFeedback('Swobodny lot wyłączony; walka wznowiona.');
    }
  });
  if (immortalityBtn) {
    immortalityBtn.addEventListener('click', () => {
      immortal = !immortal;
      immortalityBtn.classList.toggle('active', immortal);
      immortalityBtn.textContent = immortal ? 'Niesmiertelnosc: ON' : 'Niesmiertelnosc: OFF';
    });
    immortalityBtn.textContent = 'Niesmiertelnosc: OFF';
    immortalityBtn.classList.remove('active');
  }

  if (enemyFireBtn) {
    enemyFireBtn.addEventListener('click', () => {
      const active = enemyFireBtn.classList.toggle('active');
      enemyFireEnabled = active;
      enemyFireBtn.textContent = active ? 'Ogien Wrogow: ON' : 'Ogien Wrogow: OFF';
      enemies.setFireEnabled(active && activeRules.enemyFire);
    });
    enemyFireBtn.textContent = 'Ogien Wrogow: ON';
    enemyFireBtn.classList.add('active');
  }

  if (enemyExplosionBtn) {
    enemyExplosionBtn.addEventListener('click', () => {
      const before = enemies.getCount();
      const type = enemies.debugExplodeOne();
      if (enemies.getCount() < before && type) {
        onEnemyDestroyed(type);
      }
    });
  }

  if (asteroidHighlightBtn) {
    asteroidHighlightBtn.addEventListener('click', () => {
      highlightAsteroids = !highlightAsteroids;
      asteroidHighlightBtn.classList.toggle('active', highlightAsteroids);
      asteroidHighlightBtn.textContent = highlightAsteroids ? 'Podswietl asteroidy: ON' : 'Podswietl asteroidy: OFF';
      applyAsteroidHighlight(highlightAsteroids);
    });
    asteroidHighlightBtn.textContent = 'Podswietl asteroidy: OFF';
  }

  if (asteroidExplosionBtn) {
    asteroidExplosionBtn.addEventListener('click', () => {
      const idx = getNearestAsteroidInView(camera);
      if (idx === -1) return;
      const ast = asteroids[idx];
      explosions.trigger(ast.mesh.position, ast.radius * 1.4, undefined, { scaleMultiplier: 1 / 3, intensity: 1 });
      removeAsteroid(idx);
    });
  }

  if (resultRetryBtn) {
    resultRetryBtn.addEventListener('click', () => {
      if (resultRetryLevel(level, lastResultWasLoss) === 2) { runStats.reset(); lives.reset(); updateLivesHud(); void startLevelTwo(); }
      else void restartGame();
    });
  }

  if (resultCampaignBtn) {
    resultCampaignBtn.addEventListener('click', () => { void restartGame(); });
  }

  if (musicToggleBtn) {
    musicToggleBtn.addEventListener('click', () => {
      applyGameSettings({ ...gameSettings, musicMuted: !gameSettings.musicMuted });
      settingsPanel?.setSettings(gameSettings);
      if (!gameSettings.musicMuted && userInteracted) playBackgroundMusic();
    });
  }

  if (deathStarCloseupBtn) {
    deathStarCloseupBtn.addEventListener('click', () => {
      if (level !== 2 || !deathStar) return;
      setCloseup(!deathStarCloseup);
    });
  }
  if (levelTwoBtn) {
    levelTwoBtn.addEventListener('click', () => { void startLevelTwo(); });
  }
  if (nextWaveBtn && nextWaveSelect) {
    nextWaveBtn.addEventListener('click', () => {
      const value = Number.parseInt(nextWaveSelect.value, 10);
      if (Number.isNaN(value)) return;
      forcedNextWave = Math.max(1, Math.min(campaignPlan.maps[level - 1].waves.length, value));
      nextWaveBtn.textContent = `Nastepna fala: ${forcedNextWave}`;
      nextWaveBtn.classList.add('active');
    });
    nextWaveBtn.textContent = 'Nastepna fala: AUTO';
    nextWaveBtn.classList.remove('active');
  }
  bindExtraDebugControls();
}

function setDebugFeedback(text: string): void {
  if (debugFeedback) debugFeedback.textContent = text;
}

function setWreckCloseup(enabled: boolean): boolean {
  const wreck = destroyedCapital.wreck;
  if (enabled && (level !== 2 || !wreck || arrivalControlLocked)) return false;
  if (enabled && deathStarCloseup) setCloseup(false);
  wreckCloseup = enabled && level === 2 && !!wreck;
  if (wreckViewBtn) {
    wreckViewBtn.textContent = wreckCloseup ? 'Powrot do lotu (gra trwa)' : 'Zblizenie wraku (gra trwa)';
    wreckViewBtn.classList.toggle('active', wreckCloseup);
  }
  if (wreckCloseup && wreck) {
    const model = wreck.group.getObjectByName('destroyed-capital-model');
    const offset = new THREE.Vector3(0, 2000, 5300);
    if (model?.parent) offset.applyQuaternion(model.parent.quaternion);
    camera.position.copy(wreck.group.position).add(offset);
    camera.up.set(0, 1, 0); camera.lookAt(wreck.group.position);
    camera.fov = 35; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  } else {
    camera.fov = 70; camera.updateProjectionMatrix();
    resetFlightView(camera, player.root, smoothedLook, prevPlayerPos, CAMERA_RIG.cameraOffset, CAMERA_RIG.lookOffset);
  }
  return true;
}

async function jumpToDebugWave(requested: number): Promise<boolean> {
  const currentLevel = level, encounter = configuredWave(currentLevel, requested);
  if (freeFlight || !encounter || !gameStarted || player.isDestroyed() || levelTransition) return false;
  cancelLevelIntro();
  clearWinTimer();
  const sequence = debugWaveSequence;
  if (firstWaveTimer !== null) { waveScheduler.clear(firstWaveTimer); firstWaveTimer = null; }
  enemies.cancelPendingReset(); enemies.setActive(false); winPending = false;
  arrivalControlLocked = false;
  arrivalFocusUntil = 0; followingWaveArrival = false; arrivalFocusTarget = null; arrivalFocusCamera = null; arrivalFocusUp = null; arrivalFocusQueued = null;
  const required = encounter.wingmen;
  if (required) ensureAlliedSquadron();
  if (required && alliedSquadron) {
    const status = alliedSquadron.getStatus();
    const waitingForArrival = status.length < required || status.slice(0, required).some(ship => !ship.alive || ship.arriving);
    alliedSquadron.setEncounter(currentLevel, requested, required);
    if (waitingForArrival) {
      if (!await enemies.reset(0, player, undefined, 0, false, currentLevel === 2 ? EnemyType.Patrol : EnemyType.Fighter, currentLevel === 2, currentLevel === 2 ? getDeathStarApproach() : undefined)) return false;
      resetEnemyIcons([]);
      await new Promise(resolve => waveScheduler.set(resolve, ALLY_REINFORCEMENT_LEAD_MS));
      if (sequence !== debugWaveSequence || level !== currentLevel || !gameStarted || player.isDestroyed()) return false;
    }
  } else alliedSquadron?.setEncounter(currentLevel, requested, 0);
  const ready = await resetConfiguredEnemies(currentLevel, encounter);
  await waitForSettingsClose();
  if (!ready || sequence !== debugWaveSequence || level !== currentLevel || !gameStarted || player.isDestroyed()) return false;
  wave = requested; activeWave = requested; forcedNextWave = null;
  activateWaveRules(currentLevel, encounter);
  if (nextWaveBtn) { nextWaveBtn.textContent = 'Nastepna fala: AUTO'; nextWaveBtn.classList.remove('active'); }
  arrivalFocusUntil = 0; followingWaveArrival = false; arrivalFocusTarget = null; arrivalFocusCamera = null; arrivalFocusUp = null; arrivalFocusQueued = null;
  resetEnemyIcons(enemies.getEnemyTypes());
  enemies.setActive(true); enemies.setFireEnabled(enemyFireEnabled && encounter.enemyFire);
  setArrivalFocusFromEnemies();
  return true;
}

function bindExtraDebugControls(): void {
  const actions = createDebugActions({ player, maxHealth: PLAYER_CONFIG.maxHealth, getLevel: () => level, getWave: () => wave,
    getAllies: () => alliedSquadron, getEnemies: () => enemies, onEnemyDestroyed,
    damagePlayer: (damage: number) => { if (!freeFlight && player.takeDamage(damage)) handlePlayerDestroyed(); },
    torpedoes, onTorpedoesChanged: updateTorpedoHud });
  const bindAction = (id: string, action: () => boolean, success: string, unavailable: string) => {
    document.getElementById(id)?.addEventListener('click', () => {
      if (!gameStarted) { setDebugFeedback('Najpierw rozpocznij grę.'); return; }
      setDebugFeedback(action() ? success : unavailable);
    });
  };
  bindAction('debug-damage-player', actions.damagePlayer, 'Gracz otrzymał 25% obrażeń; debug pomija nieśmiertelność.', 'Gracz nie jest aktywny.');
  bindAction('debug-heal-player', actions.healPlayer, 'Gracz został naprawiony.', 'Gracz nie jest aktywny.');
  bindAction('debug-damage-ally', actions.damageAlly, 'Skrzydłowy otrzymał obrażenia.', 'Brak aktywnego skrzydłowego na poziomie 2.');
  bindAction('debug-renew-allies', actions.renewAllies, 'Asysta została odnowiona.', 'Asysta jest dostępna na poziomie 2.');
  bindAction('debug-damage-enemy', actions.damageEnemy, 'Pierwszy aktywny wróg został trafiony.', 'Brak aktywnych wrogów.');
  bindAction('debug-reset-torpedoes', actions.resetTorpedoes, 'Torpedy uzupełnione: 2 z 2.', 'Torpedy są dostępne dla aktywnego gracza na drugiej mapie.');
  document.getElementById('debug-level-one')?.addEventListener('click', () => {
    if (levelTransition) { setDebugFeedback('Poczekaj na zakończenie zmiany poziomu.'); return; }
    setDebugFeedback('Restart poziomu 1...');
    void restartGame().then(() => setDebugFeedback('Poziom 1 uruchomiony.')).catch(() => setDebugFeedback('Nie udało się uruchomić poziomu 1.'));
  });
  wreckViewBtn?.addEventListener('click', () => {
    if (!setWreckCloseup(!wreckCloseup)) { setDebugFeedback('Wrak jeszcze się nie załadował.'); return; }
    setDebugFeedback(wreckCloseup ? 'Widok wraku włączony; gra nadal trwa.' : 'Powrót do widoku lotu.');
  });
  const electricBtn = document.getElementById('debug-electric') as HTMLButtonElement | null;
  let electricEnabled = true;
  electricBtn?.addEventListener('click', () => {
    electricEnabled = !electricEnabled; setElectricEffectsEnabled(electricEnabled);
    electricBtn.classList.toggle('active', electricEnabled); electricBtn.setAttribute('aria-pressed', String(electricEnabled));
    electricBtn.textContent = `Wyładowania: ${electricEnabled ? 'ON' : 'OFF'}`;
    setDebugFeedback(`Wyładowania ${electricEnabled ? 'włączone' : 'wyłączone'}.`);
  });
  const wreckFireBtn = document.getElementById('debug-wreck-fire') as HTMLButtonElement | null;
  let wreckFireEnabled = true;
  wreckFireBtn?.addEventListener('click', () => {
    wreckFireEnabled = !wreckFireEnabled; destroyedCapital.setFireEnabled(wreckFireEnabled);
    wreckFireBtn.classList.toggle('active', wreckFireEnabled); wreckFireBtn.setAttribute('aria-pressed', String(wreckFireEnabled));
    wreckFireBtn.textContent = `Ogień wraku: ${wreckFireEnabled ? 'ON' : 'OFF'}`;
    setDebugFeedback(`Ogień wraku ${wreckFireEnabled ? 'włączony' : 'wyłączony'}.`);
  });
  const jumpBtn = document.getElementById('debug-jump-wave') as HTMLButtonElement | null;
  jumpBtn?.addEventListener('click', async () => {
    const requested = Number(nextWaveSelect?.value);
    if (!configuredWave(level, requested) || !gameStarted || player.isDestroyed() || levelTransition) { setDebugFeedback('Wybierz dostępną falę podczas gry.'); return; }
    jumpBtn.disabled = true; setDebugFeedback(`Ładowanie fali ${requested}...`);
    try { setDebugFeedback(await jumpToDebugWave(requested) ? `Fala ${requested} uruchomiona.` : 'Nie udało się uruchomić fali.'); }
    catch (error) { console.warn('Debug wave failed:', error); setDebugFeedback('Błąd ładowania fali.'); }
    finally { jumpBtn.disabled = false; }
  });
}

function handlePlayerDestroyed(skipExplosion: boolean = false): void {
  if (freeFlight || !gameStarted || !lives.lose()) return;
  runStats.death();
  const retryLevel = level, retryWave = wave;
  explosionDebris.spawn(player.root.position, player.collisionRadius, lastPlayerVelocity, 'x-wing');
  updateLivesHud();
  cancelLevelIntro();
  resetPowerups();
  torpedoes.clearShots();
  arrivalControlLocked = false;
  followingWaveArrival = false; arrivalFocusUntil = 0; waveArrivalHoldUntil = 0;
  arrivalFocusTarget = null; arrivalFocusCamera = null; arrivalFocusUp = null; arrivalFocusQueued = null;
  pendingFocusTypes = []; presentedEnemyType = null;
  if (!player.isDestroyed()) {
    player.destroy();
  }
  if (!skipExplosion) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(player.root.quaternion);
    explosions.trigger(player.root.position, player.collisionRadius * 1.6, forward);
  }
  enemies.setFireEnabled(false);
  enemies.setActive(false);
  enemies.cancelPendingReset();
  alliedSquadron?.setEncounter(1, 1);
  gameStarted = false;
  clearWinTimer();
  if (firstWaveTimer !== null) { waveScheduler.clear(firstWaveTimer); firstWaveTimer = null; }
  if (lives.remaining === 0) { showResult('Przegrana', true); return; }
  resetEnemyIcons([]);
  enemies.getEnemyRoots().forEach(root => { root.visible = false; });
  enemies.getProjectileMeshes().forEach(projectile => { projectile.visible = false; });
  showPickupNotice(`Utracono życie · pozostało ${lives.remaining}`);
  const sequence = debugWaveSequence;
  const isValid = () => sequence === debugWaveSequence && level === retryLevel && lives.remaining > 0 && !freeFlight;
  respawnGrace = true;
  pendingRespawn = scheduleWaveRetry({ scheduler: waveScheduler, isValid,
    onRespawn: async () => {
      if (!await enemies.reset(0, player)) throw new Error('Nie udało się oczyścić poprzedniej fali');
      await waitForSettingsClose();
      if (!isValid()) return false;
      player.reset(); setTorpedoAccess(!!configuredWave(level, retryWave)?.torpedoes, true);
      if (level === 2 && deathStar) moveFlightTowardBackdrop(player.root, deathStar, DEATH_STAR_REFERENCE_POSITION);
      resetFlightView(camera, player.root, smoothedLook, prevPlayerPos, CAMERA_RIG.cameraOffset, CAMERA_RIG.lookOffset);
      if (!lives.revive()) return false;
      gameStarted = true;
      if (configuredWave(level, retryWave)?.wingmen) ensureAlliedSquadron();
      alliedSquadron?.setEncounter(level, retryWave, configuredWave(level, retryWave)?.wingmen ?? 0);
      showPickupNotice('Statek odrodzony · fala wróci za 5 s');
      return true;
    },
    onWave: async () => {
      respawnGrace = false;
      const retry = jumpToDebugWave(retryWave);
      const retrySequence = debugWaveSequence;
      try {
        if (!await retry && debugWaveSequence === retrySequence && gameStarted && level === retryLevel && !player.isDestroyed()) throw new Error('Nie udało się wznowić fali');
      } catch (error) {
        if (debugWaveSequence !== retrySequence) return;
        console.error('Wave retry failed:', error); gameStarted = false;
        showResult('Nie udało się wznowić fali', true);
      }
    },
    onError: (error: unknown) => {
      console.error('Respawn failed:', error); respawnGrace = false; gameStarted = false;
      showResult('Nie udało się odrodzić statku', true);
    }
  });
}

function handleVictory(): void {
  if (freeFlight) return;
  cancelLevelIntro();
  resetPowerups();
  torpedoes.clearShots();
  arrivalControlLocked = false;
  winPending = false;
  alliedSquadron?.setEncounter(1, 1);
  clearWinTimer();
  showResult('Zwyciestwo', false);
}

function scheduleNextWave(rule: typeof activeRules): void {
  clearWinTimer();
  const sequence = debugWaveSequence, scheduledLevel = level, scheduledWave = wave;
  const waveDelayMs = rule.delaySeconds * 1000;
  const regenLeadMs = 3000;
  const allyDelay = rule.wingmen ? Math.max(0, waveDelayMs - ALLY_REINFORCEMENT_LEAD_MS) : null;
  if (allyDelay !== null) allyReinforcementTimer = waveScheduler.set(() => {
    allyReinforcementTimer = null;
    if (sequence === debugWaveSequence && level === scheduledLevel && wave === scheduledWave && gameStarted && !player.isDestroyed()) {
      ensureAlliedSquadron(); alliedSquadron?.setEncounter(scheduledLevel, scheduledWave, configuredWave(scheduledLevel, scheduledWave)?.wingmen ?? 0);
    }
  }, allyDelay);
  regenTimer = waveScheduler.set(() => {
    if (configuredWave(scheduledLevel, scheduledWave)?.heal) player.fullyHeal();
  }, Math.max(0, waveDelayMs - regenLeadMs));
  winTimer = waveScheduler.set(async () => {
    winTimer = null;
    const currentRule = configuredWave(scheduledLevel, scheduledWave); if (!currentRule) return;
    if (!await resetConfiguredEnemies(scheduledLevel, currentRule)) return;
    await waitForSettingsClose();
    if (sequence !== debugWaveSequence || level !== scheduledLevel || wave !== scheduledWave || !gameStarted || player.isDestroyed()) return;
    activeWave = scheduledWave;
    activateWaveRules(scheduledLevel, currentRule);
    if (currentRule.wingmen) ensureAlliedSquadron();
    alliedSquadron?.setEncounter(scheduledLevel, scheduledWave, currentRule.wingmen);
    resetEnemyIcons(enemies.getEnemyTypes());
    enemies.setActive(true);
    enemies.setFireEnabled(enemyFireEnabled && currentRule.enemyFire);
    setArrivalFocusFromEnemies();
  }, waveDelayMs);
}

async function advanceWave(): Promise<void> {
  if (freeFlight) return;
  runStats.waveCompleted();
  const next = forcedNextWave !== null ? { level, wave: forcedNextWave } : nextPlannedEncounter(campaignPlan, level, wave);
  forcedNextWave = null;
  if (nextWaveBtn) {
    nextWaveBtn.textContent = 'Nastepna fala: AUTO';
    nextWaveBtn.classList.remove('active');
  }

  if (!next) { runStats.mapCompleted(2); handleVictory(); return; }
  if (next.level === 2 && level === 1) { runStats.mapCompleted(1); await startLevelTwo(); return; }
  wave = next.wave;
  const encounter = configuredWave(level, wave);
  if (encounter) scheduleNextWave(encounter);
  else handleVictory();
}

function getNearestAsteroidInView(cam: THREE.Camera): number {
  projScreenMatrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projScreenMatrix);

  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < asteroids.length; i += 1) {
    const pos = asteroids[i].mesh.position;
    if (!frustum.containsPoint(pos)) continue;
    const dist = cam.position.distanceToSquared(pos);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

async function loadAsteroidPrefabs(): Promise<void> {
  if (asteroidPrefabs.length) return;
  const gltf = await loader.loadAsync(`${ASSETS_PATH}/asteroids_pack_metallic_version/scene.gltf`);
  gltf.scene.updateMatrixWorld(true);

  gltf.scene.traverse(obj => {
    if ('isMesh' in obj && (obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const meshClone = mesh.clone(true);

      // bake world transform into the clone so each variant is self-contained
      mesh.matrixWorld.decompose(meshClone.position, meshClone.quaternion, meshClone.scale);
      meshClone.updateMatrix();
      meshClone.updateMatrixWorld(true);

      const container = new THREE.Object3D();
      container.add(meshClone);
      const bounds = new THREE.Box3().setFromObject(container);
      const sphere = new THREE.Sphere();
      bounds.getBoundingSphere(sphere);
      asteroidPrefabs.push({ scene: container, radius: sphere.radius || 1 });
    }
  });
}

function randomAsteroidPosition(): THREE.Vector3 {
  const pos = new THREE.Vector3();
  const radius = 1050; // 1.5x previous space dust envelope
  do {
    pos.randomDirection().multiplyScalar(THREE.MathUtils.randFloat(180, radius)).add(startPosition);
  } while (pos.distanceTo(startPosition) < 150); // avoid spawning too close
  return pos;
}

async function spawnAsteroids(count: number): Promise<void> {
  await loadAsteroidPrefabs();
  if (!asteroidPrefabs.length) return;

  for (let i = 0; i < count; i += 1) {
    const prefab = asteroidPrefabs[Math.floor(Math.random() * asteroidPrefabs.length)];
    const roll = Math.random();
    let sizeRand: number;
    if (roll < 0.9) {
      sizeRand = THREE.MathUtils.randFloat(0.1, 2.0); // 90%: 10%–200% X-wing
    } else if (roll < 0.98) {
      sizeRand = THREE.MathUtils.randFloat(2.0, 4.0); // 8%: 200%–400%
    } else {
      sizeRand = THREE.MathUtils.randFloat(4.0, 8.0); // 2%: 400%–800%
    }
    const targetRadius = player.collisionRadius * sizeRand;
    const scale = prefab.radius > 0 ? targetRadius / prefab.radius : 1;
    const rock = clone(prefab.scene);
    rock.scale.setScalar(scale);
    rock.traverse(obj => {
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.frustumCulled = true;
      // store original materials for highlight toggle
      if ('material' in obj && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(mat => {
          const m = mat as THREE.MeshStandardMaterial;
          obj.userData.originalColor = m.color ? m.color.clone() : null;
          obj.userData.originalEmissive = m.emissive ? m.emissive.clone() : null;
        });
      }
    });
    rock.position.copy(randomAsteroidPosition());
    rock.rotation.set(
      THREE.MathUtils.randFloat(0, Math.PI * 2),
      THREE.MathUtils.randFloat(0, Math.PI * 2),
      THREE.MathUtils.randFloat(0, Math.PI * 2)
    );
    scene.add(rock);
    asteroids.push({ mesh: rock, radius: targetRadius });
    if (highlightAsteroids) applyHighlightToRock(rock, true);
  }
}

function removeAsteroid(index: number): void {
  const ast = asteroids[index];
  scene.remove(ast.mesh);
  asteroids.splice(index, 1);
}

function handleAsteroidBulletHits(): void {
  for (let i = asteroids.length - 1; i >= 0; i -= 1) {
    const ast = asteroids[i];
    for (let j = player.bullets.length - 1; j >= 0; j -= 1) {
      const bullet = player.bullets[j];
      const hitRadius = ast.radius + 1.2;
      if (bullet.mesh.position.distanceTo(ast.mesh.position) <= hitRadius) {
        scene.remove(bullet.mesh);
        player.bullets.splice(j, 1);
        explosions.trigger(ast.mesh.position, ast.radius * 1.4, undefined, { scaleMultiplier: 1 / 3, intensity: 1 });
        removeAsteroid(i);
        break;
      }
    }
  }
}

function handleAsteroidCollisions(onEnemyDestroyedCb: (type: EnemyType) => void): void {
  if (!gameStarted) return;
  for (let i = asteroids.length - 1; i >= 0; i -= 1) {
    const ast = asteroids[i];
    const pos = ast.mesh.position;

    // player collision
    if (!arrivalControlLocked && !respawnGrace && !player.isDestroyed() && segmentHitsSphere(prevPlayerPos, player.root.position, pos, ast.radius + player.collisionRadius)) {
      explosions.trigger(pos, player.collisionRadius * 1.6);
      player.destroy();
      handlePlayerDestroyed(true);
      removeAsteroid(i);
      continue;
    }

    // enemy collisions
    const enemyRoots = enemies.getEnemyRoots();
    let collided = false;
    for (const root of enemyRoots) {
      if (root.userData.enemyType === EnemyType.AlphaWing) {
        continue;
      }
      if (enemies.isEnemyArrivingByRoot(root)) {
        continue;
      }
      if (pos.distanceTo(root.position) <= ast.radius + 8) {
        const destroyedType = enemies.destroyEnemyByRoot(root);
        if (destroyedType) {
          explosions.trigger(pos, player.collisionRadius * 1.6, undefined, { scaleMultiplier: 1 / 3, intensity: 1 });
          onEnemyDestroyedCb(destroyedType);
          removeAsteroid(i);
          collided = true;
          break;
        }
      }
    }
    if (collided) continue;
  }
}

function applyHighlightToRock(rock: THREE.Object3D, highlight: boolean): void {
  rock.traverse(obj => {
    if ('material' in obj && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(mat => {
        const m = mat as THREE.MeshStandardMaterial;
        if (!m) return;
        if (highlight) {
          if (!obj.userData.originalColor) obj.userData.originalColor = m.color.clone();
          if (!obj.userData.originalEmissive) obj.userData.originalEmissive = m.emissive.clone();
          m.color.set(0xff5555);
          m.emissive.set(0xff2222);
          m.emissiveIntensity = 1.5;
        } else {
          if (obj.userData.originalColor) m.color.copy(obj.userData.originalColor);
          if (obj.userData.originalEmissive) m.emissive.copy(obj.userData.originalEmissive);
          m.emissiveIntensity = 1;
        }
        m.needsUpdate = true;
      });
    }
  });
}

function applyAsteroidHighlight(highlight: boolean): void {
  asteroids.forEach(ast => applyHighlightToRock(ast.mesh, highlight));
}

function setupFullscreenToggle(): void {
  if (!fullscreenBtn) return;
  const updateState = () => {
    const active = !!document.fullscreenElement;
    const label = active ? 'Wyłącz pełny ekran' : 'Włącz pełny ekran';
    fullscreenBtn.classList.toggle('active', active);
    fullscreenBtn.setAttribute('aria-pressed', String(active));
    fullscreenBtn.setAttribute('aria-label', label);
    fullscreenBtn.title = label;
    const text = document.getElementById('fullscreen-label');
    if (text) text.textContent = label;
    const icon = fullscreenBtn.querySelector('svg path');
    if (icon) icon.setAttribute('d', active ? 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5' : 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5');
  };
  fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => undefined);
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => undefined);
    }
  });
  document.addEventListener('fullscreenchange', updateState);
  updateState();
}

function setCloseup(enabled: boolean): void {
  if (enabled && arrivalControlLocked) return;
  if (enabled && wreckCloseup) setWreckCloseup(false);
  deathStarCloseup = enabled && level === 2 && !!deathStar;
  if (deathStarCloseupBtn) {
    deathStarCloseupBtn.textContent = deathStarCloseup ? 'Powrot do lotu (gra trwa)' : 'Zblizenie Gwiazdy (gra trwa)';
    deathStarCloseupBtn.classList.toggle('active', deathStarCloseup);
  }
  if (deathStarCloseup && deathStar) {
    setDeathStarCloseup(camera, deathStar);
  } else {
    camera.fov = 70;
    camera.updateProjectionMatrix();
    resetFlightView(camera, player.root, smoothedLook, prevPlayerPos, CAMERA_RIG.cameraOffset, CAMERA_RIG.lookOffset);
  }
}

function loadExtraRebelShips(): void {
  if (extraRebelShipsLoading) return;
  const ships = LEVEL_TWO_CAPITAL_LAYOUT.additional;
  extraRebelShipsLoading = (async () => {
    const backgroundLoader = new GLTFLoader();
    const models = new Map<string, THREE.Object3D>();
    for (const ship of ships) {
      if (level !== 2) break;
      if (extraRebelShips.has(ship.key)) continue;
      try {
        let model = models.get(ship.path);
        if (!model) {
          model = (await backgroundLoader.loadAsync(`${ASSETS_PATH}/${ship.path}`)).scene;
          models.set(ship.path, model);
        }
        const { group, bow } = createRebelCapitalShip(model, ship);
        group.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(group);
        const state = { ...ship, id: ship.key, position: group.position, orientation: group.quaternion,
          pickupHeight: Math.max(80, bounds.max.y - group.position.y + 80), surfaceMeshes: [group] };
        extraRebelShipStates.set(ship.key, state);
        capitalMotion.register({ id: ship.key, position: state.position, quaternion: state.orientation,
          forward: bow.clone().applyQuaternion(state.orientation), onUpdate: () => {} });
        extraRebelShips.set(ship.key, group);
        scene.add(group);
        group.visible = level === 2;
        const credit = document.getElementById(`${ship.key}-credit`);
        if (credit) credit.hidden = level !== 2;
      } catch (error) {
        console.warn(`Could not load background ${ship.key}:`, error);
      }
    }
  })().finally(() => { extraRebelShipsLoading = null; });
}

function loadBackgroundBattle(): void {
  if (backgroundBattle || backgroundBattleLoading || !player.model) return;
  const backgroundLoader = new GLTFLoader();
  backgroundBattleLoading = Promise.all([
    backgroundLoader.loadAsync(`${ASSETS_PATH}/star_wars_tieln_fighter/scene.gltf`),
    backgroundLoader.loadAsync(`${ASSETS_PATH}/assault-frigate-model.glb`)
  ]).then(([tie, frigate]) => {
    backgroundBattle = createBackgroundBattle({ xwing: player.model!, tie: tie.scene, frigate: frigate.scene, mobile: IS_MOBILE,
      player: player.root, camera,
      createEffects: (roots: THREE.Object3D[], group: THREE.Object3D, frame: THREE.Matrix4) => player.createBackgroundEffects(roots, group, frame),
      onFighterDestroyed: createBackgroundFighterExplosion({ camera, explosions, debris: explosionDebris })
    });
    scene.add(backgroundBattle.group);
    backgroundBattle.capitalShips.forEach((ship: any, i: number) => capitalMotion.register({ id: `frigate-${i}`,
      position: ship.position, quaternion: ship.orientation, forward: ship.forward, onUpdate: ship.applyPose }));
    backgroundBattle.group.visible = level === 2;
    battleTracers.group.visible = false;
    const credit = document.getElementById('battle-credit');
    if (credit) credit.hidden = level !== 2;
  }).catch(error => console.warn('Could not load background battle:', error))
    .finally(() => { backgroundBattleLoading = null; });
}

function loadLevelTwoDestroyer(): void {
  if (levelTwoDestroyer || levelTwoDestroyerLoading) return;
  levelTwoDestroyerLoading = new GLTFLoader().loadAsync(`${ASSETS_PATH}/low-poly-imperial-star-destroyer.glb`)
    .then(gltf => {
      const fleet = createImperialCapitalShips(gltf.scene);
      levelTwoDestroyer = fleet.group; levelTwoImperialShips = fleet.ships;
      fleet.ships.forEach((ship: any) => capitalMotion.register({ id: `imperial-${ship.layoutIndex}`,
        position: ship.position, quaternion: ship.orientation, forward: ship.forward, onUpdate: ship.applyPose }));
      scene.add(levelTwoDestroyer);
      levelTwoDestroyer.visible = level === 2;
      const credit = document.getElementById('level-two-destroyer-credit');
      if (credit) credit.hidden = level !== 2;
      const alternateCredit = document.getElementById('level-two-alternate-credit');
      if (alternateCredit) alternateCredit.hidden = true;
    })
    .catch(error => console.warn('Could not load the level 2 Star Destroyer:', error))
    .finally(() => { levelTwoDestroyerLoading = null; });
}

function setLevelEnvironment(nextLevel: number): void {
  resetPowerups();
  activeRules = structuredClone(configuredWave(nextLevel, 1)!);
  setTorpedoAccess(activeRules.torpedoes, true);
  capitalDefense.reset();
  player.setPlayArea(nextLevel === 2 ? LEVEL_TWO_PLAY_AREA : PLAY_AREA);
  if (nextLevel !== 1) cruiserAttack.reset();
  if (deathStarCloseup) setCloseup(false);
  if (wreckCloseup) setWreckCloseup(false);
  level = nextLevel;
  updateDebugWaveOptions();
  levelMusic.setLevel(nextLevel);
  if (level === 2) capitalMotion.reset();
  setEnvironmentLightingLevel(scene, level);
  void nebulaBackdrop.setActive(level === 2).catch(error => console.warn('Could not load level 2 nebula:', error));
  if (level !== 2) {
    if (debrisStartTimer !== null) { window.clearTimeout(debrisStartTimer); debrisStartTimer = null; }
    void debrisController.setActive(false);
    void destroyedCapital.setActive(false);
  }
  if (level !== 2) alliedSquadron?.setEncounter(1, 1);
  if (nextWaveSelect) {
    const lastWave = 6;
    for (const option of Array.from(nextWaveSelect.options)) option.hidden = Number(option.value) > lastWave;
    if (Number(nextWaveSelect.value) > lastWave) nextWaveSelect.value = String(lastWave);
  }
  camera.far = level === 2 ? 50000 : 25000;
  camera.updateProjectionMatrix();
  renderer.toneMappingExposure = level === 2 ? 0.88 : 1.1;
  toggleDevUi(devUiVisible);
  if (planet) planet.visible = level === 1;
  if (destroyer) destroyer.visible = level === 1;
  if (sun) sun.visible = level === 1;
  if (deathStar) deathStar.visible = level === 2;
  if (levelTwoDestroyer) levelTwoDestroyer.visible = level === 2;
  if (level === 2) loadLevelTwoDestroyer();
  if (level === 2 && !capitalFire) {
    capitalFire = createCapitalFire({ camera, getStation: () => deathStar?.position,
      onShipExplosion: createCapitalHullExplosion(explosions),
      onStationExplosion: createCapitalHullExplosion(explosions),
      getImperials: () => levelTwoDestroyer?.visible ? (levelTwoImperialShips ?? []) : [],
      getRebels: () => {
        const available = backgroundBattle?.group.visible ? [...backgroundBattle.capitalShips] : [];
        for (const [key, ship] of extraRebelShipStates) if (extraRebelShips.get(key)?.visible) available.push(ship);
        return available;
      }
    });
    scene.add(capitalFire.group);
  }
  if (capitalFire) { capitalFire.group.visible = level === 2; if (level === 2) capitalFire.reset(); }
  if (level === 2 && !ambientSquadrons) {
    ambientSquadrons = createAmbientSquadrons({ player: player.root, camera, getStation: () => deathStar?.position,
      onFighterDestroyed: createBackgroundFighterExplosion({ camera, explosions, debris: explosionDebris }) });
    scene.add(ambientSquadrons.group);
  }
  if (ambientSquadrons) {
    ambientSquadrons.group.visible = level === 2;
    if (level === 2) ambientSquadrons.reset();
  }
  if (backgroundBattle) { backgroundBattle.group.visible = level === 2; if (level === 2) backgroundBattle.reset(); }
  if (level === 2) loadBackgroundBattle();
  extraRebelShips.forEach(group => { group.visible = level === 2; });
  if (level === 2) loadExtraRebelShips();
  if (levelTwoSun) levelTwoSun.visible = level === 2;
  if (mainSunLight) {
    mainSunLight.intensity = level === 2 ? LEVEL_TWO_LIGHT_INTENSITY : 2.32;
    mainSunLight.color.setHex(level === 2 ? LEVEL_TWO_LIGHT_COLOR : 0xffffff);
    if (level === 2) mainSunLight.position.copy(LEVEL_TWO_LIGHT_POSITION).sub(new THREE.Vector3(0, -1800, -8500)).normalize().multiplyScalar(200);
    else mainSunLight.position.copy(levelOneLightPosition);
  }
  deathStarLight.visible = level === 2;
  levelTwoFillLight.visible = level === 2;
  battleTracers.group.visible = level === 2 && !backgroundBattle;
  const destroyerCredit = document.getElementById('level-two-destroyer-credit');
  if (destroyerCredit) destroyerCredit.hidden = level !== 2 || !levelTwoDestroyer;
  const alternateCredit = document.getElementById('level-two-alternate-credit');
  if (alternateCredit) alternateCredit.hidden = true;
  const battleCredit = document.getElementById('battle-credit');
  if (battleCredit) battleCredit.hidden = level !== 2 || !backgroundBattle;
  const venatorCredit = document.getElementById('venator-credit');
  if (venatorCredit) venatorCredit.hidden = level !== 2 || !extraRebelShips.has('venator');
  asteroids.forEach(ast => { ast.mesh.visible = level === 1; });
}

async function loadOriginalDeathStar(): Promise<THREE.Object3D> {
  const base = `${ASSETS_PATH}/death-star-original`;
  const fbxLoader = new FBXLoader();
  const textureLoader = new THREE.TextureLoader();
  const [model, hullColor, dishColor, hullNormal, dishNormal, hullRoughness, dishRoughness, hullEmission] = await Promise.all([
    fbxLoader.loadAsync(`${base}/source/DeathStar.fbx`),
    textureLoader.loadAsync(`${base}/textures/1_D.png.jpg`),
    textureLoader.loadAsync(`${base}/textures/2_D.png.jpg`),
    IS_MOBILE ? Promise.resolve(null) : textureLoader.loadAsync(`${base}/textures/1_N.png`),
    IS_MOBILE ? Promise.resolve(null) : textureLoader.loadAsync(`${base}/textures/2_N.png`),
    IS_MOBILE ? Promise.resolve(null) : textureLoader.loadAsync(`${base}/textures/1_R.png.jpg`),
    IS_MOBILE ? Promise.resolve(null) : textureLoader.loadAsync(`${base}/textures/2_R.png.jpg`),
    IS_MOBILE ? Promise.resolve(null) : textureLoader.loadAsync(`${base}/textures/Emi.png`)
  ]);
  hullColor.colorSpace = THREE.SRGBColorSpace;
  dishColor.colorSpace = THREE.SRGBColorSpace;
  if (hullEmission) hullEmission.colorSpace = THREE.SRGBColorSpace;
  bindOriginalMaterials(model, { hullColor, dishColor, hullNormal, dishNormal, hullRoughness, dishRoughness, hullEmission });
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const dimension = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(dimension) || dimension <= 0) throw new Error('Empty Death Star model');
  const backdrop = new THREE.Group();
  model.position.sub(center);
  backdrop.add(model);
  backdrop.scale.setScalar(DEATH_STAR_RADIUS * 2 / dimension);
  placeDeathStarBackdrop(backdrop, size, DEATH_STAR_RADIUS);
  moveDeathStarLight(deathStarLight, backdrop.position);
  deathStarCharge = createDeathStarCharge({ backdrop, model });
  backdrop.visible = false;
  scene.add(backdrop);
  return backdrop;
}

function getDeathStarApproach(): { center: THREE.Vector3; radius: number } | undefined {
  return deathStar ? { center: deathStar.getWorldPosition(new THREE.Vector3()), radius: DEATH_STAR_RADIUS } : undefined;
}

async function startLevelTwo(): Promise<void> {
  if (levelTransition) return;
  levelTransition = true;
  levelLoading = true;
  if (loadingHideTimer !== null) { window.clearTimeout(loadingHideTimer); loadingHideTimer = null; }
  loadingShownAt = performance.now(); loadingHidden = false;
  loadingEl?.classList.remove('hidden');
  if (loadingActions) loadingActions.hidden = true;
  if (loadingTipEl) loadingTipEl.textContent = getLevelTwoLoadingTip();
  if (loadingTextEl) loadingTextEl.textContent = 'Ładowanie poziomu 2: Gwiazda Śmierci';
  if (loadingBarFill) loadingBarFill.style.width = '0%';
  loadBackgroundBattle();
  clearWinTimer();
  if (firstWaveTimer !== null) { waveScheduler.clear(firstWaveTimer); firstWaveTimer = null; }
  enemies.cancelPendingReset();
  if (levelTwoBtn) { levelTwoBtn.disabled = true; levelTwoBtn.textContent = 'Ładowanie poziomu 2...'; }
  try {
    if (!deathStar) deathStar = await loadOriginalDeathStar();
    if (loadingBarFill) loadingBarFill.style.width = '11%';
    if (!loopStarted) startGame();
    if (firstWaveTimer !== null) { waveScheduler.clear(firstWaveTimer); firstWaveTimer = null; }
    if (controlsModal) controlsModal.classList.add('hidden');
    if (resultModal) resultModal.classList.add('hidden');
    gameStarted = true; winPending = false; forcedNextWave = null;
    enemies.setActive(false); enemies.setFireEnabled(false);
    cancelLevelIntro();
    player.reset(); lives.revive(); explosionDebris.clear();
    moveFlightTowardBackdrop(player.root, deathStar, DEATH_STAR_REFERENCE_POSITION);
    setLevelEnvironment(2);
    wave = 1; activeWave = 0;
    ensureAlliedSquadron();
    alliedSquadron?.setEncounter(1, 1);
    arrivalFocusUntil = 0; arrivalControlLocked = false; followingWaveArrival = false;
    arrivalFocusTarget = null; arrivalFocusCamera = null; arrivalFocusUp = null; arrivalFocusQueued = null;
    showEnemyBars = true;
    resetFlightView(camera, player.root, smoothedLook, prevPlayerPos, CAMERA_RIG.cameraOffset, CAMERA_RIG.lookOffset);
    resetEnemyIcons([]);
    if (!await enemies.reset(0, player, undefined, 0, false, EnemyType.Patrol, true, getDeathStarApproach())) throw new Error('Nie udało się przygotować fali');
    const tasks = [
      { name: 'mgławica', load: () => nebulaBackdrop.setActive(true) },
      { name: 'bitwa w tle', load: async () => { await backgroundBattleLoading; if (!backgroundBattle) throw Error('brak bitwy'); } },
      { name: 'okręty Imperium', load: async () => { await levelTwoDestroyerLoading; if (!levelTwoDestroyer) throw Error('brak okrętów'); } },
      { name: 'okręty Rebelii', load: async () => { await extraRebelShipsLoading; if (LEVEL_TWO_CAPITAL_LAYOUT.additional.some((ship: any) => !extraRebelShips.has(ship.key))) throw Error('brak okrętów'); } },
      { name: 'wrak', load: async () => { if (!await destroyedCapital.setActive(true)) throw Error('brak wraku'); } },
      { name: 'pole odpadków', load: async () => { if (!await debrisController.setActive(true)) throw Error('brak odpadków'); } },
      { name: 'myśliwce', load: () => enemies.preloadLevelTwo() },
      { name: 'torpeda P-07', load: prepareTorpedoes },
      { name: 'fragmenty eksplozji', load: async () => { await explosionDebris.preload(); if (explosionDebris.group.children.length < 3) throw Error('brak fragmentow'); } }
    ];
    await prepareLevelAssets(tasks, (completed: number, total: number) => {
      if (loadingBarFill) loadingBarFill.style.width = `${Math.round((1 + completed) / (1 + total) * 95)}%`;
      if (loadingTextEl) loadingTextEl.textContent = `Ładowanie poziomu 2: ${completed + 1}/${total + 1}`;
    });
    if (level !== 2 || !gameStarted) throw new Error('Przejście zostało przerwane');
    if (!await capitalCollisions.prepare({ isActive: () => level === 2 && gameStarted })) throw new Error('Przejście zostało przerwane');
    if (capitalFire && !await capitalFire.prepareSurfaces({ isActive: () => level === 2 && gameStarted })) throw new Error('Przejście zostało przerwane');
    if (loadingBarFill) loadingBarFill.style.width = '100%';
    debrisController.restore();
    debrisController.update(performance.now() / 1000);
    destroyedCapital.update(performance.now() / 1000);
    if (loadingTextEl) loadingTextEl.textContent = 'Poziom 2 gotowy';
    await new Promise<void>(resolve => window.setTimeout(resolve, Math.max(0, LEVEL_TWO_MIN_LOADING_MS - (performance.now() - loadingShownAt))));
    loadingEl?.classList.add('hidden'); loadingHidden = true;
    await new Promise<void>(resolve => window.setTimeout(resolve, 400));
    levelLoading = false;
    seenEnemyTypes.delete(EnemyType.Shuttle);
    const firstSequence = debugWaveSequence;
    const queueFirstWave = () => { if (!freeFlight && firstSequence === debugWaveSequence && level === 2 && gameStarted)
      firstWaveTimer = waveScheduler.set(async () => {
      firstWaveTimer = null;
      if (freeFlight || firstSequence !== debugWaveSequence || level !== 2 || !gameStarted || player.isDestroyed()) return;
      const encounter = configuredWave(2, 1); if (!encounter) return;
      if (!await resetConfiguredEnemies(2, encounter)) return;
      await waitForSettingsClose();
      if (freeFlight || firstSequence !== debugWaveSequence || level !== 2 || !gameStarted || player.isDestroyed()) return;
      activeWave = 1;
      activateWaveRules(2, encounter);
      if (encounter.wingmen) ensureAlliedSquadron();
      alliedSquadron?.setEncounter(2, 1, encounter.wingmen);
      resetEnemyIcons(enemies.getEnemyTypes());
      enemies.setActive(true); enemies.setFireEnabled(enemyFireEnabled && encounter.enemyFire); setArrivalFocusFromEnemies();
      }, configuredWave(2, 1)!.delaySeconds * 1000);
    };
    alliedSquadron?.setEncounter(2, 1, configuredWave(2, 1)?.wingmen ?? 0);
    queueFirstWave();
  } catch (error) {
    console.error('Level 2 loading failed:', error);
    if (loadingTextEl) loadingTextEl.textContent = 'Nie udało się załadować poziomu 2';
    if (loadingTipEl) loadingTipEl.textContent = error instanceof Error ? error.message : 'Błąd ładowania zasobów';
    if (loadingActions) loadingActions.hidden = false;
  } finally {
    levelTransition = false;
    if (levelTwoBtn) { levelTwoBtn.disabled = false; levelTwoBtn.textContent = 'Poziom 2: Gwiazda Smierci'; }
  }
}

async function restartGame(): Promise<void> {
  runStats.reset();
  lives.reset(); updateLivesHud();
  cancelLevelIntro();
  arrivalControlLocked = false;
  setLevelEnvironment(1);
  clearWinTimer();
  if (firstWaveTimer !== null) { waveScheduler.clear(firstWaveTimer); firstWaveTimer = null; }
  enemies.cancelPendingReset();
  winPending = false;
  gameStarted = false;
  if (resultModal) resultModal.classList.add('hidden');
  player.reset();
  wave = 1;
  // Clear existing enemies/bullets and hide HUD; first wave spawns via startGame timer.
  await enemies.reset(0, player, destroyer ? destroyer.position : undefined);
  resetEnemyIcons([]);
  startGame();
}
