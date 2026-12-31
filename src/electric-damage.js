import * as THREE from 'three';

// Small camera-facing ribbons with animated, broken paths. One shared shader
// draws each damaged object; undamaged objects allocate no geometry.
let sharedMaterial;
let effectsEnabled = true;
export function setElectricEffectsEnabled(enabled) {
  effectsEnabled = !!enabled;
  if (sharedMaterial) sharedMaterial.visible = effectsEnabled;
}
const viewport = new THREE.Vector2();
function material() {
  if (sharedMaterial) return sharedMaterial;
  sharedMaterial = new THREE.ShaderMaterial({
    uniforms: { clock: { value: 0 }, damageSeverity: { value: 1 }, independentTiming: { value: 0 }, viewport: { value: new THREE.Vector2(1280, 720) } },
    vertexShader: `
      uniform float clock; uniform float damageSeverity; uniform float independentTiming; uniform vec2 viewport;
      attribute vec3 otherEnd; attribute float side; attribute float knot; attribute float otherKnot; attribute float arcId; attribute float motionScale; attribute float timingRate; attribute float timingPhase;
      varying float vSide; varying float vFlicker;
      vec3 moveKnot(vec3 p, float n) {
        float rate = mix(1.0, timingRate, independentTiming);
        float s = floor(clock * 11.0 * rate + timingPhase * 5.0 * independentTiming) + arcId * 19.0 + n * 7.0;
        vec3 noise = vec3(sin(s * 2.71), cos(s * 3.17), sin(s * 1.91 + 3.0));
        return p + noise * motionScale;
      }
      void main() {
        vec4 a = projectionMatrix * modelViewMatrix * vec4(moveKnot(position, knot), 1.0);
        vec4 b = projectionMatrix * modelViewMatrix * vec4(moveKnot(otherEnd, otherKnot), 1.0);
        vec2 delta = (a.xy / a.w - b.xy / b.w) * viewport;
        vec2 direction = normalize(delta + vec2(0.00001));
        vec2 perpendicular = vec2(-direction.y, direction.x);
        a.xy += perpendicular * side * vec2(3.2, 3.2) / max(viewport, vec2(1.0)) * a.w;
        gl_Position = a;
        vSide = side;
        float rate = mix(1.0, timingRate, independentTiming);
        float phase = timingPhase * independentTiming;
        float interval = floor(clock * 2.0 * rate + phase * 3.0);
        float chance = fract(sin(interval * 12.9898 + arcId * 78.233) * 43758.5453);
        float arcAvailability = step(chance, mix(0.08, 1.0, clamp(damageSeverity, 0.0, 1.0)));
        vFlicker = arcAvailability * smoothstep(0.7, 0.95, sin(clock * 17.0 * rate + arcId * 7.3 + phase * 6.28) * sin(clock * 11.3 / rate + arcId * 3.1));
      }`,
    fragmentShader: `
      varying float vSide; varying float vFlicker;
      void main() {
        float core = 1.0 - abs(vSide);
        float alpha = pow(max(core, 0.0), 0.7) * vFlicker * 0.9;
        vec3 blue = mix(vec3(0.08, 0.34, 1.0), vec3(0.8, 0.95, 1.0), pow(core, 3.0));
        gl_FragColor = vec4(blue, alpha);
      }`,
    transparent: true, depthTest: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide
  });
  sharedMaterial.visible = effectsEnabled;
  return sharedMaterial;
}

function createArcMesh(size, anchors, spatial) {
  const positions = [], other = [], sides = [], knots = [], otherKnots = [], ids = [], scales = [], rates = [], phases = [];
  const pattern = [[0, 0, 0], [.12,.03,.04], [.22,-.03,.08], [.34,.04,.05], [.43,-.02,.12], [.56,.01,.09], [.70,0,.15]];
  function addVertex(point, opposite, side, knot, otherKnot, id) {
    positions.push(...point); other.push(...opposite); sides.push(side); knots.push(knot); otherKnots.push(otherKnot); ids.push(id); scales.push(size * .026);
    rates.push(.72 + .56 * (((id + 1) * .61803398875) % 1)); phases.push(((id + 1) * .754877666) % 1);
  }
  anchors.forEach((anchor, index) => {
    for (let branch = 0; branch < 2; branch++) {
      const id = index * 2 + branch, flip = branch ? -1 : 1;
      const orientation = spatial ? new THREE.Quaternion().setFromEuler(new THREE.Euler(
        Math.sin(id * 1.73) * 1.15, id * 2.399963, Math.cos(id * 1.21) * 1.1
      )) : null;
      const points = pattern.map(([x,y,z]) => {
        const point = new THREE.Vector3((x - .35) * size * flip, y * size, z * size * flip);
        if (orientation) point.applyQuaternion(orientation);
        return [anchor.x + point.x, anchor.y + point.y, anchor.z + point.z];
      });
      for (let i=0;i<points.length-1;i++) {
        const a=points[i], b=points[i+1];
        // Quad orientation changes at the endpoint because its tangent is reversed.
        addVertex(a,b,-1,i,i+1,id); addVertex(a,b,1,i,i+1,id); addVertex(b,a,-1,i+1,i,id);
        addVertex(a,b,1,i,i+1,id); addVertex(b,a,1,i+1,i,id); addVertex(b,a,-1,i+1,i,id);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  for (const [name, values, n] of [['position',positions,3],['otherEnd',other,3],['side',sides,1],['knot',knots,1],['otherKnot',otherKnots,1],['arcId',ids,1],['motionScale',scales,1],['timingRate',rates,1],['timingPhase',phases,1]])
    geometry.setAttribute(name,new THREE.Float32BufferAttribute(values,n));
  geometry.computeBoundingSphere(); geometry.boundingSphere.radius += size * .2;
  const mesh = new THREE.Mesh(geometry,material()); mesh.name = 'electrical-arcs'; mesh.renderOrder = 22;
  mesh.onBeforeRender = renderer => {
    renderer.getDrawingBufferSize(viewport);
    sharedMaterial.uniforms.viewport.value.copy(viewport);
    sharedMaterial.uniforms.clock.value = performance.now() / 1000;
    sharedMaterial.uniforms.damageSeverity.value = mesh.userData.electricSeverity ?? 1;
    sharedMaterial.uniforms.independentTiming.value = mesh.userData.independentTiming ? 1 : 0;
    sharedMaterial.uniformsNeedUpdate = true;
  };
  return mesh;
}

export function createElectricDamage({ root, size = 14, anchors = null, spatial = false, independentTiming = false }) {
  let mesh = null, severity = 1;
  const locations = anchors?.length ? anchors : [
    new THREE.Vector3(-size * .7, size * .1, -size * .2), new THREE.Vector3(size * .7, size * .1, -size * .2),
    new THREE.Vector3(-size * .48, -size * .12, size * .25), new THREE.Vector3(size * .48, -size * .12, size * .25),
    new THREE.Vector3(-size * .14, size * .2, -size * .38), new THREE.Vector3(size * .14, size * .12, size * .40)
  ];
  const arcSize = anchors?.length ? size : size * .48;
  function applySeverity() {
    if (!mesh) return;
    const activeLocations = Math.ceil(THREE.MathUtils.clamp(severity, 0, 1) * locations.length);
    mesh.geometry.setDrawRange(0, activeLocations * 72);
    mesh.userData.electricSeverity = severity;
  }
  return {
    setDamaged(active) {
      if (active && !mesh) { mesh = createArcMesh(arcSize, locations, spatial); mesh.userData.independentTiming = independentTiming; root.add(mesh); }
      applySeverity();
      if (mesh) mesh.visible = !!active;
    },
    setSeverity(value) { severity = THREE.MathUtils.clamp(Number.isFinite(value) ? value : 0, 0, 1); applySeverity(); },
    dispose() { if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh = null; } },
    get mesh() { return mesh; }
  };
}
