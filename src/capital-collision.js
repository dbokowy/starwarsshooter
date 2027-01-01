import * as THREE from 'three';
import { createWreckColliderSteps } from './wreck-collision.js';

// Geometry is indexed once in local coordinates and shared by matching ships.
// Only transforms and nearby grid cells need to be examined during flight.
export function createCapitalCollisions({getShips}) {
  const previous = new Map(), shipCache = new WeakMap(), colliders = new WeakMap(), ships = [];
  const instance = new THREE.Matrix4(), inverseMatrix = new THREE.Matrix4();
  const segment = new THREE.Line3(), closest = new THREE.Vector3(), adjusted = new THREE.Vector3();
  const localFrom = new THREE.Vector3(), localTo = new THREE.Vector3(), dimensions = new THREE.Vector3();
  const inverse = new THREE.Quaternion(), search = new THREE.Box3();
  const material = new THREE.MeshBasicMaterial();
  const stats = {narrowPhase: 0, geometryCount: 0, triangleCount: 0, cellCount: 0};
  let frame = 0;
  function entriesFor(ship) {
    let record = shipCache.get(ship);
    if (!record) {
      const entries = [];
      for (const root of ship.surfaceMeshes) root.traverseVisible(node => {
        if (node.isMesh && node.geometry?.attributes.position && node.material)
          entries.push({mesh:node, box:new THREE.Box3(), matrix:new THREE.Matrix4()});
      });
      record = {entries, frame:-1};shipCache.set(ship,record);
    }
    return record;
  }
  async function prepare({isActive=()=>true, yieldNow=()=>new Promise(resolve=>setTimeout(resolve,0))}={}) {
    const geometries = new Set();
    for (const ship of getShips() || []) {
      if (!ship?.surfaceMeshes?.length) continue;
      for (const {mesh} of entriesFor(ship).entries) geometries.add(mesh.geometry);
    }
    for (const geometry of geometries) {
      if (!isActive()) return false;
      if (colliders.has(geometry)) continue;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      geometry.boundingBox.getSize(dimensions);
      const size=Math.max(dimensions.x,dimensions.y,dimensions.z,1e-6);
      const steps=createWreckColliderSteps(new THREE.Mesh(geometry,material),{cellSize:size/20,minSampleStep:size*1e-5});
      let step;
      do {
        if (!isActive()) return false;
        step=steps.next();
        if (!step.done) await yieldNow();
      } while (!step.done);
      colliders.set(geometry,step.value);
      stats.geometryCount++;stats.triangleCount+=step.value.triangleCount;stats.cellCount+=step.value.cellCount;
    }
    return isActive();
  }
  function snapshot() {
    frame++;ships.length = 0;
    const active = getShips() || [], live = new Set(active);
    for (const key of previous.keys()) if (!live.has(key)) previous.delete(key);
    for (const ship of active) {
      if (!ship?.position || !ship?.orientation || !ship?.surfaceMeshes?.length) continue;
      ships.push(ship);
      let state = previous.get(ship);
      if (!state) {state = {position: new THREE.Vector3(), orientation: new THREE.Quaternion()};previous.set(ship,state);}
      state.position.copy(ship.position);state.orientation.copy(ship.orientation);
    }
  }
  function shipMeshes(ship) {
    const record = entriesFor(ship);
    if (record.frame !== frame) {
      record.frame = frame;
      for (const entry of record.entries) {
        const mesh=entry.mesh;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        mesh.updateWorldMatrix(true,false);entry.matrix.copy(mesh.matrixWorld);
        if (mesh.isInstancedMesh) {
          if (!Number.isInteger(ship.surfaceInstanceId) || ship.surfaceInstanceId >= mesh.count) {entry.box.makeEmpty();continue;}
          mesh.getMatrixAt(ship.surfaceInstanceId,instance);entry.matrix.multiply(instance);
        }
        entry.box.copy(mesh.geometry.boundingBox).applyMatrix4(entry.matrix);
      }
    }
    return record.entries;
  }
  function hitSegment(from, to, radius=0) {
    const r=Math.max(0,Number.isFinite(radius)?radius:0);
    for (const ship of ships) {
      const state=previous.get(ship);
      // Transform the old fighter position into the ship's current frame.
      adjusted.copy(from).sub(state.position).applyQuaternion(inverse.copy(state.orientation).invert()).applyQuaternion(ship.orientation).add(ship.position);
      segment.set(adjusted,to);segment.closestPointToPoint(ship.position,true,closest);
      const broad=Math.max(0,ship.size || 0)*.9+r;
      if (closest.distanceToSquared(ship.position)>broad*broad) continue;
      search.min.copy(adjusted).min(to).addScalar(-r);search.max.copy(adjusted).max(to).addScalar(r);
      for (const entry of shipMeshes(ship)) {
        if (!entry.box.intersectsBox(search)) continue;
        const collider=colliders.get(entry.mesh.geometry);if (!collider) continue;
        const e=entry.matrix.elements;
        const minScale=Math.min(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
        if (minScale<1e-12) continue;
        inverseMatrix.copy(entry.matrix).invert();
        localFrom.copy(adjusted).applyMatrix4(inverseMatrix);localTo.copy(to).applyMatrix4(inverseMatrix);
        stats.narrowPhase++;
        if(collider.hitSegment(localFrom,localTo,r/minScale))return true;
      }
    }
    return false;
  }
  return {prepare,snapshot,hitSegment,stats};
}
