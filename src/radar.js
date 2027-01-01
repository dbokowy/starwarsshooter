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
  const pools = { ally: [], enemy: [] };
  const forward = new THREE.Vector3(0, 0, -1), lastHeading = { x: 0, z: -1 };
  const radius = 65;
  let range = 600;
  let lastUpdate = -Infinity;

  function renderContacts(type, roots, origin) {
    const pool = pools[type];
    let used = 0;
    for (const root of roots) {
      const point = projectRadarContact(origin, lastHeading, root.position, range);
      if (!point) continue;
      let marker = pool[used];
      if (!marker) {
        marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        marker.setAttribute('class', `radar-contact radar-contact-${type}`);
        marker.setAttribute('r', type === 'ally' ? '3.2' : '2.7');
        group.appendChild(marker);
        pool.push(marker);
      }
      marker.setAttribute('cx', (80 + point.x * radius).toFixed(1));
      marker.setAttribute('cy', (80 + point.y * radius).toFixed(1));
      marker.classList.toggle('radar-contact-edge', point.edge);
      marker.style.display = '';
      used++;
    }
    for (let i = used; i < pool.length; i++) pool[i].style.display = 'none';
  }

  return {
    update({ visible, player, allies, enemies, now }) {
      if (!element || !group) return;
      element.hidden = !visible;
      if (!visible) { lastUpdate = -Infinity; return; }
      if (now - lastUpdate < 50) return;
      const target = radarTargetRange(player.position, [...allies, ...enemies]);
      range = Number.isFinite(lastUpdate) ? smoothRadarRange(range, target, (now - lastUpdate) / 1000) : target;
      lastUpdate = now;
      forward.set(0, 0, -1).applyQuaternion(player.quaternion);
      if (Math.hypot(forward.x, forward.z) > 1e-6) { lastHeading.x = forward.x; lastHeading.z = forward.z; }
      renderContacts('enemy', enemies, player.position);
      renderContacts('ally', allies, player.position);
    }
  };
}
