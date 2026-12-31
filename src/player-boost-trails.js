import * as THREE from 'three';

// The original thin blue streaks, with a live attachment and a bounded length.
// Their world-space history follows turns and is cleared on reset.
export function createPlayerBoostTrails({ scene, root, wingtips }) {
  const capacity = 5, lifetime = .20, interval = .015;
  const positions = new Float32Array(wingtips.length * capacity * 6);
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
  const livePoints = wingtips.map(() => new THREE.Vector3()), clipped = new THREE.Vector3();
  const timestamps = new Float64Array(capacity), tint = new THREE.Color(0x99d9ff);
  let head = 0, count = 0, clock = 0, elapsed = 0, vertices = 0;
  function write(p, brightness) {
    const o = vertices++ * 3;
    positions[o] = p.x; positions[o + 1] = p.y; positions[o + 2] = p.z;
    colors[o] = tint.r * brightness; colors[o + 1] = tint.g * brightness; colors[o + 2] = tint.b * brightness;
  }
  function reset() { head = 0; count = 0; clock = 0; elapsed = 0; geometry.setDrawRange(0, 0); }
  function update(delta, active, intensity = 1, { maxLength = 16 } = {}) {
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
    vertices = 0;
    const limit = Math.max(0, Math.min(maxLength, intensity < 1 ? 8 : 16));
    const visibleCount = Math.min(count, intensity < 1 ? 3 : capacity);
    for (let i = 0; i < wingtips.length; i++) {
      let used = 0;
      for (let j = 0; j < visibleCount; j++) {
        const older = (head - j + capacity) % capacity, newer = (head - j + 1 + capacity) % capacity;
        const aPoint = j === 0 ? livePoints[i] : points[newer][i], bPoint = points[older][i];
        const length = aPoint.distanceTo(bPoint), remaining = limit - used;
        if (remaining <= 0) break;
        if (length < .01) continue;
        const fraction = Math.min(1, remaining / length);
        const aAge = j === 0 ? 1 : Math.max(0, 1 - (clock - timestamps[newer]) / lifetime);
        const bAge = Math.max(0, 1 - (clock - timestamps[older]) / lifetime);
        const a = aAge * Math.min(1, remaining / (limit * .3));
        const b = THREE.MathUtils.lerp(aAge, bAge, fraction) * Math.min(1, Math.max(0, remaining - length * fraction) / (limit * .3));
        write(aPoint, a); write(fraction < 1 ? clipped.copy(aPoint).lerp(bPoint, fraction) : bPoint, b);
        used += length * fraction;
        if (fraction < 1) break;
      }
    }
    geometry.setDrawRange(0, vertices); position.needsUpdate = true; color.needsUpdate = true;
  }
  return { group, update, reset };
}
