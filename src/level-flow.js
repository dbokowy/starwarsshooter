/** Return the next encounter, or null when the campaign is complete. */
const LEVEL_TWO_WAVES = [
  { fighters: 3, interceptors: 1, includeAlpha: false },
  { fighters: 3, interceptors: 2, includeAlpha: false },
  { fighters: 5, interceptors: 3, includeAlpha: false },
  { fighters: 4, interceptors: 3, includeAlpha: true }
];

export function levelTwoWave(wave) {
  const encounter = LEVEL_TWO_WAVES[wave - 1];
  return encounter ? { ...encounter } : null;
}

export function nextEncounter(level, wave, forcedWave = null) {
  if (forcedWave !== null) return { level, wave: forcedWave };
  if (level === 1 && wave >= 6) return { level: 2, wave: 1 };
  if (level === 2 && wave >= LEVEL_TWO_WAVES.length) return null;
  return { level, wave: wave + 1 };
}
