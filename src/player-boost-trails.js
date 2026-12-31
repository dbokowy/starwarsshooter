import * as THREE from 'three';

// World-space ribbons share one draw call and never bridge a reset.
// Lower intensity keeps the cruise wakes shorter and fainter than boost wakes.
export function createPlayerBoostTrails({ scene, root, wingtips }) {
  const capacity = 10, lifetime = .38, interval = .035, cruisePoints = 5;
  const positions = new Float32Array(wingtips.length * (capacity - 1) * 12 * 3);
  const colors = new Float32Array(positions.length);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position); geometry.setAttribute('color', color); geometry.setDrawRange(0, 0);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .38,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const group = new THREE.Mesh(geometry, material);
  group.name = 'player-boost-wing-trails'; group.frustumCulled = false; scene.add(group);
  const points = Array.from({ length: capacity }, () => wingtips.map(() => new THREE.Vector3()));
  const livePoints = wingtips.map(() => new THREE.Vector3());
  const sides = Array.from({ length: capacity }, () => new THREE.Vector3());
  const liveSide = new THREE.Vector3(), worldRotation = new THREE.Quaternion();
  const timestamps = new Float64Array(capacity), tint = new THREE.Color(0x99d9ff);
  let head = 0, count = 0, clock = 0, elapsed = 0, vertices = 0;
  function write(p, side, offset, brightness) {
    const o = vertices++ * 3;
    positions[o] = p.x + side.x * offset; positions[o + 1] = p.y + side.y * offset; positions[o + 2] = p.z + side.z * offset;
    colors[o] = tint.r * brightness; colors[o + 1] = tint.g * brightness; colors[o + 2] = tint.b * brightness;
  }
  function reset() { head = 0; count = 0; clock = 0; elapsed = 0; geometry.setDrawRange(0, 0); }
  function update(delta, active, intensity = 1) {
    if (!active) { if (count) reset(); return; }
    material.opacity = .38 * THREE.MathUtils.clamp(intensity, 0, 1);
    const dt = Math.min(Math.max(delta, 0), .1); clock += dt; elapsed += dt;
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(worldRotation);
    liveSide.set(1, 0, 0).applyQuaternion(worldRotation);
    for (let i = 0; i < wingtips.length; i++) livePoints[i].copy(wingtips[i]).applyMatrix4(root.matrixWorld);
    if (!count || elapsed >= interval) {
      elapsed %= interval; head = (head + 1) % capacity;
      for (let i = 0; i < wingtips.length; i++) points[head][i].copy(livePoints[i]);
      sides[head].copy(liveSide);
      timestamps[head] = clock; count = Math.min(count + 1, capacity);
    }
    vertices = 0;
    const visibleCount = Math.min(count + 1, intensity < 1 ? cruisePoints : capacity);
    for (let i = 0; i < wingtips.length; i++) for (let j = -1; j + 1 < visibleCount - 1; j++) {
      const newer = (head - j + capacity) % capacity, older = (head - j - 1 + capacity) % capacity;
      const newerPoint = j < 0 ? livePoints[i] : points[newer][i];
      const a = j < 0 ? 1 : Math.max(0, 1 - (clock - timestamps[newer]) / lifetime);
      const b = Math.max(0, 1 - (clock - timestamps[older]) / lifetime);
      if (b <= 0 || newerPoint.distanceToSquared(points[older][i]) < .0001) continue;
      const olderPoint = points[older][i], sideA = j < 0 ? liveSide : sides[newer], sideB = sides[older];
      const widthA = .28 * (.25 + .75 * a), widthB = .28 * (.25 + .75 * b);
      // Center vertices stay luminous; the darker outer edges feather into space.
      for (let sign = -1; sign <= 1; sign += 2) {
        write(newerPoint, sideA, 0, a); write(newerPoint, sideA, sign * widthA, a * .06);
        write(olderPoint, sideB, sign * widthB, b * .06);
        write(newerPoint, sideA, 0, a); write(olderPoint, sideB, sign * widthB, b * .06);
        write(olderPoint, sideB, 0, b);
      }
    }
    geometry.setDrawRange(0, vertices); position.needsUpdate = true; color.needsUpdate = true;
  }
  return { group, update, reset };
}
