import * as THREE from 'three';

// Keep the source GLB intact and transform only its scene wrapper.
export function makeLevelTwoDestroyer(model) {
  const bounds = new THREE.Box3().setFromObject(model);
  if (bounds.isEmpty()) throw new Error('The Star Destroyer model has no visible geometry');
  const size = bounds.getSize(new THREE.Vector3());
  const longestSide = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(longestSide) || longestSide <= 0) throw new Error('Invalid Star Destroyer bounds');
  model.position.sub(bounds.getCenter(new THREE.Vector3()));
  model.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = false;
    node.receiveShadow = false;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material) { material.fog = false; material.needsUpdate = true; }
    }
  });
  const backdrop = new THREE.Group();
  backdrop.add(model);
  backdrop.scale.setScalar(1500 / longestSide);
  backdrop.position.set(-5200, 1900, -8400);
  backdrop.visible = false;
  return backdrop;
}
