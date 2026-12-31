import { InputState } from './types.js';
import { DEFAULT_BINDINGS } from './game-settings.js';

export type InputController = {
  state: InputState;
  dispose: () => void;
  setEnabled: (enabled: boolean) => void;
  setBindings: (bindings: Record<string, string[]>) => void;
  getBindings: () => Record<string, string[]>;
};

type CleanupFn = () => void;

export function createInputController(target: HTMLElement, onShoot: () => void, onTurbo: () => void = () => {}, onTorpedo: () => void = () => {}): InputController {
  const state: InputState = {
    yawLeft: false,
    yawRight: false,
    strafeLeft: false,
    strafeRight: false,
    pitchUp: false,
    pitchDown: false,
    up: false,
    down: false,
    boost: false,
    overboost: false,
    rollLeft: false,
    rollRight: false
  };

  let lastShiftPressAt = -Infinity;
  const shiftDoubleTapMs = 320;

  let enabled = true;
  let bindings: Record<string, string[]> = Object.fromEntries(Object.entries(DEFAULT_BINDINGS).map(([name, keys]) => [name, [...keys]]));
  const pressed = new Set<string>();
  const handleKey = (event: KeyboardEvent, isDown: boolean) => {
    if (!enabled) return;
    const target = event.target as HTMLElement | null;
    if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')) return;
    const action = Object.keys(bindings).find(name => bindings[name].includes(event.code));
    if (!action) return;
    if (event.code === 'Space') event.preventDefault();
    const wasPressed = pressed.has(event.code);
    if (isDown) pressed.add(event.code); else pressed.delete(event.code);
    if (action === 'shoot') { if (isDown && !event.repeat) onShoot(); return; }
    if (action === 'turbo') { if (isDown && !event.repeat && !wasPressed) onTurbo(); return; }
    if (action === 'torpedo') { if (isDown && !event.repeat && !wasPressed) onTorpedo(); return; }
    if (action === 'boost') {
      if (isDown && event.repeat) return;
      if (isDown && !state.boost) {
        const now = performance.now();
        if (now - lastShiftPressAt <= shiftDoubleTapMs) state.overboost = true;
        lastShiftPressAt = now;
      }
      state.boost = bindings.boost.some(key => pressed.has(key));
      if (!state.boost) state.overboost = false;
      return;
    }
    (state as unknown as Record<string, boolean>)[action] = bindings[action].some(key => pressed.has(key));
  };

  const handlePointer = (event: PointerEvent) => {
    if (!enabled) return;
    if ((event.target as HTMLElement | null)?.closest('#mobile-ui')) return; // ignore taps on HUD buttons
    if (event.button !== 0) return; // only left click shoots; right click reserved for camera orbit
    onShoot();
  };

  const keyDown = (event: KeyboardEvent) => handleKey(event, true);
  const keyUp = (event: KeyboardEvent) => handleKey(event, false);

  const cleanups: CleanupFn[] = [];

  cleanups.push(() => window.removeEventListener('keydown', keyDown));
  cleanups.push(() => window.removeEventListener('keyup', keyUp));
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);

  target.style.touchAction = 'none';
  cleanups.push(() => target.removeEventListener('pointerdown', handlePointer));
  target.addEventListener('pointerdown', handlePointer);

  let mobile: MobileControls | null = null;
  if (isTouchDevice()) {
    document.body.classList.add('is-touch');
    mobile = setupMobileControls(state, () => enabled, onShoot, onTurbo, onTorpedo);
  }
  const releaseInputs = () => { mobile?.reset(); pressed.clear(); resetState(state); lastShiftPressAt = -Infinity; };
  window.addEventListener('blur', releaseInputs);
  cleanups.push(() => window.removeEventListener('blur', releaseInputs));

  const dispose = () => {
    cleanups.forEach(fn => fn());
    mobile?.dispose();
    document.body.classList.remove('is-touch');
    resetState(state);
  };

  const setEnabled = (value: boolean) => { enabled = value; releaseInputs(); };
  const setBindings = (next: Record<string, string[]>) => { bindings = next; releaseInputs(); };
  return { state, dispose, setEnabled, setBindings, getBindings: () => bindings };
}

type MobileControls = { reset: () => void; dispose: () => void };

function setupMobileControls(state: InputState, isEnabled: () => boolean, onShoot: () => void, onTurbo: () => void, onTorpedo: () => void): MobileControls {
  const mobileRoot = document.getElementById('mobile-ui');
  const pad = document.getElementById('mobile-pad');
  const stick = document.getElementById('mobile-stick');
  const fireBtn = document.getElementById('mobile-fire');
  const boostBtn = document.getElementById('mobile-boost');
  const turboBtn = document.getElementById('mobile-turbo');
  const torpedoBtn = document.getElementById('mobile-torpedo');
  const rollLeftBtn = document.getElementById('mobile-roll-left');
  const rollRightBtn = document.getElementById('mobile-roll-right');
  if (!mobileRoot) return { reset: () => {}, dispose: () => {} };

  mobileRoot.classList.add('visible');
  const controls: MobileControls[] = [];
  if (pad && stick) controls.push(bindVirtualStick(pad, stick, state, isEnabled));
  if (fireBtn) {
    let fireInterval: number | null = null;
    controls.push(bindMobilePointer(fireBtn, isEnabled, () => {
      onShoot(); fireInterval = window.setInterval(onShoot, 200);
    }, () => {
      if (fireInterval !== null) window.clearInterval(fireInterval);
      fireInterval = null;
    }));
  }
  if (turboBtn) controls.push(bindMobilePointer(turboBtn, isEnabled, onTurbo));
  if (torpedoBtn) controls.push(bindMobilePointer(torpedoBtn, isEnabled, onTorpedo));
  if (boostBtn) {
    let lastTapAt = -Infinity;
    const boost = bindMobilePointer(boostBtn, isEnabled, () => {
      const now = performance.now();
      if (now - lastTapAt <= 320) state.overboost = true;
      lastTapAt = now; state.boost = true;
    }, () => { state.boost = false; state.overboost = false; });
    controls.push({ reset: () => { boost.reset(); lastTapAt = -Infinity; }, dispose: boost.dispose });
  }
  if (rollLeftBtn) controls.push(bindMobileRoll(rollLeftBtn, isEnabled, state, 'rollLeft'));
  if (rollRightBtn) controls.push(bindMobileRoll(rollRightBtn, isEnabled, state, 'rollRight'));
  return {
    reset: () => { controls.forEach(control => control.reset()); resetState(state); },
    dispose: () => { controls.forEach(control => control.dispose()); mobileRoot.classList.remove('visible'); resetState(state); }
  };
}

function bindMobileRoll(button: HTMLElement, isEnabled: () => boolean, state: InputState, key: 'rollLeft' | 'rollRight'): MobileControls {
  let pressedAt = 0, releaseTimer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => { if (releaseTimer !== null) clearTimeout(releaseTimer); releaseTimer = null; state[key] = false; };
  const control = bindMobilePointer(button, isEnabled, () => {
    clear(); pressedAt = performance.now(); state[key] = true;
  }, () => {
    // Keep a quick tap visible across a slow frame; holding never repeats a roll.
    const remaining = Math.max(0, 120 - (performance.now() - pressedAt));
    if (remaining) releaseTimer = setTimeout(clear, remaining); else clear();
  });
  return { reset: () => { control.reset(); clear(); }, dispose: () => { control.dispose(); clear(); } };
}

// One pointer owns each control. Capture keeps a held button active even if the
// finger drifts outside it; cancellation, lost capture and pause always release it.
function bindMobilePointer(button: HTMLElement, isEnabled: () => boolean, onDown: () => void, onUp: () => void = () => {}): MobileControls {
  let pointer: number | null = null;
  const reset = () => {
    const held = pointer; pointer = null;
    button.classList?.remove('is-pressed');
    if (held === null) return;
    if (button.hasPointerCapture?.(held)) button.releasePointerCapture(held);
    onUp();
  };
  const down = (event: PointerEvent) => {
    if (!isEnabled() || (button as HTMLButtonElement).disabled || pointer !== null) return;
    event.preventDefault(); pointer = event.pointerId ?? 1;
    button.setPointerCapture?.(pointer); button.classList?.add('is-pressed'); onDown();
  };
  const up = (event: PointerEvent) => {
    if ((event.pointerId ?? 1) !== pointer) return;
    event.preventDefault(); reset();
  };
  const leave = (event: PointerEvent) => {
    if ((event.pointerId ?? 1) === pointer && !button.hasPointerCapture?.(pointer!)) up(event);
  };
  button.addEventListener('pointerdown', down);
  button.addEventListener('pointerup', up);
  button.addEventListener('pointercancel', up);
  button.addEventListener('lostpointercapture', up);
  button.addEventListener('pointerleave', leave);
  // A one-shot control can become disabled before the finger lifts. In that
  // case some browsers retarget pointerup away from the original button.
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  return { reset, dispose: () => {
    reset(); button.removeEventListener('pointerdown', down); button.removeEventListener('pointerup', up);
    button.removeEventListener('pointercancel', up); button.removeEventListener('lostpointercapture', up);
    button.removeEventListener('pointerleave', leave);
    window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
  } };
}

function bindVirtualStick(pad: HTMLElement, stick: HTMLElement, state: InputState, isEnabled: () => boolean): MobileControls {
  let activePointer: number | null = null;
  const reset = () => {
    const held = activePointer; activePointer = null;
    if (held !== null && pad.hasPointerCapture?.(held)) pad.releasePointerCapture(held);
    pad.classList?.remove('is-pressed');
    state.yawLeft = false; state.yawRight = false; state.strafeLeft = false; state.strafeRight = false;
    state.pitchUp = false; state.pitchDown = false; stick.style.transform = 'translate(-50%, -50%)';
  };
  const updateFromEvent = (event: PointerEvent) => {
    const rect = pad.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    const deadZone = .15;
    state.yawLeft = x < -deadZone; state.yawRight = x > deadZone;
    state.strafeLeft = false; state.strafeRight = false;
    state.pitchUp = y < -deadZone; state.pitchDown = y > deadZone;
    const travel = rect.width * .22;
    stick.style.transform = `translate(calc(-50% + ${clamp(x, -1, 1) * travel}px), calc(-50% + ${clamp(y, -1, 1) * travel}px))`;
  };
  const down = (event: PointerEvent) => {
    if (!isEnabled() || activePointer !== null) return;
    activePointer = event.pointerId ?? 1; pad.setPointerCapture?.(activePointer);
    pad.classList?.add('is-pressed'); event.preventDefault(); updateFromEvent(event);
  };
  const move = (event: PointerEvent) => {
    if ((event.pointerId ?? 1) !== activePointer) return;
    event.preventDefault(); updateFromEvent(event);
  };
  const up = (event: PointerEvent) => {
    if ((event.pointerId ?? 1) !== activePointer) return;
    event.preventDefault(); reset();
  };
  const leave = (event: PointerEvent) => {
    if ((event.pointerId ?? 1) === activePointer && !pad.hasPointerCapture?.(activePointer!)) up(event);
  };
  pad.style.touchAction = 'none';
  pad.addEventListener('pointerdown', down); pad.addEventListener('pointermove', move); pad.addEventListener('pointerup', up);
  pad.addEventListener('pointercancel', up); pad.addEventListener('lostpointercapture', up); pad.addEventListener('pointerleave', leave);
  return { reset, dispose: () => {
    reset(); pad.removeEventListener('pointerdown', down); pad.removeEventListener('pointermove', move); pad.removeEventListener('pointerup', up);
    pad.removeEventListener('pointercancel', up); pad.removeEventListener('lostpointercapture', up); pad.removeEventListener('pointerleave', leave);
  } };
}

function isTouchDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}

function resetState(state: InputState): void {
  state.yawLeft = false;
  state.yawRight = false;
  state.strafeLeft = false;
  state.strafeRight = false;
  state.pitchUp = false;
  state.pitchDown = false;
  state.up = false;
  state.down = false;
  state.boost = false;
  state.overboost = false;
  state.rollLeft = false;
  state.rollRight = false;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
