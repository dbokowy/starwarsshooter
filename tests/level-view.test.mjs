import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { resetFlightView } from '../src/level-view.js';
import * as flightView from '../src/level-view.js';

test('moving the station does not move the level-two starting position', () => {
  const player=new THREE.Object3D(), station=new THREE.Object3D(), reference=new THREE.Vector3(0,-1800,-8500);
  station.position.copy(reference); flightView.moveFlightTowardBackdrop(player,station,reference);
  const before=player.position.clone(); station.position.y += 7960;
  flightView.moveFlightTowardBackdrop(player,station,reference);
  assert.ok(player.position.equals(before));
});

test('level two start matches the reference framing and is independent of the previous flight', () => {
  const player=new THREE.Object3D(), star=new THREE.Object3D(), camera=new THREE.PerspectiveCamera(70, 1909/827, .1, 50000);
  star.position.set(0,-1800,-8500);player.position.set(2000,300,1200);player.rotation.set(.3,.2,.1);
  flightView.moveFlightTowardBackdrop(player,star);
  const firstPosition=player.position.clone(), firstRotation=player.quaternion.clone();
  const look=new THREE.Vector3(), previous=new THREE.Vector3();
  resetFlightView(camera,player,look,previous,new THREE.Vector3(0,6,14),new THREE.Vector3(0,2.3,-14));
  const center=star.position.clone().applyMatrix4(camera.matrixWorldInverse), depth=-center.z, radius=4000;
  const f=827/(2*Math.tan(THREE.MathUtils.degToRad(35))), denominator=depth*depth-radius*radius;
  const px=1909/2+f*center.x*depth/denominator, py=827/2-f*center.y*depth/denominator;
  const screenRadius=f*radius*Math.sqrt(depth*depth+center.y*center.y-radius*radius)/denominator;
  assert.ok(Math.abs(px-1247)<40 && Math.abs(py-413)<35, `station center ${px}, ${py}`);
  assert.ok(Math.abs(screenRadius-277)<30, `station radius ${screenRadius}`);
  assert.ok(player.position.z > 1500, 'start is farther back than the previous one-third placement');
  player.position.set(-999,123,456);player.rotation.set(-1,-1,-1);flightView.moveFlightTowardBackdrop(player,star);
  assert.ok(player.position.distanceTo(firstPosition)<1e-8 && Math.abs(player.quaternion.dot(firstRotation))>1-1e-12, 'retry and debug jump use the same pose');
});

test('level transition frames the player and Death Star and resets movement history', async () => {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 25000);
  camera.position.set(10000, 2000, 3000);
  const player = new THREE.Object3D();
  player.position.set(0, 0, 40);
  const look = new THREE.Vector3(9000, 1000, 3000);
  const previous = new THREE.Vector3(5000, 3000, 1000);
  resetFlightView(camera, player, look, previous, new THREE.Vector3(0, 6, 14), new THREE.Vector3(0, 2.3, -14));
  camera.updateMatrixWorld();
  const playerInView = player.position.clone().project(camera);
  assert.ok(Math.abs(playerInView.x) < 1 && Math.abs(playerInView.y) < 1 && playerInView.z < 1, 'player is within the camera view');
  assert.ok(previous.equals(player.position), 'teleport does not register as a drift');
  const bytes = readFileSync('public/assets/death-star.glb');
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  gltf.scene.position.sub(center);
  const star = new THREE.Group();
  star.add(gltf.scene);
  star.scale.setScalar(8000 / Math.max(size.x, size.y, size.z));
  star.position.set(0, -1800, -8500);
  star.updateMatrixWorld(true);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  assert.ok(frustum.intersectsBox(new THREE.Box3().setFromObject(star)), 'Death Star is in view');
});
