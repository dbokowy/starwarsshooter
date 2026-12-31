import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCrosshairProjector } from '../src/crosshair.js';

// Four parallel shots originate at the configured muzzles and travel along -Z.
test('reticle projects the centre of actual shots after camera and ship turns', () => {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 2000);
  const root = new THREE.Object3D();
  const muzzles = [new THREE.Vector3(7.6, 1.4, -3.2), new THREE.Vector3(7.6, -1.4, -3.2), new THREE.Vector3(-5.6, .9, -3.2), new THREE.Vector3(-5.6, -.9, -3.2)];
  const average = muzzles.reduce((v, offset) => v.add(offset), new THREE.Vector3()).multiplyScalar(1 / muzzles.length);
  const project = createCrosshairProjector(average);
  for (const [position, rotation] of [ [[0, 0, 0], [0, 0, 0]], [[120, -30, -240], [.25, -.45, .2]], [[-80, 60, 110], [-.3, .7, -.35]] ]) {
    root.position.fromArray(position); root.rotation.set(...rotation);
    camera.position.copy(root.position).add(new THREE.Vector3(4, 9, 30).applyQuaternion(root.quaternion));
    camera.lookAt(root.position.clone().add(new THREE.Vector3(0, 2, -15).applyQuaternion(root.quaternion)));
    const actual = project(root, camera).clone();
    camera.updateMatrixWorld();
    const expected = muzzles.reduce((v, offset) => v.add(offset.clone().applyQuaternion(root.quaternion).add(root.position).add(new THREE.Vector3(0, 0, -181).applyQuaternion(root.quaternion))), new THREE.Vector3()).multiplyScalar(1 / muzzles.length).project(camera);
    assert.ok(actual.distanceTo(expected) < 1e-10, `reticle ${actual.toArray()} expected ${expected.toArray()}`);
  }
});
