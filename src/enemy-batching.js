import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Models with animation, skins or transparent parts stay untouched. Static parts
// sharing a material are combined once in prefab coordinates, then shared by clones.
export function batchStaticEnemyMeshes(root, animations = []) {
  if (animations.length) return 0;
  root.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  root.traverse(node => {
    if (!node.isMesh || node.isSkinnedMesh || !node.visible || Array.isArray(node.material) ||
        !node.material || node.material.transparent || node.geometry.morphAttributes && Object.keys(node.geometry.morphAttributes).length ||
        node.geometry.groups.length || node.geometry.drawRange.start !== 0 || node.geometry.drawRange.count !== Infinity) return;
    for (let p = node.parent; p && p !== root; p = p.parent) if (!p.visible) return;
    const matrix = new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld);
    if (matrix.determinant() <= 0) return;
    const signature = Object.entries(node.geometry.attributes).sort(([a],[b]) => a.localeCompare(b))
      .map(([name, attr]) => `${name}:${attr.itemSize}:${attr.normalized}:${attr.array.constructor.name}`).join('|');
    const key = `${node.material.uuid}|${signature}|${!!node.geometry.index}|${node.castShadow}|${node.receiveShadow}|${node.renderOrder}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ node, matrix });
  });
  let count = 0;
  for (const entries of groups.values()) {
    if (entries.length < 2) continue;
    const parts = entries.map(({node,matrix}) => node.geometry.clone().applyMatrix4(matrix));
    const geometry = mergeGeometries(parts);
    parts.forEach(part => part.dispose());
    if (!geometry) continue;
    geometry.computeBoundingSphere();
    const first = entries[0].node, mesh = new THREE.Mesh(geometry, first.material);
    mesh.name = 'enemy-batched'; mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.renderOrder = first.renderOrder;
    entries.forEach(({node}) => { node.visible = false; });
    root.add(mesh); count++;
  }
  return count;
}
