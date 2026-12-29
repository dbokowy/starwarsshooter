import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LEVEL_TWO_CAPITAL_LAYOUT as layout, createImperialCapitalShips, createBackgroundBattle } from '../src/background-battle.js';
import * as light from '../src/death-star.js';

const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());
const start = new THREE.Vector3(0, 0, 40).lerp(new THREE.Vector3(0, -1800, -8500), 1 / 3);

test('two frigates and two Venators surround the player without a CR90', () => {
  assert.ok(layout.additional.every(ship => !/cr90|heataker/i.test(`${ship.key} ${ship.path}`)));
  assert.equal(layout.frigates.length, 2);
  assert.equal(layout.additional.filter(ship => ship.path === 'venator-a308.glb').length, 2);
  const rebels = [...layout.frigates, ...layout.additional];
  for (const fleet of [layout.imperial, rebels]) {
    assert.ok(fleet.some(ship => ship.position.z < start.z - 400), 'some ships ahead');
    assert.ok(fleet.some(ship => ship.position.z > start.z + 400), 'some ships behind');
    assert.ok(fleet.every(ship => Math.abs(ship.position.x) > ship.size * 0.5 + 150), 'flight corridor stays clear');
    assert.ok(fleet.some(ship => ship.position.distanceTo(start) < 2500), 'capital ships feel close');
  }
});

test('each stationary imperial ship can be culled separately and the frigate is culled too', () => {
  const fleet = createImperialCapitalShips(model());
  const meshes = fleet.group.children.filter(child => child.isMesh);
  assert.equal(meshes.length, 3);
  assert.ok(meshes.every(mesh => !mesh.isInstancedMesh && mesh.frustumCulled));
  assert.ok(meshes.every(mesh => mesh.geometry === meshes[0].geometry), 'geometry is shared');
  const battle = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model() });
  const frigate = battle.group.children.filter(child => child.isInstancedMesh).at(-1);
  assert.ok(frigate.frustumCulled && frigate.boundingSphere?.radius > 0);
});

test('moving fighter bounds follow their instances and ships behind the camera are culled', () => {
  const player = new THREE.Object3D(); player.position.copy(start);
  const battle = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model(), player });
  const fighters = battle.group.children.filter(child => child.isInstancedMesh).slice(0, 2);
  for (const time of [0, 1, 10]) {
    battle.update(time, 0.1);
    for (const mesh of fighters) {
      assert.ok(mesh.frustumCulled && mesh.boundingSphere);
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new THREE.Matrix4(); mesh.getMatrixAt(i, matrix);
        const position = new THREE.Vector3().setFromMatrixPosition(matrix);
        assert.ok(mesh.boundingSphere.containsPoint(position), 'instance remains inside its current culling bound');
      }
    }
  }
  const fleet = createImperialCapitalShips(model()); fleet.group.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 50000);
  camera.position.copy(start).add(new THREE.Vector3(0, 6, 14));
  camera.lookAt(camera.position.clone().add(new THREE.Vector3(0, 0, -1)));
  camera.updateMatrixWorld(true);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const forwardVisible = fleet.group.children.filter(mesh => frustum.intersectsObject(mesh));
  assert.equal(forwardVisible.length, 0, 'the forward ships have been moved to the side');
  camera.lookAt(fleet.ships[0].position); camera.updateMatrixWorld(true);
  frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const visible = fleet.group.children.filter(mesh => frustum.intersectsObject(mesh));
  assert.ok(visible.length > 0 && visible.length < fleet.group.children.length, 'only ships in view are submitted after turning');
});

test('off-screen fighters remain active but do not consume visible instances', () => {
  const player = new THREE.Object3D(); player.position.copy(start);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 50000);
  camera.position.copy(start); camera.lookAt(start.clone().add(new THREE.Vector3(0, 0, -1)));
  camera.updateMatrixWorld(true);
  const battle = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model(), player, camera });
  const xwings = battle.fighters.filter(f => f.side === 'rebel');
  xwings[0].position.copy(start).add(new THREE.Vector3(0, 0, -300));
  xwings[1].position.copy(start).add(new THREE.Vector3(2000, 0, -300));
  xwings[2].position.copy(start).add(new THREE.Vector3(0, 0, 300));
  battle.update(1, 0);
  const mesh = battle.group.children.find(child => child.isInstancedMesh);
  assert.equal(mesh.count, 1);
  assert.ok(xwings.every(fighter => fighter.alive && fighter.target), 'culling does not disable combat AI');
  xwings[1].position.copy(start).add(new THREE.Vector3(40, 0, -300));
  battle.update(2, 0);
  assert.equal(mesh.count, 2, 'a fighter is drawn again as soon as it enters view');
});

test('level two sunlight is farther away, warmer and less intense', () => {
  const camera = new THREE.Vector3(0, 6, 54), old = new THREE.Vector3(4800, 1800, -4500).sub(camera);
  const offset = light.LEVEL_TWO_SUN_POSITION.clone().sub(camera);
  assert.ok(Math.abs(offset.length() / old.length() - 5.4) < 1e-10);
  assert.ok(light.LEVEL_TWO_LIGHT_INTENSITY < 0.75);
  assert.ok(light.createDeathStarLight().intensity < 0.48);
  assert.ok(light.createLevelTwoFillLight().intensity < 0.7);
  const warm = new THREE.Color(light.LEVEL_TWO_LIGHT_COLOR);
  assert.ok(warm.r > warm.g && warm.g > warm.b);
});

test('ships nearest the station and the replacement frigate are well clear on opposite sides', () => {
  const station = new THREE.Vector3(0, -1800, -8500);
  const imperial = layout.imperial[0], frigate = layout.frigates[0];
  const replacement = layout.frigates[1];
  assert.ok(imperial.position.x <= -3000 && frigate.position.x >= 3000);
  assert.ok(replacement.position.x >= 2300, 'replacement stays significantly to the right');
  for (const [ship, drift] of [[imperial, 0], [frigate, 100]]) {
    const conservativeRadius = ship.size * Math.sqrt(3) / 2 + drift;
    assert.ok(ship.position.distanceTo(station) - conservativeRadius > 4250, 'entire hull has clearance from the station');
  }
  assert.equal(imperial.position.z, -4300); assert.equal(frigate.position.z, -4250); assert.equal(replacement.position.z, -1000);
});
