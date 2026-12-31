import * as THREE from 'three';

// Match the centre of the four parallel shots, 180 units past their spawn point.
export function createCrosshairProjector(muzzleAverage) {
  const point = new THREE.Vector3();
  const forward = new THREE.Vector3();
  return (player, camera) => {
    forward.set(0, 0, -1).applyQuaternion(player.quaternion);
    point.copy(muzzleAverage).applyQuaternion(player.quaternion).add(player.position);
    point.addScaledVector(forward, 181);
    // lookAt and camera motion occur before rendering updates the camera matrices.
    camera.updateWorldMatrix(true, false);
    return point.project(camera);
  };
}
