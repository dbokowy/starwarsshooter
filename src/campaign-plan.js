const FIRST = [[1,0,0,0],[2,0,0,0],[3,0,0,0],[3,2,0,0],[3,3,0,0],[3,3,1,0]];
const SECOND = [[3,1,0,0],[3,2,0,0],[4,2,0,0],[4,3,0,0],[4,3,1,0],[4,2,2,1]];

export function defaultCampaign() {
  return { version: 1, maps: [FIRST, SECOND].map((entries, index) => ({
    id: index + 1, name: index ? 'Gwiazda Śmierci' : 'Pole asteroid',
    waves: entries.map(([fighters, interceptors, advanced, shuttles], wave) => ({
      fighters, interceptors, advanced, shuttles, wingmen: index ? (wave >= 2 ? 2 : 1) : (wave >= 3 ? 1 : 0),
      barrage: index ? wave >= 2 : wave >= 3, capitalDefense: index ? wave >= 2 : false,
      pickups: index ? true : wave >= 2, torpedoes: !!index, enemyFire: true, heal: true, delaySeconds: 10
    }))
  })) };
}

export function validateCampaign(plan) {
  if (!plan || plan.version !== 1 || !Array.isArray(plan.maps) || plan.maps.length !== 2) return { ok:false, error:'Konfiguracja musi zawierać obie mapy w wersji 1.' };
  for (const [i, map] of plan.maps.entries()) {
    if (!map || map.id !== i + 1 || typeof map.name !== 'string' || !map.name.trim() || map.name.length > 60 || !Array.isArray(map.waves) || map.waves.length < 1 || map.waves.length > 12)
      return { ok:false, error:`Mapa ${i+1}: wymagana nazwa i od 1 do 12 fal.` };
    for (const [j, wave] of map.waves.entries()) {
      if (!wave || !['fighters','interceptors','advanced','shuttles'].every(k => Number.isInteger(wave[k]) && wave[k] >= 0 && wave[k] <= 9) ||
          ['fighters','interceptors','advanced','shuttles'].reduce((sum,k) => sum + wave[k], 0) < 1 ||
          ['fighters','interceptors','advanced','shuttles'].reduce((sum,k) => sum + wave[k], 0) > 9 ||
          !Number.isInteger(wave.wingmen) || wave.wingmen < 0 || wave.wingmen > 2 ||
          !Number.isInteger(wave.delaySeconds) || wave.delaySeconds < 3 || wave.delaySeconds > 60 ||
          !['barrage','capitalDefense','pickups','torpedoes','enemyFire','heal'].every(k => typeof wave[k] === 'boolean'))
        return { ok:false, error:`Mapa ${i+1}, fala ${j+1}: sprawdź liczby, opcje i limit 9 wrogów.` };
    }
  }
  return { ok:true };
}

export function plannedWave(plan, level, wave) { return plan?.maps?.[level - 1]?.waves?.[wave - 1] ?? null; }
export function encounterTypes(wave, level) {
  return [ ...Array(wave.shuttles).fill('shuttle'), ...Array(wave.advanced).fill('alpha-wing'),
    ...Array(wave.fighters).fill(level === 2 ? 'patrol' : 'fighter'), ...Array(wave.interceptors).fill('interceptor') ];
}
export function nextPlannedEncounter(plan, level, wave) {
  if (wave < plan.maps[level - 1].waves.length) return {level, wave:wave+1};
  return level === 1 ? {level:2, wave:1} : null;
}
