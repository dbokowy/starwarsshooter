import * as THREE from 'three';

const APPROACH = 2.7, WINGMAN_ARRIVAL = 2.8, HERO_SHOT = 2.5, CAMERA_RETURN = 1.8;
const forward = new THREE.Vector3(0, 0, -1);

/** Face the first map's destroyer while keeping the fighter level. */
export function firstLevelStartQuaternion(position, target) {
  const direction = target.clone().sub(position).setY(0);
  if (direction.lengthSq() < 1e-8) return new THREE.Quaternion();
  direction.normalize();
  return new THREE.Quaternion().setFromUnitVectors(forward, direction);
}

/** A deterministic opening shot; time is advanced only while gameplay is unpaused. */
export function createLevelIntro({ level, startPosition, startQuaternion, sourcePosition, cameraOffset = new THREE.Vector3(0, 6, 14), lookOffset = new THREE.Vector3(0, 2.3, -14) }) {
  const end = startPosition.clone(), endRotation = startQuaternion.clone();
  const sourceDirection = sourcePosition.clone().sub(end);
  if (sourceDirection.lengthSq() < 1) sourceDirection.set(0, 0, -1000);
  const distance = Math.max(700, sourceDirection.length() * .72);
  const start = end.clone().addScaledVector(sourceDirection.normalize(), distance);
  const heading = end.clone().sub(start).normalize();
  const fixedCamera = end.clone().addScaledVector(heading, 38).add(new THREE.Vector3(0, 7, 0));
  const fixedLook = end.clone().add(new THREE.Vector3(0, 2, 0));
  const approachRotation = new THREE.Quaternion().setFromUnitVectors(forward, (level === 1 ? fixedCamera.clone().sub(end) : heading).normalize());
  const heroEnd = APPROACH + (level === 2 ? WINGMAN_ARRIVAL : 0) + HERO_SHOT;
  const duration = heroEnd + (level === 1 ? CAMERA_RETURN : 0);
  const startCameraOffset = fixedCamera.clone().sub(end);
  const finalCameraOffset = cameraOffset.clone().applyQuaternion(endRotation);
  const cameraTurn = new THREE.Quaternion().setFromUnitVectors(startCameraOffset.clone().normalize(), finalCameraOffset.clone().normalize());

  function sample(time) {
    const t = THREE.MathUtils.clamp(time, 0, duration);
    const progress = THREE.MathUtils.smoothstep(t / APPROACH, 0, 1);
    const position = start.clone().lerp(end, progress);
    const returnBlend = level === 1 ? THREE.MathUtils.smoothstep(t - heroEnd, 0, CAMERA_RETURN) : 0;
    const facingCamera = new THREE.Quaternion().setFromUnitVectors(forward, fixedCamera.clone().sub(position).normalize());
    const quaternion = level === 1 ? facingCamera.slerp(endRotation, returnBlend)
      : approachRotation.clone().slerp(endRotation, THREE.MathUtils.smoothstep(t / APPROACH, .65, 1));
    const heroBlend = THREE.MathUtils.smoothstep(t - APPROACH, 0, .6);
    const heroCamera = level === 2 ? new THREE.Vector3(45, 14, -38) : new THREE.Vector3(4, 7, -32);
    const heroCameraOffset = new THREE.Vector3(14, 13, -70).lerp(heroCamera, heroBlend);
    const heroLookOffset = new THREE.Vector3(0, 2, 0).lerp(new THREE.Vector3(level === 2 ? -12 : 0, 4, level === 2 ? -19 : 0), heroBlend);
    const returnRotation = new THREE.Quaternion().slerp(cameraTurn, returnBlend);
    const returnDistance = THREE.MathUtils.lerp(startCameraOffset.length(), finalCameraOffset.length(), returnBlend);
    const cameraPosition = level === 1 ? startCameraOffset.clone().normalize().applyQuaternion(returnRotation).multiplyScalar(returnDistance).add(end)
      : heroCameraOffset.applyQuaternion(quaternion).add(position);
    const returnLook = lookOffset.clone().applyQuaternion(endRotation).add(end);
    const lookTarget = level === 1 ? fixedLook.clone().lerp(returnLook, returnBlend) : heroLookOffset.applyQuaternion(quaternion).add(position);
    const phase = t >= duration ? 'complete' : level === 1 && t >= heroEnd ? 'camera-return' : t < APPROACH ? 'approach'
      : level === 2 && t < APPROACH + WINGMAN_ARRIVAL ? 'wingman' : 'formation';
    return { phase, position, quaternion, cameraPosition, lookTarget, showWingman: level === 2 && t >= APPROACH };
  }
  return { duration, sample };
}
