import * as THREE from 'three';

const APPROACH = 2.7, WINGMAN_ARRIVAL = 2.8, HERO_SHOT = 2.5;
const forward = new THREE.Vector3(0, 0, -1);

/** A deterministic opening shot; time is advanced only while gameplay is unpaused. */
export function createLevelIntro({ level, startPosition, startQuaternion, sourcePosition }) {
  const end = startPosition.clone(), endRotation = startQuaternion.clone();
  const sourceDirection = sourcePosition.clone().sub(end);
  if (sourceDirection.lengthSq() < 1) sourceDirection.set(0, 0, -1000);
  const distance = Math.max(700, sourceDirection.length() * .72);
  const start = end.clone().addScaledVector(sourceDirection.normalize(), distance);
  const heading = end.clone().sub(start).normalize();
  const approachRotation = new THREE.Quaternion().setFromUnitVectors(forward, heading);
  const duration = APPROACH + (level === 2 ? WINGMAN_ARRIVAL : 0) + HERO_SHOT;

  function sample(time) {
    const t = THREE.MathUtils.clamp(time, 0, duration);
    const progress = THREE.MathUtils.smoothstep(t / APPROACH, 0, 1);
    const position = start.clone().lerp(end, progress);
    const quaternion = approachRotation.clone().slerp(endRotation, THREE.MathUtils.smoothstep(t / APPROACH, .65, 1));
    const heroBlend = THREE.MathUtils.smoothstep(t - APPROACH, 0, .6);
    const heroCamera = level === 2 ? new THREE.Vector3(45, 14, -38) : new THREE.Vector3(4, 7, -32);
    const cameraOffset = new THREE.Vector3(14, 13, -70).lerp(heroCamera, heroBlend);
    const lookOffset = new THREE.Vector3(0, 2, 0).lerp(new THREE.Vector3(level === 2 ? -12 : 0, 4, level === 2 ? -19 : 0), heroBlend);
    const cameraPosition = cameraOffset.applyQuaternion(quaternion).add(position);
    const lookTarget = lookOffset.applyQuaternion(quaternion).add(position);
    const phase = t >= duration ? 'complete' : t < APPROACH ? 'approach'
      : level === 2 && t < APPROACH + WINGMAN_ARRIVAL ? 'wingman' : 'formation';
    return { phase, position, quaternion, cameraPosition, lookTarget, showWingman: level === 2 && t >= APPROACH };
  }
  return { duration, sample };
}
