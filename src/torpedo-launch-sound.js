// Two reusable voices allow the two torpedoes to launch in quick succession.
export function createTorpedoLaunchSound(createAudio, canPlay = () => true) {
  const voices = [];
  function setBuffer(buffer) {
    if (!buffer || voices.length) return;
    for (let i = 0; i < 2; i++) {
      const audio = createAudio();
      audio.setBuffer(buffer); audio.setLoop(false); audio.setVolume(.65);
      voices.push(audio);
    }
  }
  function play() {
    if (!canPlay()) return false;
    const voice = voices.find(audio => !audio.isPlaying);
    if (!voice) return false;
    try { voice.play(); return true; } catch { return false; }
  }
  return { setBuffer, play };
}
