import * as THREE from 'three';
import { DESTROYED_CAPITAL_POSITION, DESTROYED_CAPITAL_LENGTH, DESTROYED_CAPITAL_ROTATION } from './background-battle.js';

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

// Wrecks can collide with the player, but remain independent of waves and weapons.
export function createDebrisField({ models, player, camera, origin: startPosition = player.position, seed = Math.floor(Math.random() * 0x100000000), mobile = false }) {
  const group = new THREE.Group(); group.name = 'battle-debris'; group.visible = false;
  group.userData.playerCollision = true;
  const random = randomGenerator(seed), origin = startPosition.clone();
  const instances = [], meshes = [], perType = [], maxVisible = 3, maxTotal = mobile ? 16 : 24;
  const maxRenderDistance = 8000, hazardPriorityDistance = 1250;
  const firstLanes = [[-95, -42, -270], [100, 45, -280], [-130, 62, -360], [140, -60, -480]];
  const rand = (min, max) => min + random() * (max - min);

  DEBRIS_MODELS.forEach((spec, typeIndex) => {
    const entries = [];
    for (let i = 0; i < 10; i++) {
      let x, y, z;
      if (i === 0) {
        const lane = firstLanes[typeIndex % firstLanes.length];
        x = lane[0] + rand(-30, 30); y = lane[1] + rand(-25, 25); z = lane[2] + rand(-100, 100);
      } else if (i === 1) {
        z = -rand(220, 800); x = rand(-.68, .68) * -z; y = rand(-.35, .35) * -z;
        if (typeIndex % 2 === 0) z = -z;
      } else if (i === 2 || i === 3) {
        // A denser pocket beside the damaged hull can be seen during a flyby.
        const offset = new THREE.Vector3(-700 + rand(-500, 500), 850 + rand(-250, 250), -1150 + rand(-300, 300)).applyEuler(DESTROYED_CAPITAL_ROTATION);
        const world = DESTROYED_CAPITAL_POSITION.clone().add(offset);
        x = world.x - origin.x; y = world.y - origin.y; z = world.z - origin.z;
      } else {
        // Different distances from the hull form a three-dimensional field.
        // The first two pieces also stay near the starting side of this field.
        const angle = rand(0, Math.PI * 2), shell = rand(1.05, 1.65);
        const offset = new THREE.Vector3(rand(-.48, .48) * DESTROYED_CAPITAL_LENGTH,
          Math.cos(angle) * DESTROYED_CAPITAL_LENGTH * .135 * shell,
          Math.sin(angle) * DESTROYED_CAPITAL_LENGTH * .21 * shell).applyEuler(DESTROYED_CAPITAL_ROTATION);
        const world = DESTROYED_CAPITAL_POSITION.clone().add(offset);
        if (world.distanceTo(origin) < 150) world.addScaledVector(world.clone().sub(origin).normalize(), 180);
        x = world.x - origin.x; y = world.y - origin.y; z = world.z - origin.z;
      }
      const facing = i === 0 && (spec.key === 'tie-wing' || spec.key === 'x-wing');
      const position = origin.clone().add(new THREE.Vector3(x, y, z));
      if (i < 2) {
        const fromWreck = position.clone().sub(DESTROYED_CAPITAL_POSITION);
        if (fromWreck.lengthSq() > 3400 ** 2) position.copy(DESTROYED_CAPITAL_POSITION).add(fromWreck.setLength(3400));
      }
      const item = { key: spec.key, clustered: true, position, size: rand(spec.minSize, spec.maxSize),
        rotation: new THREE.Euler(rand(facing ? -.3 : -Math.PI, facing ? .3 : Math.PI), rand(facing ? -.3 : -Math.PI, facing ? .3 : Math.PI), rand(-Math.PI, Math.PI)),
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

  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), matrix = new THREE.Matrix4(), final = new THREE.Matrix4();
  const sphere = new THREE.Sphere(), rotation = new THREE.Quaternion(), euler = new THREE.Euler(), scale = new THREE.Vector3(), cameraPosition = new THREE.Vector3();
  const segment = new THREE.Line3(), closest = new THREE.Vector3();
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
      return aNear !== bNear ? (aNear ? -1 : 1) : (aNear ? a.playerDistanceSquared - b.playerDistanceSquared : a.distanceSquared - b.distanceSquared);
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
      let visible = 0;
      for (const item of selected) {
        // Keep nearby obstacles full-sized; only distant appearances fade in.
        const fade = Math.min(1, (maxRenderDistance - Math.sqrt(item.distanceSquared)) / 600);
        euler.set(item.rotation.x + time * item.spin.x, item.rotation.y + time * item.spin.y, item.rotation.z + time * item.spin.z);
        rotation.setFromEuler(euler); scale.setScalar(item.size * fade);
        matrix.compose(item.position, rotation, scale); final.multiplyMatrices(matrix, fleet.normalized);
        fleet.mesh.setMatrixAt(visible++, final);
        rendered.push(item);
      }
      fleet.mesh.count = visible; fleet.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function hitPlayer(from, to, radius) {
    if (!group.visible) return null;
    segment.set(from, to);
    const stationary = from.distanceToSquared(to) < 1e-10;
    // Only the preceding rendered frame can contain hazards the player saw.
    for (const item of previousRendered) {
      const hitRadius = radius + item.size * .35;
      if (stationary) closest.copy(to); else segment.closestPointToPoint(item.position, true, closest);
      if (closest.distanceToSquared(item.position) <= hitRadius * hitRadius) return item;
    }
    return null;
  }
  return { group, meshes, instances, addModel, update, hitPlayer, get renderedInstances() { return rendered; } };
}

// Models are requested only after level two starts and then reused on return.
// A transition back to level one during loading never attaches the field.
export function createDebrisController({ loader, scene, player, camera, assetPath, mobile = false, onError = console.warn }) {
  const models = new Map();
  const pendingModels = new Map();
  let active = false, field = null, loading = null, startPosition = null;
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
    }
    field.group.visible = true;
    if (field.meshes.length && !field.group.parent) scene.add(field.group);
    if (loading) return loading;
    loading = (async () => {
      for (const spec of DEBRIS_MODELS) {
        if (!active) return null;
        await getModel(spec.key);
        if (!active) return null;
        field.addModel(spec.key, models.get(spec.key));
        if (!field.group.parent) scene.add(field.group);
      }
      return field;
    })().catch(error => { onError('Could not load battle debris:', error); return null; }).finally(() => { loading = null; });
    return loading;
  }
  return { getModel, setActive, update: time => { if (active && field) field.update(time); },
    hitPlayer: (from, to, radius) => active && field ? field.hitPlayer(from, to, radius) : null,
    get field() { return field; } };
}
