// Improve distant depth precision without clipping the chase view.
export const FLIGHT_CAMERA_NEAR = 3;

/** Widen the vertical view on portrait touch screens without changing desktop framing. */
export function mobileFlightFov(baseFov, aspect, isMobile) {
  if (!isMobile || !Number.isFinite(aspect) || aspect >= 1) return baseFov;
  const radians = baseFov * Math.PI / 360;
  return Math.min(110, 360 / Math.PI * Math.atan(Math.tan(radians) / Math.max(.6, aspect)));
}

/** Snap the camera and movement history to the player after a level teleport. */
export function resetFlightView(camera, player, smoothedLook, previousPosition, cameraOffset, lookOffset) {
  camera.position.copy(cameraOffset).applyQuaternion(player.quaternion).add(player.position);
  smoothedLook.copy(lookOffset).applyQuaternion(player.quaternion).add(player.position);
  previousPosition.copy(player.position);
  camera.up.set(0, 1, 0);
  camera.lookAt(smoothedLook);
  camera.updateMatrixWorld();
}

/** Restore the reference approach: the station to starboard and the wreck ahead. */
export function moveFlightTowardBackdrop(player, backdrop, referencePosition = backdrop.position) {
  player.position.copy(referencePosition).add({ x: 696, y: 1083, z: 10450 });
  player.rotation.set(0, .463, 0);
}

/** Carry the chase rig with the ship so frame-time variation cannot change its distance. */
export function carryFlightCamera(cameraPosition, look, position, previousPosition) {
  const dx = position.x - previousPosition.x, dy = position.y - previousPosition.y, dz = position.z - previousPosition.z;
  cameraPosition.x += dx; cameraPosition.y += dy; cameraPosition.z += dz;
  look.x += dx; look.y += dy; look.z += dz;
}

/** Preserve the existing 60 fps response while making damping time based. */
export function flightCameraBlend(at60fps, delta) {
  return 1 - Math.pow(1 - at60fps, Math.max(0, delta) * 60);
}
