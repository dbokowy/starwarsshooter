/** Update the compact ammunition indicator without touching aiming or firing. */
export function updateTorpedoAmmoHud({ panel, icons, level, count, assetPath }) {
  if (!panel) return;
  const remaining = Math.max(0, Math.min(2, Number.isFinite(count) ? Math.floor(count) : 0));
  panel.hidden = level !== 2;
  const label = `Torpedy: ${remaining} z 2`;
  if (panel.getAttribute('aria-label') !== label) panel.setAttribute('aria-label', label);
  icons.forEach((icon, index) => {
    const empty = index >= remaining;
    const src = `${assetPath}/${empty ? 'torpedo-empty.svg' : 'torpedo.svg'}`;
    icon.classList.toggle('empty', empty);
    if (icon.getAttribute('src') !== src) icon.setAttribute('src', src);
  });
}
