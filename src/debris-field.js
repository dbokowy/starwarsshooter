import * as THREE from 'three';
import { DESTROYED_CAPITAL_POSITION, DESTROYED_CAPITAL_LENGTH, DESTROYED_CAPITAL_ROTATION } from './background-battle.js';
import { graphicsProfile } from './graphics-quality.js';

// Sizes are comparable to a fighter (roughly 13–25 world units), not capitals.
export const DEBRIS_MODELS = [
  { key: 'tie-wing', path: 'tie-wing.glb', minSize: 10, maxSize: 17 },
  { key: 'x-wing', path: 'x-wing-wing.glb', minSize: 10, maxSize: 18 },
  { key: 'cockpit-console', path: 'cockpit-console.glb', minSize: 8, maxSize: 15 },
  { key: 'maneuvering-thruster', path: 'maneuvering-thruster.glb', minSize: 9, maxSize: 18 },
  { key: 'laser-turret', path: 'laser-turret.glb', minSize: 9, maxSize: 17 },
  { key: 'truss-frame', path: 'truss-frame.glb', minSize: 20, maxSize: 42 },
  { key: 'textured-field', path: 'textured-field.glb', minSize: 55, maxSize: 90 },
  { key: 'wreckage-cloud', path: 'wreckage-cloud.glb', minSize: 55, maxSize: 90 },
  { key: 'avionics-box', path: 'avionics-box.glb', minSize: 5, maxSize: 10 },
  { key: 'conduit-pipe', path: 'conduit-pipe.glb', minSize: 6, maxSize: 13 },
  { key: 'debris-plating', path: 'debris-plating.glb', minSize: 7, maxSize: 15 },
  { key: 'debris-girder', path: 'debris-girder.glb', minSize: 7, maxSize: 16 },
  { key: 'armor-shard', path: 'armor-shard.glb', minSize: 5, maxSize: 11 },
  { key: 'hydraulic-actuator', path: 'hydraulic-actuator.glb', minSize: 6, maxSize: 13 },
  { key: 'debris-pod', path: 'debris-pod.glb', minSize: 8, maxSize: 16 }
];

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

// Wrecks can collide with the player and are independent of wave progression.
export function createDebrisField({ models, player, camera, origin: startPosition = player.position, seed = Math.floor(Math.random() * 0x100000000), mobile = false }) {
  const group = new THREE.Group(); group.name = 'battle-debris'; group.visible = false;
  group.userData.playerCollision = true;
  const random = randomGenerator(seed), origin = startPosition.clone();
  const instances = [], meshes = [], perType = [], maxVisible = 8, maxTotal = mobile ? 60 : 96;
  let quality = 'high';
  const maxRenderDistance = 8000, hazardPriorityDistance = 1250;
  const rand = (min, max) => min + random() * (max - min);
  // Keep the starting approach clear; the field itself is anchored to the wreck.
  const approach = new THREE.Line3(origin, origin.clone().add(new THREE.Vector3(-.446, 0, -.895).multiplyScalar(260)));
  const approachClosest = new THREE.Vector3();
  DEBRIS_MODELS.forEach((spec, typeIndex) => {
    const entries = [], phase = rand(0, Math.PI * 2);
    const count = spec.key === 'textured-field' ? 34 : 27;
    const largeCount = spec.key === 'truss-frame' ? 4 :
      (spec.key === 'x-wing' || spec.key === 'debris-plating' ? 3 : (spec.key === 'laser-turret' ? 2 : 0));
    const largeIndices = new Set(Array.from({ length: largeCount }, (_, index) => Math.floor(index * count / largeCount)));
    for (let i = 0; i < count; i++) {
      const large = largeIndices.has(i);
      const size = large ? rand(130, 230) : rand(spec.minSize, spec.maxSize);
      let position;
      for (let attempt = 0; attempt < 250; attempt++) {
        // A broken, irregular shell follows the hull's long axis. Stratifying
        // the angle makes every asset type appear on both sides of the ship.
        const angle = phase + (i + rand(.08, .92)) / count * Math.PI * 2;
        const shell = rand(.9, 1.15);
        const local = new THREE.Vector3(rand(-.52, .52) * DESTROYED_CAPITAL_LENGTH,
          Math.cos(angle) * DESTROYED_CAPITAL_LENGTH * .19 * shell,
          Math.sin(angle) * DESTROYED_CAPITAL_LENGTH * .32 * shell);
        const candidate = local.applyEuler(DESTROYED_CAPITAL_ROTATION).add(DESTROYED_CAPITAL_POSITION);
        if (approach.closestPointToPoint(candidate, true, approachClosest).distanceTo(candidate) <= size + 45) continue;
        if (instances.some(other => other.position.distanceTo(candidate) < Math.max(55, (other.size + size) * .55 + 20))) continue;
        position = candidate; break;
      }
      if (!position) throw new Error('Unable to place spaced wreck debris');
      const item = { key: spec.key, clustered: true, large, position, size,
        rotation: new THREE.Euler(rand(-Math.PI, Math.PI), rand(-Math.PI, Math.PI), rand(-Math.PI, Math.PI)),
        spin: new THREE.Vector3(rand(-.025, .025), rand(-.03, .03), rand(-.025, .025)) };
      entries.push(item); instances.push(item);
    }
    perType.push({ spec, mesh: null, normalized: null, entries, selected: [] });
  });

  function addModel(key, root) {
    const fleet = perType.find(item => item.spec.key === key);
    if (!fleet) throw new Error(`Unknown debris model: ${key}`);
    if (fleet.mesh) return;
    root.updateMatrixWorld(true);
    const parts = [];
    root.traverse(node => { if (node.isMesh && !node.isSkinnedMesh) parts.push(node); });
    if (parts.length !== 1 || Array.isArray(parts[0].material)) throw new Error(`Expected one static debris mesh: ${key}`);
    const part = parts[0], bounds = new THREE.Box3().setFromObject(root);
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    fleet.localBounds = part.geometry.boundingBox.clone();
    const center = bounds.getCenter(new THREE.Vector3()), dimensions = bounds.getSize(new THREE.Vector3());
    const longest = Math.max(dimensions.x, dimensions.y, dimensions.z);
    if (!Number.isFinite(longest) || longest <= 0) throw new Error(`Empty debris model: ${key}`);
    const normalized = new THREE.Matrix4().makeScale(1 / longest, 1 / longest, 1 / longest)
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z)).multiply(part.matrixWorld);
    const material = part.material.clone();
    // A modest diffuse fill keeps metallic wrecks legible without an HDR environment.
    if (material.isMeshStandardMaterial) {
      material.metalness = Math.min(material.metalness, .45);
      material.emissive.setHex(0x9ca8b4); material.emissiveIntensity = .55;
      if (material.map) material.emissiveMap = material.map;
    }
    material.fog = false;
    const mesh = new THREE.InstancedMesh(part.geometry, material, maxVisible);
    mesh.name = `debris-${key}`; mesh.count = 0; mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mesh); meshes.push(mesh);
    fleet.mesh = mesh; fleet.normalized = normalized;
  }
  for (const spec of DEBRIS_MODELS) if (models.has(spec.key)) addModel(spec.key, models.get(spec.key));

  function addLod(key, geometry) {
    const fleet = perType.find(item => item.spec.key === key);
    if (!fleet?.mesh || fleet.lodMesh || !geometry?.attributes?.position) return;
    const mesh = new THREE.InstancedMesh(geometry, fleet.mesh.material, maxVisible);
    mesh.name = `debris-lod-${key}`; mesh.count = 0; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mesh); meshes.push(mesh); fleet.lodMesh = mesh;
  }

  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), matrix = new THREE.Matrix4(), final = new THREE.Matrix4();
  const sphere = new THREE.Sphere(), rotation = new THREE.Quaternion(), euler = new THREE.Euler(), scale = new THREE.Vector3(), cameraPosition = new THREE.Vector3();
  const segment = new THREE.Line3(), closest = new THREE.Vector3();
  const localStart = new THREE.Vector3(), localEnd = new THREE.Vector3(), localDirection = new THREE.Vector3();
  const localBox = new THREE.Box3(), localRay = new THREE.Ray(), localHit = new THREE.Vector3();
  const candidates = [];
  let rendered = [], previousRendered = [];
  function update(time = 0) {
    if (!group.visible) { for (const mesh of meshes) mesh.count = 0; rendered.length = 0; previousRendered.length = 0; return; }
    const reusable = previousRendered; previousRendered = rendered; rendered = reusable; rendered.length = 0;
    camera.updateMatrixWorld();
    camera.getWorldPosition(cameraPosition);
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    candidates.length = 0;
    for (const fleet of perType) {
      fleet.selected.length = 0;
      if (!fleet.mesh) continue;
      for (const item of fleet.entries) {
        if (item.destroyed) continue;
        const playerDistanceSquared = item.position.distanceToSquared(player.position);
        const distanceSquared = item.position.distanceToSquared(cameraPosition);
        if (distanceSquared >= maxRenderDistance * maxRenderDistance) continue;
        sphere.center.copy(item.position); sphere.radius = item.size * .9 + 12;
        if (!frustum.intersectsSphere(sphere)) continue;
        item.distanceSquared = distanceSquared;
        item.playerDistanceSquared = playerDistanceSquared;
        item.fleet = fleet;
        candidates.push(item);
      }
    }
    candidates.sort((a, b) => {
      const aNear = a.playerDistanceSquared < hazardPriorityDistance ** 2;
      const bNear = b.playerDistanceSquared < hazardPriorityDistance ** 2;
      if (aNear !== bNear) return aNear ? -1 : 1;
      if (!aNear && a.large !== b.large) return a.large ? -1 : 1;
      return aNear ? a.playerDistanceSquared - b.playerDistanceSquared : a.distanceSquared - b.distanceSquared;
    });
    let total = 0;
    for (const item of candidates) {
      if (item.fleet.selected.length >= maxVisible) continue;
      item.fleet.selected.push(item);
      if (++total >= maxTotal) break;
    }
    for (const fleet of perType) {
      if (!fleet.mesh) continue;
      const selected = fleet.selected;
      let visible = 0, distant = 0;
      for (const item of selected) {
        // Keep nearby obstacles full-sized; only distant appearances fade in.
        const fade = Math.min(1, (maxRenderDistance - Math.sqrt(item.distanceSquared)) / 600);
        euler.set(item.rotation.x + time * item.spin.x, item.rotation.y + time * item.spin.y, item.rotation.z + time * item.spin.z);
        rotation.setFromEuler(euler); scale.setScalar(item.size * fade);
        matrix.compose(item.position, rotation, scale); final.multiplyMatrices(matrix, fleet.normalized);
        if (fleet.lodMesh && item.distanceSquared > graphicsProfile(quality).lodDistance ** 2 && item.playerDistanceSquared > 350 ** 2)
          fleet.lodMesh.setMatrixAt(distant++, final);
        else fleet.mesh.setMatrixAt(visible++, final);
        if (!item.collisionInverse) item.collisionInverse = new THREE.Matrix4();
        item.collisionInverse.copy(final).invert();
        rendered.push(item);
      }
      fleet.mesh.count = visible; fleet.mesh.instanceMatrix.needsUpdate = true;
      if (fleet.lodMesh) { fleet.lodMesh.count = distant; fleet.lodMesh.instanceMatrix.needsUpdate = true; }
    }
  }
  function hitAgainst(list, from, to, radius) {
    if (!group.visible) return null;
    segment.set(from, to);
    const stationary = from.distanceToSquared(to) < 1e-10;
    // Only the preceding rendered frame can contain hazards the player saw.
    for (const item of list) {
      if (item.destroyed) continue;
      const hitRadius = radius + item.size * .35;
      if (stationary) closest.copy(to); else segment.closestPointToPoint(item.position, true, closest);
      // Cheap broad phase, then an oriented box derived from the actual mesh bounds.
      if (closest.distanceToSquared(item.position) > (hitRadius + item.size * .6) ** 2) continue;
      localStart.copy(from).applyMatrix4(item.collisionInverse); localEnd.copy(to).applyMatrix4(item.collisionInverse);
      const e = item.collisionInverse.elements;
      const scale = Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
      localBox.copy(item.fleet.localBounds).expandByScalar(radius * scale);
      if (localBox.containsPoint(localStart) || localBox.containsPoint(localEnd)) return item;
      const length = localDirection.subVectors(localEnd,localStart).length();
      if (length > 1e-10) {
        localRay.set(localStart,localDirection.multiplyScalar(1 / length));
        if (localRay.intersectBox(localBox,localHit) && localHit.distanceToSquared(localStart) <= length * length) return item;
      }
    }
    return null;
  }
  return { group, meshes, instances, addModel, addLod, update, setQuality(value) { quality = value; },
    destroy(item) { if (!instances.includes(item) || item.destroyed) return false; item.destroyed = true; return true; },
    restore() { for (const item of instances) item.destroyed = false; },
    hitPlayer: (from, to, radius) => hitAgainst(previousRendered, from, to, radius),
    hitSegment: (from, to, radius = 0) => hitAgainst(rendered, from, to, radius),
    get renderedInstances() { return rendered; } };
}

// Use the existing visible-instance collision data; the larger wreck remains an
// indestructible occluder, and all other callers can keep using read-only hits.
export function createDebrisProjectileHit({ debris, wreck, onDestroy }) {
  const segment = new THREE.Line3(), closest = new THREE.Vector3();
  return (from, to, radius = 0) => {
    const item = debris.hitSegment(from, to, radius);
    if (!item) return !!wreck.hitSegment(from, to, radius);
    if (from.distanceToSquared(to) < 1e-10) closest.copy(from);
    else segment.set(from, to).closestPointToPoint(item.position, true, closest);
    if (wreck.hitSegment(from, closest, radius)) return true;
    if (debris.destroy(item)) onDestroy(item);
    return true;
  };
}

// Match the exact set used by collision detection: invisible debris is harmless.
export function appendRenderedDebrisObstacles(list, field) {
  if (!field?.group.visible) return;
  for (const item of field.renderedInstances) {
    if (!item.destroyed) list.push({ position: item.position, radius: item.size * .6, hazard: true });
  }
}

// Models are requested only after level two starts and then reused on return.
// A transition back to level one during loading never attaches the field.
export function createDebrisController({ loader, scene, player, camera, assetPath, mobile = false, onError = console.warn }) {
  const models = new Map();
  const pendingModels = new Map();
  let active = false, field = null, loading = null, startPosition = null, quality = 'high';
  const lodModels = new Map();
  async function getLod(spec) {
    if (lodModels.has(spec.key)) return lodModels.get(spec.key);
    if (typeof window === 'undefined') return null;
    try {
      const response = await fetch(`${assetPath}/meshy-debris/lod/${spec.key}.bin`);
      if (!response.ok) return null;
      const data = await response.arrayBuffer(), header = new DataView(data);
      const count = header.getUint32(0,true), indices = header.getUint32(4,true);
      if (count < 3 || indices < 3 || data.byteLength !== 8 + count * 32 + indices * 4) return null;
      let offset = 8; const geometry = new THREE.BufferGeometry();
      for (const [name,size] of [['position',3],['normal',3],['uv',2]]) {
        const values = new Float32Array(data,offset,count*size); offset += count*size*4;
        geometry.setAttribute(name,new THREE.BufferAttribute(values,size));
      }
      geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(data,offset,indices),1));
      geometry.computeBoundingSphere(); lodModels.set(spec.key,geometry); return geometry;
    } catch { return null; } // A missing optional LOD never prevents the level loading.
  }
  function getModel(key) {
    if (models.has(key)) return Promise.resolve(models.get(key));
    if (pendingModels.has(key)) return pendingModels.get(key);
    const spec = DEBRIS_MODELS.find(item => item.key === key);
    if (!spec) return Promise.reject(new Error(`Unknown debris model: ${key}`));
    const request = loader.loadAsync(`${assetPath}/meshy-debris/${spec.path}`)
      .then(gltf => { models.set(key, gltf.scene); return gltf.scene; })
      .finally(() => pendingModels.delete(key));
    pendingModels.set(key, request);
    return request;
  }
  function setActive(enabled) {
    active = !!enabled;
    if (!active) { if (field) { field.group.visible = false; field.update(); } return Promise.resolve(null); }
    if (!field) {
      startPosition = player.position.clone();
      field = createDebrisField({ models, player, camera, origin: startPosition, mobile });
      field.setQuality(quality);
    }
    field.group.visible = true;
    if (field.meshes.length && !field.group.parent) scene.add(field.group);
    if (loading) return loading;
    loading = (async () => {
      const lodRequests = new Map(DEBRIS_MODELS.map(spec => [spec.key,getLod(spec)]));
      for (const spec of DEBRIS_MODELS) {
        if (!active) return null;
        await getModel(spec.key);
        if (!active) return null;
        field.addModel(spec.key, models.get(spec.key));
        const lod = await lodRequests.get(spec.key);
        if (!active) return null;
        if (lod) field.addLod(spec.key,lod);
        if (!field.group.parent) scene.add(field.group);
      }
      return field;
    })().catch(error => { onError('Could not load battle debris:', error); return null; }).finally(() => { loading = null; });
    return loading;
  }
  return { getModel, setActive, setQuality(value) { quality = value; field?.setQuality(value); }, update: time => { if (active && field) field.update(time); },
    destroy: item => !!(active && field?.destroy(item)), restore: () => field?.restore(),
    hitPlayer: (from, to, radius) => active && field ? field.hitPlayer(from, to, radius) : null,
    hitSegment: (from, to, radius = 0) => active && field ? field.hitSegment(from, to, radius) : null,
    get field() { return field; } };
}
