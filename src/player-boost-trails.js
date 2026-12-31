import * as THREE from 'three';

// Four short world-space streaks share one draw call and never bridge a reset.
// The optional intensity also limits the history used for the shorter cruise wakes.
export function createPlayerBoostTrails({ scene, root, wingtips }) {
  const capacity = 5, lifetime = .20, interval = .035;
  const positions = new Float32Array(wingtips.length * (capacity - 1) * 6);
  const colors = new Float32Array(positions.length);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position); geometry.setAttribute('color', color); geometry.setDrawRange(0, 0);
  const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .38,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const group = new THREE.LineSegments(geometry, material);
  group.name = 'player-boost-wing-trails'; group.frustumCulled = false; scene.add(group);
  const points = Array.from({ length: capacity }, () => wingtips.map(() => new THREE.Vector3()));
  const livePoints = wingtips.map(() => new THREE.Vector3());
  const timestamps = new Float64Array(capacity), tint = new THREE.Color(0x99d9ff);
  let head = 0, count = 0, clock = 0, elapsed = 0;
  function reset() { head = 0; count = 0; clock = 0; elapsed = 0; geometry.setDrawRange(0, 0); }
  function update(delta, active, intensity = 1) {
    if (!active) { if (count) reset(); return; }
    material.opacity = .38 * THREE.MathUtils.clamp(intensity, 0, 1);
    const dt = Math.min(Math.max(delta, 0), .1); clock += dt; elapsed += dt;
    root.updateWorldMatrix(true, false);
    for (let i = 0; i < wingtips.length; i++) livePoints[i].copy(wingtips[i]).applyMatrix4(root.matrixWorld);
    if (!count || elapsed >= interval) {
      elapsed %= interval; head = (head + 1) % capacity;
      for (let i = 0; i < wingtips.length; i++) points[head][i].copy(livePoints[i]);
      timestamps[head] = clock; count = Math.min(count + 1, capacity);
    }
    let vertices = 0;
    const visibleCount = Math.min(count + 1, intensity < 1 ? 3 : capacity);
    for (let i = 0; i < wingtips.length; i++) for (let j = -1; j + 1 < visibleCount - 1; j++) {
      const newer = (head - j + capacity) % capacity, older = (head - j - 1 + capacity) % capacity;
      const newerPoint = j < 0 ? livePoints[i] : points[newer][i];
      const a = j < 0 ? 1 : Math.max(0, 1 - (clock - timestamps[newer]) / lifetime);
      const b = Math.max(0, 1 - (clock - timestamps[older]) / lifetime);
      if (b <= 0 || newerPoint.distanceToSquared(points[older][i]) < .0001) continue;
      let o = vertices++ * 3, p = newerPoint;
      positions[o] = p.x; positions[o + 1] = p.y; positions[o + 2] = p.z;
      colors[o] = tint.r * a; colors[o + 1] = tint.g * a; colors[o + 2] = tint.b * a;
      o = vertices++ * 3; p = points[older][i];
      positions[o] = p.x; positions[o + 1] = p.y; positions[o + 2] = p.z;
      colors[o] = tint.r * b; colors[o + 1] = tint.g * b; colors[o + 2] = tint.b * b;
    }
    geometry.setDrawRange(0, vertices); position.needsUpdate = true; color.needsUpdate = true;
  }
  return { group, update, reset };
}
