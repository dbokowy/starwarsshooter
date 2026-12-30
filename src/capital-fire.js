import * as THREE from 'three';

const station = new THREE.Vector3(0, -1800, -8500);
const stationTarget = { position: station };
const boltSpeed = 12600;
// 30% fewer shots per second than the previous 0.2-second interval.
const fireInterval = .2 / .7;
const stationFireInterval = 2.4;
const surfaceSamples = [[0, 0], [.1, 0], [-.1, 0], [0, .1], [0, -.1],
  [.16, .08], [-.16, -.08], [.16, -.08], [-.16, .08], [0, .16], [0, -.16]];
function impactNoise(n, seed) { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); }

// Decorative only: effects never enter the player's collision or damage systems.
export function createCapitalFire({ getImperials, getRebels, camera = null, onShipExplosion = () => {} }) {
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
    const falloff = Math.max(0, 1 - radius);
    // Uneven, soft ejecta instead of a symmetric star-shaped flash.
    const detail = .56 + .23 * Math.sin(px * 12 + Math.sin(py * 8) * 2.1) + .18 * Math.sin(py * 15 - px * 5);
    pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
    pixels[offset + 3] = Math.round(255 * Math.min(1, Math.exp(-radius * radius * 2.4) * falloff * (.38 + .62 * detail)));
  }
  const map = new THREE.DataTexture(pixels, textureSize, textureSize, THREE.RGBAFormat);
  map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  function flashMaterial(opacity) { return new THREE.MeshBasicMaterial({ map, color: 0xffffff, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }); }
  const impactsMesh = instanced('capital-impact-flashes', plane, flashMaterial(.8));
  const muzzle = instanced('capital-muzzle-flashes', plane, flashMaterial(.55));
  const sparkMesh = instanced('capital-impact-sparks', plane, flashMaterial(.8), capacity * 6);
  const smokeMaterial = new THREE.ShaderMaterial({ vertexShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { map: { value: map } }, fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vTint;
      void main() { float alpha = texture2D(map, vUv).a * vTint.r * .36;
        gl_FragColor = vec4(vec3(.20, .21, .22), alpha); }` });
  const smokeMesh = instanced('capital-impact-smoke', plane, smokeMaterial);
  const shieldMaterial = new THREE.ShaderMaterial({ vertexShader, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fragmentShader: `varying vec2 vUv; varying vec3 vTint;
      void main() { float r = length((vUv - .5) * 2.0);
        vec2 p = (vUv - .5) * 2.0;
        float ripple = sin(p.x * 17.0 + sin(p.y * 11.0) * 2.0) * .035;
        float ring = exp(-pow((r - .63 + ripple) / .14, 2.0));
        float broken = .55 + .25 * sin(p.x * 11.0 + p.y * 7.0) + .2 * sin(p.y * 17.0 - p.x * 4.0);
        float center = .12 * exp(-r*r*5.0);
        gl_FragColor = vec4(vTint, .04 * (ring * broken + center) * (1.0 - smoothstep(.86, 1.0, r))); }` });
  const ringMesh = instanced('capital-impact-rings', plane, shieldMaterial);

  const shots = Array.from({ length: capacity }, () => ({ active: false, side: '', sourceType: '', targetType: '',
    start: new THREE.Vector3(), end: new THREE.Vector3(), position: new THREE.Vector3(), direction: new THREE.Vector3(),
    endOffset: new THREE.Vector3(), target: null, elapsed: 0, duration: 0 }));
  const impacts = Array.from({ length: capacity }, () => ({ active: false, targetType: '', position: new THREE.Vector3(),
    offset: new THREE.Vector3(), target: null, elapsed: 0 }));
  const axis = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), sparkRotation = new THREE.Quaternion(), identity = new THREE.Quaternion(), planeNormal = new THREE.Vector3(0, 0, 1), matrix = new THREE.Matrix4(), basis = new THREE.Matrix4(), scale = new THREE.Vector3();
  const view = new THREE.Vector3(), right = new THREE.Vector3(), face = new THREE.Vector3();
  const impactRight = new THREE.Vector3(), impactUp = new THREE.Vector3(), sparkPosition = new THREE.Vector3();
  const red = new THREE.Color(0xff5446), green = new THREE.Color(0x74ff66), impactColor = new THREE.Color(), shieldColor = new THREE.Color(), coreColor = new THREE.Color(), white = new THREE.Color(0xffffff);
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 320);
  const ray = new THREE.Raycaster(), rayOrigin = new THREE.Vector3(), aimPoint = new THREE.Vector3(), surfaceCache = new WeakMap();
  const inverseOrientation = new THREE.Quaternion();
  const approach = new THREE.Vector3(), surfaceRight = new THREE.Vector3(), surfaceUp = new THREE.Vector3();
  let countdown = .35, stationCountdown = 1.55, sequence = 0, stationSequence = 0, shipImpactCount = 0, impactSequence = 0;

  function localOffset(out, point, ship) {
    out.copy(point).sub(ship.position);
    if (ship.orientation) out.applyQuaternion(inverseOrientation.copy(ship.orientation).invert());
    return out;
  }
  function worldPoint(out, offset, ship) {
    out.copy(offset);
    if (ship.orientation) out.applyQuaternion(ship.orientation);
    return out.add(ship.position);
  }

  // Discover a few actual hull points gradually, then cycle through the cached
  // offsets. This avoids repeated triangle scans and keeps impacts on the hull.
  function surfacePoint(ship, other, out) {
    if (!ship.surfaceMeshes?.length) return false;
    let cache = surfaceCache.get(ship);
    if (!cache) { cache = new WeakMap(); surfaceCache.set(ship, cache); }
    let points = cache.get(other);
    if (!points) { points = { offsets: [], sample: 0, cursor: 0 }; cache.set(other, points); }
    if (points.sample < surfaceSamples.length) {
      for (const mesh of ship.surfaceMeshes) mesh.updateWorldMatrix(true, true);
      approach.subVectors(ship.position, other.position).normalize();
      surfaceRight.crossVectors(approach, axis);
      if (surfaceRight.lengthSq() < 1e-8) surfaceRight.set(1, 0, 0);
      surfaceRight.normalize(); surfaceUp.crossVectors(surfaceRight, approach).normalize();
      // If the centre misses, try a few nearby rays immediately; subsequent
      // shots need at most one new ray each, so work is spread across frames.
      const attempts = points.offsets.length ? 1 : 5;
      for (let i = 0; i < attempts && points.sample < surfaceSamples.length; i++) {
        const [x, y] = surfaceSamples[points.sample++];
        aimPoint.copy(ship.position).addScaledVector(surfaceRight, ship.size * x).addScaledVector(surfaceUp, ship.size * y);
        rayOrigin.copy(other.position); ray.set(rayOrigin, direction.subVectors(aimPoint, rayOrigin).normalize());
        const hits = ray.intersectObjects(ship.surfaceMeshes, true);
        const hit = hits.find(item => ship.surfaceInstanceId === undefined || !item.object.isInstancedMesh || item.instanceId === ship.surfaceInstanceId);
        if (!hit) continue;
        const offset = localOffset(new THREE.Vector3(), hit.point, ship);
        if (points.offsets.every(existing => existing.distanceToSquared(offset) > ship.size * ship.size * .0004)) points.offsets.push(offset);
        break;
      }
    }
    if (!points.offsets.length) return false;
    worldPoint(out, points.offsets[points.cursor++ % points.offsets.length], ship);
    return true;
  }
  function reset() {
    shots.forEach(shot => { shot.active = false; }); impacts.forEach(impact => { impact.active = false; });
    [...bolts, impactsMesh, muzzle, sparkMesh, ringMesh, smokeMesh].forEach(mesh => { mesh.count = 0; }); countdown = .35; stationCountdown = 1.55; sequence = 0; stationSequence = 0; shipImpactCount = 0; impactSequence = 0;
  }
  function launch(shot, target) {
    shot.target = target === stationTarget ? null : target;
    if (shot.target) localOffset(shot.endOffset, shot.end, shot.target);
    shot.direction.subVectors(shot.end, shot.start).normalize();
    shot.duration = Math.max(.001, shot.start.distanceTo(shot.end) / boltSpeed);
    shot.elapsed = 0; shot.position.copy(shot.start); shot.justFired = true; shot.active = true;
  }
  function fire() {
    const imperials = getImperials(), rebels = getRebels();
    if (!imperials.length || !rebels.length) return;
    const shot = shots.find(item => !item.active); if (!shot) return;
    const pattern = sequence % 3, cycle = Math.floor(sequence / 3); sequence++;
    const source = pattern === 0 ? imperials[cycle % imperials.length] : rebels[(cycle + pattern - 1) % rebels.length];
    const target = pattern === 0 ? rebels[(cycle + Math.floor(cycle / imperials.length)) % rebels.length]
      : pattern === 1 ? imperials[(cycle + Math.floor(cycle / rebels.length)) % imperials.length] : stationTarget;
    shot.side = pattern === 0 ? 'imperial' : 'rebel';
    shot.sourceType = 'ship';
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
    launch(shot, target);
  }
  function fireFromStation() {
    const imperials = getImperials(), rebels = getRebels();
    if (!imperials.length || !rebels.length) return;
    const shot = shots.find(item => !item.active); if (!shot) return;
    const target = rebels[stationSequence++ % rebels.length];
    if (!surfacePoint(target, stationTarget, shot.end)) {
      if (target.surfaceMeshes?.length) return;
      direction.subVectors(target.position, station).normalize();
      shot.end.copy(target.position).addScaledVector(direction, -target.size * .23); shot.end.y += target.size * .1;
    }
    direction.subVectors(shot.end, station).normalize();
    shot.start.copy(station).addScaledVector(direction, 4010);
    shot.side = 'imperial'; shot.sourceType = 'station'; shot.targetType = 'rebel';
    launch(shot, target);
  }
  function update(time, delta) {
    const dt = Math.min(Math.max(delta, 0), .1);
    if (camera) { camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
    countdown -= dt; if (countdown <= 0) { fire(); countdown += fireInterval; }
    stationCountdown -= dt; if (stationCountdown <= 0) { fireFromStation(); stationCountdown += stationFireInterval; }
    let shotCount = 0, impactCount = 0, muzzleCount = 0, sparkCount = 0;
    for (const shot of shots) {
      if (!shot.active) continue;
      if (shot.target) worldPoint(shot.end, shot.endOffset, shot.target);
      shot.direction.subVectors(shot.end, shot.start).normalize();
      shot.elapsed += shot.justFired ? Math.min(dt, shot.duration * .5) : dt; shot.justFired = false;
      if (shot.elapsed >= shot.duration) {
        shot.active = false; const impact = impacts.find(item => !item.active);
        if (impact) {
          impact.active = true; impact.elapsed = 0; impact.targetType = shot.targetType; impact.target = shot.target; impact.seed = ++impactSequence;
          impact.position.copy(shot.end); if (impact.target) localOffset(impact.offset, impact.position, impact.target);
          if (shot.target && ++shipImpactCount % 10 === 0) onShipExplosion(impact.position, shot.target);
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
      if (impact.target) worldPoint(impact.position, impact.offset, impact.target);
      impact.elapsed += dt; if (impact.elapsed >= .9) { impact.active = false; continue; }
      sphere.center.copy(impact.position); if (camera && !frustum.intersectsSphere(sphere)) continue;
      const progress = impact.elapsed / .9;
      const brightness = (.9 * Math.exp(-12 * progress) + .16 * Math.exp(-2.2 * progress)) * (1 - THREE.MathUtils.smoothstep(progress, .7, 1));
      const smokeFade = (1 - Math.exp(-progress * 12)) * (1 - THREE.MathUtils.smoothstep(progress, .45, 1));
      impactColor.setRGB(1, .97, .90).multiplyScalar(brightness);
      shieldColor.setRGB(.42, .52, .6).multiplyScalar(brightness * .35);
      rotation.copy(camera?.quaternion ?? identity);
      scale.setScalar(135 + 280 * progress); matrix.compose(impact.position, rotation, scale);
      smokeMesh.setMatrixAt(impactCount, matrix); smokeMesh.setColorAt(impactCount, coreColor.setRGB(smokeFade, smokeFade, smokeFade));
      scale.setScalar(100 + 220 * progress);
      matrix.compose(impact.position, rotation, scale); impactsMesh.setMatrixAt(impactCount, matrix); impactsMesh.setColorAt(impactCount, impactColor);
      scale.setScalar(80 + 180 * progress); matrix.compose(impact.position, rotation, scale);
      ringMesh.setMatrixAt(impactCount, matrix); ringMesh.setColorAt(impactCount, impact.targetType === 'station' ? impactColor : shieldColor);
      impactRight.set(1, 0, 0).applyQuaternion(rotation); impactUp.set(0, 1, 0).applyQuaternion(rotation);
      for (let i = 0; i < 6; i++) {
        const angle = impactNoise(i + 1, impact.seed) * Math.PI * 2, distance = (28 + impactNoise(i + 12, impact.seed) * 150) * progress;
        sparkPosition.copy(impact.position).addScaledVector(impactRight, Math.cos(angle) * distance).addScaledVector(impactUp, Math.sin(angle) * distance);
        rotation.copy(camera?.quaternion ?? identity).multiply(sparkRotation.setFromAxisAngle(planeNormal, angle - Math.PI / 2));
        scale.set((9 + impactNoise(i + 24, impact.seed) * 10) * (1 - progress * .65), (16 + impactNoise(i + 33, impact.seed) * 16) * (1 - progress * .65), 1); matrix.compose(sparkPosition, rotation, scale);
        sparkMesh.setMatrixAt(sparkCount, matrix); sparkMesh.setColorAt(sparkCount++, impactColor);
      }
      impactCount++;
    }
    for (const [mesh, count] of [[bolts[0], shotCount], [bolts[1], shotCount], [smokeMesh, impactCount], [impactsMesh, impactCount], [ringMesh, impactCount], [sparkMesh, sparkCount], [muzzle, muzzleCount]]) {
      mesh.count = count; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    }
  }
  reset(); return { group, update, reset, shots, impacts };
}
