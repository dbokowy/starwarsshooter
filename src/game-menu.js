export function createGameMenu({button, menu, wrapper, canOpen = () => true, onOpen, onClose, onRestart}) {
  let opened = false;
  function close(restoreFocus = false) {
    if (!opened) return;
    opened = false; menu.hidden = true; button.setAttribute('aria-expanded', 'false'); onClose();
    if (restoreFocus) button.focus();
  }
  function open() {
    if (opened || !canOpen()) return;
    opened = true; menu.hidden = false; button.setAttribute('aria-expanded', 'true'); onOpen();
    menu.querySelectorAll('button')[0]?.focus();
  }
  button.addEventListener('click', () => opened ? close(true) : open());
  for (const action of menu.querySelectorAll('button')) {
    action.addEventListener('click', () => { close(true); if (action.id === 'menu-restart') onRestart(); });
  }
  document.addEventListener('pointerdown', event => { if (opened && !wrapper.contains(event.target)) close(); });
  window.addEventListener('keydown', event => {
    if (opened && event.code === 'KeyK' && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) { close(); return; }
    if (opened && event.code === 'Escape' && !event.repeat) {
      event.preventDefault(); event.stopImmediatePropagation(); close(true);
    }
  }, true);
  menu.hidden = true; button.setAttribute('aria-expanded', 'false');
  return {open, close, get isOpen() { return opened; }};
}
