/** One looping media element shares volume and mute state across both maps. */
export function createLevelMusic({ audio, urls, onPlaying = () => {}, onError = () => {} }) {
  let level = 1, started = false, interacted = false;
  audio.loop = true;
  audio.preload = 'auto';
  audio.playsInline = true;
  function play(hasInteracted = false) {
    interacted ||= hasInteracted;
    if (!started || !interacted || audio.muted) return;
    const request = audio.play();
    if (request && typeof request.then === 'function') {
      request.then(onPlaying).catch(error => { if (error?.name !== 'AbortError') onError(error); });
    }
  }
  function load() {
    audio.src = urls[level];
    audio.load();
    play();
  }
  return {
    start() { if (started) return; started = true; load(); },
    play,
    setLevel(nextLevel) {
      const next = Object.hasOwn(urls, nextLevel) ? nextLevel : 1;
      if (next === level) return;
      level = next;
      if (started) { audio.pause(); load(); }
    }
  };
}
