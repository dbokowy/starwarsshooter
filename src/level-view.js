/** Snap the camera and movement history to the player after a level teleport. */
export function resetFlightView(camera, player, smoothedLook, previousPosition, cameraOffset, lookOffset) {
  camera.position.copy(cameraOffset).applyQuaternion(player.quaternion).add(player.position);
  smoothedLook.copy(lookOffset).applyQuaternion(player.quaternion).add(player.position);
  previousPosition.copy(player.position);
  camera.up.set(0, 1, 0);
  camera.lookAt(smoothedLook);
  camera.updateMatrixWorld();
}

/** Place the level-two flight start one third of the way toward the backdrop. */
export function moveFlightTowardBackdrop(player, backdrop) {
  player.position.lerp(backdrop.position, 1 / 3);
}
