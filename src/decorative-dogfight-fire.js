import * as THREE from 'three';

// Reuse existing visual bolts. Each flight remembers its target until it ends;
// only occasional completed flights can destroy another decorative fighter.
export function createDecorativeDogfightFire({ shots, period, duration, stagger, cooldown = 9, canHit = () => true, onHit }) {
  const states = shots.map(() => ({ cycle: null, active: false, finishing: false, target: null, sourceSide: '', start: new THREE.Vector3(), end: new THREE.Vector3(), direction: new THREE.Vector3(), started: 0 }));
  const forward = new THREE.Vector3();
  const nextHit = { rebel: 0, empire: 0 };
  function reset() {
    nextHit.rebel = 0; nextHit.empire = 0;
    states.forEach((state, index) => { state.cycle = null; state.active = false; state.finishing = false; state.target = null; shots[index].visible = false; });
  }
  function step(index, time, source, target, enabled) {
    const shot = shots[index], state = states[index], elapsed = time + index * stagger;
    const cycle = Math.floor(elapsed / period), phase = ((elapsed % period) + period) % period;
    if (state.active && state.finishing) {
      const victim = state.target;
      if (enabled && victim?.alive && canHit(victim) && victim.position.distanceToSquared(state.end) < 120 ** 2 && time >= nextHit[victim.side]) {
        nextHit[victim.side] = time + cooldown;
        onHit(victim, time);
      }
      state.active = false; state.finishing = false;
    }
    if (state.active && time - state.started >= duration) {
      if (state.target?.alive) {
        state.finishing = true; shot.visible = true; shot.target = state.target; shot.sourceSide = state.sourceSide; shot.origin = state.start; shot.direction = state.direction;
        shot.position.copy(state.end);
        return true;
      }
      state.active = false;
    }
    if (!state.active && state.cycle !== cycle && phase < duration && source?.alive && target?.alive && source.side !== target.side) {
      state.start.copy(source.position); state.end.copy(target.position);
      if (target.velocity) state.end.addScaledVector(target.velocity, duration);
      state.direction.subVectors(state.end, state.start).normalize();
      if (source.velocity?.lengthSq() > 1e-8) {
        forward.copy(source.velocity).normalize();
        if (forward.dot(state.direction) < .9) { shot.visible = false; return false; }
      }
      state.cycle = cycle; state.started = time; state.active = true; state.target = target; state.sourceSide = source.side;
    }
    shot.visible = !!(state.active && state.target?.alive);
    if (!shot.visible) return false;
    shot.target = state.target; shot.sourceSide = state.sourceSide; shot.origin = state.start; shot.direction = state.direction;
    shot.position.copy(state.start).lerp(state.end, Math.min(1, (time - state.started) / duration));
    return true;
  }
  reset(); return { step, reset };
}

// Reinforcements enter from outside the current view instead of appearing in it.
export function replacementPosition(out, player, camera, lane) {
  const side = lane % 2 ? 1 : -1;
  if (!camera) return out.copy(player.position).add(new THREE.Vector3(side * 1600, 100 - lane * 40, -1100));
  camera.updateMatrixWorld();
  const depth = 1500, halfWidth = Math.tan(THREE.MathUtils.degToRad((camera.fov ?? 70) / 2)) * (camera.aspect ?? 1.77) * depth;
  const offset = new THREE.Vector3(side * (halfWidth + 350), 70 - lane * 35, -depth);
  camera.getWorldPosition(out);
  return out.add(offset.applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion())));
}
