// Keep saved settings in the familiar 0–100% range while reducing output gain.
export function applyAudioLevels(listener, music, settings) {
  listener.setMasterVolume(settings.sfxVolume * 0.5);
  music.volume = settings.musicVolume * 0.5;
  music.muted = settings.musicMuted;
}
