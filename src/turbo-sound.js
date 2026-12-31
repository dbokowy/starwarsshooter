// Keep one sound instance per player and preserve its position across pauses.
export function createTurboSound(createAudio) {
  let audio = null, active = false, paused = false, started = false, interrupted = false;

  function startIfReady() {
    if (!audio || !active || paused || started) return;
    audio.play();
    started = true;
  }
  function setBuffer(buffer) {
    if (audio || !buffer) return;
    audio = createAudio();
    audio.setBuffer(buffer);
    audio.setLoop(false);
    audio.setVolume(.7);
    startIfReady();
  }
  function setActive(value) {
    const next = !!value;
    if (active === next) return;
    active = next;
    if (active) { started = false; startIfReady(); return; }
    if (audio && started) {
      try { audio.stop(); } catch { /* the source may have already ended */ }
    }
    started = false; interrupted = false;
  }
  function setPaused(value) {
    const next = !!value;
    if (paused === next) return;
    paused = next;
    if (!audio || !active) return;
    if (paused) {
      interrupted = audio.isPlaying;
      if (interrupted) audio.pause();
    } else if (interrupted) {
      interrupted = false;
      audio.play();
    } else startIfReady();
  }
  return { setBuffer, setActive, setPaused };
}
