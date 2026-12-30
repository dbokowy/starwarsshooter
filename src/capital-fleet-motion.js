import * as THREE from 'three';

// Measure against the player's maximum cruise speed, excluding overboost.
export function capitalFleetSpeed(baseSpeed, boostMultiplier) {
  return baseSpeed * boostMultiplier * .125 * .7;
}

// Capital ships hold a course rather than tracing small full circles. Their
// heading changes continuously and is bounded, so a massive hull never rolls.
export function createCapitalFleetMotion(layout, speed) {
  const states = new Map(), deltaRotation = new THREE.Quaternion(), yawRotation = new THREE.Quaternion(), pitchRotation = new THREE.Quaternion();
  const worldUp = new THREE.Vector3(0, 1, 0), pitchAxis = new THREE.Vector3(), separation = new THREE.Vector3(), relative = new THREE.Vector3();
  const maxYaw = THREE.MathUtils.degToRad(2), maxPitch = THREE.MathUtils.degToRad(2.5);
  function prepare(state) {
    const yaw = maxYaw * Math.sin(state.time * .012);
    const pitch = maxPitch * Math.sin(state.time * .009);
    // Construct yaw about world-up, then pitch about the yawed lateral axis.
    // Rebuild from the initial pose every frame: no accumulated bow-axis roll.
    yawRotation.setFromAxisAngle(worldUp, yaw);
    pitchAxis.copy(state.right).applyQuaternion(yawRotation).normalize();
    pitchRotation.setFromAxisAngle(pitchAxis, -pitch);
    state.delta.copy(pitchRotation).multiply(yawRotation).normalize();
    state.heading.copy(state.forward).applyQuaternion(state.delta).normalize();
  }
  function apply(state, delta) {
    if (delta) state.position.addScaledVector(state.heading, state.currentSpeed * delta);
    deltaRotation.copy(state.delta);
    state.quaternion.copy(state.initialQuaternion).premultiply(deltaRotation).normalize();
    state.onUpdate();
  }
  function register({ id, position, quaternion, forward, onUpdate }) {
    if (states.has(id)) return;
    const anchor = layout.find(item => item.id === id);
    if (!anchor) throw new Error(`Unknown capital ship: ${id}`);
    const initialForward = forward.clone().setY(0).normalize();
    if (initialForward.lengthSq() < 1e-8) throw new Error(`Invalid ship heading: ${id}`);
    const right = new THREE.Vector3(initialForward.z, 0, -initialForward.x);
    const state = { position, quaternion, initialPosition: position.clone(), initialQuaternion: quaternion.clone(), forward: initialForward, right, delta: new THREE.Quaternion(), heading: initialForward.clone(), size: anchor.size, currentSpeed: speed, time: 0, onUpdate };
    states.set(id, state); prepare(state); apply(state, 0);
  }
  function update(delta) {
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), .1);
    if (!dt) return;
    for (const state of states.values()) { state.time += dt; prepare(state); }
    for (const state of states.values()) {
      let factor = 1;
      for (const other of states.values()) {
        if (other === state) continue;
        separation.copy(other.position).sub(state.position);
        const distance = separation.length(); if (distance < .001) continue;
        relative.copy(other.heading).multiplyScalar(other.currentSpeed).addScaledVector(state.heading, -state.currentSpeed);
        const closing = -separation.dot(relative) / distance;
        if (closing <= 0) continue;
        const clearance = distance - (state.size + other.size) * .55;
        factor = Math.min(factor, THREE.MathUtils.clamp((clearance - 80) / (closing * 12 + 80), 0, 1));
      }
      const desired = speed * factor, maxChange = speed * dt / 10;
      state.currentSpeed += THREE.MathUtils.clamp(desired - state.currentSpeed, -maxChange, maxChange);
    }
    for (const state of states.values()) apply(state, dt);
  }
  function reset() { for (const state of states.values()) { state.time = 0; state.currentSpeed = speed; state.position.copy(state.initialPosition); prepare(state); apply(state, 0); } }
  return { register, update, reset };
}
