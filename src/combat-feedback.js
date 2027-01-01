import * as THREE from 'three';

// Shared geometry keeps the effects inexpensive even when a wave has many ships.
const shieldGeometry = new THREE.SphereGeometry(1, 40, 24);
const impactGeometry = new THREE.PlaneGeometry(1, 1);

const shieldVertex = `
varying vec3 vNormalView;
varying vec3 vView;
varying vec3 vLocal;
void main() {
  vLocal = position;
  vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vView = -viewPosition.xyz;
  gl_Position = projectionMatrix * viewPosition;
}`;
const shieldFragment = `
uniform float uProgress;
uniform float uFade;
varying vec3 vNormalView;
varying vec3 vView;
varying vec3 vLocal;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vView))), 2.0);
  float phase = vLocal.z * 0.5 + 0.5;
  float scan = exp(-pow((phase - (uProgress * 1.5 - 0.25)) * 10.0, 2.0));
  float alpha = uFade * (0.025 + rim * 0.30 + scan * 0.14);
  vec3 color = mix(vec3(0.10, 0.46, 0.82), vec3(0.58, 0.88, 1.0), clamp(rim * 0.4 + scan * 0.35, 0.0, 1.0));
  gl_FragColor = vec4(color, alpha);
}`;

export function createShieldRecharge({ root }) {
  const material = new THREE.ShaderMaterial({ vertexShader: shieldVertex, fragmentShader: shieldFragment,
    uniforms: { uProgress: { value: 0 }, uFade: { value: 0 } }, transparent: true,
    depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.FrontSide, fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(shieldGeometry, material);
  mesh.name = 'shield-recharge-pulse'; mesh.scale.set(9.5, 4.2, 10.2); mesh.visible = false; mesh.renderOrder = 45; root.add(mesh);
  let targetModel = null;
  const modelCenter = new THREE.Vector3(), modelHalfSize = new THREE.Vector3();
  function syncModel() {
    if (!targetModel) return;
    mesh.position.copy(modelCenter).multiply(targetModel.scale).applyQuaternion(targetModel.quaternion).add(targetModel.position);
    mesh.quaternion.copy(targetModel.quaternion);
    mesh.scale.copy(modelHalfSize).multiply(targetModel.scale);
  }
  function attachModel(model) {
    model.updateWorldMatrix(true, true);
    const inverse = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const transform = new THREE.Matrix4(), bounds = new THREE.Box3(), part = new THREE.Box3();
    model.traverse(object => {
      if (!object.isMesh || object === mesh || !object.geometry?.attributes.position) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      if (!object.geometry.boundingBox || object.geometry.boundingBox.isEmpty()) return;
      transform.multiplyMatrices(inverse, object.matrixWorld);
      bounds.union(part.copy(object.geometry.boundingBox).applyMatrix4(transform));
    });
    if (bounds.isEmpty()) return;
    bounds.getCenter(modelCenter);
    bounds.getSize(modelHalfSize).multiplyScalar(.6);
    targetModel = model;
    syncModel();
  }
  const duration = 1.1; let elapsed = duration;
  function trigger() { syncModel(); elapsed = 0; material.uniforms.uProgress.value = 0; material.uniforms.uFade.value = 0; mesh.visible = true; }
  function reset() { elapsed = duration; material.uniforms.uFade.value = 0; mesh.visible = false; }
  function update(delta) {
    if (!mesh.visible) return;
    syncModel();
    elapsed += Math.max(0, Number.isFinite(delta) ? delta : 0);
    const progress = Math.min(1, elapsed / duration);
    material.uniforms.uProgress.value = progress;
    material.uniforms.uFade.value = Math.min(1, progress / .12) * (1 - THREE.MathUtils.smoothstep(progress, .63, 1));
    if (progress >= 1) reset();
  }
  return { mesh, attachModel, trigger, update, reset };
}

const impactVertex = `
uniform float uSize;
uniform float uDepthBias;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 origin = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  origin.z += uDepthBias;
  origin.xy += position.xy * uSize;
  gl_Position = projectionMatrix * origin;
}`;
const impactFragment = `
uniform float uProgress;
uniform float uShield;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float angle = atan(p.y, p.x);
  float fade = 1.0 - smoothstep(0.45, 1.0, uProgress);
  float flash = exp(-r * r * 32.0) * (1.0 - smoothstep(0.0, 0.42, uProgress));
  float ringRadius = 0.12 + uProgress * 0.55;
  float ring = exp(-pow((r - ringRadius) * 18.0, 2.0)) * (1.0 - uProgress) * mix(0.32, 0.68, uShield);
  float spokes = pow(max(0.0, cos(angle * 7.0 + 0.5)), 18.0) * (1.0 - smoothstep(0.12, 0.7, r)) * smoothstep(0.05, 0.18, r);
  float sparks = spokes * (1.0 - smoothstep(0.05, 0.6, uProgress)) * mix(0.30, 0.12, uShield);
  vec3 base = mix(vec3(1.0, 0.42, 0.12), vec3(0.18, 0.68, 1.0), uShield);
  vec3 color = mix(base, vec3(1.0, 0.97, 0.87), clamp(flash * 1.3, 0.0, 1.0));
  float alpha = clamp((flash * 1.3 + ring + sparks) * fade, 0.0, 0.95);
  gl_FragColor = vec4(color, alpha);
}`;

export function createEnemyImpact({ root, radius }) {
  const safeRadius = Math.max(2, Number.isFinite(radius) ? radius : 6);
  const material = new THREE.ShaderMaterial({ vertexShader: impactVertex, fragmentShader: impactFragment,
    uniforms: { uProgress: { value: 0 }, uShield: { value: 0 }, uSize: { value: safeRadius * 2.2 }, uDepthBias: { value: safeRadius * .8 } },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(impactGeometry, material);
  mesh.name = 'enemy-laser-impact'; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 40; root.add(mesh);
  const local = new THREE.Vector3(); const duration = .32; let elapsed = duration, faceCamera = false;
  function trigger(worldPoint, shielded) {
    elapsed = 0; material.uniforms.uProgress.value = 0; material.uniforms.uShield.value = shielded ? 1 : 0;
    faceCamera = !worldPoint;
    if (worldPoint) { root.updateWorldMatrix(true, false); mesh.position.copy(root.worldToLocal(local.copy(worldPoint))); }
    mesh.visible = true;
  }
  function update(delta, camera) {
    if (!mesh.visible) return;
    if (faceCamera && camera) {
      root.updateWorldMatrix(true, false); camera.getWorldPosition(local); root.worldToLocal(local);
      if (local.lengthSq() > 1e-8) mesh.position.copy(local.normalize().multiplyScalar(safeRadius * .65));
      faceCamera = false;
    }
    elapsed += Math.max(0, Number.isFinite(delta) ? delta : 0);
    const progress = Math.min(1, elapsed / duration); material.uniforms.uProgress.value = progress;
    if (progress >= 1) mesh.visible = false;
  }
  function dispose() { root.remove(mesh); material.dispose(); }
  return { mesh, trigger, update, dispose };
}
