import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DESTROYED_CAPITAL_POSITION, DESTROYED_CAPITAL_LENGTH, DESTROYED_CAPITAL_ROTATION } from './background-battle.js';
import { createFireParticles } from './fire-particles.js';
import { createElectricDamage } from './electric-damage.js';
import { createWreckColliderSteps } from './wreck-collision.js';
import { createWreckLighting } from './wreck-lighting.js';
import { findHangarSupplyPositions } from './hangar-supplies.js';

function* createDestroyedCapitalWreckSteps({ source, animations = [], mobile = false }) {
  const group = new THREE.Group(); group.name = 'destroyed-capital-wreck';
  group.userData.playerCollision = true;
  group.position.copy(DESTROYED_CAPITAL_POSITION);
  const model = source.clone(true); model.name = 'destroyed-capital-model';
  const materialCopies = new Map(), lightMaterialCopies = new Map();
  const isResidualPart = node => {
    for (let part = node; part && part !== model; part = part.parent) {
      if (/^Fault_(Bridge|Bay|Side)_[AB]$/.test(part.name)) return true;
    }
    return false;
  };
  // Keep the loaded source immutable and normalize only its scene instance.
  model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); model.scale.set(1, 1, 1); model.visible = true;
  model.traverse(node => {
    if (!node.isMesh || !node.material) return;
    const residualPart = isResidualPart(node), copies = residualPart ? lightMaterialCopies : materialCopies;
    const tune = material => {
      if (copies.has(material)) return copies.get(material);
      const copy = material.clone();
      // Darken only the scene instance, keeping original textures, metalness,
      // and the independent residual-power emitters intact.
      if (!residualPart && copy.color) copy.color.multiplyScalar(.55);
      copy.fog = false; copies.set(material, copy); return copy;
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
  const collider = yield* createWreckColliderSteps(model, { includeMesh: node => !isResidualPart(node) });
  const hangarBox = new THREE.Box3(), hangar = model.getObjectByName('Hangar');
  if (hangar) {
    const inverse = scaled.matrixWorld.clone().invert(), relative = new THREE.Matrix4();
    hangar.traverse(node => {
      if (!node.isMesh || !node.geometry?.attributes.position || isResidualPart(node)) return;
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      if (node.geometry.boundingBox) hangarBox.union(node.geometry.boundingBox.clone().applyMatrix4(relative.multiplyMatrices(inverse, node.matrixWorld)));
    });
  }
  const hull = new THREE.Box3().setFromObject(model), middle = hull.getCenter(new THREE.Vector3()), extent = hull.getSize(new THREE.Vector3());
  const anchors = [], bins = Array.from({ length: 18 }, () => null), point = new THREE.Vector3(), normal = new THREE.Vector3();
  // Sample actual surface vertices rather than repeatedly raycasting the whole
  // dense model. Work is divided by mesh so preparation can yield to rendering.
  const surfaceMeshes = [];
  model.traverse(node => { if (node.isMesh) surfaceMeshes.push(node); });
  for (const node of surfaceMeshes) {
    const position = node.isMesh && node.geometry?.attributes.position, normals = node.isMesh && node.geometry?.attributes.normal;
    if (!position || !normals) continue;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(node.matrixWorld), stride = Math.max(1, Math.floor(position.count / 4096));
    for (let i = 0; i < position.count; i += stride) {
      normal.fromBufferAttribute(normals, i).applyMatrix3(normalMatrix).normalize();
      if (normal.y < .25) continue;
      point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      const bin = THREE.MathUtils.clamp(Math.floor((point.x - hull.min.x) / Math.max(1, extent.x) * bins.length), 0, bins.length - 1);
      if (!bins[bin] || point.y > bins[bin].y) bins[bin] = point.clone();
    }
    yield;
  }
  const samples = bins.filter(Boolean);
  for (let i = 0; i < 18; i++) anchors.push(group.worldToLocal((samples.length ? samples[i % samples.length] : middle).clone()));
  // Concentrate additional sparks and flame on the model's damaged hangar and services.
  for (const name of ['Hangar', 'Services', 'Batteries']) {
    const section = model.getObjectByName(name);
    if (!section) continue;
    const sectionBox = new THREE.Box3().setFromObject(section), sectionSize = sectionBox.getSize(new THREE.Vector3());
    if (sectionBox.isEmpty()) continue;
    const targets = [[.25,.55,.72],[.48,.65,.76],[.7,.45,.75],[.56,.35,.82],[.36,.42,.8]].map(([x,y,z]) =>
      new THREE.Vector3(sectionBox.min.x+sectionSize.x*x, sectionBox.min.y+sectionSize.y*y, sectionBox.min.z+sectionSize.z*z));
    const best = targets.map(() => ({ distance: Infinity, point: null })), meshes = [];
    section.traverse(node => { if (node.isMesh && node.geometry?.attributes.position) meshes.push(node); });
    for (const mesh of meshes) {
      const position = mesh.geometry.attributes.position, stride = Math.max(1, Math.floor(position.count / 512));
      for (let i=0; i<position.count; i+=stride) {
        point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
        targets.forEach((target,j) => { const distance = point.distanceToSquared(target); if (distance < best[j].distance) { best[j].distance = distance; best[j].point = point.clone(); } });
      }
      yield;
    }
    for (const item of best) if (item.point) anchors.push(group.worldToLocal(item.point));
  }
  // Batch compatible static primitives after capturing the original geometry
  // for collisions and damage anchors; keep the loaded source untouched.
  const candidates = [];
  model.traverse(node => { if (node.isMesh && !node.isSkinnedMesh && !isResidualPart(node) && !Array.isArray(node.material)) candidates.push(node); });
  if (candidates.length > 1) {
    const groups = new Map(), inverse = model.matrixWorld.clone().invert();
    for (const mesh of candidates) {
      const signature = Object.entries(mesh.geometry.attributes).map(([name, attr]) =>
        `${name}:${attr.itemSize}:${attr.normalized}:${attr.array.constructor.name}`).sort().join('|');
      const key = `${mesh.material.uuid}|${!!mesh.geometry.index}|${signature}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(mesh);
    }
    const batched = new THREE.Group(); batched.name = 'wreck-static-batches';
    for (const parts of groups.values()) {
      if (parts.length < 2) continue;
      const geometries = [], copies = [];
      for (const mesh of parts) {
        const transform = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
        const identity = transform.elements.every((value, i) => Math.abs(value - (i % 5 === 0 ? 1 : 0)) < 1e-8);
        const geometry = identity ? mesh.geometry : mesh.geometry.clone();
        if (!identity) { geometry.applyMatrix4(transform); copies.push(geometry); }
        geometries.push(geometry);
        yield;
      }
      const merged = mergeGeometries(geometries, false);
      copies.forEach(geometry => geometry.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, parts[0].material); mesh.castShadow = false; mesh.receiveShadow = false;
      batched.add(mesh); parts.forEach(part => { part.visible = false; });
      yield;
    }
    if (batched.children.length) model.add(batched);
  }
  // Add purely visual emitters only after the hull collider and batches are built.
  const lighting = createWreckLighting(model);
  const fire = createFireParticles({ count: mobile ? 156 : 208, radius: 48, mode: 'persistent', anchors, intensity: .8 });
  fire.points.name = 'wreck-fire'; fire.points.renderOrder = 20; group.add(fire.points);
  const electric = createElectricDamage({ root: group, size: 48, anchors, spatial: true, independentTiming: true });
  const clip = THREE.AnimationClip.findByName(animations, 'ResidualPower');
  const mixer = clip ? new THREE.AnimationMixer(model) : null;
  if (mixer) mixer.clipAction(clip).play();
  electric.setDamaged(true);
  let fireEnabled = true;
  function update(time, playerPosition) {
    group.visible = playerPosition.distanceToSquared(group.position) < 30000 * 30000;
    if (!group.visible || playerPosition.distanceToSquared(group.position) > 9000 * 9000) { fire.points.visible = false; electric.setDamaged(false); lighting.setVisible(false); return; }
    lighting.setVisible(true); lighting.update(time);
    electric.setDamaged(true);
    if (mixer && clip.duration > 0) mixer.setTime(Math.max(0, time) % clip.duration);
    if (fireEnabled) fire.update(time); else fire.points.visible = false;
  }
  return { group, update, collider, hitSegment(from, to, radius) { return group.visible && collider.hitSegment(from, to, radius); },
    getHangarSupplyPositions(isClear = () => true) {
      return findHangarSupplyPositions(scaled, hangarBox, (point, from, to) => !collider.hitSegment(from, to, 18) && isClear(point, from, to));
    },
    setFireEnabled(enabled) { fireEnabled = !!enabled; if (!fireEnabled) fire.points.visible = false; } };
}

export function createDestroyedCapitalWreck(options) {
  const steps = createDestroyedCapitalWreckSteps(options);
  let step;
  do { step = steps.next(); } while (!step.done);
  return step.value;
}

async function prepareDestroyedCapitalWreck(options, isActive) {
  const steps = createDestroyedCapitalWreckSteps(options);
  let step;
  do {
    if (!isActive()) { steps.return(); return null; }
    step = steps.next();
    if (!step.done) await new Promise(resolve => setTimeout(resolve, 0));
  } while (!step.done);
  return step.value;
}

export function createDestroyedCapitalController({ loader, scene, player, assetPath, mobile = false, onError = console.warn }) {
  let active = false, wreck = null, loading = null, source = null, animations = [], fireEnabled = true;
  async function setActive(enabled) {
    active = !!enabled;
    if (!active) { if (wreck) wreck.group.visible = false; return null; }
    if (wreck) { wreck.group.visible = true; return wreck; }
    if (loading) return loading;
    loading = (async () => {
      if (!source) {
        const gltf = await loader.loadAsync(`${assetPath}/meshy-debris/wreck-vii-original.glb`);
        if (!THREE.AnimationClip.findByName(gltf.animations || [], 'ResidualPower')) throw new Error('Missing ResidualPower animation');
        source = gltf.scene; animations = gltf.animations;
      }
      if (!active) return null;
      const prepared = await prepareDestroyedCapitalWreck({ source, animations, mobile }, () => active);
      if (!active || !prepared) return null;
      wreck = prepared; wreck.setFireEnabled(fireEnabled); scene.add(wreck.group); return wreck;
    })().catch(error => { onError('Could not load destroyed capital ship:', error); return null; }).finally(() => { loading = null; });
    return loading;
  }
  return { setActive, update: time => { if (active && wreck) wreck.update(time, player.position); },
    hitSegment(from, to, radius = 0) { return !!(active && wreck?.hitSegment(from, to, radius)); },
    setFireEnabled(enabled) { fireEnabled = !!enabled; wreck?.setFireEnabled(fireEnabled); }, get wreck() { return wreck; } };
}
