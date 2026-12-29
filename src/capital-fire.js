import * as THREE from 'three';

const station = new THREE.Vector3(0, -1800, -8500);
const stationTarget = { position: station };
const boltSpeed = 12000;

// Decorative only: effects never enter the player's collision or damage systems.
export function createCapitalFire({ getImperials, getRebels, camera = null }) {
  const group = new THREE.Group(); group.visible = false;
  const capacity = 8, plane = new THREE.PlaneGeometry(1, 1);
  const vertexShader = `varying vec2 vUv; varying vec3 vTint;
    void main() { vUv = uv; vTint = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
  function boltMaterial(core) {
    return new THREE.ShaderMaterial({ vertexShader, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      fragmentShader: `varying vec2 vUv; varying vec3 vTint;
        void main() { vec2 p = (vUv - .5) * 2.0;
          float tip = pow(max(0.0, 1.0 - p.y*p.y), .5);
          float width = ${core ? '(1.0 - smoothstep(.02, .48, abs(p.x)))' : 'exp(-p.x*p.x*4.5)'};
          gl_FragColor = vec4(vTint, ${core ? '.95' : '.38'} * width * tip); }` });
  }
  function instanced(name, geometry, material, count = capacity) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    mesh.count = 0; group.add(mesh); return mesh;
  }
  const bolts = [instanced('capital-bolt-glow', plane, boltMaterial(false)), instanced('capital-bolt-core', plane, boltMaterial(true))];
  const textureSize = 256, pixels = new Uint8Array(textureSize * textureSize * 4);
  for (let y = 0; y < textureSize; y++) for (let x = 0; x < textureSize; x++) {
    const px = (x + .5) / (textureSize / 2) - 1, py = (y + .5) / (textureSize / 2) - 1;
    const radius = Math.hypot(px, py), offset = (y * textureSize + x) * 4;
    const falloff = Math.max(0, 1 - radius), angle = Math.atan2(py, px);
    const rays = Math.pow(Math.abs(Math.cos(angle * 5)), 18);
    pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
    pixels[offset + 3] = Math.round(255 * Math.min(1, falloff * falloff + rays * falloff * .28));
  }
  const map = new THREE.DataTexture(pixels, textureSize, textureSize, THREE.RGBAFormat);
  map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  function flashMaterial(opacity) { return new THREE.MeshBasicMaterial({ map, color: 0xffffff, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }); }
  const impactsMesh = instanced('capital-impact-flashes', plane, flashMaterial(.8));
  const muzzle = instanced('capital-muzzle-flashes', plane, flashMaterial(.55));
  const sparkMesh = instanced('capital-impact-sparks', plane, flashMaterial(.8), capacity * 6);
  const shieldMaterial = new THREE.ShaderMaterial({ vertexShader, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fragmentShader: `varying vec2 vUv; varying vec3 vTint;
      void main() { float r = length((vUv - .5) * 2.0);
        float ring = exp(-pow((r - .68) / .095, 2.0));
        float center = .18 * exp(-r*r*5.0);
        gl_FragColor = vec4(vTint, .42 * (ring + center) * (1.0 - smoothstep(.86, 1.0, r))); }` });
  const ringMesh = instanced('capital-impact-rings', plane, shieldMaterial);

  const shots = Array.from({ length: capacity }, () => ({ active: false, side: '', targetType: '',
    start: new THREE.Vector3(), end: new THREE.Vector3(), position: new THREE.Vector3(), direction: new THREE.Vector3(),
    endOffset: new THREE.Vector3(), target: null, elapsed: 0, duration: 0 }));
  const impacts = Array.from({ length: capacity }, () => ({ active: false, targetType: '', position: new THREE.Vector3(),
    offset: new THREE.Vector3(), target: null, elapsed: 0 }));
  const axis = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), identity = new THREE.Quaternion(), matrix = new THREE.Matrix4(), basis = new THREE.Matrix4(), scale = new THREE.Vector3();
  const view = new THREE.Vector3(), right = new THREE.Vector3(), face = new THREE.Vector3();
  const impactRight = new THREE.Vector3(), impactUp = new THREE.Vector3(), sparkPosition = new THREE.Vector3();
  const red = new THREE.Color(0xff5446), green = new THREE.Color(0x74ff66), impactColor = new THREE.Color(), shieldColor = new THREE.Color(), coreColor = new THREE.Color(), white = new THREE.Color(0xffffff);
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 320);
  const ray = new THREE.Raycaster(), rayOrigin = new THREE.Vector3(), aimPoint = new THREE.Vector3(), surfaceCache = new WeakMap();
  let countdown = .35, sequence = 0;

  // Model raycasts happen only on first use of a ship pair; cached surface
  // offsets follow the gently moving frigate without repeated triangle scans.
  function surfacePoint(ship, other, out) {
    if (!ship.surfaceMeshes?.length) return false;
    let cache = surfaceCache.get(ship);
    if (!cache) { cache = new WeakMap(); surfaceCache.set(ship, cache); }
    let offset = cache.get(other);
    if (cache.has(other)) { if (!offset) return false; out.copy(ship.position).add(offset); return true; }
    for (const mesh of ship.surfaceMeshes) mesh.updateWorldMatrix(true, true);
    for (const y of [0, .08, -.08, .16, -.16]) {
      aimPoint.copy(ship.position); aimPoint.y += ship.size * y;
      rayOrigin.copy(other.position); ray.set(rayOrigin, direction.subVectors(aimPoint, rayOrigin).normalize());
      const hits = ray.intersectObjects(ship.surfaceMeshes, true);
      const hit = hits.find(item => ship.surfaceInstanceId === undefined || !item.object.isInstancedMesh || item.instanceId === ship.surfaceInstanceId);
      if (!hit) continue;
      out.copy(hit.point); offset = out.clone().sub(ship.position); cache.set(other, offset); return true;
    }
    cache.set(other, null); return false;
  }
  function reset() {
    shots.forEach(shot => { shot.active = false; }); impacts.forEach(impact => { impact.active = false; });
    [...bolts, impactsMesh, muzzle, sparkMesh, ringMesh].forEach(mesh => { mesh.count = 0; }); countdown = .35; sequence = 0;
  }
  function fire() {
    const imperials = getImperials(), rebels = getRebels();
    if (!imperials.length || !rebels.length) return;
    const shot = shots.find(item => !item.active); if (!shot) return;
    const pattern = sequence % 3, cycle = Math.floor(sequence / 3); sequence++;
    const source = pattern === 0 ? imperials[cycle % imperials.length] : rebels[(cycle + pattern - 1) % rebels.length];
    const target = pattern === 0 ? rebels[cycle % rebels.length] : pattern === 1 ? imperials[cycle % imperials.length] : stationTarget;
    shot.side = pattern === 0 ? 'imperial' : 'rebel';
    shot.targetType = pattern === 0 ? 'rebel' : pattern === 1 ? 'imperial' : 'station';
    if (!surfacePoint(source, target, shot.start)) {
      if (source.surfaceMeshes?.length) return;
      shot.start.copy(source.position); direction.subVectors(target.position, source.position).normalize();
      shot.start.addScaledVector(direction, source.size * .24); shot.start.y += source.size * .1;
    }
    if (target === stationTarget) {
      direction.subVectors(source.position, station).normalize(); shot.end.copy(station).addScaledVector(direction, 4010);
    } else if (!surfacePoint(target, source, shot.end)) {
      if (target.surfaceMeshes?.length) return;
      direction.subVectors(target.position, source.position).normalize();
      shot.end.copy(target.position).addScaledVector(direction, -target.size * .23); shot.end.y += target.size * .1;
    }
    shot.target = target === stationTarget ? null : target;
    if (shot.target) shot.endOffset.subVectors(shot.end, shot.target.position);
    shot.direction.subVectors(shot.end, shot.start).normalize();
    shot.duration = Math.max(.001, shot.start.distanceTo(shot.end) / boltSpeed);
    shot.elapsed = 0; shot.position.copy(shot.start); shot.justFired = true; shot.active = true;
  }
  function update(time, delta) {
    const dt = Math.min(Math.max(delta, 0), .1);
    if (camera) { camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
    countdown -= dt; if (countdown <= 0) { fire(); countdown += 1.05; }
    let shotCount = 0, impactCount = 0, muzzleCount = 0, sparkCount = 0;
    for (const shot of shots) {
      if (!shot.active) continue;
      if (shot.target) shot.end.copy(shot.target.position).add(shot.endOffset);
      shot.direction.subVectors(shot.end, shot.start).normalize();
      shot.elapsed += shot.justFired ? Math.min(dt, shot.duration * .5) : dt; shot.justFired = false;
      if (shot.elapsed >= shot.duration) {
        shot.active = false; const impact = impacts.find(item => !item.active);
        if (impact) {
          impact.active = true; impact.elapsed = 0; impact.targetType = shot.targetType; impact.target = shot.target;
          impact.position.copy(shot.end); if (impact.target) impact.offset.subVectors(impact.position, impact.target.position);
        }
        continue;
      }
      const progress = shot.elapsed / shot.duration;
      shot.position.copy(shot.start).lerp(shot.end, progress); sphere.center.copy(shot.position);
      if (camera && !frustum.intersectsSphere(sphere)) continue;
      if (camera) {
        view.subVectors(camera.position, shot.position).normalize(); right.crossVectors(shot.direction, view).normalize();
        if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
        face.crossVectors(right, shot.direction).normalize(); rotation.setFromRotationMatrix(basis.makeBasis(right, shot.direction, face));
      } else rotation.setFromUnitVectors(axis, shot.direction);
      const color = shot.side === 'imperial' ? green : red;
      const length = Math.min(480, shot.start.distanceTo(shot.end) * Math.min(progress, 1 - progress) * 2);
      for (let i = 0; i < bolts.length; i++) {
        scale.set(i ? 36 : 110, length * (i ? 1 : 1.13), 1); matrix.compose(shot.position, rotation, scale);
        bolts[i].setMatrixAt(shotCount, matrix); bolts[i].setColorAt(shotCount, i ? coreColor.copy(color).lerp(white, .65) : color);
      }
      if (shot.elapsed < .15) {
        rotation.copy(camera?.quaternion ?? identity); scale.setScalar(80 + (1 - shot.elapsed / .15) * 100);
        matrix.compose(shot.start, rotation, scale); muzzle.setMatrixAt(muzzleCount, matrix); muzzle.setColorAt(muzzleCount++, color);
      }
      shotCount++;
    }
    for (const impact of impacts) {
      if (!impact.active) continue;
      if (impact.target) impact.position.copy(impact.target.position).add(impact.offset);
      impact.elapsed += dt; if (impact.elapsed >= .9) { impact.active = false; continue; }
      sphere.center.copy(impact.position); if (camera && !frustum.intersectsSphere(sphere)) continue;
      const progress = impact.elapsed / .9, brightness = Math.sin(Math.PI * progress);
      impactColor.setRGB(1, .34 + .35 * (1 - progress), .08).multiplyScalar(brightness);
      shieldColor.setRGB(.2, .65, 1).multiplyScalar(brightness * .7);
      scale.setScalar(100 + 220 * progress); rotation.copy(camera?.quaternion ?? identity);
      matrix.compose(impact.position, rotation, scale); impactsMesh.setMatrixAt(impactCount, matrix); impactsMesh.setColorAt(impactCount, impactColor);
      scale.setScalar(80 + 180 * progress); matrix.compose(impact.position, rotation, scale);
      ringMesh.setMatrixAt(impactCount, matrix); ringMesh.setColorAt(impactCount, impact.targetType === 'station' ? impactColor : shieldColor);
      impactRight.set(1, 0, 0).applyQuaternion(rotation); impactUp.set(0, 1, 0).applyQuaternion(rotation);
      for (let i = 0; i < 6; i++) {
        const angle = i * 2.399963 + impact.position.x * .003, distance = (45 + (i % 3) * 35) * progress;
        sparkPosition.copy(impact.position).addScaledVector(impactRight, Math.cos(angle) * distance).addScaledVector(impactUp, Math.sin(angle) * distance);
        scale.setScalar((20 + (i % 3) * 6) * (1 - progress * .65)); matrix.compose(sparkPosition, rotation, scale);
        sparkMesh.setMatrixAt(sparkCount, matrix); sparkMesh.setColorAt(sparkCount++, impactColor);
      }
      impactCount++;
    }
    for (const [mesh, count] of [[bolts[0], shotCount], [bolts[1], shotCount], [impactsMesh, impactCount], [ringMesh, impactCount], [sparkMesh, sparkCount], [muzzle, muzzleCount]]) {
      mesh.count = count; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    }
  }
  reset(); return { group, update, reset, shots, impacts };
}
