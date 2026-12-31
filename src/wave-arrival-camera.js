import * as THREE from 'three';

export const WAVE_ARRIVAL_FOV = 44;

export function flightCameraSettled(camera, desiredPosition, currentLook, desiredLook, desiredFov) {
  return camera.position.distanceToSquared(desiredPosition) < .25 &&
    currentLook.distanceToSquared(desiredLook) < .25 && Math.abs(camera.fov - desiredFov) < .25;
}

// Stay near the player while the ships traverse the full distance from the backdrop.
export function waveArrivalView(roots, playerPosition, _progress = 0, fixedCameraPosition = null) {
  if (!roots.length) return null;
  const lookTarget = roots.reduce((center, root) => center.add(root.position), new THREE.Vector3()).multiplyScalar(1 / roots.length);
  const towardPlayer = playerPosition.clone().sub(lookTarget);
  if (towardPlayer.lengthSq() < 1e-8) towardPlayer.set(0, 0, 1);
  towardPlayer.normalize();
  const cameraPos = fixedCameraPosition ? fixedCameraPosition.clone() : playerPosition.clone().addScaledVector(towardPlayer, 240);
  if (!fixedCameraPosition) cameraPos.y += 65;
  return { lookTarget, cameraPos, cameraUp: new THREE.Vector3(0, 1, 0) };
}
