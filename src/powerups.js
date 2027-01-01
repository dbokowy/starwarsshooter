import * as THREE from 'three';

export const TURBO_DURATION = 7;
export const TURBO_SPEED = 675;
export function powerupsAvailable(level, wave) {
  return (level === 1 && wave >= 3) || (level === 2 && wave >= 1);
}

function makePickup(kind) {
  const color = kind === 'turbo' ? 0xffc258 : kind === 'missiles' ? 0xc086ff : 0x55ccff;
  const group = new THREE.Group(); group.name = `pickup-${kind}`; group.visible = false;
  const outer = new THREE.Mesh(new THREE.TorusGeometry(9, .35, 6, 32), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const halo = new THREE.Mesh(new THREE.TorusGeometry(9, 1.25, 6, 32), new THREE.MeshBasicMaterial({ color, transparent: true,
    opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const shape = new THREE.Shape();
  if (kind === 'turbo') {
    shape.moveTo(1, 7); shape.lineTo(-5, -.8); shape.lineTo(-.8, -.8); shape.lineTo(-2, -7);
    shape.lineTo(5, 2); shape.lineTo(.9, 2); shape.closePath();
  } else if (kind === 'missiles') {
    shape.moveTo(0, 7); shape.lineTo(-3, 3); shape.lineTo(-3, -4); shape.lineTo(-5, -7);
    shape.lineTo(0, -5); shape.lineTo(5, -7); shape.lineTo(3, -4); shape.lineTo(3, 3); shape.closePath();
  } else {
    shape.moveTo(0, 7); shape.lineTo(6, 4.7); shape.lineTo(5.2, -1.5);
    shape.quadraticCurveTo(4, -5, 0, -7); shape.quadraticCurveTo(-4, -5, -5.2, -1.5);
    shape.lineTo(-6, 4.7); shape.closePath();
  }
  const icon = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .8, bevelEnabled: true, bevelSize: .35, bevelThickness: .25, bevelSegments: 1 }),
    new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const fallback = new THREE.Group(); fallback.name = 'pickup-fallback';
  fallback.add(outer, halo, icon); group.add(fallback);
  return group;
}

/** Fixed-size pickup pool and one stored turbo charge, independent of combat. */
export function createPowerups({ scene, player, random = Math.random, isSafe = () => true, onShield = () => false, onTurboReady = () => {}, torpedoes = null, onMissilesReady = () => {}, getSupplyAnchors = null, getRebelShips = null, getFirstLevelSpawn = null, isAvailable = powerupsAvailable, isMissilesAvailable = level => level === 2 }) {
  const group = new THREE.Group(); group.name = 'powerups'; group.visible = false; scene.add(group);
  const items = ['shield', 'turbo', 'missiles'].map((kind, index) => {
    const node = makePickup(kind); group.add(node);
    return { kind, group: node, position: node.position, active: false, age: 0, timer: [4, 12, 22][index], hasSpawned: false };
  });
  let modelLoading = null;
  function loadModels(loader, assetPath) {
    if (modelLoading) return modelLoading;
    modelLoading = Promise.all(items.filter(item => !item.shipId).map(async item => {
      try {
        const gltf = await loader.loadAsync(`${assetPath}/${item.kind === 'turbo' ? 'boost' : item.kind}.glb`);
        const model = gltf.scene;
        model.name = `pickup-model-${item.kind}`;
        model.scale.setScalar(8);
        item.group.add(model);
        item.group.getObjectByName('pickup-fallback').visible = false;
        for (const copy of items) {
          if (!copy.shipId || copy.kind !== item.kind) continue;
          copy.group.add(model.clone(true));
          copy.group.getObjectByName('pickup-fallback').visible = false;
        }
        // The GLB hover clips translate the beacon; keep its position fixed.
        return { kind: item.kind, loaded: true };
      } catch (error) {
        console.warn(`Nie udało się załadować modelu bonusu ${item.kind}`, error);
        return { kind: item.kind, loaded: false };
      }
    }));
    return modelLoading;
  }
  // P-07 can attach { getCount(), setCount(count) } when its ammunition system exists.
  function setTorpedoProvider(provider) { torpedoes = provider; }
  const turbo = { ready: true, remaining: 0 };
  const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), candidate = new THREE.Vector3(), localOffset = new THREE.Vector3();
  const segment = new THREE.Line3(), closest = new THREE.Vector3();
  let rewardWave = null;
  function reset() {
    turbo.ready = true; turbo.remaining = 0; rewardWave = null; group.visible = false;
    items.forEach((item, index) => { item.active = false; item.group.visible = false; item.group.rotation.set(0, 0, 0); item.age = 0; item.timer = [4, 12, 22][index % 3]; item.hasSpawned = false; item.waveKey = null; });
  }
  function syncRebelSupplies() {
    const ships = (getSupplyAnchors || getRebelShips)() || [];
    const byId = new Map(ships.map(ship => [ship.id, ship]));
    for (const ship of ships) {
      if (items.some(item => item.shipId === ship.id)) continue;
      for (const original of items.filter(item => !item.shipId)) {
        const node = original.group.clone(true); node.visible = false; node.rotation.set(0, 0, 0); group.add(node);
        items.push({ kind: original.kind, group: node, position: node.position, shipId: ship.id, active: false, age: 0, waveKey: null });
      }
    }
    return byId;
  }
  function spawn(item, level) {
    const frame = (level === 1 && getFirstLevelSpawn?.()) || player;
    forward.set(0, 0, -1).applyQuaternion(frame.quaternion);
    right.set(1, 0, 0).applyQuaternion(frame.quaternion);
    up.set(0, 1, 0).applyQuaternion(frame.quaternion);
    const attempts = level === 1 && getFirstLevelSpawn ? 80 : 20;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const side = item.kind === 'shield' ? -1 : item.kind === 'turbo' ? 1 : 0;
      candidate.copy(frame.position).addScaledVector(forward, 150 + random() * 110)
        .addScaledVector(right, side * (35 + random() * 70)).addScaledVector(up, (random() - .5) * 90 + (item.kind === 'missiles' ? 45 : 0));
      if (!isSafe(candidate, 15) || items.some(other => other.active && other !== item && other.position.distanceToSquared(candidate) < 70 * 70)) continue;
      if (item.hasSpawned && item.position.distanceToSquared(candidate) < 40 * 40) continue;
      item.position.copy(candidate); item.hasSpawned = true; item.active = true; item.age = 0; item.group.visible = true; return;
    }
    item.timer = 5;
  }
  function deactivate(item) {
    item.active = false; item.group.visible = false; item.timer = 35 + random() * 20;
  }
  function update({ delta, level, wave, enabled, previousPosition = player.position }) {
    const available = !!enabled && isAvailable(level, wave);
    group.visible = available;
    if (!enabled) return;
    const elapsed = Math.max(Number.isFinite(delta) ? delta : 0, 0);
    const dt = Math.min(elapsed, .25);
    turbo.remaining = Math.max(0, turbo.remaining - elapsed);
    const waveKey = wave >= 1 ? `${level}:${wave}` : null;
    if (waveKey && waveKey !== rewardWave) {
      rewardWave = waveKey;
      turbo.ready = true;
      for (const item of items.filter(item => !item.shipId)) {
        item.active = false; item.group.visible = false; item.age = 0; item.timer = 0;
      }
    }
    if (!available) return;
    segment.set(previousPosition, player.position);
    const stationary = previousPosition.distanceToSquared(player.position) < 1e-10;
    const anchored = level === 2 && !!(getSupplyAnchors || getRebelShips);
    const ships = anchored ? syncRebelSupplies() : new Map();
    for (const item of items) {
      if (anchored !== !!item.shipId) { item.active = false; item.group.visible = false; continue; }
      if (item.shipId) {
        const ship = ships.get(item.shipId);
        if (!ship) { item.group.visible = false; continue; }
        if (ship.pickupPositions) item.position.copy(ship.pickupPositions[item.kind]);
        else {
          const side = item.kind === 'shield' ? -1 : item.kind === 'turbo' ? 1 : 0;
          localOffset.set(side * 55, 0, 0).applyQuaternion(ship.orientation);
          item.position.copy(ship.position).add(localOffset); item.position.y += ship.pickupHeight;
        }
        if (item.waveKey !== waveKey) { item.waveKey = waveKey; item.active = true; item.age = 0; }
        item.group.visible = item.active;
      }
      if (item.kind === 'missiles' && (!isMissilesAvailable(level, wave) || !torpedoes)) {
        if (item.active) deactivate(item);
        continue;
      }
      if (!item.active) {
        if (item.shipId) continue;
        item.timer -= dt; if (item.timer <= 0) spawn(item, level);
        continue;
      }
      item.age += dt; item.group.rotation.y += dt * 1.4;
      if (!item.shipId && item.age >= 80) { deactivate(item); continue; }
      if (stationary) closest.copy(player.position); else segment.closestPointToPoint(item.position, true, closest);
      if (closest.distanceToSquared(item.position) > 18 * 18) continue;
      if (item.kind === 'shield') { if (!onShield()) continue; }
      else if (item.kind === 'turbo') { if (turbo.ready) continue; turbo.ready = true; onTurboReady(); }
      else {
        const count = torpedoes.getCount();
        if (!Number.isFinite(count) || count >= 2) continue;
        torpedoes.setCount(2); onMissilesReady();
      }
      deactivate(item);
    }
  }
  function activateTurbo() {
    if (!turbo.ready || turbo.remaining > 0) return false;
    turbo.ready = false; turbo.remaining = TURBO_DURATION; return true;
  }
  return { group, items, turbo, update, activateTurbo, reset, loadModels, setTorpedoProvider };
}
