import * as THREE from 'three';

const ring = new THREE.RingGeometry(.955, 1, 64);
const colors = { ally: 0x49caff, enemy: 0xff5d5d, shield: 0xffc15c };
const materials = Object.fromEntries(['ally', 'enemy'].map(faction => [faction,
  new THREE.MeshBasicMaterial({ color: colors[faction], transparent: true, opacity: .9, depthTest: true,
    depthWrite: false, side: THREE.FrontSide, toneMapped: false, fog: false })]));
const worldPosition = new THREE.Vector3(), cameraPosition = new THREE.Vector3();
const worldRotation = new THREE.Quaternion(), cameraRotation = new THREE.Quaternion();

/** A shared, camera-facing outline for combatants only. */
export function createFactionOutline(faction, radius) {
  const marker = new THREE.Mesh(ring, materials[faction]);
  marker.name = `${faction}-faction-outline`;
  marker.userData.baseRadius = radius;
  marker.visible = false; marker.renderOrder = 8;
  return marker;
}

export function updateFactionOutline(marker, root, camera) {
  root.getWorldPosition(worldPosition); root.getWorldQuaternion(worldRotation);
  camera.getWorldPosition(cameraPosition); camera.getWorldQuaternion(cameraRotation);
  marker.quaternion.copy(worldRotation.invert()).multiply(cameraRotation);
  const radius = Math.max(marker.userData.baseRadius, Math.min(140, worldPosition.distanceTo(cameraPosition) * .023));
  marker.scale.set(radius, radius, 1);
}

const glyphs = {
  K: [-.4,-.4, -.4,.4, -.4,0, .35,.4, -.4,0, .35,-.4],
  T: [-.4,.4, .4,.4, 0,.4, 0,-.4],
  W: [-.45,.4, -.25,-.4, -.25,-.4, 0,.05, 0,.05, .25,-.4, .25,-.4, .45,.4]
};
const marks = Object.fromEntries(Object.entries(glyphs).map(([name, coords]) => {
  const positions = [];
  for (let i=0; i<coords.length; i+=2) positions.push(coords[i], coords[i+1], 0);
  return [name, new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))];
}));
const markMaterials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name,
  new THREE.LineBasicMaterial({ color, transparent: true, opacity: .95, depthWrite: false, fog: false, toneMapped: false })]));

export function createStatusMark(letter, faction) {
  const mark = new THREE.LineSegments(marks[letter], markMaterials[faction]);
  mark.name = `status-mark-${letter}`;
  return mark;
}
