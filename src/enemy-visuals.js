import * as THREE from 'three';

const acceleration = new THREE.Vector3();
const inverseRotation = new THREE.Quaternion();

export function createEnemyVisualState() {
  return { previousVelocity: new THREE.Vector3(), bank: 0, initialized: false };
}

// Only the visual model rolls: aiming, collisions and the ship's flight path
// continue to use the unchanged combat root.
export function updateEnemyVisuals(model, root, velocity, state, delta) {
  if (!(delta > 0) || !Number.isFinite(delta)) return;
  if (!state.initialized) {
    state.previousVelocity.copy(velocity);
    state.initialized = true;
  }
  inverseRotation.copy(root.quaternion).invert();
  acceleration.copy(velocity).sub(state.previousVelocity).multiplyScalar(1 / delta).applyQuaternion(inverseRotation);
  const target = THREE.MathUtils.clamp(-acceleration.x * .0035, -.35, .35);
  state.bank += (target - state.bank) * (1 - Math.exp(-5 * delta));
  model.rotation.z = state.bank;
  state.previousVelocity.copy(velocity);
}
