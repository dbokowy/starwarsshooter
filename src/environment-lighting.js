// Preserve the original first-level fill intensities across repeated transitions.
const originalIntensities = new WeakMap();
const fills = [['environment-hemisphere-light', .55], ['environment-rim-light', .7]];

export function setEnvironmentLightingLevel(scene, level) {
  for (const [name, levelTwoFactor] of fills) {
    const light = scene.getObjectByName(name);
    if (!light?.isLight) continue;
    if (!originalIntensities.has(light)) originalIntensities.set(light, light.intensity);
    light.intensity = originalIntensities.get(light) * (level === 2 ? levelTwoFactor : 1);
  }
}
