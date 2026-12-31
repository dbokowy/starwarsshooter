/** Test the entire path, including a stationary point, against a spherical obstacle. */
export function segmentHitsSphere(from, to, center, radius) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  const t = lengthSquared > 1e-12 ? Math.max(0, Math.min(1,
    ((center.x - from.x) * dx + (center.y - from.y) * dy + (center.z - from.z) * dz) / lengthSquared)) : 0;
  const x = from.x + t * dx - center.x, y = from.y + t * dy - center.y, z = from.z + t * dz - center.z;
  return x * x + y * y + z * z <= radius * radius;
}

/** First contact along a segment, or null when it misses the sphere. */
export function segmentSphereContactTime(from, to, center, radius) {
  const sx = from.x - center.x, sy = from.y - center.y, sz = from.z - center.z;
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const c = sx * sx + sy * sy + sz * sz - radius * radius;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy + dz * dz;
  if (a <= 1e-12) return null;
  const b = 2 * (sx * dx + sy * dy + sz * dz);
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const t = (-b - Math.sqrt(discriminant)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}
