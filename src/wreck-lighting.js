import * as THREE from 'three';

const plane = new THREE.PlaneGeometry(1, 1);
const vertexShader = `varying vec2 vUv; varying vec3 vBrightness;
  void main() { vUv = uv; vBrightness = instanceColor;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const fragmentShader = `uniform vec3 tint; varying vec2 vUv; varying vec3 vBrightness;
  void main() {
    vec2 p = abs(vUv - .5) * 2.0;
    float core = (1.0 - smoothstep(.40, .52, p.x)) * (1.0 - smoothstep(.25, .48, p.y));
    float halo = exp(-p.x * p.x * 2.8 - p.y * p.y * 3.8);
    gl_FragColor = vec4(tint * vBrightness, .88 * core + .18 * halo);
  }`;

function noise(step, seed) {
  const value = Math.sin(step * 127.1 + seed * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function intensity(time, index, tube) {
  const rate = (tube ? 3.8 : 1.6) + (index % 4) * .31;
  const flicker = noise(Math.floor(time * rate + index * .83), index + (tube ? 70 : 10));
  const power = noise(Math.floor(time * .35 + index * .61), index + 113);
  const hum = .5 + .5 * Math.sin(time * (tube ? 13 + index : 6 + index * .7) + index * 2.1);
  return power > (tube ? .38 : .3) ? .12 + .73 * flicker * (.65 + .35 * hum) : .015 + .045 * hum;
}

/** Use named fault anchors from the original asset without changing its meshes or materials. */
export function createWreckLighting(model) {
  model.updateWorldMatrix(true, true);
  const anchors = { windows: [], tubes: [] };
  const add = (name, destination, offsets, width, height) => {
    const node = model.getObjectByName(name); if (!node) return;
    const position = model.worldToLocal(node.getWorldPosition(new THREE.Vector3()));
    for (const [x, y, z] of offsets) destination.push({ position: position.clone().add(new THREE.Vector3(x, y, z)), width, height });
  };
  const bridgeOffsets = [[-4,0,2.4],[0,.5,2.4],[4,-.3,2.4]];
  const sideOffsets = [[-2.5,0,1.2],[2.5,.4,1.2]];
  add('Fault_Bridge_A', anchors.windows, bridgeOffsets, 6, 3.5);
  add('Fault_Bridge_B', anchors.windows, bridgeOffsets, 6, 3.5);
  add('Fault_Side_A', anchors.windows, sideOffsets, 5, 2.8);
  add('Fault_Side_B', anchors.windows, sideOffsets, 5, 2.8);
  add('Fault_Bay_A', anchors.tubes, [[-7,1,1.5],[7,1,1.5]], 32, 7);
  add('Fault_Bay_B', anchors.tubes, [[-7,1,1.5],[7,1,1.5]], 32, 7);

  const matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3(), color = new THREE.Color();
  function make(name, items, tint) {
    if (!items.length) return null;
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { tint: { value: new THREE.Color(tint) } },
      transparent: true, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false,
      side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
    const mesh = new THREE.InstancedMesh(plane, material, items.length);
    mesh.name = name; mesh.renderOrder = 19;
    items.forEach((item, index) => {
      matrix.compose(item.position, rotation, scale.set(item.width, item.height, 1));
      mesh.setMatrixAt(index, matrix); mesh.setColorAt(index, color.setScalar(.05));
    });
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    model.add(mesh); return mesh;
  }
  const windows = make('wreck-window-lights', anchors.windows, 0xffe6bc);
  const tubes = make('wreck-hangar-tubes', anchors.tubes, 0xc4ecff);
  function update(time) {
    for (const [mesh, tube] of [[windows, false], [tubes, true]]) {
      if (!mesh) continue;
      for (let i=0; i<mesh.count; i++) mesh.setColorAt(i, color.setScalar(intensity(Math.max(0, time), i, tube)));
      mesh.instanceColor.needsUpdate = true;
    }
  }
  return { windows, tubes, update, setVisible(visible) { if (windows) windows.visible = visible; if (tubes) tubes.visible = visible; } };
}
