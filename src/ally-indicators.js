import * as THREE from 'three';

const cameraSpace = new THREE.Vector3();
const playerSpace = new THREE.Vector3();
const playerInverse = new THREE.Quaternion();

// The chase camera sits behind the player, so its frustum alone cannot tell
// whether a wingman has fallen behind the player's ship.
export function isAllyBehindPlayer(playerPosition, playerRotation, worldPosition) {
  playerInverse.copy(playerRotation).invert();
  return playerSpace.copy(worldPosition).sub(playerPosition).applyQuaternion(playerInverse).z > 0;
}

// A direction at the viewport edge; camera-space x/y are intentionally not
// flipped for targets behind the camera, so the arrow points toward the turn.
export function getAllyEdgeIndicator(camera, worldPosition, width, height, margin = 36, force = false) {
  if (!(width > 0 && height > 0)) return null;
  cameraSpace.copy(worldPosition).applyMatrix4(camera.matrixWorldInverse);
  const depth = -cameraSpace.z, projection = camera.projectionMatrix.elements;
  if (!force && depth >= camera.near && depth <= camera.far) {
    const x = projection[0] * cameraSpace.x / depth, y = projection[5] * cameraSpace.y / depth;
    if (Math.abs(x) <= 1 && Math.abs(y) <= 1) return null;
  }
  let dx = projection[0] * cameraSpace.x * width / 2;
  let dy = -projection[5] * cameraSpace.y * height / 2;
  if (Math.abs(dx) + Math.abs(dy) < 1e-8) { dx = 0; dy = 1; }
  const safeMargin = Math.max(0, Math.min(margin, width / 4, height / 4));
  const halfWidth = width / 2 - safeMargin, halfHeight = height / 2 - safeMargin;
  const factor = Math.min(dx ? halfWidth / Math.abs(dx) : Infinity, dy ? halfHeight / Math.abs(dy) : Infinity);
  return { x: width / 2 + dx * factor, y: height / 2 + dy * factor, angle: Math.atan2(dy, dx) + Math.PI / 2 };
}
