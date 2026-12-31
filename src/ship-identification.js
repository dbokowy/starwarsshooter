import * as THREE from 'three';

const colors = { ally: 0x49caff, enemy: 0xff5d5d, shield: 0xffc15c };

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
