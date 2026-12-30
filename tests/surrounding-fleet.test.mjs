import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LEVEL_TWO_CAPITAL_LAYOUT as layout, DESTROYED_CAPITAL_POSITION, createImperialCapitalShips, createBackgroundBattle } from '../src/background-battle.js';
import * as light from '../src/death-star.js';

const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());
const start = new THREE.Vector3(0, 0, 40).lerp(new THREE.Vector3(0, -1800, -8500), 1 / 3);

test('capital fleet spreads 30% farther apart horizontally while preserving altitude', () => {
  const previous = [
    [-14024.4, 1488, -2495.0133333333333], [-7992.4, -5240, 7910.186666666666],
    [-6786, -460.8, 19521.786666666663], [7690.8, 3436.8, 16656.586666666666],
    [7540, -4892, 5044.986666666666], [14250.6, 1209.6, -2419.6133333333332]
  ];
  const ships = [...layout.imperial, ...layout.frigates, ...layout.additional];
  for (let i = 0; i < ships.length; i++) {
    if (i === 1) continue; // This hull was moved to make room for the wreck.
    assert.ok(Math.abs(ships[i].position.y - previous[i][1]) < 1e-8, 'altitude is unchanged');
    for (let j = i + 1; j < ships.length; j++) {
      if (j === 1) continue;
      const before = Math.hypot(previous[i][0] - previous[j][0], previous[i][2] - previous[j][2]);
      const after = Math.hypot(ships[i].position.x - ships[j].position.x, ships[i].position.z - ships[j].position.z);
      assert.ok(Math.abs(after / before - 1.3) < 1e-10, 'horizontal separation increases by 30%');
    }
  }
  const former = new THREE.Vector3(...previous[1]);
  former.x = start.x + (former.x - start.x) * 1.3;
  former.z = start.z + (former.z - start.z) * 1.3;
  assert.ok(DESTROYED_CAPITAL_POSITION.distanceTo(start.clone().lerp(former, .14)) < 1000, 'wreck remains near the relocated hull viewing direction');
  assert.ok(layout.imperial[1].position.distanceTo(start) > layout.imperial[1].size / 2 + 150, 'live hull does not cover the player');
});

test('capital ships retain their larger size and stay clear of the flight corridor', () => {
  const original = [
    [-3100, -400, -4300, 1150], [-1650, 300, -2100, 1250], [-1500, -1100, 0, 1100],
    [3150, -500, -4250, 1150],
    [1500, 400, -3050, 1000], [1700, 300, 800, 1100]
  ];
  const ships = [...layout.imperial, ...layout.frigates, ...layout.additional];
  assert.equal(ships.length, original.length);
  ships.forEach((ship, i) => {
    const [, , , size] = original[i];
    assert.equal(ship.size, size * 6);
    assert.ok(Math.abs(ship.position.x) > ship.size / 2 + 150);
  });
});

test('the rebel frigate and outer Venator stay exchanged while the central cruiser and another Venator fly lower', () => {
  const expanded = (x,y,z) => {
    const position = new THREE.Vector3(x,y,z).sub(start).multiplyScalar(1.16).add(start);
    position.x = start.x + (position.x - start.x) * 1.3 * 1.3;
    position.z = start.z + (position.z - start.z) * 1.3 * 1.3;
    return position;
  };
  assert.ok(layout.frigates[0].position.distanceTo(expanded(5100,2880,10100))<1e-8);
  assert.ok(layout.additional.find(ship => ship.key === 'venator-reinforcement').position.distanceTo(expanded(9450,960,-2550))<1e-8);
  const loweredRebel = layout.additional.find(ship => ship.key === 'venator');
  assert.ok(loweredRebel.position.y < start.y - 3000, 'a rebel capital ship is beneath the player');
  assert.ok(layout.imperial[1].position.y < start.y - 3000, 'the chosen imperial capital ship is beneath the player');
  assert.ok(layout.imperial[0].position.distanceTo(expanded(-9300,1200,-2600))<1e-8);
  assert.ok(layout.imperial[2].position.distanceTo(expanded(-4500,-480,12000))<1e-8);
});

test('one frigate and two Venators remain spread around the battle without a CR90', () => {
  assert.ok(layout.additional.every(ship => !/cr90|heataker/i.test(`${ship.key} ${ship.path}`)));
  assert.equal(layout.frigates.length, 1);
  assert.equal(layout.additional.filter(ship => ship.path === 'venator-a308.glb').length, 2);
  const rebels = [...layout.frigates, ...layout.additional];
  for (const fleet of [layout.imperial, rebels]) {
    assert.ok(fleet.every(ship => ship.position.z > start.z), 'ships are farther from the station than the player');
    assert.ok(fleet.every(ship => Math.abs(ship.position.x) > ship.size * 0.5 + 150), 'flight corridor stays clear');
    assert.ok(fleet.some(ship => ship.position.distanceTo(start) < 15000), 'each fleet retains a ship within camera range');
  }
});

test('each stationary imperial ship can be culled separately and the frigate is culled too', () => {
  const fleet = createImperialCapitalShips(model());
  const meshes = fleet.group.children.filter(child => child.isMesh);
  assert.equal(meshes.length, 2);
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
  camera.fov = 20; camera.updateProjectionMatrix();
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

test('level two sunlight stays distant and less intense with a pale blue tint', () => {
  const camera = new THREE.Vector3(0, 6, 54), old = new THREE.Vector3(4800, 1800, -4500).sub(camera);
  const offset = light.LEVEL_TWO_SUN_POSITION.clone().sub(camera);
  assert.ok(Math.abs(offset.length() / old.length() - 5.4) < 1e-10);
  assert.ok(light.LEVEL_TWO_LIGHT_INTENSITY < 0.75);
  assert.ok(light.createDeathStarLight().intensity < 0.48);
  assert.ok(light.createLevelTwoFillLight().intensity < 0.7);
  const blue = new THREE.Color(light.LEVEL_TWO_LIGHT_COLOR);
  assert.ok(blue.b > blue.g && blue.g > blue.r);
  const stationLight = light.createDeathStarLight().color;
  assert.ok(stationLight.b > stationLight.r, 'station illumination matches the cool sky');
});

test('ships nearest the station remain well clear on opposite sides', () => {
  const station = new THREE.Vector3(0, -1800, -8500);
  const imperial = layout.imperial[0], frigate = layout.frigates[0];
  assert.ok(imperial.position.x <= -3000 && frigate.position.x >= 3000);
  for (const [ship, drift] of [[imperial, 0], [frigate, 100]]) {
    const conservativeRadius = ship.size * Math.sqrt(3) / 2 + drift;
    assert.ok(ship.position.distanceTo(station) - conservativeRadius > 4250, 'entire hull has clearance from the station');
  }
  assert.ok(imperial.position.z > start.z && frigate.position.z > start.z, 'both ships remain beyond the player');
});
