import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { orientForward, steerForward } from './flight-steering.js';
import { BACKGROUND_SPEED_MULTIPLIER, dogfightIntercept, rollDuringFlight } from './dogfight-maneuvers.js';
import { createFighterTrails } from './fighter-trails.js';
export { createCapitalFire } from './capital-fire.js';

// Positions are in world coordinates relative to the starting flight view.
export const LEVEL_TWO_CAPITAL_LAYOUT = {
  imperial: [
    { position: new THREE.Vector3(-3100, -400, -4300), size: 1150 },
    { position: new THREE.Vector3(-1650, 300, -2100), size: 1250 },
    { position: new THREE.Vector3(-1500, -1100, 0), size: 1100 }
  ],
  frigates: [
    { position: new THREE.Vector3(3150, -500, -4250), size: 1150 },
    { position: new THREE.Vector3(2400, -800, -1000), size: 650 }
  ],
  additional: [
    { key: 'venator', path: 'venator-a308.glb', position: new THREE.Vector3(1500, 400, -3050), size: 1000 },
    { key: 'venator-reinforcement', path: 'venator-a308.glb', position: new THREE.Vector3(1700, 300, 800), size: 1100 }
  ]
};

// Expand the fleet around the station: this doubles both hull size and every
// separation without changing the existing composition or ship models.
const stationCenter = new THREE.Vector3(0, -1800, -8500);
for (const ships of Object.values(LEVEL_TWO_CAPITAL_LAYOUT)) {
  for (const ship of ships) {
    ship.position.sub(stationCenter).multiplyScalar(2).add(stationCenter);
    ship.size *= 2;
  }
}

// For distant placements, keep the full rotated bounding box behind the flight limit.
function safeBackgroundScale(fleet, position, yaw, requestedSize) {
  const scale = fleet.scale * requestedSize;
  if (position.z >= -5100) return scale;
  const radius = (Math.abs(Math.sin(yaw)) * fleet.halfSize.x + Math.abs(Math.cos(yaw)) * fleet.halfSize.z) * scale;
  return radius > 0 ? scale * Math.min(1, (-5100 - position.z) / radius) : scale;
}

// A single instanced draw per source mesh, independent of formation size.
function makeFleet(group, source, count, size, mergeStatic = false) {
  const model = source.clone(true);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const dims = bounds.getSize(new THREE.Vector3());
  const scale = size / Math.max(dims.x, dims.y, dims.z);
  const origin = new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z);
  const parts = [];
  const buckets = new Map();
  if (mergeStatic) model.traverse(node => {
    if (!node.isMesh || node.isSkinnedMesh || Array.isArray(node.material) || node.geometry.morphAttributes.position) return;
    const geometry = node.geometry;
    const signature = Object.entries(geometry.attributes).map(([name, attr]) => `${name}:${attr.itemSize}:${attr.array.constructor.name}:${attr.normalized}`).sort().join('|') + `|indexed:${!!geometry.index}`;
    let bySignature = buckets.get(node.material);
    if (!bySignature) { bySignature = new Map(); buckets.set(node.material, bySignature); }
    if (!bySignature.has(signature)) bySignature.set(signature, []);
    bySignature.get(signature).push(geometry.clone().applyMatrix4(node.matrixWorld));
  });
  function addPart(geometry, material, local) {
    const materials = (Array.isArray(material) ? material : [material]).map(m => {
      const copy = m.clone(); copy.fog = false; return copy;
    });
    const mesh = new THREE.InstancedMesh(geometry, Array.isArray(material) ? materials : materials[0], count);
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    parts.push({ mesh, local });
  }
  model.traverse(node => {
    if (!node.isMesh || node.isSkinnedMesh) return;
    if (mergeStatic && !Array.isArray(node.material) && !node.geometry.morphAttributes.position) return;
    addPart(node.geometry, node.material, origin.clone().multiply(node.matrixWorld));
  });
  for (const [material, signatures] of buckets) for (const geometries of signatures.values()) {
    const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries);
    if (merged) {
      if (geometries.length > 1) geometries.forEach(geometry => geometry.dispose());
      addPart(merged, material, origin.clone());
    } else for (const geometry of geometries) addPart(geometry, material, origin.clone());
  }
  return { parts, scale, origin, halfSize: dims.multiplyScalar(0.5) };
}

// Metallic surfaces need a modest diffuse fill when there is no environment map.
// Apply it only to cloned presentation materials, keeping existing engine lights.
function improveCapitalReadability(fleet, intensity = 0.55, maximumMetalness = 0.35) {
  for (const { mesh } of fleet.parts) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!material.isMeshStandardMaterial || material.emissive.getHex() !== 0) continue;
    material.metalness = Math.min(material.metalness, maximumMetalness);
    material.emissive.setHex(0x8996a5);
    material.emissiveIntensity = intensity;
    if (material.map) material.emissiveMap = material.map;
    material.needsUpdate = true;
  }
}

// Stationary ships share geometry but need separate bounds when spread around the camera.
function splitStaticFleet(group, fleet, ships) {
  for (const { mesh: instanced } of fleet.parts) {
    for (let i = 0; i < instanced.count; i++) {
      const mesh = new THREE.Mesh(instanced.geometry, instanced.material);
      instanced.getMatrixAt(i, mesh.matrix);
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.frustumCulled = true;
      group.add(mesh); ships[i].surfaceMeshes.push(mesh);
    }
    group.remove(instanced);
    instanced.dispose();
  }
}

export function createImperialCapitalShips(model, variant = null) {
  const group = new THREE.Group(); group.visible = false;
  const fleet = makeFleet(group, model, variant ? 2 : 3, 1, true);
  improveCapitalReadability(fleet, 0.15, 0.8);
  const otherFleet = variant ? makeFleet(group, variant, 1, 1, true) : null;
  // The downloaded Imperial model points along +X in its own coordinates.
  const ships = LEVEL_TWO_CAPITAL_LAYOUT.imperial.map(ship => ({ ...ship, position: ship.position.clone(), surfaceMeshes: [] }));
  const rebelCenter = LEVEL_TWO_CAPITAL_LAYOUT.frigates.reduce((center, ship) => center.add(ship.position), new THREE.Vector3()).multiplyScalar(1 / LEVEL_TWO_CAPITAL_LAYOUT.frigates.length);
  const matrix = new THREE.Matrix4(), final = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  ships.forEach((ship, i) => {
    const isVariant = !!otherFleet && i === 0;
    const currentFleet = isVariant ? otherFleet : fleet;
    const yaw = isVariant
      ? Math.atan2(rebelCenter.x - ship.position.x, rebelCenter.z - ship.position.z)
      : Math.atan2(ship.position.z - rebelCenter.z, rebelCenter.x - ship.position.x);
    rotation.setFromEuler(new THREE.Euler(0, yaw, 0));
    scale.setScalar(safeBackgroundScale(currentFleet, ship.position, yaw, ship.size));
    matrix.compose(ship.position, rotation, scale);
    for (const part of currentFleet.parts) { final.multiplyMatrices(matrix, part.local); part.mesh.setMatrixAt(isVariant ? 0 : (otherFleet ? i - 1 : i), final); }
  });
  for (const part of [...fleet.parts, ...(otherFleet?.parts || [])]) part.mesh.instanceMatrix.needsUpdate = true;
  splitStaticFleet(group, fleet, otherFleet ? ships.slice(1) : ships);
  if (otherFleet) splitStaticFleet(group, otherFleet, ships.slice(0, 1));
  return { group, ships };
}

// Select the longitudinal direction away from named engines, when available.
function findCapitalBow(model, bounds) {
  const size = bounds.getSize(new THREE.Vector3());
  const axis = size.x > size.z ? 'x' : 'z';
  const center = bounds.getCenter(new THREE.Vector3());
  const box = new THREE.Box3(), partCenter = new THREE.Vector3();
  let total = 0, count = 0;
  model.traverse(node => {
    if (count >= 12 || !/engine|thruster|exhaust/i.test(node.name)) return;
    box.setFromObject(node);
    if (box.isEmpty()) return;
    box.getCenter(partCenter);
    total += partCenter[axis]; count++;
  });
  const engineOffset = count ? total / count - center[axis] : 0;
  const sign = Math.abs(engineOffset) > size[axis] * 0.02 ? -Math.sign(engineOffset) : 1;
  return axis === 'x' ? new THREE.Vector3(sign, 0, 0) : new THREE.Vector3(0, 0, sign);
}

export function createRebelCapitalShip(source, { position, size }) {
  const model = source.clone(true);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const dimensions = bounds.getSize(new THREE.Vector3());
  const longest = Math.max(dimensions.x, dimensions.y, dimensions.z);
  if (!Number.isFinite(longest) || longest <= 0) throw new Error('Empty rebel capital ship model');
  const bow = findCapitalBow(model, bounds);
  model.position.sub(bounds.getCenter(new THREE.Vector3()));
  model.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = false; node.receiveShadow = false;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material) { material.fog = false; material.needsUpdate = true; }
    }
  });
  const group = new THREE.Group(); group.visible = false;
  group.add(model); group.position.copy(position);
  const station = new THREE.Vector3(0, 0, -8500);
  const desired = station.sub(position);
  group.rotation.y = Math.atan2(desired.x, desired.z) - Math.atan2(bow.x, bow.z);
  group.scale.setScalar(safeBackgroundScale({ scale: 1 / longest, halfSize: dimensions.multiplyScalar(0.5) }, position, group.rotation.y, size));
  return { group };
}

export function createBackgroundBattle({ xwing, tie, frigate, mobile = false, player = new THREE.Object3D(), camera = null, createEffects = () => null, onFighterDestroyed = () => {} }) {
  const group = new THREE.Group(); group.visible = false;
  const perSide = mobile ? 2 : 3;
  const fleets = [makeFleet(group, xwing, perSide, 20, true), makeFleet(group, tie, perSide, 13), makeFleet(group, frigate, LEVEL_TWO_CAPITAL_LAYOUT.frigates.length, 1, true)];
  improveCapitalReadability(fleets[2]);
  const fighters = Array.from({ length: perSide * 2 }, (_, i) => {
    const side = i < perSide ? 'rebel' : 'empire', lane = i % perSide;
    const root = new THREE.Object3D(); group.add(root);
    const x = lane === 1 ? 105 : lane === 2 ? -160 : -95;
    const y = lane === 1 ? -25 : lane === 2 ? 65 : 35;
    const z = -190 - lane * 65;
    const velocity = new THREE.Vector3(lane === 1 ? -145 : 145, lane === 2 ? -12 : 12, 75).normalize().multiplyScalar((side === 'rebel' ? 400 : 475) * BACKGROUND_SPEED_MULTIPLIER);
    root.position.copy(player.position).add(new THREE.Vector3(x, y, z).multiplyScalar(2.2));
    if (side === 'empire') root.position.addScaledVector(velocity.clone().normalize(), -45);
    return {side, root, position:root.position, velocity, target:null, alive:true, respawnAt:0, nextDecision:0, waypoint:new THREE.Vector3()};
  });
  const flightTrails = createFighterTrails({ fighters, group, camera });
  const effectFrame = new THREE.Matrix4().makeScale(fleets[0].scale, fleets[0].scale, fleets[0].scale).multiply(fleets[0].origin);
  const effects = createEffects(fighters.slice(0, perSide).map(fighter => fighter.root), group, effectFrame);
  // The frigate's named front hull faces +Z; its engine glows face -Z.
  const station = new THREE.Vector3(0, -1800, -8500);
  const capitalShips = LEVEL_TWO_CAPITAL_LAYOUT.frigates.map((ship, index) => ({ ...ship, position: ship.position.clone(), basePosition: ship.position.clone(), surfaceMeshes: fleets[2].parts.map(part => part.mesh), surfaceInstanceId: index }));
  for (const ship of capitalShips) ship.yaw = Math.atan2(station.x - ship.position.x, station.z - ship.position.z);
  const shots = [];
  const shotGeometry = new THREE.CylinderGeometry(0.18, 0.18, 7, 5);
  for (let i = 0; i < 4; i++) {
    const shot = new THREE.Mesh(shotGeometry, new THREE.MeshBasicMaterial({ color: i % 2 ? 0x70ff76 : 0xff5555, fog: false }));
    shot.visible = false; group.add(shot); shots.push(shot);
  }
  const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), matrix = new THREE.Matrix4(), final = new THREE.Matrix4();
  const unitScale = new THREE.Vector3(), euler = new THREE.Euler();
  const shotDirection = new THREE.Vector3(), shotAxis = new THREE.Vector3(0, 1, 0);
  const steer = new THREE.Vector3(), relative = new THREE.Vector3(), tangent = new THREE.Vector3(), aim = new THREE.Vector3();
  const look = new THREE.Matrix4(), worldUp = new THREE.Vector3(0, 1, 0);
  const fighterFrustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4(), fighterSphere = new THREE.Sphere(new THREE.Vector3(), 60);
  const segment = new THREE.Line3(), previous = new THREE.Vector3(), closest = new THREE.Vector3();
  let lastTime = 0;
  function reset() {
    lastTime = 0;
    flightTrails.reset();
    fighters.forEach((fighter, index) => {
      const lane = index % perSide;
      const x = lane === 1 ? 105 : lane === 2 ? -160 : -95;
      const y = lane === 1 ? -25 : lane === 2 ? 65 : 35;
      fighter.velocity.set(lane === 1 ? -145 : 145, lane === 2 ? -12 : 12, 75).normalize().multiplyScalar((fighter.side === 'rebel' ? 400 : 475) * BACKGROUND_SPEED_MULTIPLIER);
      fighter.position.copy(player.position).add(new THREE.Vector3(x, y, -190 - lane * 65).multiplyScalar(2.2));
      if (fighter.side === 'empire') fighter.position.addScaledVector(fighter.velocity.clone().normalize(), -45);
      aim.copy(fighter.position).add(fighter.velocity);
      look.lookAt(fighter.position, aim, worldUp);
      fighter.root.quaternion.setFromRotationMatrix(look);
      fighter.alive = true; fighter.root.visible = true; fighter.nextDecision = 0; fighter.respawnAt = 0;
    });
    update(0, 0);
  }
  function update(time, delta = Math.min(Math.max(time - lastTime, 0), 0.1)) {
    lastTime = time;
    const dt = Math.min(Math.max(delta, 0), 0.1);
    if (camera) {
      camera.updateMatrixWorld();
      fighterFrustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    for (let side = 0; side < 2; side++) {
      const fleet = fleets[side]; unitScale.setScalar(fleet.scale);
      let visibleCount = 0;
      for (let i = 0; i < perSide; i++) {
        const fighter = fighters[side * perSide + i];
        if (!fighter.alive && time >= fighter.respawnAt) {
          fighter.alive = true; fighter.root.visible = true;
          fighter.position.copy(player.position).add(new THREE.Vector3(i === 1 ? 300 : -300, 90 - i * 65, -650 - side * 50));
          fighter.nextDecision = 0;
        }
        const opponent = fighters[(side ? 0 : perSide) + i];
        fighter.target = opponent.alive ? opponent : fighters.find(other => other.side !== fighter.side && other.alive) ?? null;
        if (fighter.alive && dt > 0) {
          relative.subVectors(fighter.position, player.position);
          if (relative.lengthSq() > 1400 * 1400) {
            steer.copy(relative).negate().normalize();
          } else if (side && fighter.target) {
            dogfightIntercept(aim, fighter.target, time, i);
            steer.subVectors(aim, fighter.position).normalize();
          } else {
            if (time >= fighter.nextDecision) {
              fighter.nextDecision = time + 1.1 + i * 0.2;
              if (fighter.target && fighter.position.distanceToSquared(fighter.target.position) < 125 * 125) {
                relative.subVectors(fighter.position, fighter.target.position).normalize();
                tangent.set(-relative.z, 0, relative.x).normalize().multiplyScalar(i % 2 ? -1 : 1);
                fighter.waypoint.copy(fighter.position).addScaledVector(relative, 250 * BACKGROUND_SPEED_MULTIPLIER).addScaledVector(tangent, 275 * BACKGROUND_SPEED_MULTIPLIER);
              } else {
                relative.copy(fighter.velocity).normalize();
                tangent.set(-relative.z, 0, relative.x).normalize().multiplyScalar(i % 2 ? -1 : 1);
                fighter.waypoint.copy(fighter.position).addScaledVector(relative, 450 * BACKGROUND_SPEED_MULTIPLIER).addScaledVector(tangent, 200 * BACKGROUND_SPEED_MULTIPLIER);
              }
              fighter.waypoint.y += 35 * Math.sin(time + i);
            }
            steer.subVectors(fighter.waypoint, fighter.position).normalize();
            relative.copy(fighter.velocity).normalize();
            tangent.set(-relative.z, 0, relative.x).normalize();
            steer.addScaledVector(tangent, .4 * Math.sin(time * .65 + i * 1.9));
            steer.y += .25 * Math.sin(time * .51 + i);
            steer.normalize();
          }
          steerForward(fighter.velocity, steer, (side ? 525 : 437.5) * BACKGROUND_SPEED_MULTIPLIER, side ? .65 : .42, dt);
          fighter.position.addScaledVector(fighter.velocity, dt);
          orientForward(fighter.root.quaternion, fighter.velocity);
          if (!side) rollDuringFlight(fighter, time, dt, i);
        }
        fighterSphere.center.copy(fighter.position);
        fighter.root.visible = fighter.alive && (!camera || fighterFrustum.intersectsSphere(fighterSphere));
        if (fighter.root.visible) {
          matrix.compose(fighter.position, fighter.root.quaternion, unitScale);
          for (const part of fleet.parts) { final.multiplyMatrices(matrix, part.local); part.mesh.setMatrixAt(visibleCount, final); }
          visibleCount++;
        }
      }
      for (const part of fleet.parts) {
        part.mesh.count = visibleCount;
        part.mesh.instanceMatrix.needsUpdate = true;
        if (camera) part.mesh.frustumCulled = false; // Instances were already culled separately.
        else { part.mesh.computeBoundingSphere(); part.mesh.frustumCulled = true; }
      }
    }
    flightTrails.update(dt);
    effects?.update(fighters.slice(0, perSide).map(fighter => fighter.velocity.length()), time);
    const frigateFleet = fleets[2];
    capitalShips.forEach((ship, i) => {
      position.copy(ship.basePosition); position.x += Math.sin(time * 0.035 + i) * 100;
      ship.position.copy(position);
      unitScale.setScalar(safeBackgroundScale(frigateFleet, position, ship.yaw, ship.size));
      quaternion.setFromEuler(euler.set(0, ship.yaw, 0)); matrix.compose(position, quaternion, unitScale);
      for (const part of frigateFleet.parts) { final.multiplyMatrices(matrix, part.local); part.mesh.setMatrixAt(i, final); }
    });
    for (const part of frigateFleet.parts) part.mesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < shots.length; i++) {
      const phase = (time + i * 0.91) % 3.7;
      const shot = shots[i]; shot.visible = phase < 0.33;
      const rebel = fighters[i % perSide], tieFighter = fighters[perSide + (i % perSide)];
      shot.visible = shot.visible && rebel.alive && tieFighter.alive;
      const a = rebel.position, b = tieFighter.position;
      const start = i % 2 ? b : a, end = i % 2 ? a : b;
      shot.position.copy(start).lerp(end, Math.min(1, phase / 0.33));
      shotDirection.subVectors(end, start).normalize();
      shot.quaternion.setFromUnitVectors(shotAxis, shotDirection);
    }
  }
  function hitPlayerBullets(bullets, delta) {
    if (!group.visible) return 0;
    let hits = 0;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const bullet = bullets[i];
      previous.copy(bullet.mesh.position).addScaledVector(bullet.velocity, -Math.max(0, delta));
      segment.set(previous, bullet.mesh.position);
      const stationary = previous.distanceToSquared(bullet.mesh.position) < 1e-10;
      const fighter = fighters.find(candidate => candidate.alive && (stationary ? closest.copy(bullet.mesh.position) : segment.closestPointToPoint(candidate.position, true, closest)).distanceToSquared(candidate.position) < 9 * 9);
      if (!fighter) continue;
      flightTrails.clear(fighter);
      fighter.alive = false; fighter.root.visible = false; fighter.respawnAt = lastTime + 6;
      bullet.mesh.removeFromParent(); bullets.splice(i, 1); hits++;
      onFighterDestroyed(fighter.position.clone(), fighter.side);
    }
    return hits;
  }
  reset();
  // The frigate only drifts by 100 units; include that drift in its stable bound.
  for (const part of fleets[2].parts) {
    part.mesh.computeBoundingSphere();
    part.mesh.boundingSphere.radius += 100;
    part.mesh.frustumCulled = true;
  }
  return { group, fighters, capitalShips, shots, update, reset, hitPlayerBullets };
}
