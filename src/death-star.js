import * as THREE from 'three';

// The station sits far beyond the scene's combat fog, so its materials must
// opt out just like the existing planet and Star Destroyer backdrops.
export function prepareDeathStar(root) {
  root.traverse(node => {
    if (!node.isMesh) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      material.fog = false;
      if (material.emissive) material.emissive.setHex(0x282e35);
      material.needsUpdate = true;
    }
  });
}

const START_CAMERA_POSITION = new THREE.Vector3(0, 6, 54);
const ORIGINAL_SUN_OFFSET = new THREE.Vector3(4800, 1800, -4500).sub(START_CAMERA_POSITION);
export const LEVEL_TWO_LIGHT_POSITION = START_CAMERA_POSITION.clone().addScaledVector(ORIGINAL_SUN_OFFSET, 0.1);
// Keep the same distance and elevation, but place the sun behind the starting view.
const LEVEL_TWO_SUN_OFFSET = ORIGINAL_SUN_OFFSET.clone().multiply(new THREE.Vector3(1, 1, -1)).multiplyScalar(5.4);
export const LEVEL_TWO_SUN_POSITION = START_CAMERA_POSITION.clone().add(LEVEL_TWO_SUN_OFFSET);
export const LEVEL_TWO_SUN_CORE_SCALE = 160;
export const LEVEL_TWO_LIGHT_COLOR = 0xb9dcff;
export const LEVEL_TWO_LIGHT_INTENSITY = 0.42 * 1.15;

function makeSunDiscTexture() {
  const size = 256, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
    const i = (y * size + x) * 4;
    const t = THREE.MathUtils.clamp(radius, 0, 1);
    const edge = Math.max(0, 1 - t * t);
    const fade = Math.exp(-2.2 * t * t) * edge;
    pixels[i] = Math.round(255 - 35 * t); pixels[i + 1] = Math.round(255 - 14 * t); pixels[i + 2] = 255;
    pixels[i + 3] = Math.round(255 * fade);
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  return texture;
}

let levelTwoHaloTexture = null;
function makeLevelTwoHaloTexture() {
  if (levelTwoHaloTexture) return levelTwoHaloTexture;
  const size = 256, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const t = Math.min(1, Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1));
    const i = (y * size + x) * 4;
    pixels[i] = Math.round(255 - 40 * t); pixels[i + 1] = Math.round(255 - 16 * t); pixels[i + 2] = 255;
    pixels[i + 3] = Math.round(255 * Math.exp(-4.3 * t) * (1 - THREE.MathUtils.smoothstep(t, .8, 1)));
  }
  levelTwoHaloTexture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  levelTwoHaloTexture.minFilter = THREE.LinearFilter; levelTwoHaloTexture.magFilter = THREE.LinearFilter;
  levelTwoHaloTexture.needsUpdate = true;
  return levelTwoHaloTexture;
}

export function prepareLevelTwoSun(sun) {
  const halo = sun.getObjectByName('sun-halo');
  // Match level one's apparent halo size despite the more distant level-two sun.
  if (halo) {
    halo.userData.baseScale = (784 * 9.6 / 6000) * LEVEL_TWO_SUN_OFFSET.length() / 3.2;
    halo.userData.opacityMultiplier = 0.65;
    halo.material.map = makeLevelTwoHaloTexture();
    halo.material.color.setHex(0xc3e6ff);
    halo.material.needsUpdate = true;
  }
  const core = sun.children[1];
  const glow = sun.children[2];
  core.geometry.computeBoundingSphere();
  const diameter = core.geometry.boundingSphere.radius * 2 * LEVEL_TWO_SUN_CORE_SCALE;
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeSunDiscTexture(), color: 0xe7f4ff, transparent: true, blending: THREE.AdditiveBlending,
    depthTest: false, depthWrite: false, fog: false, toneMapped: false
  }));
  disc.name = 'level-two-sun-disc';
  disc.scale.set(diameter * 2.4, diameter * 2.4, 1);
  disc.renderOrder = -1000;
  sun.remove(core); sun.add(disc);
  core.geometry.dispose(); core.material.dispose();
  glow.scale.set(1250, 1250, 1);
  glow.material.map = makeLevelTwoHaloTexture();
  glow.material.color.setHex(0xb9dcff);
  glow.material.needsUpdate = true;
  glow.material.opacity = 0.22;
}

export function updateSunHalo(sun, camera, time) {
  if (!sun) return;
  const halo = sun.getObjectByName('sun-halo');
  if (!halo) return;
  const baseScale = halo.userData.baseScale ?? halo.scale.x;
  const distance = camera.position.distanceTo(sun.position);
  const scaleFactor = THREE.MathUtils.clamp(distance / 6000, 0.6, 3.2);
  const pulsate = 1 + Math.sin(time * 0.6) * 0.06;
  halo.scale.setScalar(baseScale * scaleFactor * pulsate);
  halo.material.opacity = THREE.MathUtils.clamp(0.5 + Math.sin(time * 0.8) * 0.15, 0.25, 0.8) * (halo.userData.opacityMultiplier ?? 1);
  halo.userData.baseScale = baseScale;
}

// It is scenery, so keep its apparent distance and direction as the player flies.
export function updateLevelTwoSunPosition(sun, camera) {
  sun.position.copy(camera.position).add(LEVEL_TWO_SUN_OFFSET);
}

export function createDeathStarLight() {
  const light = new THREE.DirectionalLight(0xd4e8ff, 0.224 * 1.15);
  light.position.copy(LEVEL_TWO_LIGHT_POSITION);
  light.target.position.set(0, -1800, -8500);
  light.visible = false;
  light.castShadow = false;
  return light;
}

export function moveDeathStarLight(light, target) {
  light.position.add(new THREE.Vector3().subVectors(target, light.target.position));
  light.target.position.copy(target);
}

export function createLevelTwoFillLight() {
  const light = new THREE.AmbientLight(0xc7d7e8, 0.2);
  light.visible = false;
  return light;
}

// The source model's shallow dish faces -Z and has no surface textures.
// Keep the source mesh intact; add lightweight, fog-free details around it.
export function configureDeathStarBackdrop(backdrop, radius) {
  const dishDirection = new THREE.Vector3(0, 0.48, -0.877).normalize();
  const segments = 64;
  const bands = [0, 0.045, 0.12, 0.21, 0.255, 0.275, 0.285];
  const bandColors = [0x26323b, 0x303f4b, 0x465762, 0x687984, 0x9caab0, 0x46535b, 0x293740];
  const positions = [], colors = [], indices = [];
  for (let band = 0; band < bands.length; band++) {
    const color = new THREE.Color(bandColors[band]);
    for (let i = 0; i <= segments; i++) {
      const angle = i * Math.PI * 2 / segments;
      positions.push(Math.cos(angle) * bands[band] * radius, Math.sin(angle) * bands[band] * radius, 0);
      colors.push(color.r, color.g, color.b);
      if (band > 0 && i < segments) {
        const a = (band - 1) * (segments + 1) + i, b = band * (segments + 1) + i;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const dishGeometry = new THREE.BufferGeometry();
  dishGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  dishGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  dishGeometry.setIndex(indices);
  dishGeometry.computeVertexNormals();
  const dish = new THREE.Mesh(dishGeometry, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  dish.name = 'superlaser-detail';
  dish.position.copy(dishDirection).multiplyScalar(radius * 1.008);
  dish.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dishDirection);
  backdrop.add(dish);

  const rays = [];
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI * 2 / 12;
    rays.push(Math.cos(a) * radius * 0.04, Math.sin(a) * radius * 0.04, radius * 0.001,
      Math.cos(a) * radius * 0.24, Math.sin(a) * radius * 0.24, radius * 0.001);
  }
  const rayGeometry = new THREE.BufferGeometry();
  rayGeometry.setAttribute('position', new THREE.Float32BufferAttribute(rays, 3));
  dish.add(new THREE.LineSegments(rayGeometry, new THREE.LineBasicMaterial({ color: 0xb2c0c5, transparent: true, opacity: 0.55, fog: false })));

  const lines = [];
  const point = (latitude, longitude) => new THREE.Vector3(
    Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude), Math.cos(latitude) * Math.cos(longitude)
  );
  const addLine = (a, b) => {
    if (a.dot(dishDirection) > 0.95 || b.dot(dishDirection) > 0.95) return;
    lines.push(a.x * radius * 1.004, a.y * radius * 1.004, a.z * radius * 1.004,
      b.x * radius * 1.004, b.y * radius * 1.004, b.z * radius * 1.004);
  };
  for (let lat = -10; lat <= 10; lat++) {
    const latitude = lat * Math.PI / 24;
    for (let i = 0; i < 96; i++) addLine(point(latitude, i * Math.PI / 48), point(latitude, (i + 1) * Math.PI / 48));
  }
  for (let lon = 0; lon < 48; lon++) {
    const longitude = lon * Math.PI / 24;
    for (let i = -22; i < 22; i++) {
      if ((i + lon) % 4 === 0) continue;
      addLine(point(i * Math.PI / 48, longitude), point((i + 1) * Math.PI / 48, longitude));
    }
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const panels = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: 0x27343c, transparent: true, opacity: 0.5, fog: false }));
  panels.name = 'surface-panels';
  backdrop.add(panels);
  backdrop.rotation.y = Math.PI;
}
