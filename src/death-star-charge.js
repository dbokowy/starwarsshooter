import * as THREE from 'three';

// A separate decorative overlay: eight dim emitter lights, no beam or damage.
export function createDeathStarCharge({ backdrop, model }) {
  const dish = model.getObjectByName('DeathStar_misa001');
  if (!dish) return null;
  backdrop.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(dish);
  const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
  const ray = new THREE.Raycaster(), direction = new THREE.Vector3(0, 0, -1), positions = [], phases = [];
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    for (const fraction of [.36, .31, .26]) {
      const origin = new THREE.Vector3(center.x + Math.cos(angle) * size.x * fraction,
        center.y + Math.sin(angle) * size.y * fraction, bounds.max.z + Math.max(size.x, size.y));
      ray.set(origin, direction);
      const hit = ray.intersectObject(model, true)[0];
      if (!hit || hit.object !== dish) continue;
      const position = backdrop.worldToLocal(hit.point.clone().add(new THREE.Vector3(0, 0, Math.min(20, size.x * .004))));
      positions.push(position.x, position.y, position.z); phases.push(i * .83); break;
    }
  }
  if (!positions.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('phase', new THREE.Float32BufferAttribute(phases, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, viewportHeight: { value: 720 } },
    vertexShader: `uniform float time; uniform float viewportHeight; attribute float phase; varying float intensity;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float worldScale = length(modelMatrix[0].xyz);
        intensity = .47 + .13 * sin(time * .62 + phase) + .05 * sin(time * 1.35 + phase * 1.7);
        gl_PointSize = clamp(1.6 * worldScale * projectionMatrix[1][1] * viewportHeight * .5 / max(1.0, -mv.z), 3.0, 72.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float intensity;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0);
        float core = exp(-r * r * 42.0);
        float halo = exp(-r * r * 5.0) * (1.0 - smoothstep(.65, 1.0, r));
        vec3 color = mix(vec3(.08, 1.0, .20), vec3(.82, 1.0, .78), core);
        gl_FragColor = vec4(color, intensity * (.85 * core + .38 * halo));
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, fog: false, toneMapped: false
  });
  const points = new THREE.Points(geometry, material); points.name = 'death-star-charge-points'; points.renderOrder = 20;
  const viewport = new THREE.Vector2();
  points.onBeforeRender = renderer => { renderer.getDrawingBufferSize(viewport); material.uniforms.viewportHeight.value = viewport.y; };
  const group = new THREE.Group(); group.name = 'death-star-charge'; group.add(points); backdrop.add(group);
  return { group, update(time) { material.uniforms.time.value = Number.isFinite(time) ? time : 0; },
    dispose() { group.removeFromParent(); geometry.dispose(); material.dispose(); } };
}
