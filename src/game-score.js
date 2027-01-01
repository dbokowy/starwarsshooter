export function createRunStats() {
  let maps = new Set(), waves = 0, kills = 0, deaths = 0, shots = 0, hits = 0;
  return {
    reset() { maps = new Set(); waves = kills = deaths = shots = hits = 0; },
    mapCompleted(level) { if (level === 1 || level === 2) maps.add(level); },
    waveCompleted() { waves++; }, kill() { kills++; }, death() { deaths++; },
    shot(count = 1) { shots += Math.max(0, Math.floor(count)); }, hit() { hits = Math.min(shots, hits + 1); },
    result(victory) {
      const accuracy = shots ? Math.round(100 * hits / shots) : 0;
      const score = Math.max(0, maps.size * 5000 + waves * 250 + kills * 100 + accuracy * 10 - deaths * 500 + (victory ? 1000 : 0));
      return { maps: maps.size, waves, kills, deaths, shots, hits, accuracy, victory: !!victory, score };
    }
  };
}

export function rankEntries(entries, limit = 20) {
  if (!Array.isArray(entries)) return [];
  return entries.filter(e => e && typeof e.name === 'string' && e.name.trim() && Number.isFinite(e.score) && e.score >= 0)
    .map(e => ({ ...e, name:e.name.trim().slice(0, 30) })).sort((a,b) => b.score - a.score).slice(0, limit);
}
