import * as THREE from 'three';

// Keep MeshBasicMaterial so player, escort and instanced background effects
// share the same tint/opacity controls while softly fading each plume.
function softenFlame(material: THREE.MeshBasicMaterial): void {
  const clock = { value: 0 };
  material.userData.flameClock = clock;
  material.onBeforeCompile = shader => {
    shader.uniforms = shader.uniforms || {};
    shader.uniforms.flameTime = clock;
    shader.vertexShader = 'varying vec2 vFlameUv;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvFlameUv = uv;');
    shader.vertexShader = 'varying float vFlameFacing;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', `#include <project_vertex>
        vec3 plumeNormal = normal;
        #ifdef USE_INSTANCING
          mat3 instanceNormal = mat3(instanceMatrix);
          plumeNormal /= max(vec3(dot(instanceNormal[0], instanceNormal[0]), dot(instanceNormal[1], instanceNormal[1]), dot(instanceNormal[2], instanceNormal[2])), vec3(0.00001));
          plumeNormal = instanceNormal * plumeNormal;
        #endif
        vFlameFacing = abs(dot(normalize(normalMatrix * plumeNormal), normalize(-mvPosition.xyz)));`);
    shader.fragmentShader = 'uniform float flameTime;\nvarying vec2 vFlameUv;\nvarying float vFlameFacing;\n' + shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `float flameFade = 1.0 - smoothstep(0.05, 1.0, vFlameUv.y);
       float softEdge = mix(0.25, 1.0, pow(clamp(vFlameFacing, 0.0, 1.0), 0.8));
       float flow = 0.88 + 0.12 * sin(vFlameUv.y * 19.0 - flameTime * 3.0 + 1.8 * sin(vFlameUv.x * 6.283185 + flameTime * 0.4));
       gl_FragColor.a *= flameFade * softEdge * flow;
       #include <dithering_fragment>`);
  };
  material.customProgramCacheKey = () => 'soft-engine-flame-v2';
}

export class EngineFlames {
  private parent: THREE.Object3D;
  private readonly flames: THREE.Group[] = [];
  private readonly coreMaterial: THREE.MeshBasicMaterial;
  private readonly glowMaterial: THREE.MeshBasicMaterial;
  private readonly coreGeometry: THREE.ConeGeometry;
  private readonly glowGeometry: THREE.CylinderGeometry;
  private readonly sparksPerFlame = 12;
  private readonly hotCoreColor = new THREE.Color(0x009cff);
  private readonly hotGlowColor = new THREE.Color(0xff7bcc);
  private readonly damagedCoreColor = new THREE.Color(0xff2410);
  private readonly damagedGlowColor = new THREE.Color(0xff1800);
  private readonly normalSparkColor = new THREE.Color(0x7bd5ff);

  constructor(parent: THREE.Object3D, private readonly offsets: THREE.Vector3[]) {
    this.parent = parent;
    this.coreMaterial = new THREE.MeshBasicMaterial({
      color: 0x7bd5ff, // intense blue inner core
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.glowMaterial = new THREE.MeshBasicMaterial({
      color: 0xfc6592, // pink glow
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    const coreHeight = 2.6;
    const glowHeight = 4.2;
    this.coreGeometry = new THREE.ConeGeometry(0.38, coreHeight, 24, 1, true);
    this.glowGeometry = new THREE.CylinderGeometry(0.95, 0.42, glowHeight, 24, 1, true);
    // Move origin to the base so scaling only extends backward.
    this.coreGeometry.translate(0, coreHeight / 2, 0);
    this.glowGeometry.translate(0, glowHeight / 2, 0);
  }

  attach(parent?: THREE.Object3D): void {
    if (parent) {
      this.parent = parent;
    }
    this.offsets.forEach(offset => {
      const flame = new THREE.Group();
      flame.rotation.x = Math.PI / 2; // point exhaust backward (-Z in ship space)
      flame.userData.offset = offset.clone();
      flame.userData.baseRadius = 0.22; // restored original base radius
      flame.userData.baseLength = 0.2;

      const coreMaterial = this.coreMaterial.clone();
      const glowMaterial = this.glowMaterial.clone();
      softenFlame(coreMaterial); softenFlame(glowMaterial);
      const core = new THREE.Mesh(this.coreGeometry, coreMaterial);
      const glow = new THREE.Mesh(this.glowGeometry, glowMaterial);
      glow.position.y = 0.15; // trail glow slightly behind core

      core.userData.baseColor = coreMaterial.color.clone();
      glow.userData.baseColor = glowMaterial.color.clone();

      const sparks = this.createSparks();
      flame.userData.sparks = sparks;

      glow.renderOrder = 10;
      core.renderOrder = 11;

      flame.add(glow);
      flame.add(core);
      flame.add(sparks);

      this.parent.add(flame);
      this.flames.push(flame);
    });
  }

  update(
    currentSpeed: number,
    baseSpeed: number,
    boostMultiplier: number,
    time: number,
    rollBend: number = 0,
    turnLean: number = 0,
    verticalLean: number = 0,
    damagedEngine: number = -1,
    damageIntensity: number = 0
  ): void {
    if (!this.flames.length) return;

    const boostNorm = THREE.MathUtils.clamp((currentSpeed - baseSpeed) / (baseSpeed * (boostMultiplier - 1)), 0, 1);
    const flare = 0.25 + boostNorm * 0.95;
    const leanStrength = THREE.MathUtils.clamp(turnLean, -1, 1);
    const vertStrength = THREE.MathUtils.clamp(verticalLean, -1, 1); // up>0, down<0 from raw controls
    const rollStrength = Math.abs(rollBend);

    this.flames.forEach((flame, idx) => {
      const fault = idx === damagedEngine ? THREE.MathUtils.clamp(damageIntensity, 0, 1) : 0;
      const offset = flame.userData.offset as THREE.Vector3;
      const sideSign = offset.x < 0 ? -1 : 1; // left negative, right positive
      const flicker = 1 + Math.sin(time * 1.8 + idx * 0.7) * 0.06 + Math.sin(time * 7.1 + idx * 1.3) * 0.018;
      const leanScale = 1 + -sideSign * leanStrength * 0.3; // right turn -> left engines longer, right shorter
      const verticalInfluence = (offset.y >= 0 ? -1 : 1) * vertStrength; // up -> top shrink, bottom grow
      const verticalScale = THREE.MathUtils.clamp(1 + verticalInfluence * 0.9, 0.7, 1.85); // softer top shrink, still visible bottom effect
      const rollScale = 1 + rollStrength * 0.8;
      const lengthScale = THREE.MathUtils.lerp(0.22, 6.8, flare) * flicker * leanScale * verticalScale * rollScale; // ~80% shorter at idle
      const radiusScaleBias = THREE.MathUtils.clamp(1 + verticalInfluence * 0.45 + rollStrength * 0.25, 0.85, 1.45);
      const radiusScale = THREE.MathUtils.lerp(0.65, 1.6, flare) * flicker;
      flame.scale.set(
        flame.userData.baseRadius * radiusScale * radiusScaleBias,
        flame.userData.baseLength * lengthScale * (1 - 0.3 * fault),
        flame.userData.baseRadius * radiusScale * radiusScaleBias
      );

      // keep origin at nozzle; with base-translated geometry, scaling now extends only backward
      flame.position.copy(flame.userData.offset);
      flame.rotation.z = rollBend; // bend exhaust opposite roll

      const targetOpacity = THREE.MathUtils.lerp(0.18, 0.85, flare);
      flame.children.forEach(child => {
        if (child instanceof THREE.Mesh && child.material && 'opacity' in child.material) {
          const material = child.material as THREE.Material & { opacity: number };
          const isGlow = child === flame.children[0];
          const isCore = child === flame.children[1];
          const boostedOpacity = isCore ? targetOpacity * 1.4 : targetOpacity * 0.55;
          material.opacity = THREE.MathUtils.lerp(material.opacity, Math.min(1, boostedOpacity), 0.2);
          material.userData.flameClock.value = time + idx * 0.63;

          const boostHeat = THREE.MathUtils.clamp((boostNorm - 0.8) / 0.2, 0, 1);
          const baseColor = (child.userData.baseColor as THREE.Color) ?? material.color.clone();
          const hotColor = isCore ? this.hotCoreColor : this.hotGlowColor;
          material.color.lerpColors(baseColor, hotColor, boostHeat);
          material.color.lerp(isCore ? this.damagedCoreColor : this.damagedGlowColor, fault);
        }
      });

      const sparks = flame.userData.sparks as THREE.Points | undefined;
      if (sparks) {
        const attr = sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i += 1) {
          const age = (time * .45 + i * .618034 + idx * .13) % 1;
          const radial = (.08 + (i % 4) * .045) * (1 + age * 1.8);
          const angle = i * 2.399963 + idx * .7;
          const x = Math.cos(angle) * radial;
          const z = Math.sin(angle) * radial;
          const y = .08 + age * 3.2;
          attr.setXYZ(i, x, y, z);
        }
        attr.needsUpdate = true;
        const sm = sparks.material as THREE.PointsMaterial;
        sm.color.copy(this.normalSparkColor).lerp(this.damagedCoreColor, fault);
        const sparkOpacity = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.05, 0.14, flare) * (1 + Math.sin(time * 9 + idx)), 0, 0.28);
        sm.opacity = sparkOpacity;
        sm.size = THREE.MathUtils.lerp(0.14, 0.28, flare);
        sparks.scale.setScalar(1 + Math.abs(leanStrength) * 0.1);
        sparks.scale.z *= 1 + (-sideSign * leanStrength) * 0.12;
      }

    });
  }

  setVisible(visible: boolean): void {
    this.flames.forEach(flame => {
      flame.visible = visible;
    });
  }

  private createSparks(): THREE.Points {
    const positions = new Float32Array(this.sparksPerFlame * 3);
    for (let i = 0; i < this.sparksPerFlame; i += 1) {
      positions[i * 3] = 0;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = 0;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      map: getFlameParticleTexture(),
      color: 0x7bd5ff,
      size: 0.28,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending
    });
    const sparks = new THREE.Points(geometry, material);
    sparks.frustumCulled = false;
    sparks.renderOrder = 12;
    sparks.position.y = 0.12;
    return sparks;
  }
}

let cachedFlameParticle: THREE.Texture | null = null;
function getFlameParticleTexture(): THREE.Texture {
  if (cachedFlameParticle) return cachedFlameParticle;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.25, 'rgba(123, 213, 255, 0.9)');
    grad.addColorStop(0.6, 'rgba(90, 180, 255, 0.6)');
    grad.addColorStop(1, 'rgba(40, 120, 220, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedFlameParticle = tex;
  return tex;
}
