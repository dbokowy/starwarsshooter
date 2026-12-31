import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { orientForward, steerForward } from './flight-steering.js';
import { BACKGROUND_SPEED_MULTIPLIER, BACKGROUND_FLIGHT_SPEED_MULTIPLIER, dogfightIntercept, rollDuringFlight } from './dogfight-maneuvers.js';
import { createFighterTrails, DECORATIVE_RENDER_DISTANCE } from './fighter-trails.js';
import { createDecorativeDogfightFire, replacementPosition } from './decorative-dogfight-fire.js';

// Small, distant craft use shared low-polygon silhouettes; nearby ships retain
// the detailed models and engine effects in background-battle.js.
function fighterGeometry(type) {
  const pieces = [];
  function part(geometry, color, x, y, z, rz = 0) {
    geometry.rotateZ(rz); geometry.translate(x, y, z);
    const c = new THREE.Color(color), values = [];
    for (let i = 0; i < geometry.attributes.position.count; i++) values.push(c.r, c.g, c.b);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(values, 3));
    pieces.push(geometry);
  }
  if (type === 'xwing') {
    const body = new THREE.CylinderGeometry(1.0, 2, 19, 6); body.rotateX(Math.PI / 2);
    part(body, 0xd4d7d4, 0, 0, 0);
    part(new THREE.BoxGeometry(3, 2.2, 7), 0x7d848a, 0, 1, 0);
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      part(new THREE.BoxGeometry(9, .55, 5), 0xb9c0bd, x * 5, y * 1.8, 2, x * y * .21);
      part(new THREE.BoxGeometry(1.3, 1.2, 5), 0x963c32, x * 8.5, y * 3, 1);
    }
  } else if (type === 'tie') {
    part(new THREE.SphereGeometry(3, 8, 6), 0x59626a, 0, 0, 0);
    part(new THREE.BoxGeometry(13, .8, .8), 0x74808a, 0, 0, 0);
    for (const x of [-6.5, 6.5]) {
      part(new THREE.BoxGeometry(.8, 13, 11), 0x27323a, x, 0, 0);
      part(new THREE.BoxGeometry(1, .7, 11), 0x89949c, x, 0, 0);
    }
  }
  const merged = mergeGeometries(pieces);
  pieces.forEach(geometry => geometry.dispose());
  return merged;
}

export function createAmbientSquadrons({ player, camera = null, getStation = () => null, onFighterDestroyed = () => {} }) {
  const group = new THREE.Group(); group.visible = false;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .15, fog: false });
  const definitions = [['xwing', 11], ['tie', 7]];
  const meshes = new Map(), fighters = [];
  for (const [type, count] of definitions) {
    const mesh = new THREE.InstancedMesh(fighterGeometry(type), material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false;
    mesh.name = `ambient-${type}`; group.add(mesh); meshes.set(type, mesh);
    for (let i = 0; i < count; i++) {
      const root = new THREE.Object3D(); group.add(root);
      fighters.push({ type, side: type === 'tie' ? 'empire' : 'rebel', lane: i, root, position: root.position,
        velocity: new THREE.Vector3(), waypoint: new THREE.Vector3(), target: null, nextDecision: 0, alive: true, respawnAt: 0 });
    }
  }
  const rebels = fighters.filter(f => f.side === 'rebel'), ties = fighters.filter(f => f.side === 'empire');
  const flightTrails = createFighterTrails({ fighters, group, camera, maxDistance: DECORATIVE_RENDER_DISTANCE, burstCooldown: 2.7 });
  const trail = new THREE.InstancedMesh(new THREE.CylinderGeometry(.2, .4, 18, 4),
    new THREE.MeshBasicMaterial({ color: 0x75baff, transparent: true, opacity: .48, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), rebels.length * 4);
  trail.name = 'ambient-engine-exhaust'; trail.geometry.rotateX(Math.PI / 2); trail.frustumCulled = false; trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(trail);
  const beamGeometry = new THREE.CylinderGeometry(.23, .23, 12, 4);
  const shotMeshes = [0xff5555, 0x74ff76].map(color => {
    const mesh = new THREE.InstancedMesh(beamGeometry, new THREE.MeshBasicMaterial({ color, fog: false }), 8);
    mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mesh); return mesh;
  });
  const shots = Array.from({ length: 16 }, () => ({ visible: false, position: new THREE.Vector3() }));
  const fire = createDecorativeDogfightFire({ shots, period: 4.1, duration: .4, stagger: .47, cooldown: 10,
    canHit: fighter => !camera || fighter.root.visible,
    onHit: (fighter, time) => destroyFighter(fighter, time) });
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 60), cameraPosition = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), local = new THREE.Matrix4(), rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1), beamScale = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const relative = new THREE.Vector3(), steer = new THREE.Vector3(), aim = new THREE.Vector3(), tangent = new THREE.Vector3();
  const stationCenter = new THREE.Vector3(0, -1800, -8500), stationOffset = new THREE.Vector3(), engagementCenter = new THREE.Vector3();
  const stationDirection = new THREE.Vector3();
  const look = new THREE.Matrix4(), shotDirection = new THREE.Vector3(), shotPosition = new THREE.Vector3();
  const segment = new THREE.Line3(), previous = new THREE.Vector3(), closest = new THREE.Vector3();
  let lastTime = 0;

  function updateEngagementCenter() {
    const stationPosition = getStation();
    if (stationPosition) stationCenter.copy(stationPosition);
    stationDirection.subVectors(stationCenter, player.position);
    if (stationDirection.lengthSq() < 1e-8) stationDirection.set(0, 0, -1);
    engagementCenter.copy(player.position).addScaledVector(stationDirection.normalize(), 350);
    stationOffset.subVectors(engagementCenter, stationCenter);
    if (stationOffset.lengthSq() < 5500 * 5500) {
      if (stationOffset.lengthSq() < 1) stationOffset.set(0, 0, 1);
      engagementCenter.copy(stationCenter).addScaledVector(stationOffset.normalize(), 5500);
    }
  }
  function place(fighter, index, replacement = false) {
    const lane = fighter.side === 'empire' ? index % ties.length : index;
    const angle = lane * 2.399963, radius = 380 + (lane % 7) * 145;
    if (replacement) replacementPosition(fighter.position, player, camera, lane);
    else {
      updateEngagementCenter();
      fighter.position.copy(engagementCenter).add(new THREE.Vector3(Math.sin(angle) * radius, Math.sin(lane * 1.7) * 280, Math.cos(angle) * radius));
      if (fighter.side === 'empire') fighter.position.add(new THREE.Vector3(55, 25, -75));
    }
    // Keep the wider spawn volume outside the Death Star's visible surface.
    stationOffset.subVectors(fighter.position, stationCenter);
    if (stationOffset.lengthSq() < 5200 * 5200) {
      if (stationOffset.lengthSq() < 1) stationOffset.set(0, 0, 1);
      fighter.position.copy(stationCenter).addScaledVector(stationOffset.normalize(), 5200);
    }
    fighter.velocity.set(Math.cos(angle), .12 * Math.sin(lane), -Math.sin(angle)).normalize().multiplyScalar((fighter.side === 'empire' ? 487.5 : 425) * BACKGROUND_FLIGHT_SPEED_MULTIPLIER);
    if (replacement) fighter.velocity.subVectors(player.position, fighter.position).normalize().multiplyScalar((fighter.side === 'empire' ? 487.5 : 425) * BACKGROUND_FLIGHT_SPEED_MULTIPLIER);
    aim.copy(fighter.position).add(fighter.velocity);
    look.lookAt(fighter.position, aim, up);
    fighter.root.quaternion.setFromRotationMatrix(look);
    fighter.alive = true; fighter.respawnAt = 0; fighter.nextDecision = 0;
  }
  function reset() {
    lastTime = 0;
    fire.reset();
    flightTrails.reset();
    rebels.forEach((f, i) => place(f, i)); ties.forEach((f, i) => place(f, i));
    update(0, 0);
  }
  function update(time, delta) {
    lastTime = time;
    const dt = Math.min(Math.max(delta, 0), .1);
    if (camera) { camera.updateMatrixWorld(); camera.getWorldPosition(cameraPosition); frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
    updateEngagementCenter();
    const counts = { xwing: 0, tie: 0 }; let trailCount = 0;
    for (const fighter of fighters) {
      if (!fighter.alive && time >= fighter.respawnAt) place(fighter, fighter.lane, true);
      const opponents = fighter.side === 'rebel' ? ties : rebels;
      fighter.target = opponents[fighter.lane % opponents.length];
      if (!fighter.target.alive) fighter.target = opponents.find(other => other.alive) ?? null;
      if (fighter.alive && dt > 0) {
        relative.subVectors(fighter.position, engagementCenter);
        const returning = relative.lengthSq() > 1050 * 1050;
        if (returning) steer.copy(relative).negate().normalize();
        else if (fighter.side === 'empire' && fighter.target) {
          dogfightIntercept(aim, fighter.target, time, fighter.lane);
          steer.subVectors(aim, fighter.position).normalize();
        } else {
          if (time >= fighter.nextDecision) {
            fighter.nextDecision = time + .8 + (fighter.lane % 5) * .17;
            relative.copy(fighter.velocity).normalize();
            tangent.set(-relative.z, 0, relative.x).normalize().multiplyScalar(fighter.lane % 2 ? 1 : -1);
            fighter.waypoint.copy(fighter.position).addScaledVector(relative, 450 * BACKGROUND_SPEED_MULTIPLIER).addScaledVector(tangent, 225 * BACKGROUND_SPEED_MULTIPLIER);
            fighter.waypoint.y += 60 * Math.sin(time + fighter.lane);
          }
          steer.subVectors(fighter.waypoint, fighter.position).normalize();
          relative.copy(fighter.velocity).normalize();
          tangent.set(-relative.z, 0, relative.x).normalize();
          steer.addScaledVector(tangent, .35 * Math.sin(time * .65 + fighter.lane * 1.9));
          steer.y += .22 * Math.sin(time * .51 + fighter.lane);
          steer.normalize();
        }
        // Start a gradual avoidance turn before reaching the station, rather
        // than teleporting or snapping the ship away from its surface.
        stationOffset.subVectors(fighter.position, stationCenter);
        const closestTime = THREE.MathUtils.clamp(-stationOffset.dot(fighter.velocity) / fighter.velocity.lengthSq(), 0, 5);
        aim.copy(stationOffset).addScaledVector(fighter.velocity, closestTime);
        const avoidingStation = aim.lengthSq() < 5200 * 5200;
        if (avoidingStation) {
          stationOffset.normalize();
          const inward = steer.dot(stationOffset);
          if (inward < 0) steer.addScaledVector(stationOffset, -inward);
          steer.addScaledVector(stationOffset, 1).normalize();
        }
        const turnRate = returning ? .78 : fighter.side === 'empire' ? .6 : avoidingStation ? .6 : .35;
        steerForward(fighter.velocity, steer, (fighter.side === 'empire' ? 537.5 : 450) * BACKGROUND_FLIGHT_SPEED_MULTIPLIER, turnRate, dt);
        fighter.position.addScaledVector(fighter.velocity, dt);
        orientForward(fighter.root.quaternion, fighter.velocity);
        if (fighter.type === 'xwing') rollDuringFlight(fighter, time, dt, fighter.lane);
      }
      sphere.center.copy(fighter.position);
      fighter.root.visible = fighter.alive && (!camera || (fighter.position.distanceToSquared(cameraPosition) <= DECORATIVE_RENDER_DISTANCE ** 2 && frustum.intersectsSphere(sphere)));
      if (!fighter.root.visible) continue;
      matrix.compose(fighter.position, fighter.root.quaternion, scale);
      meshes.get(fighter.type).setMatrixAt(counts[fighter.type]++, matrix);
      if (fighter.side === 'rebel') {
        for (let i = 0; i < 4; i++) {
          local.makeTranslation((i & 1 ? 1 : -1) * 3, i < 2 ? 1 : -1, 13);
          trail.setMatrixAt(trailCount++, local.premultiply(matrix));
        }
      }
    }
    for (const [type, mesh] of meshes) { mesh.count = counts[type]; mesh.instanceMatrix.needsUpdate = true; }
    trail.count = trailCount; trail.instanceMatrix.needsUpdate = true;
    flightTrails.update(dt);
    const shotCounts = [0, 0];
    shots.forEach((shot, i) => {
      const from = i % 2 ? ties[(i >> 1) % ties.length] : rebels[(i >> 1) % rebels.length], to = from.target;
      if (!fire.step(i, time, from, to, group.visible)) return;
      shotPosition.copy(shot.position); sphere.center.copy(shotPosition);
      if (camera && !frustum.intersectsSphere(sphere)) return;
      shotDirection.copy(shot.direction);
      rotation.setFromUnitVectors(up, shotDirection); matrix.compose(shotPosition, rotation, beamScale);
      const side = i % 2; shotMeshes[side].setMatrixAt(shotCounts[side]++, matrix);
    });
    shotMeshes.forEach((mesh, i) => { mesh.count = shotCounts[i]; mesh.instanceMatrix.needsUpdate = true; });
  }
  function destroyFighter(fighter, time, showExplosion = true) {
    if (!fighter.alive) return;
    flightTrails.clear(fighter);
    fighter.alive = false; fighter.root.visible = false; fighter.respawnAt = time + 6;
    if (showExplosion) onFighterDestroyed(fighter.position.clone(), fighter.side, fighter.velocity.clone());
  }
  function hitPlayerBullets(bullets, delta) {
    if (!group.visible) return 0;
    let hits = 0;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const bullet = bullets[i]; previous.copy(bullet.mesh.position).addScaledVector(bullet.velocity, -Math.max(0, delta));
      segment.set(previous, bullet.mesh.position);
      const stationary = previous.distanceToSquared(bullet.mesh.position) < 1e-10;
      const fighter = fighters.find(f => f.alive && (stationary ? closest.copy(bullet.mesh.position) : segment.closestPointToPoint(f.position, true, closest)).distanceToSquared(f.position) < 9 * 9);
      if (!fighter) continue;
      destroyFighter(fighter, lastTime);
      bullet.mesh.removeFromParent(); bullets.splice(i, 1); hits++;
    }
    return hits;
  }
  reset();
  return { group, fighters, shots, update, reset, hitPlayerBullets };
}
