/** Return the next encounter, or null when the campaign is complete. */
export const FIRST_WAVE_DELAY_MS = 10000;
export const ALLY_REINFORCEMENT_LEAD_MS = 7000;

/** Count the current life as one of the three; repeated damage cannot spend it twice. */
export function createLives() {
  let remaining = 3, alive = true;
  return {
    get remaining() { return remaining; },
    lose() { if (!alive || remaining === 0) return false; alive = false; remaining -= 1; return true; },
    revive() { if (alive || remaining === 0) return false; alive = true; return true; },
    reset() { remaining = 3; alive = true; }
  };
}

/** Use the wave that has actually spawned, not the next scheduled wave. */
export function cruiserWaveUnlocked(level, activeWave) {
  return level === 1 && activeWave >= 4;
}

export function deathStarWaveUnlocked(level, activeWave) {
  return level === 2 && activeWave >= 3;
}

export function levelTwoImperialFireUnlocked(level, activeWave) {
  return level === 2 && activeWave >= 3;
}

/** A defeat retries its map; starting again after victory begins a new campaign. */
export function resultRetryLevel(level, isLoss) {
  return isLoss && level === 2 ? 2 : 1;
}

export function allyCountForEncounter(level, wave) {
  return level === 2 ? (wave >= 3 ? 2 : 1) : level === 1 && wave >= 4 ? 1 : 0;
}

export function reinforcementDelay(level, waveDelayMs, wave = 0) {
  return allyCountForEncounter(level, wave) ? Math.max(0, waveDelayMs - ALLY_REINFORCEMENT_LEAD_MS) : null;
}

export function presentationBlend(delta) {
  return Math.max(.12, 1 - Math.exp(-5 * Math.min(Math.max(delta, 0), .5)));
}

export function presentationTypes(level, types, seen) {
  return [...new Set(types.filter(type => !seen.has(type) && (level === 1 || (level === 2 && type === 'shuttle'))))];
}

const ENEMY_PRESENTATION_NAMES = Object.freeze({
  fighter: 'TIE Fighter',
  patrol: 'TIE/ln Fighter',
  interceptor: 'TIE Interceptor',
  'alpha-wing': 'TIE Advanced x1',
  shuttle: 'Prom klasy Lambda'
});

export function enemyPresentationName(type) {
  return Object.hasOwn(ENEMY_PRESENTATION_NAMES, type) ? ENEMY_PRESENTATION_NAMES[type] : '';
}

export function enemyPresentationCaption({ type, now, until, followingWave, playing, loading }) {
  return playing && !loading && !followingWave && now < until ? enemyPresentationName(type) : '';
}

const LEVEL_TWO_WAVES = [
  { fighters: 3, interceptors: 1, includeAlpha: false },
  { fighters: 3, interceptors: 2, includeAlpha: false },
  { fighters: 4, interceptors: 2, includeAlpha: false },
  { fighters: 4, interceptors: 3, includeAlpha: false },
  // The Advanced replaces one fighter in buildSpawnList: four patrols remain.
  { fighters: 5, interceptors: 3, includeAlpha: true },
  { fighters: 4, interceptors: 2, includeAlpha: false, includeShuttle: true }
];

export function levelTwoWave(wave) {
  const encounter = LEVEL_TWO_WAVES[wave - 1];
  return encounter ? { ...encounter } : null;
}

/** Composition of an exact wave selected by the debug panel. */
export function debugWave(level, wave) {
  if (!Number.isInteger(wave)) return null;
  if (level === 2) {
    const result = levelTwoWave(wave);
    return result ? { ...result, includeShuttle: !!result.includeShuttle } : null;
  }
  if (level !== 1) return null;
  // An Advanced replaces one fighter when the spawn list is constructed.
  const entries = [[1,0,false],[2,0,false],[3,0,false],[3,2,false],[3,3,false],[4,3,true]];
  const entry = entries[wave - 1];
  return entry ? { fighters: entry[0], interceptors: entry[1], includeAlpha: entry[2], includeShuttle: false } : null;
}

export function nextEncounter(level, wave, forcedWave = null) {
  if (forcedWave !== null) return { level, wave: forcedWave };
  if (level === 1 && wave >= 6) return { level: 2, wave: 1 };
  if (level === 2 && wave >= LEVEL_TWO_WAVES.length) return null;
  return { level, wave: wave + 1 };
}
