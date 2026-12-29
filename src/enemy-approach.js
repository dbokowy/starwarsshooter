import * as THREE from 'three';

// Level two approaches along player forward; level one keeps its original fallback.
export function getApproachOrigin(position, orientation, distance, approachFromFront = false) {
  const offset = new THREE.Vector3(0, 0, approachFromFront ? -distance : distance);
  if (approachFromFront) offset.applyQuaternion(orientation);
  return offset.add(position);
}
