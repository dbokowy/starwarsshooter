import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three';
import { createBackgroundBattle } from '../src/background-battle.js';
import { createDeathStarLight, LEVEL_TWO_SUN_POSITION } from '../src/death-star.js';

const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial());
test('capital fleets surround a clear flight corridor in front of the station', async () => {
  const { LEVEL_TWO_CAPITAL_LAYOUT: layout } = await import('../src/background-battle.js');
  const ships = [...layout.imperial, ...layout.frigates, ...layout.additional];
  assert.ok(ships.every(ship => ship.position.z > -4500 && ship.position.z < 45000));
  assert.ok(layout.imperial.every(ship => ship.position.x < 0));
  assert.ok([...layout.frigates, ...layout.additional].every(ship => ship.position.x > 0));
  assert.ok(ships.every(ship => Math.abs(ship.position.x) > ship.size * 0.5 + 150));
  assert.ok(new Set(ships.map(ship => ship.position.z)).size >= 6);
  for (let i=0;i<ships.length;i++) for (let j=i+1;j<ships.length;j++) {
    assert.ok(ships[i].position.distanceTo(ships[j].position) > (ships[i].size + ships[j].size) * 0.55);
  }
});
test('background formations use instancing, begin spread out and move', () => {
  const battle = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model(), mobile: false });
  assert.equal(battle.group.visible, false);
  assert.equal(battle.fighters.length, 6);
  assert.ok(battle.group.children.filter(o => o.isInstancedMesh).length <= 3);
  assert.ok(battle.fighters.every(f => f.position.length() < 1200));
  const initial = battle.fighters[0].position.clone();
  battle.update(2);
  assert.ok(initial.distanceTo(battle.fighters[0].position) > 1);
  assert.ok(battle.fighters.every(f => Number.isFinite(f.position.z)));
  assert.ok(battle.shots.every(s => Number.isFinite(s.position.z)));
  const mobile = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model(), mobile: true });
  assert.equal(mobile.fighters.length, 4);
});
test('station key light retains its direction with lower intensity', () => {
  const light = createDeathStarLight();
  assert.ok(Math.abs(light.intensity - 0.32 * 0.7 * 1.15) < 1e-10);
  assert.deepEqual(light.position.toArray(), [480, 185.4, -401.40000000000003]);
});

test('one rebel frigate stays to the right in the battle area', () => {
  const battle = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model() });
  assert.equal(battle.capitalShips.length, 1);
  for (const time of [0, 5, 25, 100]) {
    battle.update(time);
    assert.ok(battle.capitalShips.every(ship => ship.position.z > -4500 && ship.position.x > 0));
    assert.ok(battle.fighters.every(f => Number.isFinite(f.position.z)));
  }
});

test('rebel frigate materials remain readable without an environment map', () => {
  const frigate = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), new THREE.MeshStandardMaterial({ metalness: 1, map: new THREE.Texture() }));
  const battle = createBackgroundBattle({ xwing: model(), tie: model(), frigate });
  const mesh = battle.group.children.filter(child => child.isInstancedMesh).at(-1);
  assert.ok(mesh.material.metalness <= 0.35);
  assert.equal(mesh.material.emissiveMap, mesh.material.map);
  assert.ok(mesh.material.emissive.getHex() !== 0 && mesh.material.emissiveIntensity > 0);
  assert.equal(frigate.material.metalness, 1, 'source material is untouched');
});

test('imperial capital fleet shares its source and stays to the left of the station', async () => {
  const { createImperialCapitalShips } = await import('../src/background-battle.js');
  const fleet = createImperialCapitalShips(model());
  assert.equal(fleet.group.visible, false);
  assert.equal(fleet.ships.length, 2);
  assert.ok(fleet.ships.every(ship => ship.position.x < 0 && ship.position.z > -4500));
  const meshes = fleet.group.children.filter(child => child.isMesh);
  assert.equal(meshes.length, 2);
  assert.ok(meshes.every(mesh => mesh.geometry === meshes[0].geometry && mesh.frustumCulled));
});

test('imperial fleet omits the indicated first-map variant while retaining the other two ships', async () => {
  const { createImperialCapitalShips, LEVEL_TWO_CAPITAL_LAYOUT } = await import('../src/background-battle.js');
  const standard = model();
  const variant = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
  const fleet = createImperialCapitalShips(standard, variant);
  const meshes = fleet.group.children.filter(child => child.isMesh);
  assert.equal(meshes.length, 2);
  assert.equal(meshes[0].geometry, meshes[1].geometry);
  assert.equal(fleet.ships.length, 2);
  assert.deepEqual(fleet.ships.map(ship => ship.layoutIndex), [0,2]);
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox();
    assert.ok(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix).max.z > -4500);
  }
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
  matrix.copy(meshes[1].matrix); matrix.decompose(position, rotation, scale);
  const bow = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation).setY(0).normalize();
  const opposingFleet = LEVEL_TWO_CAPITAL_LAYOUT.frigates.reduce((center, ship) => center.add(ship.position), new THREE.Vector3()).multiplyScalar(1 / LEVEL_TWO_CAPITAL_LAYOUT.frigates.length).sub(fleet.ships[1].position).setY(0).normalize();
  assert.ok(bow.dot(opposingFleet) > 0.95);
});

test('background fighters maneuver and exchange visual fire with each other', () => {
  const battle = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model() });
  const initial = battle.fighters.map(fighter => fighter.position.clone());
  battle.update(1);
  assert.ok(battle.fighters.every((fighter, i) => fighter.position.distanceTo(initial[i]) > 1));
  let visibleShots = 0;
  for (let t = 1.05; t < 10; t += 0.05) {
    battle.update(t, .05);
    assert.ok(battle.fighters.every(fighter => Number.isFinite(fighter.position.z)));
    assert.ok(battle.shots.every(shot => Number.isFinite(shot.position.z)));
    if (battle.shots.some(s => s.visible)) visibleShots++;
  }
  assert.ok(visibleShots > 0, 'fighters find a forward firing opportunity');
});

test('nearby skirmishes begin visible and remain numerically stable', () => {
  const battle = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model() });
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 25000);
  camera.position.set(0, 6, 54); camera.lookAt(0, 2.3, 26); camera.updateMatrixWorld(true);
  for (const time of [0, 5, 15, 25, 50, 100]) {
    battle.update(time);
    const screen = battle.fighters.map(fighter => fighter.position.clone().project(camera));
    assert.ok(screen.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
  }
});

test('capital ships remain sizable while leaving a clear central flight corridor', async () => {
  const { createImperialCapitalShips } = await import('../src/background-battle.js');
  const empire = createImperialCapitalShips(model());
  const rebels = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model() });
  const imperialMeshes = empire.group.children.filter(child => child.isMesh);
  const rebelMesh = rebels.group.children.filter(child => child.isInstancedMesh).at(-1);
  for (const [mesh, side] of [...imperialMeshes.map(mesh => [mesh, -1]), [rebelMesh, 1]]) {
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      const matrix = new THREE.Matrix4();
      if (mesh.isInstancedMesh) mesh.getMatrixAt(i, matrix); else matrix.copy(mesh.matrix);
      const box = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
      const start = new THREE.Vector3(0, 0, 40).lerp(new THREE.Vector3(0, -1800, -8500), 1 / 3);
      assert.ok(Math.max(...box.getSize(new THREE.Vector3()).toArray()) / box.getCenter(new THREE.Vector3()).distanceTo(start) > 0.14, 'capital ship remains sizable from the starting position');
      assert.ok(side < 0 ? box.max.x < -150 : box.min.x > 150, 'model stays clear of the center corridor');
    }
  }
});

test('sun starts behind the player and is visible after turning toward it', async () => {
  const { LEVEL_TWO_SUN_POSITION, LEVEL_TWO_SUN_CORE_SCALE, createDeathStarLight } = await import('../src/death-star.js');
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 45000);
  camera.position.set(0, 6, 54); camera.lookAt(0, 2.3, 26); camera.updateMatrixWorld(true);
  const offset = LEVEL_TWO_SUN_POSITION.clone().sub(camera.position);
  const forward = camera.getWorldDirection(new THREE.Vector3());
  assert.ok(forward.dot(offset) < 0, 'sun is behind the starting view');
  assert.ok(offset.x > 0, 'sun remains on the original right side in world coordinates');
  camera.lookAt(LEVEL_TWO_SUN_POSITION); camera.updateMatrixWorld(true);
  const screen = LEVEL_TWO_SUN_POSITION.clone().project(camera);
  assert.ok(Math.abs(screen.x) < 0.001 && Math.abs(screen.y) < 0.001);
  assert.ok(screen.z > -1 && screen.z < 1, 'sun remains inside the level-two camera clipping range');
  assert.ok(LEVEL_TWO_SUN_CORE_SCALE >= 100);
  const { LEVEL_TWO_LIGHT_COLOR } = await import('../src/death-star.js');
  const blueKey = new THREE.Color(LEVEL_TWO_LIGHT_COLOR);
  assert.ok(blueKey.b > blueKey.g && blueKey.g > blueKey.r);
});

test('capital ship bows face the battle from their original model axes', async () => {
  const { createImperialCapitalShips } = await import('../src/background-battle.js');
  const empire = createImperialCapitalShips(model());
  const rebels = createBackgroundBattle({ xwing: model(), tie: model(), frigate: model() });
  const imperialMeshes = empire.group.children.filter(child => child.isMesh);
  const rebelMesh = rebels.group.children.filter(child => child.isInstancedMesh).at(-1);
  const rebelCenter = rebels.capitalShips.reduce((v, ship) => v.add(ship.position), new THREE.Vector3()).multiplyScalar(1 / rebels.capitalShips.length), station = new THREE.Vector3(0, 0, -8500);
  for (const [mesh, ships, forward, target] of [
    [imperialMeshes, empire.ships, new THREE.Vector3(1, 0, 0), rebelCenter],
    [rebelMesh, rebels.capitalShips, new THREE.Vector3(0, 0, 1), station]
  ]) {
    for (let i = 0; i < ships.length; i++) {
      const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
      if (Array.isArray(mesh)) matrix.copy(mesh[i].matrix); else mesh.getMatrixAt(i, matrix);
      matrix.decompose(position, rotation, scale);
      const bow = forward.clone().applyQuaternion(rotation).setY(0).normalize();
      const direction = target.clone().sub(ships[i].position).setY(0).normalize();
      assert.ok(bow.dot(direction) > 0.95, 'bow aims toward the opposing side');
    }
  }
});

test('sun is farther away and drawn behind gameplay', async () => {
  const { LEVEL_TWO_SUN_POSITION, prepareLevelTwoSun, updateLevelTwoSunPosition } = await import('../src/death-star.js');
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 6, 54);
  const oldSun = new THREE.Vector3(4800, 1800, -4500);
  const oldVector = oldSun.sub(camera.position), newVector = LEVEL_TWO_SUN_POSITION.clone().sub(camera.position);
  assert.ok(Math.abs(oldVector.length() / newVector.length() - 1 / 5.4) < 0.001);
  oldVector.z *= -1;
  assert.ok(oldVector.normalize().dot(newVector.normalize()) > 0.99999);
  const sun = new THREE.Group(); const halo = new THREE.Sprite(new THREE.SpriteMaterial());
  const core = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
  const glow = new THREE.Sprite(new THREE.SpriteMaterial()); sun.add(halo, core, glow);
  prepareLevelTwoSun(sun);
  const disc = sun.getObjectByName('level-two-sun-disc');
  assert.ok(disc?.isSprite, 'disc faces the camera without perspective flattening');
  assert.equal(disc.scale.x, disc.scale.y);
  assert.equal(disc.material.depthWrite, false); assert.equal(disc.material.depthTest, false);
  assert.ok(disc.renderOrder < 0);
  camera.position.set(100, 206, -50); updateLevelTwoSunPosition(sun, camera);
  assert.ok(sun.position.clone().sub(camera.position).distanceTo(LEVEL_TWO_SUN_POSITION.clone().sub(new THREE.Vector3(0, 6, 54))) < 0.001);
});

test('level two has a neutral fill light alongside the blue key', async () => {
  const { createLevelTwoFillLight } = await import('../src/death-star.js');
  const fill = createLevelTwoFillLight();
  assert.ok(fill.isAmbientLight && fill.intensity > 0);
  assert.equal(fill.visible, false);
  assert.ok(fill.color.b >= fill.color.r);
});

test('capital ships are separated in depth as well as vertically', async () => {
  const { createImperialCapitalShips } = await import('../src/background-battle.js');
  const groups = [createImperialCapitalShips(model()).ships, createBackgroundBattle({ xwing: model(), tie: model(), frigate: model() }).capitalShips];
  for (const ships of groups) {
    assert.ok(new Set(ships.map(ship => ship.position.z)).size === ships.length, 'ships occupy different depth layers');
    for (let i=0;i<ships.length;i++) for(let j=i+1;j<ships.length;j++) assert.ok(ships[i].position.distanceTo(ships[j].position) >= 1500);
  }
});

test('capital ships are spread on both sides in front of the station', async () => {
  const { LEVEL_TWO_CAPITAL_LAYOUT } = await import('../src/background-battle.js');
  const { imperial, frigates, additional } = LEVEL_TWO_CAPITAL_LAYOUT;
  assert.equal(imperial.length, 3);
  assert.equal(frigates.length, 1);
  assert.equal(additional.length, 2);
  assert.ok(imperial.every(ship => ship.position.x < 0));
  assert.ok([...frigates, ...additional].every(ship => ship.position.x > 0));
  assert.ok([...imperial, ...frigates, ...additional].every(ship => ship.position.z > -4500));
  assert.ok([...imperial, ...frigates, ...additional].some(ship => ship.position.z > 0));
});

test('a separate rebel capital model faces the station and remains outside player space', async () => {
  const { createRebelCapitalShip } = await import('../src/background-battle.js');
  const source = new THREE.Group();
  source.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 6), new THREE.MeshStandardMaterial()));
  const engine = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()); engine.name = 'engine'; engine.position.z = -2.5; source.add(engine);
  const pos = new THREE.Vector3(-12000, 0, 30000);
  const capital = createRebelCapitalShip(source, { position: pos, size: 20000 });
  assert.equal(capital.group.visible, false);
  capital.group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(capital.group);
  assert.ok(bounds.min.z > 5200);
  const bow = new THREE.Vector3(0, 0, 1).applyQuaternion(capital.group.quaternion).setY(0).normalize();
  const toStation = new THREE.Vector3(0, 0, -8500).sub(pos).setY(0).normalize();
  assert.ok(bow.dot(toStation) > 0.95);
});

test('each rendered capital hull exposes its geometry and follows its flight pose', async () => {
  const {createImperialCapitalShips, LEVEL_TWO_CAPITAL_LAYOUT: layout}=await import('../src/background-battle.js');
  const {createCapitalFleetMotion}=await import('../src/capital-fleet-motion.js');
  const positions=[...layout.imperial.map((s,i)=>({...s,id:`imperial-${i}`})),...layout.frigates.map((s,i)=>({...s,id:`frigate-${i}`})),...layout.additional.map(s=>({...s,id:s.key}))];
  const motion=createCapitalFleetMotion(positions,2.3);
  const fleet=createImperialCapitalShips(model(), model()); fleet.group.updateMatrixWorld(true);
  for(const ship of fleet.ships) {
    assert.ok(ship.surfaceMeshes.length > 0);
    assert.ok(ship.surfaceMeshes.every(mesh=>fleet.group.children.includes(mesh)));
    assert.ok(ship.surfaceMeshes.some(mesh=>new THREE.Box3().setFromObject(mesh).containsPoint(ship.position)));
    motion.register({id:`imperial-${ship.layoutIndex}`,position:ship.position,quaternion:ship.orientation,forward:ship.forward,onUpdate:ship.applyPose});
  }
  const battle=createBackgroundBattle({xwing:model(),tie:model(),frigate:model()});
  const frigate=battle.capitalShips[0], before=frigate.position.clone();
  motion.register({id:'frigate-0',position:frigate.position,quaternion:frigate.orientation,forward:frigate.forward,onUpdate:frigate.applyPose});
  for(let i=0;i<100;i++)motion.update(.1);
  battle.update(20,.05);fleet.group.updateMatrixWorld(true);
  assert.ok(frigate.surfaceMeshes.length > 0 && frigate.surfaceMeshes.every(mesh=>mesh.isInstancedMesh));
  assert.ok(frigate.position.distanceTo(before)>20, 'frigate flies continuously');
  const matrix=new THREE.Matrix4();frigate.surfaceMeshes[0].getMatrixAt(0,matrix);
  assert.ok(new THREE.Vector3().setFromMatrixPosition(matrix).distanceTo(frigate.position)<.01,'instanced hull follows its target position');
  assert.ok(fleet.ships.every(ship=>ship.surfaceMeshes.some(mesh=>new THREE.Box3().setFromObject(mesh).containsPoint(ship.position))),'imperial meshes follow their flight positions');
});
