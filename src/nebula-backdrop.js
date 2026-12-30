import * as THREE from 'three';

// One camera-centred panorama, loaded only when entering level two.
export function createNebulaBackdrop({ scene, camera, loader, url }) {
  let active = false, group = null, loading = null;

  function update() {
    if (group && active) group.position.copy(camera.position);
  }

  async function setActive(value) {
    active = value;
    if (group) { group.visible = active; update(); return; }
    if (!active) return;
    if (!loading) {
      loading = loader.loadAsync(url).then(({ scene: model }) => {
        model.traverse(object => {
          if (!object.isMesh) return;
          const convert = source => {
            const map = source.emissiveMap || source.map;
            if (!map) throw new Error('Nebula model has no panorama texture');
            return new THREE.MeshBasicMaterial({ map, color: 0xffffff, side: THREE.DoubleSide,
              depthTest: false, depthWrite: false, fog: false, toneMapped: false });
          };
          object.material = Array.isArray(object.material) ? object.material.map(convert) : convert(object.material);
          object.renderOrder = -1000;
          object.frustumCulled = false;
        });
        group = new THREE.Group(); group.name = 'level-two-nebula';
        group.scale.setScalar(22000); group.add(model); group.visible = active;
        scene.add(group); update();
      }).finally(() => { loading = null; });
    }
    await loading;
  }

  return { setActive, update };
}
