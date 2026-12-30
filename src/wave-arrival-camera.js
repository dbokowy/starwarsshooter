import * as THREE from 'three';

export const WAVE_ARRIVAL_FOV = 44;

export function flightCameraSettled(camera, desiredPosition, currentLook, desiredLook, desiredFov) {
  return camera.position.distanceToSquared(desiredPosition) < .25 &&
    currentLook.distanceToSquared(desiredLook) < .25 && Math.abs(camera.fov - desiredFov) < .25;
}

// Stay ahead of the live formation, looking back along its approach toward the player.
export function waveArrivalView(roots, playerPosition, progress = 0) {
  if (!roots.length) return null;
  const lookTarget = roots.reduce((center, root) => center.add(root.position), new THREE.Vector3()).multiplyScalar(1 / roots.length);
  const towardPlayer = playerPosition.clone().sub(lookTarget);
  if (towardPlayer.lengthSq() < 1e-8) towardPlayer.set(0, 0, 1);
  towardPlayer.normalize();
  const endDistance = 180 + Math.max(0, roots.length - 4) * 18;
  const approach = THREE.MathUtils.smootherstep(progress, 0, 1);
  const cameraPos = lookTarget.clone().addScaledVector(towardPlayer, THREE.MathUtils.lerp(endDistance * 2, endDistance, approach));
  cameraPos.y += 25;
  return { lookTarget, cameraPos, cameraUp: new THREE.Vector3(0, 1, 0) };
}
