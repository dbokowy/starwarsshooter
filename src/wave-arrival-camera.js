import * as THREE from 'three';

export const WAVE_ARRIVAL_FOV = 44;
export const WAVE_FORMATION_HOLD_MS = 2000;

/** Hold the first map's formation after the fly-in, without changing map two. */
export function waveArrivalPhase({ level, now, arrivalEnd, holdUntil, allArrived, hasShips }) {
  if (!hasShips) return { active: false, holdUntil: 0, focusUntil: now };
  if (level !== 1) return { active: now < arrivalEnd, holdUntil: 0, focusUntil: arrivalEnd };
  if (!allArrived || now < arrivalEnd) return { active: true, holdUntil: 0, focusUntil: Math.max(arrivalEnd, now + 50) };
  const end = holdUntil || now + WAVE_FORMATION_HOLD_MS;
  return { active: now < end, holdUntil: end, focusUntil: end };
}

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

/** Move in for the settled formation while leaving space around every ship. */
export function waveFormationView(roots, cameraAnchor) {
  if (!roots.length) return null;
  const lookTarget = roots.reduce((center, root) => center.add(root.position), new THREE.Vector3()).multiplyScalar(1 / roots.length);
  const radius = Math.max(...roots.map(root => root.position.distanceTo(lookTarget)));
  const towardCamera = cameraAnchor.clone().sub(lookTarget);
  const anchorDistance = towardCamera.length();
  if (anchorDistance < 1e-8) towardCamera.set(0, 0, 1); else towardCamera.multiplyScalar(1 / anchorDistance);
  const distance = Math.min(anchorDistance || 160, Math.max(160, (radius + 16) * 1.12 / Math.tan(THREE.MathUtils.degToRad(WAVE_ARRIVAL_FOV / 2))));
  return { lookTarget, cameraPos: lookTarget.clone().addScaledVector(towardCamera, distance), cameraUp: new THREE.Vector3(0, 1, 0) };
}
