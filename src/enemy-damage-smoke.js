import * as THREE from 'three';

// One shared draw and a fixed particle pool for the active squadron.
export function createEnemyDamageSmoke({ scene }) {
  const capacity = 192;
  const positions = new Float32Array(capacity * 3);
  const sizes = new Float32Array(capacity);
  const alphas = new Float32Array(capacity);
  const particles = Array.from({ length: capacity }, () => ({
    owner: null, position: new THREE.Vector3(), drift: new THREE.Vector3(), age: Infinity, life: 0
  }));
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', positions, 3], ['particleSize', sizes, 1], ['particleAlpha', alphas, 1]]) {
    geometry.setAttribute(name, new THREE.BufferAttribute(data, size).setUsage(THREE.DynamicDrawUsage));
  }
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: { pointMultiplier: { value: 500 } },
    vertexShader: `uniform float pointMultiplier; attribute float particleSize; attribute float particleAlpha; varying float vAlpha;
      void main(){ vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_PointSize=clamp(particleSize*pointMultiplier/max(1.0,-p.z),1.0,90.0); vAlpha=particleAlpha; }`,
    fragmentShader: `varying float vAlpha; void main(){ vec2 p=gl_PointCoord*2.0-1.0; float r=length(p); float rough=1.0+0.12*sin(p.x*13.0)*sin(p.y*11.0); float a=1.0-smoothstep(0.25,1.0,r*rough); vec3 ash=mix(vec3(0.035,0.038,0.045),vec3(0.18,0.18,0.19),smoothstep(0.25,0.95,r)); gl_FragColor=vec4(ash,a*vAlpha); }`,
    transparent: true, depthWrite: false, depthTest: true, fog: false
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'enemy-damage-smoke'; points.frustumCulled = false; points.visible = false; scene.add(points);
  const viewport = new THREE.Vector2();
  points.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(viewport);
    material.uniforms.pointMultiplier.value = viewport.y * .5 * camera.projectionMatrix.elements[5];
  };
  const timers = new Map(), active = new Set(), origin = new THREE.Vector3();
  let head = 0, serial = 0;
  function writeParticles() {
    let count = 0;
    for (const p of particles) {
      if (!p.owner || p.age >= p.life) continue;
      const t = p.age / p.life, i = count * 3;
      positions[i] = p.position.x; positions[i + 1] = p.position.y; positions[i + 2] = p.position.z;
      sizes[count] = 2.4 + t * 7; alphas[count] = Math.sin(Math.PI * t) * .68; count++;
    }
    geometry.setDrawRange(0, count);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.particleSize.needsUpdate = true;
    geometry.attributes.particleAlpha.needsUpdate = true;
    points.visible = count > 0;
  }
  function update(fighters, delta) {
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), .1);
    active.clear();
    for (const fighter of fighters) {
      if (!fighter.root || fighter.type === 'shuttle' || !(fighter.health > 0 && fighter.health < fighter.archetype?.health * .5)) continue;
      active.add(fighter);
      let elapsed = (timers.get(fighter) || 0) + dt;
      const health = fighter.health / fighter.archetype.health;
      const interval = .13 / (1 + THREE.MathUtils.clamp((.5 - health) * 2, 0, 1));
      let emitted = 0;
      while (elapsed >= interval && emitted++ < 3) {
        elapsed -= interval;
        const p = particles[head++ % capacity], n = serial++;
        fighter.root.updateWorldMatrix(true, false);
        origin.set(0, .35, Math.max(1, (fighter.boundingRadius || 6) * .38)).applyMatrix4(fighter.root.matrixWorld);
        p.owner = fighter; p.position.copy(origin); p.age = 0; p.life = 1.8 + (n % 5) * .1;
        p.drift.set(Math.sin(n * 2.31) * .7, .5 + (n % 4) * .2, Math.cos(n * 1.77) * .5);
      }
      timers.set(fighter, elapsed);
    }
    for (const fighter of timers.keys()) if (!active.has(fighter)) timers.delete(fighter);
    for (const p of particles) {
      if (!p.owner) continue;
      if (!active.has(p.owner)) { p.owner = null; continue; }
      p.age += dt;
      if (p.age >= p.life) p.owner = null;
      else p.position.addScaledVector(p.drift, dt);
    }
    writeParticles();
  }
  function remove(fighter) {
    timers.delete(fighter);
    for (const p of particles) if (p.owner === fighter) p.owner = null;
    writeParticles();
  }
  function clear() {
    timers.clear(); active.clear();
    for (const p of particles) p.owner = null;
    geometry.setDrawRange(0, 0); points.visible = false;
  }
  function dispose() { clear(); points.removeFromParent(); geometry.dispose(); material.dispose(); }
  return { points, update, remove, clear, dispose };
}
