import * as THREE from 'three';

// A single pooled draw per squadron. A short-lived wake is emitted only during
// a sharp turn, a roll, or acceleration; old points fade in world space.
export const DECORATIVE_RENDER_DISTANCE = 2500;
export function createFighterTrails({ fighters, group, camera = null, maxDistance = Infinity }) {
  const capacity = 8, interval = .06, lifetime = .48, burst = .28, cooldown = 1.35;
  const positions = new Float32Array(fighters.length * capacity * 6);
  const colors = new Float32Array(positions.length);
  const geometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const colorAttribute = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positionAttribute); geometry.setAttribute('color', colorAttribute); geometry.setDrawRange(0, 0);
  const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .7,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = 'fighter-flight-trails'; lines.frustumCulled = false; group.add(lines);
  const histories = fighters.map(() => ({ points: Array.from({ length: capacity }, () => new THREE.Vector3()),
    times: new Float32Array(capacity), head: 0, count: 0, elapsed: 0, clock: 0, burst: 0, cooldown: 0,
    velocity: new THREE.Vector3(), rotation: new THREE.Quaternion(), initialized: false }));
  const trailColor = new THREE.Color(0x75baff);
  const anchor = new THREE.Vector3(), previous = new THREE.Vector3();
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 450), cameraPosition = new THREE.Vector3();
  function clearHistory(h) { h.head = 0; h.count = 0; h.elapsed = 0; h.clock = 0; h.burst = 0; h.cooldown = 0; h.initialized = false; }
  function reset() { histories.forEach(clearHistory); geometry.setDrawRange(0, 0); }
  function clear(fighter) { const i = fighters.indexOf(fighter); if (i >= 0) clearHistory(histories[i]); }
  function update(delta) {
    const dt = Math.min(Math.max(delta, 0), .1);
    if (camera) { camera.updateMatrixWorld(); camera.getWorldPosition(cameraPosition); frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
    let vertices = 0;
    for (let i = 0; i < fighters.length; i++) {
      const fighter = fighters[i], h = histories[i];
      if (!fighter.alive) { clearHistory(h); continue; }
      if (camera && fighter.position.distanceToSquared(cameraPosition) > maxDistance * maxDistance) { clearHistory(h); continue; }
      h.clock += dt; h.cooldown = Math.max(0, h.cooldown - dt);
      if (h.initialized && dt > 0) {
        const speed = fighter.velocity.length(), oldSpeed = h.velocity.length();
        const dot = speed > .001 && oldSpeed > .001 ? THREE.MathUtils.clamp(fighter.velocity.dot(h.velocity) / (speed * oldSpeed), -1, 1) : 1;
        const turn = Math.acos(dot) / dt;
        const roll = fighter.root ? fighter.root.quaternion.angleTo(h.rotation) / dt : 0;
        const acceleration = (speed - oldSpeed) / dt;
        if (h.cooldown <= 0 && (turn > .32 || roll > .58 || acceleration > 80)) {
          h.burst = burst; h.cooldown = cooldown; h.count = 0; h.elapsed = interval;
        }
      }
      h.velocity.copy(fighter.velocity); if (fighter.root) h.rotation.copy(fighter.root.quaternion); h.initialized = true;
      anchor.copy(fighter.position);
      if (fighter.velocity.lengthSq() > 0) anchor.addScaledVector(fighter.velocity, -(fighter.trailOffset ?? 10) / fighter.velocity.length());
      if (h.burst > 0 && dt > 0) {
        h.elapsed += dt;
        if (h.elapsed >= interval) {
          h.elapsed %= interval; h.head = (h.head + 1) % capacity;
          h.points[h.head].copy(anchor); h.times[h.head] = h.clock; h.count = Math.min(h.count + 1, capacity);
        }
        h.burst = Math.max(0, h.burst - dt);
      }
      sphere.center.copy(anchor);
      if (camera && !frustum.intersectsSphere(sphere)) continue;
      const color = trailColor;
      for (let j = 0; j + 1 < h.count; j++) {
        const newer = (h.head - j + capacity) % capacity, older = (h.head - j - 1 + capacity) % capacity;
        const a = Math.max(0, 1 - (h.clock - h.times[newer]) / lifetime);
        const b = Math.max(0, 1 - (h.clock - h.times[older]) / lifetime);
        if (a <= 0 || b <= 0 || h.points[newer].distanceToSquared(h.points[older]) < .001) continue;
        let offset = vertices++ * 3;
        previous.copy(h.points[newer]);
        positions[offset] = previous.x; positions[offset + 1] = previous.y; positions[offset + 2] = previous.z;
        colors[offset] = color.r * a; colors[offset + 1] = color.g * a; colors[offset + 2] = color.b * a;
        offset = vertices++ * 3; previous.copy(h.points[older]);
        positions[offset] = previous.x; positions[offset + 1] = previous.y; positions[offset + 2] = previous.z;
        colors[offset] = color.r * b; colors[offset + 1] = color.g * b; colors[offset + 2] = color.b * b;
      }
    }
    geometry.setDrawRange(0, vertices); positionAttribute.needsUpdate = true; colorAttribute.needsUpdate = true;
  }
  return { group: lines, update, reset, clear };
}
