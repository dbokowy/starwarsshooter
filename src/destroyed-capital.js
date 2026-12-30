import * as THREE from 'three';
import { DESTROYED_CAPITAL_POSITION, DESTROYED_CAPITAL_LENGTH, DESTROYED_CAPITAL_ROTATION } from './background-battle.js';
import { createFireParticles } from './fire-particles.js';
import { createElectricDamage } from './electric-damage.js';

// Decorative scenery: the live capital ships and their collisions remain independent.
export function createDestroyedCapitalWreck({ source, mobile = false }) {
  const group = new THREE.Group(); group.name = 'destroyed-capital-wreck';
  group.userData.playerCollision = false;
  group.position.copy(DESTROYED_CAPITAL_POSITION);
  const model = source.clone(true); model.name = 'destroyed-capital-model';
  // Keep the loaded source immutable and normalize only its scene instance.
  model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); model.scale.set(1, 1, 1); model.visible = true;
  model.traverse(node => {
    if (!node.isMesh || !node.material) return;
    const tune = material => {
      const copy = material.clone();
      // The unlit metallic source is very dark in this scene. Tune only this
      // presentation copy; retain its original image maps and mesh buffers.
      if (copy.isMeshStandardMaterial) { copy.metalness = Math.min(copy.metalness, .2); copy.color.multiplyScalar(5); }
      copy.fog = false; return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(tune) : tune(node.material);
    node.castShadow = false; node.receiveShadow = false;
  });
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model), center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()), longest = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(longest) || longest <= 0) throw new Error('Empty destroyed capital model');
  const scaled = new THREE.Group(); scaled.scale.setScalar(DESTROYED_CAPITAL_LENGTH / longest); scaled.rotation.copy(DESTROYED_CAPITAL_ROTATION);
  model.position.sub(center); scaled.add(model); group.add(scaled);
  group.updateMatrixWorld(true);
  const hull = new THREE.Box3().setFromObject(model), middle = hull.getCenter(new THREE.Vector3()), extent = hull.getSize(new THREE.Vector3());
  const ray = new THREE.Raycaster(), anchors = [];
  for (const [x, z] of [[-.32, -.1], [-.22, .08], [-.10, -.06], [0, .08], [.10, -.07], [.22, .08], [.32, -.1]]) {
    ray.set(new THREE.Vector3(middle.x + extent.x * x, hull.max.y + 100, middle.z + extent.z * z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(model, true)[0];
    if (hit) anchors.push(group.worldToLocal(hit.point.clone()));
  }
  if (!anchors.length) anchors.push(group.worldToLocal(middle.clone()));
  // Sample a bounded number of original hull vertices for extra surface sites;
  // this avoids another set of costly raycasts over the 1.9M-triangle asset.
  const bins = Array.from({ length: anchors.length }, () => null), point = new THREE.Vector3(), normal = new THREE.Vector3();
  model.traverse(node => {
    const position = node.isMesh && node.geometry?.attributes.position, normals = node.isMesh && node.geometry?.attributes.normal;
    if (!position || !normals) return;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(node.matrixWorld), stride = Math.max(1, Math.floor(position.count / 4096));
    for (let i = 0; i < position.count; i += stride) {
      normal.fromBufferAttribute(normals, i).applyMatrix3(normalMatrix).normalize();
      if (normal.y < .25) continue;
      point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      const bin = THREE.MathUtils.clamp(Math.floor((point.x - hull.min.x) / Math.max(1, extent.x) * bins.length), 0, bins.length - 1);
      if (!bins[bin] || point.y > bins[bin].y) bins[bin] = point.clone();
    }
  });
  const samples = bins.filter(Boolean), originalCount = anchors.length;
  for (let i = 0; i < originalCount; i++) {
    const extra = samples.length ? group.worldToLocal(samples[i % samples.length].clone()) : anchors[i].clone().add(new THREE.Vector3(35, 0, 25));
    anchors.push(extra);
  }
  const fire = createFireParticles({ count: mobile ? 120 : 160, radius: 48, mode: 'persistent', anchors, intensity: .8 });
  fire.points.name = 'wreck-fire'; fire.points.renderOrder = 20; group.add(fire.points);
  const electric = createElectricDamage({ root: group, size: 48, anchors });
  electric.setDamaged(true);
  let fireEnabled = true;
  function update(time, playerPosition) {
    group.visible = playerPosition.distanceToSquared(group.position) < 30000 * 30000;
    if (!group.visible || playerPosition.distanceToSquared(group.position) > 9000 * 9000) { fire.points.visible = false; electric.setDamaged(false); return; }
    electric.setDamaged(true);
    if (fireEnabled) fire.update(time); else fire.points.visible = false;
  }
  return { group, update, setFireEnabled(enabled) { fireEnabled = !!enabled; if (!fireEnabled) fire.points.visible = false; } };
}

export function createDestroyedCapitalController({ loader, scene, player, assetPath, mobile = false, onError = console.warn }) {
  let active = false, wreck = null, loading = null, source = null, fireEnabled = true;
  async function setActive(enabled) {
    active = !!enabled;
    if (!active) { if (wreck) wreck.group.visible = false; return null; }
    if (wreck) { wreck.group.visible = true; return wreck; }
    if (loading) return loading;
    loading = (async () => {
      if (!source) source = (await loader.loadAsync(`${assetPath}/meshy-debris/cruiser-fiery-embers-original.glb`)).scene;
      if (!active) return null;
      wreck = createDestroyedCapitalWreck({ source, mobile }); wreck.setFireEnabled(fireEnabled); scene.add(wreck.group); return wreck;
    })().catch(error => { onError('Could not load destroyed capital ship:', error); return null; }).finally(() => { loading = null; });
    return loading;
  }
  return { setActive, update: time => { if (active && wreck) wreck.update(time, player.position); },
    setFireEnabled(enabled) { fireEnabled = !!enabled; wreck?.setFireEnabled(fireEnabled); }, get wreck() { return wreck; } };
}
