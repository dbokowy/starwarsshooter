import * as THREE from 'three';
import { orientForward, steerForward } from './flight-steering.js';
import { createElectricDamage } from './electric-damage.js';
import { createEngineMalfunction } from './player-engine-malfunction.js';
import { createPlayerDamageVisuals } from './player-damage-visuals.js';
import { createFactionOutline, updateFactionOutline, createStatusMark } from './ship-identification.js';

// Small, independent combat escorts; their shots only consider the active enemy squadron.
export function createAlliedSquadron({ scene, player, model, getTargets, hitTarget, createEffects = () => null, camera = null, onStatusChange = () => {}, onDestroyed = () => {}, random = Math.random, maxHealth = 100 }) {
  const group = new THREE.Group();
  group.name = 'allied-escorts';
  scene.add(group);
  const barWidth = 10;
  const barBackground = new THREE.PlaneGeometry(barWidth + 1, 1.1), barGeometry = new THREE.PlaneGeometry(barWidth, .7);
  const barBackgroundMaterial = new THREE.MeshBasicMaterial({ color: 0x0a1b2c, transparent: true, opacity: .8, depthWrite: false, fog: false });
  const barMaterial = new THREE.MeshBasicMaterial({ color: 0x5ecbff, transparent: true, opacity: .95, depthWrite: false, fog: false });
  const ships = Array.from({ length: 2 }, (_, index) => {
    const root = new THREE.Group();
    root.visible = false;
    group.add(root);
    const bar = new THREE.Group(); bar.name = 'allied-health-bar'; bar.position.y = 12;
    const background = new THREE.Mesh(barBackground, barBackgroundMaterial);
    const fill = new THREE.Mesh(barGeometry, barMaterial); fill.name = 'allied-health-fill'; fill.position.z = .02;
    bar.add(background, fill); root.add(bar);
    const mark = createStatusMark('W', 'ally'); mark.position.x = -barWidth / 2 - 1.1; bar.add(mark);
    const outline = createFactionOutline('ally', 13); root.add(outline);
    return { root, nextFire: 0.8 + index * 0.9, initialized: false, velocity: new THREE.Vector3(),
      waypoint: new THREE.Vector3(), nextDecision: 0, targetRoot: null, returning: false, bank: 0,
      arrivalStart: new THREE.Vector3(), arrivalProgress: 0,
      health: maxHealth, alive: true, bar, fill, outline, effects: createEffects(root), electric: createElectricDamage({ root, size: 8, spatial: true }),
      engineFault: createEngineMalfunction(4, random, 1.5), damageVisuals: null };
  });
  const template = model.clone(true);
  template.updateMatrixWorld(true);
  const parts = [];
  const tintColor = new THREE.Color(0xd0e3ff), whiteColor = new THREE.Color(0xffffff);
  const tintMaterials = node => {
    if (!node.isMesh || !node.material) return;
    const tint = material => {
      const copy = material.clone();
      if (copy.color) copy.color.multiply(tintColor);
      return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(tint) : tint(node.material);
  };
  let canInstance = true;
  template.traverse(node => {
    if (node.isSkinnedMesh || (node.isMesh && Object.keys(node.geometry.morphAttributes).length)) canInstance = false;
  });
  if (!canInstance) {
    ships.forEach((ship, index) => {
      const craft = model.clone(true);
      if (index === 1) craft.traverse(tintMaterials);
      ship.root.add(craft);
    });
  } else {
    template.traverse(node => {
      if (!node.isMesh && !node.isLine && !node.isPoints && !node.isSprite && !node.isLight) return;
      for (let ancestor = node; ancestor; ancestor = ancestor.parent) if (!ancestor.visible) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      if (node.isMesh && materials.every(material => material && !material.transparent)) {
        const mesh = new THREE.InstancedMesh(node.geometry, node.material, 2);
        mesh.castShadow = node.castShadow; mesh.receiveShadow = node.receiveShadow;
        mesh.renderOrder = node.renderOrder; mesh.layers.mask = node.layers.mask;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, new THREE.Color(0xffffff));
        mesh.setColorAt(1, tintColor);
        mesh.count = 0;
        group.add(mesh);
        parts.push({ mesh, local: node.matrixWorld.clone() });
      } else {
        ships.forEach((ship, index) => {
          const copy = node.clone(false);
          copy.matrixAutoUpdate = false;
          copy.matrix.copy(node.matrixWorld);
          if (index === 1) tintMaterials(copy);
          ship.root.add(copy);
        });
      }
    });
  }
  const geometry = new THREE.CylinderGeometry(0.14, 0.14, 7, 5);
  const material = new THREE.MeshBasicMaterial({ color: 0xff5238, fog: false, toneMapped: false });
  const shots = Array.from({ length: 4 }, () => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    group.add(mesh);
    return { mesh, target: null, life: 0, owner: -1, velocity: new THREE.Vector3() };
  });
  const offset = new THREE.Vector3(), direction = new THREE.Vector3(), faultRight = new THREE.Vector3();
  const threatOffset = new THREE.Vector3(), travel = new THREE.Vector3(), tangent = new THREE.Vector3();
  const bankRotation = new THREE.Quaternion();
  const forward = new THREE.Vector3(0, 0, -1), zAxis = new THREE.Vector3(0, 0, 1);
  const instanceMatrix = new THREE.Matrix4();
  const shotAxis = new THREE.Vector3(0, 1, 0);
  const shotForward = new THREE.Vector3(), shotPrevious = new THREE.Vector3(), shotClosest = new THREE.Vector3();
  const aimPoint = new THREE.Vector3(), aimDelta = new THREE.Vector3(), chosenAim = new THREE.Vector3();
  const shotSegment = new THREE.Line3();
  const barOffset = new THREE.Vector3(), inverseRotation = new THREE.Quaternion();
  const previousPosition = new THREE.Vector3(), formationPosition = new THREE.Vector3(), formationRotation = new THREE.Quaternion();
  const formationAnchor = new THREE.Vector3(), formationHeading = new THREE.Quaternion();
  const playerVelocity = new THREE.Vector3(), formationForward = new THREE.Vector3(), forwardDisplacement = new THREE.Vector3();
  // A fixed-size history avoids allocating every frame while giving each pilot a delayed flight path.
  const history = Array.from({ length: 64 }, () => ({ time: 0, position: new THREE.Vector3(), rotation: new THREE.Quaternion() }));
  let historyHead = 0, historyCount = 0, historyTime = 0, lastHistoryTime = -Infinity, playerSpeed = 0;
  function recordPlayerFlight(dt) {
    historyTime += dt;
    if (historyCount && historyTime - lastHistoryTime < .03) return;
    if (historyCount) {
      const previous = history[(historyHead + history.length - 1) % history.length];
      playerVelocity.subVectors(player.position, previous.position).divideScalar(Math.max(historyTime - previous.time, .001));
      playerSpeed = playerVelocity.length();
    }
    const sample = history[historyHead];
    sample.time = historyTime; sample.position.copy(player.position); sample.rotation.copy(player.quaternion);
    historyHead = (historyHead + 1) % history.length; historyCount = Math.min(historyCount + 1, history.length);
    lastHistoryTime = historyTime;
  }
  function samplePlayerFlight(delay) {
    const oldest = (historyHead - historyCount + history.length) % history.length;
    const targetTime = historyTime - delay;
    let before = history[oldest], after = before;
    for (let i = 1; i < historyCount; i++) {
      after = history[(oldest + i) % history.length];
      if (after.time >= targetTime) break;
      before = after;
    }
    const blend = after.time > before.time ? THREE.MathUtils.clamp((targetTime - before.time) / (after.time - before.time), 0, 1) : 0;
    formationAnchor.lerpVectors(before.position, after.position, blend);
    formationHeading.copy(before.rotation).slerp(after.rotation, blend);
  }
  let deployedCount = 0;
  function aimAt(target, origin) {
    aimPoint.copy(target.root.position);
    if (target.velocity) {
      aimDelta.subVectors(target.root.position, origin);
      const a = target.velocity.lengthSq() - 440 * 440;
      const b = 2 * aimDelta.dot(target.velocity), c = aimDelta.lengthSq();
      const discriminant = b * b - 4 * a * c;
      let flightTime = 0;
      if (Math.abs(a) < 1e-8) flightTime = Math.abs(b) > 1e-8 ? -c / b : 0;
      else if (discriminant >= 0) {
        const root = Math.sqrt(discriminant), t1 = (-b - root) / (2 * a), t2 = (-b + root) / (2 * a);
        flightTime = Math.min(t1 >= 0 ? t1 : Infinity, t2 >= 0 ? t2 : Infinity);
      }
      if (Number.isFinite(flightTime) && flightTime > 0) aimPoint.addScaledVector(target.velocity, Math.min(2.5, flightTime));
    }
    return aimPoint;
  }
  // Stable indices keep HUD markers matched to pilots even after one is lost.
  const indicatorTargets = ships.map((ship, index) => ({ index, root: ship.root,
    get active() { return index < deployedCount && ship.alive && ship.initialized; } }));

  function getStatus() {
    return ships.slice(0, deployedCount).map((ship, index) => ({ index, health: ship.health, maxHealth, alive: ship.alive, arriving: ship.alive && (!ship.initialized || ship.arrivalProgress < 1) }));
  }
  function updateInstances() {
    for (let i = 0; i < deployedCount; i++) if (ships[i].alive) ships[i].root.updateMatrix();
    for (const part of parts) {
      let count = 0;
      for (let i = 0; i < deployedCount; i++) {
        if (!ships[i].alive) continue;
        instanceMatrix.multiplyMatrices(ships[i].root.matrix, part.local);
        part.mesh.setMatrixAt(count, instanceMatrix);
        part.mesh.setColorAt(count++, i ? tintColor : whiteColor);
      }
      part.mesh.count = count;
      part.mesh.instanceMatrix.needsUpdate = true;
      if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
    }
  }
  function takeDamage(root, damage = 1) {
    const index = ships.findIndex((ship, i) => i < deployedCount && ship.root === root && ship.alive);
    if (index < 0 || !Number.isFinite(damage) || damage <= 0) return false;
    const ship = ships[index];
    ship.health = Math.max(0, ship.health - damage);
    ship.electric.setSeverity((1 - ship.health / maxHealth) / .75);
    ship.electric.setDamaged(ship.health > 0 && ship.health < maxHealth);
    const fraction = ship.health / maxHealth;
    if (fraction > 0 && fraction <= .5 && !ship.damageVisuals) ship.damageVisuals = createPlayerDamageVisuals({ scene, root: ship.root, smokeName: 'allied-damage-smoke' });
    ship.damageVisuals?.setHealth(fraction);
    ship.fill.scale.x = fraction; ship.fill.position.x = -(1 - fraction) * barWidth / 2;
    if (ship.health === 0) {
      ship.engineFault.reset();
      ship.alive = false; ship.root.visible = false; ship.bar.visible = false;
      ship.effects?.reset?.();
      for (const shot of shots) if (shot.owner === index) { shot.mesh.visible = false; shot.target = null; }
      updateInstances();
      onDestroyed(ship.root.position.clone());
    }
    onStatusChange(getStatus());
    return true;
  }

  function setEncounter(level, wave) {
    const count = level === 2 ? (wave >= 3 ? 2 : 1) : 0;
    const previousCount = deployedCount;
    if (!count || !previousCount) { historyHead = 0; historyCount = 0; historyTime = 0; lastHistoryTime = -Infinity; playerSpeed = 0; playerVelocity.set(0, 0, 0); }
    for (const shot of shots) { shot.target = null; shot.mesh.visible = false; }
    ships.forEach((ship, i) => {
      const keepFlying = level === 2 && i < previousCount && i < count && ship.alive && ship.initialized;
      ship.effects?.reset?.(); ship.nextFire = 0.12 + i * 0.12;
      ship.engineFault.reset(); ship.damageVisuals?.setHealth(1);
      if (!keepFlying) { ship.initialized = false; ship.arrivalProgress = 0; ship.velocity.set(0, 0, 0); }
      ship.targetRoot = null; ship.returning = false; ship.health = maxHealth; ship.alive = true; ship.fill.scale.x = 1; ship.fill.position.x = 0;
      ship.electric.setDamaged(false);
    });
    deployedCount = count;
    ships.forEach((ship, i) => { ship.root.visible = i < count && ship.alive; ship.bar.visible = ship.root.visible; });
    updateInstances();
    group.visible = count > 0;
    onStatusChange(getStatus());
  }

  function update(delta, time, combatPaused = false, projectileBlocked = () => false) {
    if (!deployedCount) return;
    // Keep shots and enemies on the same clock even when a frame is slow.
    const dt = Math.min(Math.max(delta, 0), 1.5);
    recordPlayerFlight(dt);
    const targets = getTargets();
    for (let i = 0; i < deployedCount; i++) {
      const ship = ships[i];
      if (!ship.alive) continue;
      let target = null, nearest = 650 * 650;
      for (const candidate of targets) {
        const distance = candidate.root.position.distanceToSquared(ship.initialized ? ship.root.position : player.position);
        if (distance < nearest) { nearest = distance; target = candidate; }
      }
      const phase = time * 0.9 + i * 2.4;
      const flightDt = Math.min(dt, .1);
      if (combatPaused) ship.engineFault.reset();
      const fault = ship.engineFault.update(combatPaused ? 0 : flightDt, combatPaused ? 1 : ship.health / maxHealth);
      const faultSide = fault.engineIndex < 0 ? 0 : fault.engineIndex < 2 ? -1 : 1;
      if (!ship.initialized) {
        offset.set((i ? 1 : -1) * 24, 5 + i * 3, 135 + i * 18).applyQuaternion(player.quaternion);
        ship.root.position.copy(player.position).add(offset);
        ship.arrivalStart.copy(ship.root.position); ship.arrivalProgress = 0;
        ship.root.quaternion.copy(player.quaternion);
        ship.velocity.copy(forward).applyQuaternion(player.quaternion).multiplyScalar(70);
        ship.bank = 0;
        ship.initialized = true;
        ship.nextDecision = 0;
      }
      if (ship.arrivalProgress < 1 || !target) {
        previousPosition.copy(ship.root.position);
        samplePlayerFlight(i ? .8 : .6);
        // Keep up with forward cruise while delaying turns and sideways/vertical movement.
        formationForward.copy(forward).applyQuaternion(formationHeading).normalize();
        const forwardLag = Math.max(0, forwardDisplacement.subVectors(player.position, formationAnchor).dot(formationForward));
        const forwardLead = THREE.MathUtils.clamp(playerVelocity.dot(formationForward) * .34, 0, 60);
        formationAnchor.addScaledVector(formationForward, forwardLag + forwardLead);
        offset.set((i ? 1 : -1) * (24 + Math.sin(phase * .7)), 5 + 2 * Math.sin(phase * 1.1 + i), -38 + 2 * Math.sin(phase * .8)).applyQuaternion(formationHeading);
        formationPosition.copy(formationAnchor).add(offset);
        if (ship.arrivalProgress < 1) {
          ship.arrivalProgress = Math.min(1, ship.arrivalProgress + dt / 2.8);
          const progress = THREE.MathUtils.smootherstep(ship.arrivalProgress, 0, 1);
          ship.root.position.lerpVectors(ship.arrivalStart, formationPosition, progress);
          const distance = ship.root.position.distanceTo(previousPosition), maxStep = 180 * dt;
          if (distance > maxStep && distance > 0) ship.root.position.lerpVectors(previousPosition, ship.root.position, maxStep / distance);
        } else {
          const distance = ship.root.position.distanceTo(formationPosition);
          const catchupSpeed = THREE.MathUtils.clamp(playerSpeed * 1.1, 140, 276);
          const follow = Math.min(1 - Math.exp(-2.2 * flightDt), distance > 0 ? catchupSpeed * flightDt / distance : 1) * (1 - .06 * fault.intensity);
          ship.root.position.lerp(formationPosition, follow);
        }
        if (faultSide) ship.root.position.addScaledVector(faultRight.set(1, 0, 0).applyQuaternion(ship.root.quaternion), faultSide * .6 * fault.intensity * flightDt);
        if (dt > 0) ship.velocity.subVectors(ship.root.position, previousPosition).divideScalar(dt);
        bankRotation.setFromAxisAngle(zAxis, .14 * Math.sin(phase * 2.2 + i));
        formationRotation.copy(formationHeading).multiply(bankRotation);
        ship.root.quaternion.slerp(formationRotation, 1 - Math.exp(-3 * flightDt));
        if (camera) {
          inverseRotation.copy(ship.root.quaternion).invert();
          barOffset.set(0, 12, 0).applyQuaternion(camera.quaternion).applyQuaternion(inverseRotation);
          ship.bar.position.copy(barOffset); ship.bar.quaternion.copy(inverseRotation).multiply(camera.quaternion);
        }
        ship.effects?.update(ship.velocity.length(), time, flightDt, fault);
        ship.damageVisuals?.update(flightDt);
        ship.outline.visible = !!camera && !combatPaused;
        if (ship.outline.visible) updateFactionOutline(ship.outline, ship.root, camera);
        continue;
      }
      const playerDistance = ship.root.position.distanceTo(player.position);
      // Start a broad return arc early enough to avoid overshooting the player.
      const regroup = playerDistance > 220;
      if (time >= ship.nextDecision || ship.targetRoot !== (target?.root ?? null) || (regroup && !ship.returning)) {
        ship.returning = regroup;
        ship.targetRoot = target?.root ?? null;
        ship.nextDecision = time + 1.5 + i * 0.35;
        if (regroup) {
          threatOffset.subVectors(ship.root.position, player.position).normalize();
          ship.waypoint.copy(player.position).addScaledVector(threatOffset, 65);
        } else if (target && nearest < 450 * 450) {
          threatOffset.subVectors(ship.root.position, target.root.position).normalize();
          if (threatOffset.lengthSq() < 0.01) threatOffset.set(i ? 1 : -1, 0, 0);
          tangent.set(-threatOffset.z, 0, threatOffset.x).normalize().multiplyScalar(i ? 1 : -1);
          if (nearest < 65 * 65) {
            ship.waypoint.copy(ship.root.position).addScaledVector(threatOffset, 100).addScaledVector(tangent, 55);
          } else {
            ship.waypoint.copy(target.root.position).addScaledVector(threatOffset, 55).addScaledVector(tangent, 45);
          }
          ship.waypoint.y += (i ? -1 : 1) * 20;
        } else {
          direction.copy(forward).applyQuaternion(ship.root.quaternion);
          tangent.set(-direction.z, 0, direction.x).normalize().multiplyScalar(i ? 1 : -1);
          ship.waypoint.copy(ship.root.position).addScaledVector(direction, 110).addScaledVector(tangent, 55);
          ship.waypoint.y += 25 * Math.sin(phase);
        }
      }
      travel.subVectors(ship.waypoint, ship.root.position);
      // Pursue the target until close enough to break away, so fixed forward guns can line up.
      if (!regroup && target && nearest > 70 * 70 && nearest < 450 * 450) travel.subVectors(aimAt(target, ship.root.position), ship.root.position);
      if (ship.velocity.lengthSq() < 35 * 35) ship.velocity.copy(forward).applyQuaternion(ship.root.quaternion).multiplyScalar(70);
      const targetSpeed = (target ? 276 : 70) * (1 - .06 * fault.intensity);
      if (travel.lengthSq() > 1) travel.normalize().multiplyScalar(targetSpeed);
      else travel.set(0, 0, 0);
      const speed = THREE.MathUtils.lerp(Math.max(ship.velocity.length(), 70), targetSpeed, 1 - Math.exp(-1.5 * flightDt));
      steerForward(ship.velocity, travel, speed, .9, flightDt);
      ship.root.position.addScaledVector(ship.velocity, flightDt);
      if (faultSide) ship.root.position.addScaledVector(faultRight.set(1, 0, 0).applyQuaternion(ship.root.quaternion), faultSide * .6 * fault.intensity * flightDt);
      direction.copy(ship.velocity);
      if (direction.lengthSq() > 0.01) {
        direction.normalize();
        orientForward(ship.root.quaternion, direction);
        const bank = (i ? -1 : 1) * 0.18 * Math.sin(phase);
        bankRotation.setFromAxisAngle(zAxis, bank - ship.bank);
        ship.root.quaternion.multiply(bankRotation);
        ship.bank = bank;
      }
      if (camera) {
        inverseRotation.copy(ship.root.quaternion).invert();
        barOffset.set(0, 12, 0).applyQuaternion(camera.quaternion).applyQuaternion(inverseRotation);
        ship.bar.position.copy(barOffset);
        ship.bar.quaternion.copy(inverseRotation).multiply(camera.quaternion);
      }
      ship.effects?.update(ship.velocity.length(), time, flightDt, fault);
      ship.damageVisuals?.update(flightDt);
      ship.outline.visible = !!camera && !combatPaused;
      if (ship.outline.visible) updateFactionOutline(ship.outline, ship.root, camera);
      if (combatPaused) continue;
      ship.nextFire -= dt;
      if (ship.nextFire > 0 || !targets.length) continue;
      const shot = shots.find(item => !item.mesh.visible);
      if (!target || !shot) continue;
      shotForward.copy(forward).applyQuaternion(ship.root.quaternion).normalize();
      shot.mesh.position.copy(ship.root.position).addScaledVector(shotForward, 4);
      let shotTarget = null, shotDistance = 650 * 650;
      for (const candidate of targets) {
        direction.subVectors(candidate.root.position, shot.mesh.position);
        const distance = direction.lengthSq();
        if (distance < 1e-8 || distance >= shotDistance || direction.dot(shotForward) < 0) continue;
        direction.subVectors(aimAt(candidate, shot.mesh.position), shot.mesh.position).normalize();
        if (direction.dot(shotForward) < 0) continue;
        shotTarget = candidate; shotDistance = distance; chosenAim.copy(direction);
      }
      if (!shotTarget) continue;
      shot.target = shotTarget;
      shot.owner = i;
      shot.life = 2.5;
      shot.velocity.copy(chosenAim).multiplyScalar(440);
      shot.mesh.quaternion.setFromUnitVectors(shotAxis, chosenAim);
      shot.mesh.visible = true;
      ship.nextFire = .85;
    }
    updateInstances();
    if (combatPaused) return;
    for (const shot of shots) {
      if (!shot.mesh.visible) continue;
      if ((shot.life -= dt) <= 0) {
        shot.mesh.visible = false; shot.target = null; continue;
      }
      shotPrevious.copy(shot.mesh.position);
      shot.mesh.position.addScaledVector(shot.velocity, dt);
      if (projectileBlocked(shotPrevious, shot.mesh.position)) { shot.mesh.visible = false; shot.target = null; continue; }
      shotSegment.set(shotPrevious, shot.mesh.position);
      const hit = targets.find(candidate => shotSegment.closestPointToPoint(candidate.root.position, true, shotClosest)
        .distanceToSquared(candidate.root.position) <= (candidate.boundingRadius * 1.2) ** 2);
      if (hit) {
        shot.mesh.visible = false; shot.target = null;
        hitTarget(hit.root, shot.owner, shotClosest);
        continue;
      }
    }
  }

  setEncounter(1, 1);
  return { group, setEncounter, update, takeDamage, getStatus,
    getIndicatorTargets: () => indicatorTargets,
    getCombatRoots: () => ships.slice(0, deployedCount).filter(ship => ship.alive).map(ship => ship.root),
    get activeCount() { return ships.slice(0, deployedCount).filter(ship => ship.alive).length; },
    get activeShots() { return shots.filter(shot => shot.mesh.visible).length; } };
}
