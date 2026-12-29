import * as THREE from 'three';
import { orientForward, steerForward } from './flight-steering.js';

// Small, independent combat escorts; their shots only consider the active enemy squadron.
export function createAlliedSquadron({ scene, player, model, getTargets, hitTarget, createEffects = () => null, camera = null, onStatusChange = () => {}, onDestroyed = () => {} }) {
  const group = new THREE.Group();
  group.name = 'allied-escorts';
  scene.add(group);
  const maxHealth = 12, barWidth = 10;
  const barBackground = new THREE.PlaneGeometry(barWidth + 1, 1.1), barGeometry = new THREE.PlaneGeometry(barWidth, .7);
  const barBackgroundMaterial = new THREE.MeshBasicMaterial({ color: 0x170c16, transparent: true, opacity: .8, depthWrite: false, fog: false });
  const barMaterial = new THREE.MeshBasicMaterial({ color: 0xff625a, transparent: true, opacity: .95, depthWrite: false, fog: false });
  const ships = Array.from({ length: 2 }, (_, index) => {
    const root = new THREE.Group();
    root.visible = false;
    group.add(root);
    const bar = new THREE.Group(); bar.name = 'allied-health-bar'; bar.position.y = 12;
    const background = new THREE.Mesh(barBackground, barBackgroundMaterial);
    const fill = new THREE.Mesh(barGeometry, barMaterial); fill.name = 'allied-health-fill'; fill.position.z = .02;
    bar.add(background, fill); root.add(bar);
    return { root, nextFire: 0.8 + index * 0.9, initialized: false, velocity: new THREE.Vector3(),
      waypoint: new THREE.Vector3(), nextDecision: 0, targetRoot: null, returning: false, bank: 0,
      health: maxHealth, alive: true, bar, fill, effects: createEffects(root) };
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
    return { mesh, target: null, life: 0, owner: -1 };
  });
  const offset = new THREE.Vector3(), direction = new THREE.Vector3();
  const threatOffset = new THREE.Vector3(), travel = new THREE.Vector3(), tangent = new THREE.Vector3();
  const bankRotation = new THREE.Quaternion();
  const forward = new THREE.Vector3(0, 0, -1), zAxis = new THREE.Vector3(0, 0, 1);
  const instanceMatrix = new THREE.Matrix4();
  const shotAxis = new THREE.Vector3(0, 1, 0);
  const barOffset = new THREE.Vector3(), inverseRotation = new THREE.Quaternion();
  let deployedCount = 0;
  // Stable indices keep HUD markers matched to pilots even after one is lost.
  const indicatorTargets = ships.map((ship, index) => ({ index, root: ship.root,
    get active() { return index < deployedCount && ship.alive && ship.initialized; } }));

  function getStatus() {
    return ships.slice(0, deployedCount).map((ship, index) => ({ index, health: ship.health, maxHealth, alive: ship.alive }));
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
    const fraction = ship.health / maxHealth;
    ship.fill.scale.x = fraction; ship.fill.position.x = -(1 - fraction) * barWidth / 2;
    if (ship.health === 0) {
      ship.alive = false; ship.root.visible = false; ship.bar.visible = false;
      for (const shot of shots) if (shot.owner === index) { shot.mesh.visible = false; shot.target = null; }
      updateInstances();
      onDestroyed(ship.root.position.clone());
    }
    onStatusChange(getStatus());
    return true;
  }

  function setEncounter(level, wave) {
    const count = level === 2 ? (wave >= 3 ? 2 : 1) : 0;
    if (count === 0) {
      for (const shot of shots) { shot.target = null; shot.mesh.visible = false; }
      ships.forEach((ship, i) => { ship.nextFire = 0.8 + i * 0.9; ship.initialized = false; ship.velocity.set(0, 0, 0); ship.targetRoot = null; ship.returning = false; ship.health = maxHealth; ship.alive = true; ship.fill.scale.x = 1; ship.fill.position.x = 0; });
    }
    deployedCount = count;
    ships.forEach((ship, i) => { ship.root.visible = i < count && ship.alive; ship.bar.visible = ship.root.visible; });
    updateInstances();
    group.visible = count > 0;
    onStatusChange(getStatus());
  }

  function update(delta, time) {
    if (!deployedCount) return;
    // Keep shots and enemies on the same clock even when a frame is slow.
    const dt = Math.min(Math.max(delta, 0), 1.5);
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
      if (!ship.initialized) {
        offset.set((i ? 1 : -1) * (52 + 14 * Math.sin(phase)), 12 + 15 * Math.sin(phase * 0.8), -68 - i * 12 + 22 * Math.cos(phase * 0.7)).applyQuaternion(player.quaternion);
        ship.root.position.copy(player.position).add(offset);
        ship.root.quaternion.copy(player.quaternion);
        ship.velocity.copy(forward).applyQuaternion(player.quaternion).multiplyScalar(70);
        ship.bank = 0;
        ship.initialized = true;
        ship.nextDecision = 0;
      }
      const playerDistance = ship.root.position.distanceTo(player.position);
      // Start a broad return arc early enough to avoid overshooting the player.
      const regroup = playerDistance > 100;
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
      const targetSpeed = regroup ? 85 : target ? 115 : 70;
      if (travel.lengthSq() > 1) travel.normalize().multiplyScalar(targetSpeed);
      else travel.set(0, 0, 0);
      const flightDt = Math.min(dt, .1);
      const speed = THREE.MathUtils.lerp(Math.max(ship.velocity.length(), 70), targetSpeed, 1 - Math.exp(-1.5 * flightDt));
      steerForward(ship.velocity, travel, speed, .65, flightDt);
      ship.root.position.addScaledVector(ship.velocity, flightDt);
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
      ship.effects?.update(ship.velocity.length(), time);
      ship.nextFire -= dt;
      if (ship.nextFire > 0 || !targets.length) continue;
      const shot = shots.find(item => !item.mesh.visible);
      if (!target || !shot) continue;
      shot.target = target;
      shot.owner = i;
      shot.life = 2.5;
      shot.mesh.position.copy(ship.root.position);
      shot.mesh.visible = true;
      ship.nextFire = 3.2;
    }
    updateInstances();
    for (const shot of shots) {
      if (!shot.mesh.visible) continue;
      if (!targets.includes(shot.target) || (shot.life -= dt) <= 0) {
        shot.mesh.visible = false; shot.target = null; continue;
      }
      direction.subVectors(shot.target.root.position, shot.mesh.position);
      const distance = direction.length();
      const step = 440 * dt;
      if (distance <= step + shot.target.boundingRadius * 1.2) {
        const target = shot.target.root;
        shot.mesh.visible = false; shot.target = null;
        hitTarget(target, shot.owner);
        continue;
      }
      direction.multiplyScalar(1 / distance);
      shot.mesh.position.addScaledVector(direction, step);
      shot.mesh.quaternion.setFromUnitVectors(shotAxis, direction);
    }
  }

  setEncounter(1, 1);
  return { group, setEncounter, update, takeDamage, getStatus,
    getIndicatorTargets: () => indicatorTargets,
    getCombatRoots: () => ships.slice(0, deployedCount).filter(ship => ship.alive).map(ship => ship.root),
    get activeCount() { return ships.slice(0, deployedCount).filter(ship => ship.alive).length; },
    get activeShots() { return shots.filter(shot => shot.mesh.visible).length; } };
}
