import * as THREE from 'three';

// A small, purely decorative pool. Assets come from the battlefield cache.
export function createExplosionDebris({ scene, getModel, camera = null, mobile = false, random = Math.random, onError = console.warn }) {
  const keys = ['tie-wing', 'x-wing', 'cockpit-console', 'maneuvering-thruster', 'debris-plating', 'armor-shard', 'avionics-box', 'debris-girder'];
  const group = new THREE.Group(); group.name = 'explosion-debris';
  group.userData.playerCollision = false; group.visible = false; scene.add(group);
  const maxBursts = mobile ? 5 : 8, piecesPerBurst = 6, maxPieces = maxBursts * piecesPerBurst;
  const pieces = [], fleets = new Map();
  const matrix = new THREE.Matrix4(), final = new THREE.Matrix4(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
  const frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4(), bounds = new THREE.Sphere();
  let loading = null;

  function createFleet(key, root) {
    root.updateMatrixWorld(true);
    const parts = [];
    root.traverse(node => { if (node.isMesh && !node.isSkinnedMesh) parts.push(node); });
    if (parts.length !== 1 || Array.isArray(parts[0].material)) throw new Error(`Expected one static debris mesh: ${key}`);
    const part = parts[0], bounds = new THREE.Box3().setFromObject(root);
    const center = bounds.getCenter(new THREE.Vector3()), dimensions = bounds.getSize(new THREE.Vector3());
    const longest = Math.max(dimensions.x, dimensions.y, dimensions.z);
    if (!(longest > 0) || !Number.isFinite(longest)) throw new Error(`Empty debris model: ${key}`);
    const normalized = new THREE.Matrix4().makeScale(1 / longest, 1 / longest, 1 / longest)
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z)).multiply(part.matrixWorld);
    const material = part.material.clone();
    if (material.isMeshStandardMaterial) {
      material.metalness = Math.min(material.metalness, .45);
      material.emissive.setHex(0x9ca8b4); material.emissiveIntensity = .55;
      if (material.map) material.emissiveMap = material.map;
    }
    material.fog = false;
    const mesh = new THREE.InstancedMesh(part.geometry, material, maxBursts * 2);
    mesh.name = `explosion-debris-${key}`; mesh.count = 0; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mesh);
    fleets.set(key, { mesh, normalized });
  }
  function preload() {
    if (fleets.size === keys.length) return Promise.resolve();
    if (loading) return loading;
    loading = Promise.all(keys.map(key => getModel(key))).then(roots => {
      keys.forEach((key, index) => { if (!fleets.has(key)) createFleet(key, roots[index]); });
    }).catch(error => { onError('Could not load explosion debris:', error); }).finally(() => { loading = null; });
    return loading;
  }
  function spawn(position, radius, inheritedVelocity, fighter = 'tie-wing') {
    if (!position || !(radius > 0)) return;
    void preload();
    while (pieces.length + piecesPerBurst > maxPieces) pieces.splice(0, piecesPerBurst);
    // Carry a little momentum from the ship without pulling the entire burst
    // in the same direction, even when the ship was moving very fast.
    const sourceVelocity = inheritedVelocity?.isVector3
      ? inheritedVelocity.clone().multiplyScalar(.12).clampLength(0, radius * .6) : null;
    const isXWing = fighter === 'x-wing';
    const order = isXWing ? ['x-wing', 'cockpit-console', 'maneuvering-thruster', 'debris-plating', 'armor-shard', 'avionics-box'] :
      fighter === 'generic' ? ['cockpit-console', 'debris-girder', 'maneuvering-thruster', 'debris-plating', 'armor-shard', 'avionics-box'] :
      ['tie-wing', 'debris-girder', 'maneuvering-thruster', 'debris-plating', 'armor-shard', 'avionics-box'];
    const phase = random() * Math.PI * 2;
    const burstTilt = new THREE.Euler((random() - .5) * 1.6, 0, (random() - .5) * 1.6);
    order.forEach((key, i) => {
      // A stratified sphere spreads even a small burst above and below as well
      // as to its sides; each fragment moves and tumbles independently.
      const vertical = 1 - 2 * (i + .5) / piecesPerBurst;
      const horizontal = Math.sqrt(1 - vertical * vertical);
      const angle = phase + i * Math.PI * (3 - Math.sqrt(5));
      const direction = new THREE.Vector3(Math.cos(angle) * horizontal, vertical, Math.sin(angle) * horizontal).applyEuler(burstTilt);
      const size = radius * (i === 0 ? .44 + random() * .22 : .16 + random() * .28);
      const location = position.clone().addScaledVector(direction, radius * (.15 + random() * .3));
      const velocity = direction.clone().multiplyScalar(radius * (3.8 + random() * 2.7));
      if (sourceVelocity) velocity.add(sourceVelocity);
      pieces.push({ key, position: location, velocity, size, age: 0, life: 9 + random() * 4,
        rotation: new THREE.Euler(random() * Math.PI, random() * Math.PI, random() * Math.PI),
        spin: new THREE.Vector3((random()-.5)*4, (random()-.5)*4, (random()-.5)*4) });
    });
  }
  function update(delta) {
    const dt = Math.max(0, Number.isFinite(delta) ? delta : 0);
    for (let i = pieces.length - 1; i >= 0; i--) {
      const item = pieces[i]; item.age += dt;
      if (item.age >= item.life) { pieces.splice(i, 1); continue; }
      item.position.addScaledVector(item.velocity, dt);
      item.rotation.x += item.spin.x * dt; item.rotation.y += item.spin.y * dt; item.rotation.z += item.spin.z * dt;
    }
    if (camera) {
      camera.updateWorldMatrix(true, false);
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    for (const [key, fleet] of fleets) {
      let count = 0;
      for (const item of pieces) {
        if (item.key !== key || count >= maxBursts * 2) continue;
        if (camera) {
          bounds.center.copy(item.position); bounds.radius = item.size;
          if (!frustum.intersectsSphere(bounds)) continue;
        }
        rotation.setFromEuler(item.rotation);
        const fade = Math.min(1, (item.life - item.age) / 1.5);
        scale.setScalar(item.size * fade); matrix.compose(item.position, rotation, scale);
        final.multiplyMatrices(matrix, fleet.normalized); fleet.mesh.setMatrixAt(count++, final);
      }
      fleet.mesh.count = count; fleet.mesh.instanceMatrix.needsUpdate = true;
    }
    group.visible = pieces.length > 0 && fleets.size > 0;
  }
  function clear() { pieces.length = 0; for (const fleet of fleets.values()) fleet.mesh.count = 0; group.visible = false; }
  return { group, pieces, preload, spawn, update, clear };
}

// Background fighters are decorative; avoid spending the fragment budget on
// distant dogfights while keeping their existing explosion effects.
export function createBackgroundFighterExplosion({ camera, explosions, debris, maxDistance = 1800 }) {
  const cameraPosition = new THREE.Vector3();
  return (position, side, velocity) => {
    explosions.trigger(position, 13);
    camera.getWorldPosition(cameraPosition);
    if (cameraPosition.distanceToSquared(position) <= maxDistance * maxDistance) {
      debris.spawn(position, 8, velocity, side === 'rebel' ? 'x-wing' : 'tie-wing');
    }
  };
}
