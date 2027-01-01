import * as THREE from 'three';

// Static spatial hash of the actual rendered wreck and attached fragments.
// The separate instanced debris field keeps its own bounded collision shapes.
export function* createWreckColliderSteps(model, { cellSize = 80, minSampleStep = 2, includeMesh = () => true } = {}) {
  model.updateWorldMatrix(true, true);
  const hull = model;
  const meshes = [];
  hull.traverse(node => { if (node.isMesh && node.geometry?.attributes.position && includeMesh(node)) meshes.push(node); });
  let capacity = 0;
  for (const mesh of meshes) capacity += Math.floor((mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3);
  const vertices = new Float32Array(capacity * 9), buckets = new Map(), large = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), triangle = new THREE.Triangle();
  const key = (x, y, z) => `${x},${y},${z}`;
  let count = 0;
  for (const mesh of meshes) {
    const geometry = mesh.geometry, position = geometry.attributes.position, index = geometry.index;
    const n = index?.count ?? position.count;
    for (let i = 0; i + 2 < n; i += 3) {
      a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
      const base = count * 9;
      vertices[base]=a.x; vertices[base+1]=a.y; vertices[base+2]=a.z;
      vertices[base+3]=b.x; vertices[base+4]=b.y; vertices[base+5]=b.z;
      vertices[base+6]=c.x; vertices[base+7]=c.y; vertices[base+8]=c.z;
      const x0 = Math.floor(Math.min(a.x,b.x,c.x) / cellSize), x1 = Math.floor(Math.max(a.x,b.x,c.x) / cellSize);
      const y0 = Math.floor(Math.min(a.y,b.y,c.y) / cellSize), y1 = Math.floor(Math.max(a.y,b.y,c.y) / cellSize);
      const z0 = Math.floor(Math.min(a.z,b.z,c.z) / cellSize), z1 = Math.floor(Math.max(a.z,b.z,c.z) / cellSize);
      if ((x1-x0+1)*(y1-y0+1)*(z1-z0+1) > 256) large.push(count);
      else for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) for (let z=z0;z<=z1;z++) {
        const k=key(x,y,z); let entries=buckets.get(k);
        if (!entries) { entries=[]; buckets.set(k,entries); }
        entries.push(count);
      }
      count++;
      if (count % 4096 === 0) yield;
    }
  }
  const bounds = new THREE.Box3().setFromObject(hull), search = new THREE.Box3(), seen = new Uint32Array(count);
  const direction = new THREE.Vector3(), ray = new THREE.Ray(), hit = new THREE.Vector3(), point = new THREE.Vector3(), closest = new THREE.Vector3();
  let stamp = 0;
  function hitSegment(from, to, radius = 0) {
    const r = Math.max(0, radius), length = direction.subVectors(to, from).length();
    search.min.copy(from).min(to); search.max.copy(from).max(to); search.expandByScalar(r);
    if (!bounds.intersectsBox(search)) return false;
    if (++stamp >= 0xffffffff) { seen.fill(0); stamp = 1; }
    const x0=Math.floor(search.min.x/cellSize), x1=Math.floor(search.max.x/cellSize);
    const y0=Math.floor(search.min.y/cellSize), y1=Math.floor(search.max.y/cellSize);
    const z0=Math.floor(search.min.z/cellSize), z1=Math.floor(search.max.z/cellSize);
    if (length > 1e-10) ray.set(from, direction.multiplyScalar(1/length));
    const intersects = id => {
      if (seen[id] === stamp) return false;
      seen[id]=stamp;
      const i=id*9; a.fromArray(vertices,i); b.fromArray(vertices,i+3); c.fromArray(vertices,i+6);
      if (length > 1e-10 && ray.intersectTriangle(a,b,c,false,hit) && hit.distanceToSquared(from) <= length*length) return true;
      if (!r) return false;
      // Only sample the portion of the path close to this triangle; otherwise
      // a long swept movement can repeat the distance test thousands of times.
      let near=0, far=1;
      for (const axis of ['x','y','z']) {
        const low=Math.min(a[axis],b[axis],c[axis])-r, high=Math.max(a[axis],b[axis],c[axis])+r;
        const delta=to[axis]-from[axis];
        if (Math.abs(delta)<1e-12) { if (from[axis]<low || from[axis]>high) return false; continue; }
        let t0=(low-from[axis])/delta, t1=(high-from[axis])/delta;
        if (t0>t1) [t0,t1]=[t1,t0];
        near=Math.max(near,t0);far=Math.min(far,t1);
        if (near>far) return false;
      }
      triangle.set(a,b,c);
      const steps=Math.max(1,Math.ceil(length*(far-near)/Math.max(r,minSampleStep)));
      for (let step=0;step<=steps;step++) {
        point.lerpVectors(from,to,near+(far-near)*step/steps); triangle.closestPointToPoint(point,closest);
        if (closest.distanceToSquared(point) <= r*r) return true;
      }
      return false;
    };
    for (const id of large) if (intersects(id)) return true;
    for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) for (let z=z0;z<=z1;z++) {
      const entries=buckets.get(key(x,y,z));
      if (entries) for (const id of entries) if (intersects(id)) return true;
    }
    return false;
  }
  return { hitSegment, triangleCount: count, cellCount: buckets.size, largeTriangleCount: large.length };
}

export function createWreckCollider(model, options) {
  const steps = createWreckColliderSteps(model, options);
  let step;
  do { step = steps.next(); } while (!step.done);
  return step.value;
}
