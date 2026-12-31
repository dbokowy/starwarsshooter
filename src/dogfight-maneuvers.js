import * as THREE from 'three';

const up = new THREE.Vector3(0, 1, 0), forward = new THREE.Vector3(), lateral = new THREE.Vector3();
const rollDuration = 10, rollPeriod = 24;
// Preserve the shape and reach of existing maneuvers while reducing only flight speed.
export const BACKGROUND_SPEED_MULTIPLIER = 1.5;
export const BACKGROUND_FLIGHT_SPEED_MULTIPLIER = BACKGROUND_SPEED_MULTIPLIER * .65;

// Spread rolls over time; the angular speed starts and ends at zero. Turning
// around the local forward axis keeps the model aligned with its flight path.
export function rollDuringFlight(fighter, time, delta, lane) {
  const phase = ((time + lane * 3.7) % rollPeriod + rollPeriod) % rollPeriod;
  if (phase >= rollDuration) return;
  const rate = (2 * Math.PI / rollDuration) * (1 - Math.cos(2 * Math.PI * phase / rollDuration));
  fighter.root.rotateZ((lane % 2 ? -1 : 1) * rate * delta);
}

// An offset around the moving opponent makes a pursuer weave and cross its
// wake instead of pointing continuously at its center.
export function dogfightIntercept(out, target, time, lane) {
  forward.copy(target.velocity).normalize();
  lateral.crossVectors(up, forward);
  if (lateral.lengthSq() < 1e-8) lateral.set(1, 0, 0);
  else lateral.normalize();
  const phase = time * .8 + lane * 2.1;
  out.copy(target.position).addScaledVector(target.velocity, .3);
  out.addScaledVector(lateral, 360 * Math.cos(phase));
  out.y += 230 * Math.sin(phase);
  return out;
}
