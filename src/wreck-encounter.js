// Keep the previous frame only; enemies already destroyed by shots cannot be
// counted twice, and cinematic arrivals cannot crash before combat begins.
export function createWreckEnemyCollisions() {
  const previous = new Map(), pool = [];
  return {
    snapshot(enemies) {
      previous.clear();
      let index = 0;
      for (const root of enemies.getEnemyRoots()) {
        const position = pool[index] ?? (pool[index] = root.position.clone());
        previous.set(root, position.copy(root.position)); index++;
      }
    },
    resolve(enemies, hitSegment, onDestroyed) {
      for (const root of enemies.getEnemyRoots()) {
        const from = previous.get(root);
        if (!from || enemies.isEnemyArrivingByRoot(root)) continue;
        if (!hitSegment(from, root.position, enemies.getCollisionRadius(root))) continue;
        const type = enemies.destroyEnemyByRoot(root);
        if (type) onDestroyed(type);
      }
      previous.clear();
    }
  };
}
