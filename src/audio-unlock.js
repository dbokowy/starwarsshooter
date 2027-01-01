// Browsers can create the Web Audio context suspended before the first gesture.
// Keep retries available if the browser later interrupts the context.
export function createAudioUnlock(context) {
  let pending = null;
  return function unlockAudio() {
    if (context.state === 'running') return Promise.resolve(true);
    if (pending) return pending;
    try {
      pending = Promise.resolve(context.resume())
        .then(() => context.state === 'running', () => false)
        .finally(() => { pending = null; });
      return pending;
    } catch {
      return Promise.resolve(false);
    }
  };
}
