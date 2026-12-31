const PAUSED_EFFECTS = new Set([
  'player-boost-wing-trails', 'allied-boost-wing-trails',
  'player-damage-smoke', 'allied-damage-smoke'
]);

export function isEnemyPresentation({ controlsLocked, introActive, returningFromIntro, focusCamera, focusUntil, now }) {
  return !introActive && !returningFromIntro && (controlsLocked || (!!focusCamera && now < focusUntil));
}

// Render-only masking preserves projectile state, collision handling and visibility.
export function renderWithoutFrozenCombat({ enabled, scene, playerRoot, allies, playerBullets, enemyBullets, draw }) {
  if (!enabled) return draw();
  const objects = [playerRoot, allies, ...playerBullets.map(bullet => bullet.mesh), ...enemyBullets,
    ...scene.children.filter(child => PAUSED_EFFECTS.has(child.name))].filter(Boolean);
  const saved = objects.map(object => object.visible);
  try {
    objects.forEach(object => { object.visible = false; });
    return draw();
  } finally {
    objects.forEach((object, index) => { object.visible = saved[index]; });
  }
}
