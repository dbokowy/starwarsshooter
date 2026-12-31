// Reuse a single game sound and cancel pending playback when the panel closes.
export function createSfxPreview({ context, createAudio }) {
  let audio = null, pending = false, generation = 0;
  function setBuffer(buffer) {
    if (!buffer || audio) return;
    audio = createAudio();
    audio.setBuffer(buffer);
    audio.setVolume(.3);
  }
  async function play() {
    if (!audio || pending || audio.isPlaying) return false;
    pending = true;
    const request = generation;
    try {
      if (context.state !== 'running') await context.resume();
      if (request !== generation || context.state !== 'running') return false;
      audio.play();
      return true;
    } catch { return false; }
    finally { pending = false; }
  }
  function stop() {
    generation++;
    if (audio?.isPlaying) audio.stop();
  }
  return { setBuffer, play, stop };
}
