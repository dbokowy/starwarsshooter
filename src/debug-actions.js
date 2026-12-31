// Debug actions call the same damage and wave-renewal paths as normal play.
export function createDebugActions({ player, maxHealth, getLevel, getWave, getAllies, getEnemies, damagePlayer, onEnemyDestroyed, torpedoes, onTorpedoesChanged = () => {} }) {
  return {
    resetTorpedoes() {
      if (getLevel() !== 2 || player.isDestroyed() || !torpedoes) return false;
      torpedoes.setCount(2); onTorpedoesChanged(); return true;
    },
    damagePlayer() { if (player.isDestroyed()) return false; damagePlayer(maxHealth * .25); return true; },
    healPlayer() { if (player.isDestroyed()) return false; player.fullyHeal(); return true; },
    damageAlly() {
      const allies = getAllies(), root = allies?.getCombatRoots()[0];
      if (getLevel() !== 2 || !root) return false;
      return !!allies.takeDamage(root, maxHealth * .25);
    },
    renewAllies() {
      const allies = getAllies();
      if (getLevel() !== 2 || !allies) return false;
      allies.setEncounter(2, getWave()); return true;
    },
    damageEnemy() {
      const enemies = getEnemies(), target = enemies.getAllyTargets()[0];
      if (!target) return false;
      enemies.hitByAlly(target.root, onEnemyDestroyed); return true;
    }
  };
}
