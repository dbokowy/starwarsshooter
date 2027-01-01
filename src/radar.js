import * as THREE from 'three';

// Normalized coordinates, with the player's heading at the top of the display.
export function projectRadarContact(origin, forward, target, range) {
  const headingLength = Math.hypot(forward.x, forward.z);
  if (![origin.x, origin.z, target.x, target.z, headingLength, range].every(Number.isFinite) || headingLength < 1e-6 || range <= 0) return null;
  const fx = forward.x / headingLength, fz = forward.z / headingLength;
  const dx = target.x - origin.x, dz = target.z - origin.z;
  let x = (dx * -fz + dz * fx) / range;
  let y = -(dx * fx + dz * fz) / range;
  const distance = Math.hypot(x, y), edge = distance > 1;
  if (edge) { x /= distance; y /= distance; }
  return { x: x || 0, y: y || 0, edge };
}

// The inner disc shares the combat scale; the outer band compresses longer distances.
export function projectRadarLandmark(origin, forward, target, range) {
  const point = projectRadarContact(origin, forward, target, range);
  if (!point) return null;
  if (!point.edge) return { x: point.x * 49 / 65, y: point.y * 49 / 65 };
  const distance = Math.hypot(target.x - origin.x, target.z - origin.z);
  const fraction = Math.min(1, Math.log(distance / range) / Math.log(50000 / range));
  const scale = (49 + 16 * fraction) / 65;
  return { x: point.x * scale, y: point.y * scale };
}

// Prefer the main group over an isolated contact arriving from the far side of the map.
export function radarTargetRange(origin, roots) {
  const distances = roots.map(root => Math.hypot(root.position.x - origin.x, root.position.z - origin.z))
    .filter(Number.isFinite).sort((a, b) => a - b);
  if (!distances.length) return 600;
  const typicalFarthest = distances[Math.floor((distances.length - 1) * .75)];
  return Math.max(300, Math.min(2500, typicalFarthest * 1.2));
}

export function smoothRadarRange(current, target, delta) {
  const seconds = target > current ? .6 : 1.2;
  return current + (target - current) * (1 - Math.exp(-Math.max(0, delta) / seconds));
}

export function createRadar(element) {
  const group = element?.querySelector('[data-radar-contacts]');
  const pools = { ally: [], enemy: [], imperial: [], rebel: [], station: [], wreck: [], planet: [] };
  const forward = new THREE.Vector3(0, 0, -1), lastHeading = { x: 0, z: -1 };
  const radius = 65;
  let range = 600;
  let lastUpdate = -Infinity;

  function renderContacts(type, roots, origin, landmark = false) {
    const pool = pools[type];
    let used = 0;
    for (const root of roots) {
      const point = landmark ? projectRadarLandmark(origin, lastHeading, root.position, range)
        : projectRadarContact(origin, lastHeading, root.position, range);
      if (!point) continue;
      let marker = pool[used];
      if (!marker) {
        marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        marker.setAttribute('class', `radar-contact radar-contact-${type}`);
        marker.setAttribute('r', type === 'station' || type === 'planet' ? '5' : landmark ? '3.8' : type === 'ally' ? '3.2' : '2.7');
        group.appendChild(marker);
        pool.push(marker);
      }
      const markerRadius = landmark ? radius : 49;
      marker.setAttribute('cx', (80 + point.x * markerRadius).toFixed(1));
      marker.setAttribute('cy', (80 + point.y * markerRadius).toFixed(1));
      marker.classList.toggle('radar-contact-edge', !!point.edge);
      marker.style.display = '';
      used++;
    }
    for (let i = used; i < pool.length; i++) pool[i].style.display = 'none';
  }

  return {
    update({ visible, player, allies, enemies, landmarks = [], now }) {
      if (!element || !group) return;
      element.hidden = !visible;
      if (!visible) { lastUpdate = -Infinity; return; }
      if (now - lastUpdate < 50) return;
      const target = radarTargetRange(player.position, [...allies, ...enemies]);
      range = Number.isFinite(lastUpdate) ? smoothRadarRange(range, target, (now - lastUpdate) / 1000) : target;
      lastUpdate = now;
      forward.set(0, 0, -1).applyQuaternion(player.quaternion);
      if (Math.hypot(forward.x, forward.z) > 1e-6) { lastHeading.x = forward.x; lastHeading.z = forward.z; }
      for (const type of ['station', 'planet', 'wreck', 'imperial', 'rebel']) {
        renderContacts(type, landmarks.filter(item => item.type === type), player.position, true);
      }
      renderContacts('enemy', enemies, player.position);
      renderContacts('ally', allies, player.position);
    }
  };
}
