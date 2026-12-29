import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { AudioLoader, AudioListener } from 'three';
import { CAMERA_RIG, PLAY_AREA, PLAYER_CONFIG, ASSETS_PATH } from './config.js';
import { createInputController } from './controls.js';
import { createSpaceDust, createStarfield, createSun, loadEnvironment, loadStarDestroyer, setupLights } from './environment.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { nextEncounter, levelTwoWave } from './level-flow.js';
import { moveFlightTowardBackdrop, resetFlightView } from './level-view.js';
import { createDeathStarLight, createLevelTwoFillLight, LEVEL_TWO_SUN_POSITION, LEVEL_TWO_LIGHT_POSITION, LEVEL_TWO_LIGHT_COLOR, LEVEL_TWO_LIGHT_INTENSITY, prepareLevelTwoSun, updateLevelTwoSunPosition, updateSunHalo } from './death-star.js';
import { bindOriginalMaterials, createBattleTracers, setDeathStarCloseup } from './death-star-original.js';
import { createBackgroundBattle, createImperialCapitalShips, createRebelCapitalShip, createCapitalFire, LEVEL_TWO_CAPITAL_LAYOUT } from './background-battle.js';
import { createAmbientSquadrons } from './ambient-squadrons.js';
import { createAlliedSquadron } from './allied-squadron.js';
import { getAllyEdgeIndicator } from './ally-indicators.js';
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
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 25000);
const listener = new AudioListener();
camera.add(listener);
scene.add(camera);
const presentationKeyLight = new THREE.SpotLight(0xffffff, 0, 620, Math.PI / 5, 0.35, 1.1);
const presentationFillLight = new THREE.PointLight(0xbfd7ff, 0, 520, 2);
const presentationRimLight = new THREE.PointLight(0xffffff, 0, 520, 2);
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
const MUSIC_URL = `${ASSETS_PATH}/darth-maul.ogg`;
let bgMusicEl: HTMLAudioElement | null = new Audio();
let musicReady = false;
let userInteracted = false;
let pendingPlayRequest = false;
let musicLoadStarted = false;
const gestureEvents = ['pointerdown', 'touchstart', 'touchend', 'click'];

const player = new PlayerController(loader, scene, PLAYER_CONFIG, PLAY_AREA, listener);
const starfield = createStarfield(scene, IS_MOBILE ? 0.45 : 1);
const spaceDust = createSpaceDust(scene, IS_MOBILE ? 90 : 160);
let planet: THREE.Object3D | null = null;
let destroyer: THREE.Object3D | null = null;
let deathStar: THREE.Object3D | null = null;
let levelTwoDestroyer: THREE.Object3D | null = null;
let levelTwoImperialShips: ReturnType<typeof createImperialCapitalShips>['ships'] | null = null;
let levelTwoAlternateDestroyerLoaded = false;
let levelTwoDestroyerLoading: Promise<void> | null = null;
let backgroundBattle: ReturnType<typeof createBackgroundBattle> | null = null;
let capitalFire: ReturnType<typeof createCapitalFire> | null = null;
let ambientSquadrons: ReturnType<typeof createAmbientSquadrons> | null = null;
let backgroundBattleLoading: Promise<void> | null = null;
const extraRebelShips = new Map<string, THREE.Object3D>();
let extraRebelShipsLoading: Promise<void> | null = null;
let alliedSquadron: ReturnType<typeof createAlliedSquadron> | null = null;
let levelTwoSun: THREE.Object3D | null = null;
let mainSunLight: THREE.DirectionalLight | null = null;
const levelOneLightPosition = new THREE.Vector3();
let level = 1;
let levelTransition = false;
let deathStarCloseup = false;
let sun: THREE.Mesh | null = null;
type Asteroid = { mesh: THREE.Object3D; radius: number };
const asteroids: Asteroid[] = [];
type AsteroidPrefab = { scene: THREE.Object3D; radius: number };
const asteroidPrefabs: AsteroidPrefab[] = [];
let highlightAsteroids = false;
const cameraRigController = new CameraRigController(CAMERA_RIG, renderer.domElement);
const frustum = new THREE.Frustum();
const projScreenMatrix = new THREE.Matrix4();
const explosions = new ExplosionManager(loader, scene, ASSETS_PATH, listener, renderer.capabilities.getMaxAnisotropy());
const enemies = new EnemySquadron(loader, scene, ASSETS_PATH, explosions, IS_MOBILE);
const prevPlayerPos = new THREE.Vector3();
const playerDrift = new THREE.Vector3();
const viewForward = new THREE.Vector3();
const viewUp = new THREE.Vector3();
const viewRight = new THREE.Vector3();
const tmpCamOffset = new THREE.Vector3();
const tmpLookTarget = new THREE.Vector3();
const tmpAimForward = new THREE.Vector3();
const tmpAimOrigin = new THREE.Vector3();
const tmpAimPoint = new THREE.Vector3();
const tmpVerticalNudge = new THREE.Vector3();
const tmpAimDir = new THREE.Vector3();
const muzzleAverage = PLAYER_CONFIG.muzzleOffsets.reduce((acc, v) => acc.add(v), new THREE.Vector3()).multiplyScalar(1 / PLAYER_CONFIG.muzzleOffsets.length);
let enemyFireSound: AudioBuffer | null = null;
let enemyArrivalSound: AudioBuffer | null = null;
let enemyHitSound: AudioBuffer | null = null;
const setEnemyAudioIfReady = (): void => {
  if (enemyFireSound) {
    enemies.setAudio(listener, enemyFireSound, enemyArrivalSound ?? undefined, enemyHitSound ?? undefined);
  }
};

const enemyIconsContainer = document.getElementById('enemy-icons') as HTMLElement | null;
const enemyIconsEl = document.getElementById('enemy-icons-list') as HTMLElement | null;
const allyIconsContainer = document.getElementById('ally-icons') as HTMLElement | null;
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
    slot.setAttribute('aria-label', `Skrzydłowy ${index + 1}: ${status.alive ? `zdrowie ${status.health} z ${status.maxHealth}` : 'zestrzelony'}`);
    slot.title = slot.getAttribute('aria-label') ?? '';
  });
}
function onAllyHit(root: THREE.Object3D, damage: number): void { alliedSquadron?.takeDamage(root, damage); }
function updateAllyDirectionIndicators(): void {
  const targets = level === 2 && gameStarted && !player.isDestroyed() ? alliedSquadron?.getIndicatorTargets() : null;
  if (!targets) { allyDirections.forEach(node => { node.hidden = true; }); return; }
  camera.updateMatrixWorld();
  const rect = renderer.domElement.getBoundingClientRect();
  const hudRect = document.getElementById('hud')?.getBoundingClientRect();
  const panels = [enemyIconsContainer, allyIconsContainer];
  const markerMargin = Math.min(52, rect.width / 4, rect.height / 4);
  let previousX = Infinity, previousY = Infinity;
  for (const target of targets) {
    const node = allyDirections[target.index]; if (!node) continue;
    if (!target.active) { node.hidden = true; continue; }
    target.root.getWorldPosition(allyIndicatorWorld);
    const marker = getAllyEdgeIndicator(camera, allyIndicatorWorld, rect.width, rect.height, markerMargin);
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
const crosshairEl = document.getElementById('crosshair') as HTMLElement | null;
const loadingEl = document.getElementById('loading') as HTMLElement | null;
const loadingBarFill = document.querySelector('.loading-bar-fill') as HTMLElement | null;
const loadingTipEl = document.querySelector('.loading-tip') as HTMLElement | null;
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
const controlsModal = document.getElementById('controls-modal') as HTMLElement | null;
const controlsCloseBtn = document.getElementById('controls-close') as HTMLButtonElement | null;
const fpsEl = document.getElementById('dev-fps') as HTMLElement | null;
let devUiVisible = false;
let forcedNextWave: number | null = null;
const toggleDevUi = (visible: boolean) => {
  devUiVisible = visible;
  if (immortalityBtn) immortalityBtn.style.display = visible ? 'inline-flex' : 'none';
  if (enemyFireBtn) enemyFireBtn.style.display = visible ? 'inline-flex' : 'none';
  if (enemyExplosionBtn) enemyExplosionBtn.style.display = visible ? 'inline-flex' : 'none';
  if (asteroidHighlightBtn) asteroidHighlightBtn.style.display = visible ? 'inline-flex' : 'none';
  if (asteroidExplosionBtn) asteroidExplosionBtn.style.display = visible ? 'inline-flex' : 'none';
  if (musicToggleBtn) musicToggleBtn.style.display = visible ? 'inline-flex' : 'none';
  if (nextWaveControls) nextWaveControls.style.display = visible ? 'inline-flex' : 'none';
  if (levelTwoBtn) levelTwoBtn.style.display = visible ? 'inline-flex' : 'none';
  if (deathStarCloseupBtn) deathStarCloseupBtn.style.display = visible && level === 2 ? 'inline-flex' : 'none';
  if (fpsEl) fpsEl.style.display = visible ? 'block' : 'none';
};
const devToggleHandler = (event: KeyboardEvent) => {
  if (event.code === 'KeyT') {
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
const fullscreenBtn = document.getElementById('fullscreen-btn') as HTMLButtonElement | null;
let immortal = false;
let gameStarted = false;
let winPending = false;
let winTimer: number | null = null;
let regenTimer: number | null = null;
let firstWaveTimer: number | null = null;
let wave = 1;
let enemiesTotal = 0;
let enemiesDestroyed = 0;
let loopStarted = false;
let arrivalFocusUntil = 0;
let arrivalFocusTarget: THREE.Vector3 | null = null;
let arrivalFocusCamera: THREE.Vector3 | null = null;
let arrivalFocusUp: THREE.Vector3 | null = null;
let arrivalFocusQueued: { lookTarget: THREE.Vector3; cameraPos: THREE.Vector3; cameraUp: THREE.Vector3 } | null = null;
let showEnemyBars = true;
const seenEnemyTypes = new Set<EnemyType>();
let pendingFocusTypes: EnemyType[] = [];
const ARRIVAL_CAMERA_MS = 2500;
const ALPHA_FOCUS_MS = 4000;

const smoothedLook = new THREE.Vector3();
const inputController = createInputController(renderer.domElement, () => player.shoot(performance.now()));
const startPosition = new THREE.Vector3(0, 0, 40);
let loadingPct = 0;

function setArrivalFocusFromEnemies(): void {
  if (level !== 1) return;
  const roots = enemies.getEnemyRoots();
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
  if (!loadingBarFill || !loadingEl) return;
  if (total > 0) {
    const pct = Math.min(100, (loaded / total) * 100);
    loadingPct = Math.max(loadingPct, pct); // never regress
    loadingBarFill.style.width = `${loadingPct}%`;
  }
};
loadingManager.onLoad = () => {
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
  loadBackgroundMusic();
  resetEnemyIcons([]); // enemy HUD appears when first wave spawns
  hideLoading();
  prevPlayerPos.copy(player.root.position);

  smoothedLook.copy(player.root.position).add(CAMERA_RIG.lookOffset);
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', devToggleHandler);
  bindToggles();
  setupFullscreenToggle();
  onResize();
  renderer.render(scene, camera); // draw initial frame before gameplay starts
  showControlsModal();
}

function update() {
  const delta = clock.getDelta();
  const elapsed = clock.getElapsedTime();
  const now = performance.now();
  if (fpsEl && devUiVisible && delta > 0) {
    const fps = (1 / delta).toFixed(0);
    const speed = player.currentSpeed.toFixed(1);
    fpsEl.innerHTML = `${fps} fps<br/>${speed} u/s`;
  }

  camera.getWorldDirection(viewForward);
  viewUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
  viewRight.crossVectors(viewForward, viewUp).normalize();

  player.update(delta, inputController.state, { up: viewUp, right: viewRight, forward: viewForward });
  player.updateBullets(delta);
  if (gameStarted && !player.isDestroyed()) {
    enemies.update(delta, player, camera, buildObstacles(), now, onPlayerHit, onEnemyDestroyed, showEnemyBars, level === 2 ? alliedSquadron?.getCombatRoots() : undefined, level === 2, onAllyHit);
    if (level === 2 && gameStarted && !player.isDestroyed()) alliedSquadron?.update(delta, elapsed);
    const typeFocusTarget = pendingFocusTypes.length
      ? enemies.triggerNewTypeFocus(now, ALPHA_FOCUS_MS, pendingFocusTypes)
      : null;
    if (typeFocusTarget) {
      pendingFocusTypes = pendingFocusTypes.filter(type => type !== typeFocusTarget.type);
      if (now < arrivalFocusUntil) {
        arrivalFocusQueued = typeFocusTarget;
      } else {
        arrivalFocusTarget = typeFocusTarget.lookTarget;
        arrivalFocusCamera = typeFocusTarget.cameraPos;
        arrivalFocusUp = typeFocusTarget.cameraUp;
        arrivalFocusUntil = now + ALPHA_FOCUS_MS;
      }
    }
    if (arrivalFocusQueued && now >= arrivalFocusUntil) {
      arrivalFocusTarget = arrivalFocusQueued.lookTarget;
      arrivalFocusCamera = arrivalFocusQueued.cameraPos;
      arrivalFocusUp = arrivalFocusQueued.cameraUp;
      arrivalFocusUntil = now + ALPHA_FOCUS_MS;
      arrivalFocusQueued = null;
    }
    const isPresenting = arrivalFocusTarget && arrivalFocusCamera && now < arrivalFocusUntil;
    showEnemyBars = !isPresenting;
  }
  updateCamera();
  if (level === 2 && levelTwoSun) updateLevelTwoSunPosition(levelTwoSun, camera);
  player.updateFlames(elapsed * 2); // match prior timing scale
  player.updateModelSway(elapsed);
  playerDrift.copy(player.root.position).sub(prevPlayerPos);
  const playerVelocity = playerDrift.clone().divideScalar(Math.max(delta, 0.0001));
  const playerForward = new THREE.Vector3(0, 0, -1).applyQuaternion(player.root.quaternion).normalize();
  spaceDust.update(delta, player.root.position, playerVelocity, playerForward);
  starfield.update(delta, playerDrift);
  if (level === 2 && battleTracers.group.visible) battleTracers.update(elapsed);
  if (level === 2 && backgroundBattle) {
    backgroundBattle.update(elapsed, delta);
    if (gameStarted && !player.isDestroyed()) backgroundBattle.hitPlayerBullets(player.bullets, delta);
  }
  if (level === 2 && capitalFire) capitalFire.update(elapsed, delta);
  if (level === 2 && ambientSquadrons) {
    ambientSquadrons.update(elapsed, delta);
    if (gameStarted && !player.isDestroyed()) ambientSquadrons.hitPlayerBullets(player.bullets, delta);
  }
  if (level === 1) {
    handleAsteroidBulletHits();
    handleAsteroidCollisions(onEnemyDestroyed);
  }
  updateSunHalo(level === 2 ? levelTwoSun : sun, camera, elapsed);
  prevPlayerPos.copy(player.root.position);
  if (planet) planet.rotation.y += delta * 0.005; // slower spin for backdrop planet
  updateCrosshair();
  updateAllyDirectionIndicators();
  explosions.update(delta);

  hud.updateHealth(player.health, PLAYER_CONFIG.maxHealth);
  hud.updateSpeed(player.currentSpeed, PLAYER_CONFIG.baseSpeed, PLAYER_CONFIG.boostMultiplier, player.getBoostRegenRatio());

  renderer.render(scene, camera);
}

function updateCamera() {
  if (deathStarCloseup && deathStar) return;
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
  let lookTarget = tmpLookTarget.copy(rigOffsets.lookOffset).applyQuaternion(player.root.quaternion).add(player.root.position);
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
  camera.position.lerp(cameraTargetPosition, 0.12);
  smoothedLook.lerp(lookTarget, 0.2);
  camera.lookAt(smoothedLook);

  // Dynamic FOV tied to throttle
  const baseFov = 70;
  const targetFov = THREE.MathUtils.lerp(baseFov, baseFov + 10, throttle);
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.1);
  camera.updateProjectionMatrix();

  renderer.domElement.style.filter = '';
}

function updateCrosshair() {
  if (!crosshairEl) return;
  // Anchor the crosshair near the laser convergence line (forward of the muzzle cluster)
  const forward = tmpAimForward.set(0, 0, -1).applyQuaternion(player.root.quaternion).normalize();
  const aimOrigin = tmpAimOrigin.copy(muzzleAverage).applyQuaternion(player.root.quaternion).add(player.root.position);
  const aimDistance = 180; // closer to pull reticle down toward laser convergence
  const verticalNudge = tmpVerticalNudge.set(0, -1, 0).applyQuaternion(player.root.quaternion).multiplyScalar(6); // slight drop
  const aimPoint = tmpAimPoint
    .copy(aimOrigin)
    .add(tmpAimDir.copy(forward).multiplyScalar(aimDistance))
    .add(verticalNudge);

  const projBase = aimPoint.project(camera);
  const baseX = ((projBase.x + 1) / 2) * 100;
  const baseY = ((-projBase.y + 1) / 2) * 100;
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
  if (!musicReady || !bgMusicEl) return;
  bgMusicEl.muted = false;
  bgMusicEl.play()
    .then(() => {
      removeGestureListeners();
    })
    .catch(err => console.error('Music play error', err));
}

const resumeMusicOnInteract = () => {
  userInteracted = true;
  pendingPlayRequest = true;
  if (!musicReady) loadBackgroundMusic();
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

function loadBackgroundMusic() {
  if (musicLoadStarted) return;
  musicLoadStarted = true;
  if (!bgMusicEl) {
    bgMusicEl = new Audio();
  }
  bgMusicEl.loop = true;
  bgMusicEl.volume = 0.7;
  bgMusicEl.preload = 'auto';
  // inline flag matters for iOS/Safari autoplay after user gesture
  // @ts-ignore
  bgMusicEl.playsInline = true;
  bgMusicEl.src = MUSIC_URL;
  bgMusicEl.load();
  bgMusicEl.addEventListener(
    'canplaythrough',
    () => {
      musicReady = true;
      if (userInteracted || pendingPlayRequest) {
        pendingPlayRequest = false;
        playBackgroundMusic();
      }
    },
    { once: true }
  );

  if (userInteracted || pendingPlayRequest) {
    pendingPlayRequest = false;
    playBackgroundMusic();
  }
}

function hideLoading() {
  if (!loadingEl || loadingHidden) return;
  const elapsed = performance.now() - loadingShownAt;
  const delay = Math.max(0, MIN_LOADING_MS - elapsed);
  window.setTimeout(() => {
    if (loadingHidden) return;
    loadingEl.classList.add('hidden');
    loadingHidden = true;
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
  if (immortal) return;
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
  if (level === 1) asteroids.forEach(ast => list.push({ position: ast.mesh.position, radius: ast.radius + 8 }));
  return list;
}

function resetEnemyIcons(types: EnemyType[]): void {
  if (enemyIconsContainer) {
    enemyIconsContainer.style.display = types.length ? 'flex' : 'none';
  }
  enemiesTotal = types.length;
  enemiesDestroyed = 0;
  pendingFocusTypes = level === 1 ? types.filter(type => !seenEnemyTypes.has(type)) : [];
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
    }
    enemyIconsEl.appendChild(icon);
  });
}

function markEnemyDestroyed(type: EnemyType): void {
  if (!enemyIconsEl || !enemiesTotal) return;
  const selector =
    type === EnemyType.Interceptor ? '.enemy-icon.interceptor:not(.down)' : '.enemy-icon:not(.interceptor):not(.down)';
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
  markEnemyDestroyed(type);
  if (enemies.getCount() === 0 && !winPending && !player.isDestroyed()) {
    advanceWave();
  }
}

function startGame(): void {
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
    window.clearTimeout(firstWaveTimer);
  }
  firstWaveTimer = window.setTimeout(async () => {
    if (!await enemies.reset(1, player, destroyer ? destroyer.position : undefined, 0, false)) return;
    resetEnemyIcons(enemies.getEnemyTypes());
    enemies.setActive(true);
    enemies.setFireEnabled(true);
    setArrivalFocusFromEnemies();
  }, 10000);
  if (resultModal) resultModal.classList.add('hidden');
  winPending = false;
  wave = 1;
}

function showResult(text: string, isLoss: boolean): void {
  if (!resultModal || !resultMessage) return;
  resultMessage.textContent = text;
  resultModal.classList.remove('hidden');
  if (resultRetryBtn) {
    resultRetryBtn.style.display = 'block';
    resultRetryBtn.textContent = 'Zagraj ponownie';
  }
  enemies.setActive(false);
  enemies.setFireEnabled(false);
  if (firstWaveTimer !== null) {
    window.clearTimeout(firstWaveTimer);
    firstWaveTimer = null;
  }
}

function clearWinTimer(): void {
  if (winTimer !== null) {
    window.clearTimeout(winTimer);
    winTimer = null;
  }
  if (regenTimer !== null) {
    window.clearTimeout(regenTimer);
    regenTimer = null;
  }
}

function bindToggles(): void {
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
      enemyFireBtn.textContent = active ? 'Ogien Wrogow: ON' : 'Ogien Wrogow: OFF';
      enemies.setFireEnabled(active);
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
      restartGame();
    });
  }

  if (musicToggleBtn) {
    musicToggleBtn.addEventListener('click', () => {
      if (!bgMusicEl) return;
      const enabled = !(bgMusicEl.muted ?? false);
      bgMusicEl.muted = enabled;
      musicToggleBtn.classList.toggle('active', !enabled);
      musicToggleBtn.textContent = enabled ? 'Muzyka: OFF' : 'Muzyka: ON';
      if (!enabled && musicReady && !bgMusicEl.paused) {
        // ensure playback resumes if already loaded
        bgMusicEl.play().catch(() => undefined);
      }
    });
    musicToggleBtn.textContent = 'Muzyka: ON';
    musicToggleBtn.classList.add('active');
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
      forcedNextWave = Math.max(1, Math.min(level === 1 ? 6 : 4, value));
      nextWaveBtn.textContent = `Nastepna fala: ${forcedNextWave}`;
      nextWaveBtn.classList.add('active');
    });
    nextWaveBtn.textContent = 'Nastepna fala: AUTO';
    nextWaveBtn.classList.remove('active');
  }
}

function handlePlayerDestroyed(skipExplosion: boolean = false): void {
  if (!player.isDestroyed()) {
    player.destroy();
  }
  if (!skipExplosion) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(player.root.quaternion);
    explosions.trigger(player.root.position, player.collisionRadius * 1.6, forward);
  }
  enemies.setFireEnabled(false);
  enemies.cancelPendingReset();
  alliedSquadron?.setEncounter(1, 1);
  gameStarted = false;
  clearWinTimer();
  showResult('Przegrana', true);
}

function handleVictory(): void {
  winPending = false;
  alliedSquadron?.setEncounter(1, 1);
  clearWinTimer();
  showResult('Zwyciestwo', false);
}

function scheduleNextWave(fighters: number, interceptors: number = 0, includeAlpha: boolean = false): void {
  clearWinTimer();
  const waveDelayMs = 10000;
  const regenLeadMs = 3000;
  regenTimer = window.setTimeout(() => {
    player.fullyHeal();
  }, Math.max(0, waveDelayMs - regenLeadMs));
  winTimer = window.setTimeout(async () => {
    if (!await enemies.reset(fighters, player, level === 1 && destroyer ? destroyer.position : undefined, interceptors, includeAlpha, level === 2 ? EnemyType.Patrol : EnemyType.Fighter, level === 2)) return;
    resetEnemyIcons(enemies.getEnemyTypes());
    enemies.setActive(true);
    enemies.setFireEnabled(true);
    if (level === 2) alliedSquadron?.setEncounter(level, wave);
    if (level === 1) setArrivalFocusFromEnemies();
  }, 10000);
}

async function advanceWave(): Promise<void> {
  const next = nextEncounter(level, wave, forcedNextWave);
  forcedNextWave = null;
  if (nextWaveBtn) {
    nextWaveBtn.textContent = 'Nastepna fala: AUTO';
    nextWaveBtn.classList.remove('active');
  }

  if (!next) { handleVictory(); return; }
  if (next.level === 2 && level === 1) { await startLevelTwo(); return; }
  wave = next.wave;
  if (level === 2) {
    const encounter = levelTwoWave(wave);
    if (encounter) scheduleNextWave(encounter.fighters, encounter.interceptors, encounter.includeAlpha);
    else handleVictory();
    return;
  }
  if (wave === 1) {
    scheduleNextWave(1); // 1 Fighter
  } else if (wave === 2) {
    scheduleNextWave(2); // 2 Fighters
  } else if (wave === 3) {
    scheduleNextWave(3); // 3 Fighters
  } else if (wave === 4) {
    scheduleNextWave(2, 1); // 2 Fighters + 1 Interceptor
  } else if (wave === 5) {
    scheduleNextWave(2, 2); // 2 Fighters + 2 Interceptors
  } else if (wave === 6) {
    scheduleNextWave(0, 2, true); // TIE-1 (Alpha) + 2 Interceptors
  } else {
    handleVictory();
  }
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
  for (let i = asteroids.length - 1; i >= 0; i -= 1) {
    const ast = asteroids[i];
    const pos = ast.mesh.position;

    // player collision
    if (!player.isDestroyed() && pos.distanceTo(player.root.position) <= ast.radius + player.collisionRadius) {
      explosions.trigger(pos, player.collisionRadius * 1.6);
      player.destroy();
      handlePlayerDestroyed(true);
      removeAsteroid(i);
      gameStarted = false;
      if (resultModal) resultModal.classList.remove('hidden');
      if (resultMessage) resultMessage.textContent = 'Przegrana';
      enemies.setActive(false);
      enemies.setFireEnabled(false);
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
    fullscreenBtn.classList.toggle('active', !!document.fullscreenElement);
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
        const group = createRebelCapitalShip(model, ship).group;
        ship.surfaceMeshes = [group];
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
      onFighterDestroyed: (position: THREE.Vector3) => explosions.trigger(position, 13)
    });
    scene.add(backgroundBattle.group);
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
    .then(async gltf => {
      let variant: THREE.Object3D | null = null;
      try {
        variant = destroyer ? destroyer.clone(true) : (await new GLTFLoader().loadAsync(`${ASSETS_PATH}/destructor_pesado_imperial_isd_1/scene.gltf`)).scene;
        variant.position.set(0, 0, 0); variant.rotation.set(0, 0, 0); variant.scale.set(1, 1, 1);
      } catch (error) {
        console.warn('Could not load the alternate Star Destroyer:', error);
      }
      levelTwoAlternateDestroyerLoaded = !!variant;
      const fleet = createImperialCapitalShips(gltf.scene, variant);
      levelTwoDestroyer = fleet.group; levelTwoImperialShips = fleet.ships;
      scene.add(levelTwoDestroyer);
      levelTwoDestroyer.visible = level === 2;
      const credit = document.getElementById('level-two-destroyer-credit');
      if (credit) credit.hidden = level !== 2;
      const alternateCredit = document.getElementById('level-two-alternate-credit');
      if (alternateCredit) alternateCredit.hidden = level !== 2 || !levelTwoAlternateDestroyerLoaded;
    })
    .catch(error => console.warn('Could not load the level 2 Star Destroyer:', error))
    .finally(() => { levelTwoDestroyerLoading = null; });
}

function setLevelEnvironment(nextLevel: number): void {
  if (deathStarCloseup) setCloseup(false);
  level = nextLevel;
  if (level !== 2) alliedSquadron?.setEncounter(1, 1);
  if (nextWaveSelect) {
    const lastWave = level === 2 ? 4 : 6;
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
    capitalFire = createCapitalFire({ camera,
      getImperials: () => levelTwoDestroyer?.visible ? (levelTwoImperialShips ?? []) : [],
      getRebels: () => {
        const available = backgroundBattle?.group.visible ? [...backgroundBattle.capitalShips] : [];
        for (const ship of LEVEL_TWO_CAPITAL_LAYOUT.additional) if (extraRebelShips.get(ship.key)?.visible) available.push(ship);
        return available;
      }
    });
    scene.add(capitalFire.group);
  }
  if (capitalFire) { capitalFire.group.visible = level === 2; if (level === 2) capitalFire.reset(); }
  if (level === 2 && !ambientSquadrons) {
    ambientSquadrons = createAmbientSquadrons({ player: player.root, camera,
      onFighterDestroyed: (position: THREE.Vector3) => explosions.trigger(position, 13) });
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
  const credit = document.getElementById('death-star-credit');
  if (credit) credit.hidden = level !== 2;
  const destroyerCredit = document.getElementById('level-two-destroyer-credit');
  if (destroyerCredit) destroyerCredit.hidden = level !== 2 || !levelTwoDestroyer;
  const alternateCredit = document.getElementById('level-two-alternate-credit');
  if (alternateCredit) alternateCredit.hidden = level !== 2 || !levelTwoAlternateDestroyerLoaded;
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
  backdrop.scale.setScalar(8000 / dimension);
  backdrop.position.set(0, -1800, -8500);
  backdrop.visible = false;
  scene.add(backdrop);
  return backdrop;
}

async function startLevelTwo(): Promise<void> {
  if (levelTransition) return;
  levelTransition = true;
  loadBackgroundBattle(); // Start loading the skirmish as soon as the level transition begins.
  clearWinTimer();
  if (firstWaveTimer !== null) { window.clearTimeout(firstWaveTimer); firstWaveTimer = null; }
  enemies.cancelPendingReset();
  if (levelTwoBtn) { levelTwoBtn.disabled = true; levelTwoBtn.textContent = 'Ladowanie poziomu 2...'; }
  try {
    if (!deathStar) deathStar = await loadOriginalDeathStar();
  } catch (error) {
    console.error('Level 2 unavailable: could not load original Death Star', error);
    if (levelTwoBtn) levelTwoBtn.textContent = 'Blad ladowania poziomu 2';
    levelTransition = false;
    if (levelTwoBtn) levelTwoBtn.disabled = false;
    return;
  }
  if (levelTwoBtn) { levelTwoBtn.disabled = false; levelTwoBtn.textContent = 'Poziom 2: Gwiazda Smierci'; }
  clearWinTimer();
  if (firstWaveTimer !== null) { window.clearTimeout(firstWaveTimer); firstWaveTimer = null; }
  if (!loopStarted) startGame();
  if (firstWaveTimer !== null) { window.clearTimeout(firstWaveTimer); firstWaveTimer = null; }
  if (controlsModal) controlsModal.classList.add('hidden');
  if (resultModal) resultModal.classList.add('hidden');
  gameStarted = true;
  winPending = false;
  forcedNextWave = null;
  enemies.setActive(false);
  enemies.setFireEnabled(false);
  player.reset();
  moveFlightTowardBackdrop(player.root, deathStar);
  setLevelEnvironment(2);
  wave = 1;
  if (!alliedSquadron && player.model) {
    alliedSquadron = createAlliedSquadron({
      scene, player: player.root, model: player.model,
      getTargets: () => enemies.getAllyTargets(),
      hitTarget: (target: THREE.Object3D) => enemies.hitByAlly(target, onEnemyDestroyed),
      createEffects: (root: THREE.Object3D) => player.createAlliedEffects(root),
      camera, onStatusChange: updateAllyIcons
    });
  }
  alliedSquadron?.setEncounter(1, 1);
  alliedSquadron?.setEncounter(2, wave);
  arrivalFocusUntil = 0;
  arrivalFocusTarget = null;
  arrivalFocusCamera = null;
  arrivalFocusUp = null;
  arrivalFocusQueued = null;
  showEnemyBars = true;
  resetFlightView(camera, player.root, smoothedLook, prevPlayerPos, CAMERA_RIG.cameraOffset, CAMERA_RIG.lookOffset);
  resetEnemyIcons([]);
  try {
    const encounter = levelTwoWave(1)!;
    if (!await enemies.reset(encounter.fighters, player, undefined, encounter.interceptors, encounter.includeAlpha, EnemyType.Patrol, true)) return;
    resetEnemyIcons(enemies.getEnemyTypes());
    enemies.setActive(true);
    enemies.setFireEnabled(true);
  } finally { levelTransition = false; }
}

async function restartGame(): Promise<void> {
  setLevelEnvironment(1);
  clearWinTimer();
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
