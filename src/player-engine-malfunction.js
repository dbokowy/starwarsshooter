// One bounded, temporary failure at a time; the caller advances it only in flight.
export function createEngineMalfunction(engineCount, random = Math.random, frequencyMultiplier = 1) {
  const state = { engineIndex: -1, intensity: 0 };
  let tier = 0, wait = 0, elapsed = 0;
  // Scale the full start-to-start interval, keeping the .5 s active fault intact.
  const interval = severity => {
    const baseWait = severity === 2 ? 1 + random() * 1.5 : 3.25 + random() * 3.5;
    return Math.max(0, (baseWait + .5) / frequencyMultiplier - .5);
  };
  function reset() {
    tier = 0; wait = 0; elapsed = 0;
    state.engineIndex = -1; state.intensity = 0;
  }
  function update(delta, healthRatio) {
    const severity = healthRatio > 0 && healthRatio < .2 ? 2 : healthRatio > 0 && healthRatio < .4 ? 1 : 0;
    if (!severity || !engineCount) { reset(); return state; }
    if (tier !== severity) {
      const next = interval(severity);
      wait = tier && severity > tier ? Math.min(wait, next) : next;
      tier = severity;
    }
    const dt = Math.max(0, delta);
    if (state.engineIndex < 0) {
      wait -= dt;
      if (wait > 0) return state;
      state.engineIndex = Math.min(engineCount - 1, Math.floor(random() * engineCount));
      elapsed = 0;
    }
    elapsed += dt;
    if (elapsed >= .5) {
      state.engineIndex = -1; state.intensity = 0; elapsed = 0; wait = interval(tier);
    } else {
      state.intensity = Math.min(1, elapsed / .07, (.5 - elapsed) / .1);
    }
    return state;
  }
  return { state, update, reset };
}
