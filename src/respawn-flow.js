export const RESPAWN_DELAY_MS = 2000;
export const RESPAWN_WAVE_DELAY_MS = 5000;

// Both phases use the game's pausable scheduler. Cancelling also invalidates
// an in-flight asynchronous respawn so it cannot enqueue an old wave later.
export function scheduleWaveRetry({ scheduler, isValid, onRespawn, onWave, onError }) {
  let timer = null, cancelled = false;
  const valid = () => !cancelled && isValid();
  timer = scheduler.set(async () => {
    timer = null;
    if (!valid()) return;
    try {
      const ready = await onRespawn();
      if (ready === false || !valid()) return;
      timer = scheduler.set(() => {
        timer = null;
        if (valid()) Promise.resolve().then(onWave).catch(error => { if (valid()) onError(error); });
      }, RESPAWN_WAVE_DELAY_MS);
    } catch (error) { if (valid()) onError(error); }
  }, RESPAWN_DELAY_MS);
  return { cancel() { cancelled = true; if (timer !== null) scheduler.clear(timer); timer = null; } };
}
