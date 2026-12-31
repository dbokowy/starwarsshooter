import * as THREE from 'three';

export const WAVE_ARRIVAL_FOV = 44;
export const WAVE_FORMATION_HOLD_MS = 2000;
const FRAME_MARGIN = .84;
const DEFAULT_SHIP_RADIUS = 12;

function frameBasis(lookTarget, cameraAnchor) {
  const towardCamera = cameraAnchor.clone().sub(lookTarget);
  if (towardCamera.lengthSq() < 1e-8) towardCamera.set(0, 0, 1);
  towardCamera.normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(towardCamera);
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = towardCamera.clone().cross(right).normalize();
  return { towardCamera, right, up };
}

function shipRadius(root) {
  return Math.max(0, root.userData.presentationRadius ?? DEFAULT_SHIP_RADIUS);
}

/** Hold each formation after the fly-in for its group presentation. */
export function waveArrivalPhase({ level, now, arrivalEnd, holdUntil, allArrived, hasShips }) {
  if (!hasShips) return { active: false, holdUntil: 0, focusUntil: now };
  if (!allArrived || now < arrivalEnd) return { active: true, holdUntil: 0, focusUntil: Math.max(arrivalEnd, now + 50) };
  const end = holdUntil || now + WAVE_FORMATION_HOLD_MS;
  return { active: now < end, holdUntil: end, focusUntil: end };
}

export function flightCameraSettled(camera, desiredPosition, currentLook, desiredLook, desiredFov) {
  return camera.position.distanceToSquared(desiredPosition) < .25 &&
    currentLook.distanceToSquared(desiredLook) < .25 && Math.abs(camera.fov - desiredFov) < .25;
}

// Stay near the player while the ships traverse the full distance from the backdrop.
export function waveArrivalView(roots, playerPosition, _progress = 0, fixedCameraPosition = null, aspect = 16 / 9) {
  if (!roots.length) return null;
  const lookTarget = roots.reduce((center, root) => center.add(root.position), new THREE.Vector3()).multiplyScalar(1 / roots.length);
  const towardPlayer = playerPosition.clone().sub(lookTarget);
  if (towardPlayer.lengthSq() < 1e-8) towardPlayer.set(0, 0, 1);
  towardPlayer.normalize();
  const cameraPos = fixedCameraPosition ? fixedCameraPosition.clone() : playerPosition.clone().addScaledVector(towardPlayer, 240);
  if (!fixedCameraPosition) cameraPos.y += 65;
  const { towardCamera, right, up } = frameBasis(lookTarget, cameraPos);
  const distance = cameraPos.distanceTo(lookTarget);
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  let required = 0;
  for (const root of roots) {
    const relative = root.position.clone().sub(lookTarget), radius = shipRadius(root);
    const depth = Math.max(1, distance - relative.dot(towardCamera) - radius);
    required = Math.max(required, (Math.abs(relative.dot(right)) + radius) / (depth * safeAspect * FRAME_MARGIN),
      (Math.abs(relative.dot(up)) + radius) / (depth * FRAME_MARGIN));
  }
  const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(required)), 12, 100);
  return { lookTarget, cameraPos, cameraUp: new THREE.Vector3(0, 1, 0), fov };
}

/** Move in for the settled formation while leaving space around every ship. */
export function waveFormationView(roots, cameraAnchor, aspect = 16 / 9) {
  if (!roots.length) return null;
  const lookTarget = roots.reduce((center, root) => center.add(root.position), new THREE.Vector3()).multiplyScalar(1 / roots.length);
  const { towardCamera, right, up } = frameBasis(lookTarget, cameraAnchor);
  const tangent = Math.tan(THREE.MathUtils.degToRad(WAVE_ARRIVAL_FOV / 2));
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  let distance = 70;
  for (const root of roots) {
    const relative = root.position.clone().sub(lookTarget), radius = shipRadius(root);
    const depth = relative.dot(towardCamera) + radius;
    distance = Math.max(distance, depth + (Math.abs(relative.dot(right)) + radius) / (tangent * safeAspect * FRAME_MARGIN),
      depth + (Math.abs(relative.dot(up)) + radius) / (tangent * FRAME_MARGIN));
  }
  return { lookTarget, cameraPos: lookTarget.clone().addScaledVector(towardCamera, distance), cameraUp: new THREE.Vector3(0, 1, 0) };
}
