/** Test the entire path, including a stationary point, against a spherical obstacle. */
export function segmentHitsSphere(from, to, center, radius) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  const t = lengthSquared > 1e-12 ? Math.max(0, Math.min(1,
    ((center.x - from.x) * dx + (center.y - from.y) * dy + (center.z - from.z) * dz) / lengthSquared)) : 0;
  const x = from.x + t * dx - center.x, y = from.y + t * dy - center.y, z = from.z + t * dz - center.z;
  return x * x + y * y + z * z <= radius * radius;
}
