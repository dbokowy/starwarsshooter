export const BINDING_LABELS = {
  pitchUp: 'Dziób w górę', pitchDown: 'Dziób w dół', yawLeft: 'Skręt w lewo', yawRight: 'Skręt w prawo',
  strafeLeft: 'Przesunięcie w lewo', strafeRight: 'Przesunięcie w prawo', up: 'Lot w górę', down: 'Lot w dół',
  boost: 'Przyspieszenie / boost', turbo: 'Turbo (ładunek)', torpedo: 'Torpeda protonowa', rollLeft: 'Beczka w lewo', rollRight: 'Beczka w prawo', shoot: 'Strzał z klawiatury'
};
export const DEFAULT_BINDINGS = {
  pitchUp:['KeyW','ArrowUp'], pitchDown:['KeyS','ArrowDown'], yawLeft:['KeyA','ArrowLeft'], yawRight:['KeyD','ArrowRight'],
  strafeLeft:['KeyZ'], strafeRight:['KeyC'], up:['KeyR'], down:['ControlLeft'], boost:['ShiftLeft','ShiftRight'],
  rollLeft:['KeyQ'], rollRight:['KeyE'], shoot:[], turbo:['KeyF'], torpedo:['Space']
};
const storageKey='starwarsshooter.settings.v1';
const reserved = new Set(['Escape','KeyT','KeyK','Tab','F11']);
const validCode = code => typeof code==='string' && /^(Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right)|Space|ShiftLeft|ShiftRight|ControlLeft|ControlRight|AltLeft|AltRight|Numpad[0-9])$/.test(code) && !reserved.has(code);
const clamp = (value, fallback, min, max) => typeof value==='number' && Number.isFinite(value) ? Math.min(max,Math.max(min,value)) : fallback;
export function normalizeSettings(input={}) {
  if (!input || typeof input!=='object') input={};
  const bindings=Object.fromEntries(Object.entries(DEFAULT_BINDINGS).map(([k,v])=>[k,[...v]]));
  if (input.bindings && typeof input.bindings==='object') {
    const claimed=new Set();
    for (const action of Object.keys(bindings)) {
      const value=input.bindings[action];
      if (Array.isArray(value) && value.length<=2 && value.every(validCode)) bindings[action]=[...new Set(value)];
    }
    const has = action => Object.hasOwn(input.bindings, action);
    const claimedBy = (code, excluded) => Object.entries(bindings).some(([action, codes]) => !excluded.includes(action) && codes.includes(code));
    const legacy = input.bindingsVersion !== 2;
    // Older settings used R for turbo before torpedoes were introduced.
    const oldTurbo = legacy && !has('torpedo') && bindings.turbo.length === 1 && bindings.turbo[0] === 'KeyR';
    if (oldTurbo) bindings.turbo = ['KeyF'];
    if ((!has('turbo') || oldTurbo) && claimedBy('KeyF', ['turbo'])) bindings.turbo = [];
    // Swap only the old defaults. Keep explicitly customised bindings intact.
    const oldTorpedo = legacy && (!has('torpedo') || (bindings.torpedo.length === 1 && bindings.torpedo[0] === 'KeyR'));
    if (oldTorpedo) {
      if (!claimedBy('Space', ['up', 'torpedo'])) {
        if (bindings.up.includes('Space')) {
          bindings.up = bindings.up.filter(code => code !== 'Space');
          if (!bindings.up.length && !claimedBy('KeyR', ['up', 'torpedo'])) bindings.up = ['KeyR'];
        }
        bindings.torpedo = ['Space'];
      } else if (!has('torpedo')) {
        bindings.torpedo = claimedBy('KeyR', ['torpedo']) ? [] : ['KeyR'];
      }
    }
    // A user-assigned key takes precedence over a newly introduced default.
    if (!has('up') && claimedBy('KeyR', ['up'])) bindings.up = [];
    if (!has('torpedo') && claimedBy('Space', ['torpedo']) && bindings.torpedo.includes('Space')) bindings.torpedo = [];
    // Invalid or conflicting persisted input must not make controls unusable.
    for (const action of Object.keys(bindings)) {
      if (bindings[action].some(code=>claimed.has(code))) return normalizeSettings({...input, bindings:null});
      bindings[action].forEach(code=>claimed.add(code));
    }
  }
  return {musicVolume:clamp(input.musicVolume,.7,0,1),sfxVolume:clamp(input.sfxVolume,1,0,1),
    brightness:clamp(input.brightness,1,.5,1.5),lighting:clamp(input.lighting,1,.4,1.6),
    difficulty:['easy','normal','hard'].includes(input.difficulty)?input.difficulty:'normal',graphicsQuality:['high','medium','low'].includes(input.graphicsQuality)?input.graphicsQuality:'high',musicMuted:input.musicMuted===true,radarVisible:input.radarVisible!==false,bindingsVersion:2,bindings};
}
export function assignKey(settings, action, code) {
  if (!(action in DEFAULT_BINDINGS) || !validCode(code)) return {ok:false,reason:'Ten klawisz jest zarezerwowany lub nieobsługiwany.'};
  const other=Object.entries(settings.bindings).find(([name,codes])=>name!==action && codes.includes(code));
  if (other) return {ok:false,reason:`Klawisz jest już przypisany: ${BINDING_LABELS[other[0]]}.`};
  return {ok:true,settings:{...settings,bindings:{...settings.bindings,[action]:[code]}}};
}
export function difficultySpread(level) { return ({easy:.08,normal:.025,hard:.004})[level] ?? .025; }
export function cruiserAimMultiplier(level) { return ({easy:1.4,normal:1,hard:.7})[level] ?? 1; }
export function loadSettings(storage) { try {return normalizeSettings(JSON.parse(storage?.getItem(storageKey)||'{}'));} catch {return normalizeSettings({});} }
export function saveSettings(storage,settings) { try {storage?.setItem(storageKey,JSON.stringify(settings));return true;} catch {return false;} }
