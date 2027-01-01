import * as THREE from 'three';

// Positions are outside the hangar's underside, with a clear approach to each pickup.
export function findHangarSupplyPositions(space, hangarBox, isClear) {
  if (!space || !hangarBox || hangarBox.isEmpty()) return null;
  space.updateWorldMatrix(true, false);
  const scale = space.getWorldScale(new THREE.Vector3()).x;
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const normal = new THREE.Vector3(0, -1, 0).applyQuaternion(space.getWorldQuaternion(new THREE.Quaternion())).normalize();
  const center = hangarBox.getCenter(new THREE.Vector3());
  for (const distance of [180, 260, 360, 500, 700]) {
    for (const offset of [0, -120, 120, -240, 240]) {
      const positions = {};
      let clear = true;
      for (const [kind, side] of [['shield', -1], ['missiles', 0], ['turbo', 1]]) {
        const local = center.clone();
        local.x += side * 70 / scale;
        local.y = hangarBox.min.y - distance / scale;
        local.z += offset / scale;
        const point = space.localToWorld(local);
        const from = point.clone().addScaledVector(normal, 180);
        const to = point.clone().addScaledVector(normal, -25);
        if (!isClear(point, from, to)) { clear = false; break; }
        positions[kind] = point;
      }
      if (clear) return positions;
    }
  }
  return null;
}
