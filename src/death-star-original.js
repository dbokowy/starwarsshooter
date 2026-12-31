import * as THREE from 'three';

export const DEATH_STAR_REFERENCE_POSITION = new THREE.Vector3(0, -1800, -8500);

// Position the original model half a scaled height above its reference point.
export function placeDeathStarBackdrop(backdrop, modelSize, radius) {
  const dimension = Math.max(modelSize.x, modelSize.y, modelSize.z);
  if (!Number.isFinite(dimension) || dimension <= 0) throw new Error('Empty Death Star model');
  backdrop.position.copy(DEATH_STAR_REFERENCE_POSITION);
  backdrop.position.y += modelSize.y * (2 * radius / dimension) * 0.5;
}

// Adjust only the presentation of this model after tone mapping and color
// conversion. Equal channel scaling preserves its hue and source textures.
function increaseStationContrast(material) {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
      float deathStarLuminance = clamp(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
      float deathStarContrast = deathStarLuminance * deathStarLuminance * (3.0 - 2.0 * deathStarLuminance);
      float deathStarAdjusted = mix(deathStarLuminance, deathStarContrast, 0.6);
      gl_FragColor.rgb *= deathStarAdjusted / max(deathStarLuminance, 0.0001);`);
  };
}

// The FBX contains no texture references. Bind the supplied, unchanged maps.
export function bindOriginalMaterials(root, textures) {
  const hull = new THREE.MeshStandardMaterial({
    name: '1', color: 0xffffff, map: textures.hullColor, normalMap: textures.hullNormal || null,
    roughnessMap: textures.hullRoughness || null, roughness: 0.62, metalness: 0.24,
    emissive: textures.hullEmission ? 0xffffff : 0x000000, emissiveMap: textures.hullEmission || null,
    emissiveIntensity: 0.12, fog: false
  });
  const dish = new THREE.MeshStandardMaterial({
    name: '2', color: 0xffffff, map: textures.dishColor, normalMap: textures.dishNormal || null,
    roughnessMap: textures.dishRoughness || null, roughness: 0.62, metalness: 0.24, fog: false
  });
  increaseStationContrast(hull);
  increaseStationContrast(dish);
  root.traverse(node => {
    if (!node.isMesh) return;
    const bind = material => material.name === '1' ? hull : material.name === '2' ? dish : material;
    node.material = Array.isArray(node.material) ? node.material.map(bind) : bind(node.material);
  });
}

// Frame the original dish; the model and player remain in their current positions.
export function setDeathStarCloseup(camera, backdrop) {
  backdrop.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(backdrop);
  const radius = bounds.getSize(new THREE.Vector3()).length() / (2 * Math.sqrt(3));
  const center = bounds.getCenter(new THREE.Vector3());
  const dish = backdrop.getObjectByName('DeathStar_misa001');
  const target = dish ? new THREE.Box3().setFromObject(dish).getCenter(new THREE.Vector3()) : center;
  camera.position.set(center.x, target.y + radius * 0.15, center.z + radius * 1.35);
  camera.up.set(0, 1, 0);
  camera.fov = 52;
  camera.updateProjectionMatrix();
  camera.lookAt(target);
  camera.updateMatrixWorld();
}

// Independent, brief distant shots: no gameplay bullets and no visible wrapping.
export function createBattleTracers() {
  const count = 8, period = 4, duration = 0.22;
  const positions = new Float32Array(count * 6), colors = new Float32Array(count * 6);
  const palette = Array.from({length: count}, (_, i) => new THREE.Color(i % 3 === 0 ? 0xff5148 : 0x68ff8b));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const lines = new THREE.LineSegments(geometry, material); lines.frustumCulled = false;
  const group = new THREE.Group(); group.visible = false; group.add(lines);
  return {
    group,
    update(time) {
      for (let i = 0; i < count; i++) {
        const phase = ((time + i * period / count) % period + period) % period;
        const active = phase < duration;
        const progress = active ? phase / duration : 0;
        const fade = active ? Math.sin(Math.PI * progress) : 0;
        const direction = i % 2 ? 1 : -1;
        const x = ((i * 263) % 1600) - 800 + direction * progress * 210;
        const y = ((i * 197) % 900) - 320 + progress * 25;
        const z = -2000 - (i % 5) * 280;
        const k = i * 6;
        positions[k] = x; positions[k + 1] = y; positions[k + 2] = z;
        positions[k + 3] = x - direction * 55; positions[k + 4] = y - 7; positions[k + 5] = z + 15;
        for (let j = 0; j < 2; j++) { const offset = k + j * 3; colors[offset] = palette[i].r * fade; colors[offset + 1] = palette[i].g * fade; colors[offset + 2] = palette[i].b * fade; }
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
    }
  };
}
