import * as THREE from 'three';

// Reused scratch vectors keep this inexpensive for dozens of background pilots.
const current = new THREE.Vector3(), target = new THREE.Vector3(), axis = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3(1, 0, 0);
const forward = new THREE.Vector3(), turn = new THREE.Quaternion();

/** Rotate the velocity by a bounded angle while maintaining forward speed. */
export function steerForward(velocity, desired, speed, maxTurnRate, delta) {
  if (delta <= 0) return;
  current.copy(velocity);
  if (current.lengthSq() < 1e-12) current.set(0, 0, -1);
  else current.normalize();
  target.copy(desired);
  if (target.lengthSq() < 1e-12) target.copy(current);
  else target.normalize();
  const angle = Math.acos(THREE.MathUtils.clamp(current.dot(target), -1, 1));
  if (angle > 1e-7) {
    axis.crossVectors(current, target);
    if (axis.lengthSq() < 1e-12) {
      axis.crossVectors(current, Math.abs(current.y) < .9 ? up : right);
    }
    axis.normalize();
    current.applyAxisAngle(axis, Math.min(angle, maxTurnRate * delta));
  }
  velocity.copy(current).multiplyScalar(speed);
}

/** Follow the velocity without choosing a new world-up roll on every frame. */
export function orientForward(quaternion, velocity) {
  if (velocity.lengthSq() < 1e-12) return;
  forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
  target.copy(velocity).normalize();
  turn.setFromUnitVectors(forward, target);
  quaternion.premultiply(turn).normalize();
}
