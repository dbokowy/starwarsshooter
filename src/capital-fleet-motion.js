import * as THREE from 'three';

// A fixed share of maximum normal cruise, independent of the player's throttle.
export function capitalFleetSpeed(maxCruiseSpeed) {
  return (Number.isFinite(maxCruiseSpeed) ? Math.max(0, maxCruiseSpeed) : 0) * .16;
}

// Capital ships hold a course rather than tracing small full circles. Their
// heading changes continuously and is bounded, so a massive hull never rolls.
export function createCapitalFleetMotion(layout, speed) {
  const states = new Map(), deltaRotation = new THREE.Quaternion(), yawRotation = new THREE.Quaternion(), pitchRotation = new THREE.Quaternion();
  const worldUp = new THREE.Vector3(0, 1, 0), pitchAxis = new THREE.Vector3(), separation = new THREE.Vector3(), relative = new THREE.Vector3(), closest = new THREE.Vector3();
  const maxYaw = THREE.MathUtils.degToRad(2), maxPitch = THREE.MathUtils.degToRad(2.5), maxAvoidYaw = THREE.MathUtils.degToRad(8);
  const targetSpeed = () => { const value = typeof speed === 'function' ? speed() : speed; return Number.isFinite(value) ? Math.max(0, value) : 0; };
  function prepare(state) {
    const yaw = maxYaw * Math.sin(state.time * .012) + state.avoidYaw;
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
    const state = { position, quaternion, initialPosition: position.clone(), initialQuaternion: quaternion.clone(), forward: initialForward, right, delta: new THREE.Quaternion(), heading: initialForward.clone(), size: anchor.size, currentSpeed: targetSpeed(), time: 0, avoidYaw: 0, onUpdate };
    states.set(id, state); prepare(state); apply(state, 0);
  }
  function update(delta) {
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), .1);
    if (!dt) return;
    const nominalSpeed = targetSpeed();
    // Predict closest approach and turn gently to starboard. Opposing ships
    // turn to their respective right, keeping speed and avoiding a head-on path.
    for (const state of states.values()) {
      let avoid = false;
      for (const other of states.values()) {
        if (other === state) continue;
        separation.copy(other.position).sub(state.position);
        relative.copy(other.heading).sub(state.heading).multiplyScalar(nominalSpeed);
        const relativeSpeedSquared = relative.lengthSq();
        if (relativeSpeedSquared < 1e-8) continue;
        const timeToClosest = -separation.dot(relative) / relativeSpeedSquared;
        if (timeToClosest <= 0 || timeToClosest > 240) continue;
        closest.copy(separation).addScaledVector(relative, timeToClosest);
        if (closest.length() < (state.size + other.size) * .55 + 400) { avoid = true; break; }
      }
      const target = avoid ? maxAvoidYaw : 0, maxChange = .008 * dt;
      state.avoidYaw += THREE.MathUtils.clamp(target - state.avoidYaw, -maxChange, maxChange);
      state.time += dt; state.currentSpeed = nominalSpeed;
    }
    for (const state of states.values()) prepare(state);
    for (const state of states.values()) apply(state, dt);
  }
  function reset() { for (const state of states.values()) { state.time = 0; state.avoidYaw = 0; state.currentSpeed = targetSpeed(); state.position.copy(state.initialPosition); prepare(state); apply(state, 0); } }
  return { register, update, reset };
}
