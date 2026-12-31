import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
import { createAlliedSquadron } from '../src/allied-squadron.js';
import { createElectricDamage } from '../src/electric-damage.js';

test('fighter arcs use multiple short, widely distributed bursts', () => {
  const root = new THREE.Object3D(), effect = createElectricDamage({ root, size: 8 });
  effect.setDamaged(true);
  const points = effect.mesh.geometry.attributes.position;
  assert.ok(points.count >= 300, 'multiple separate arcs are pooled');
  const x = Array.from({length:points.count}, (_,i)=>points.getX(i));
  assert.ok(Math.max(...x) - Math.min(...x) > 9, 'bursts reach the wings');
  assert.ok(effect.mesh.material.vertexShader.includes('smoothstep(0.7'), 'sparks are brief');
  effect.dispose();
});

test('damaged escorts show arcs independently and clear them on renewal or destruction', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const model = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6), new THREE.MeshBasicMaterial());
  const squad = createAlliedSquadron({ scene, player, model, getTargets: () => [], hitTarget: () => {} });
  squad.setEncounter(2, 3);
  const [first, second] = squad.getCombatRoots();
  assert.equal(first.getObjectByName('electrical-arcs'), undefined);
  squad.takeDamage(first, 1);
  assert.ok(first.getObjectByName('electrical-arcs')?.visible);
  assert.equal(second.getObjectByName('electrical-arcs'), undefined);
  squad.setEncounter(2, 3);
  assert.equal(first.getObjectByName('electrical-arcs')?.visible, false);
  squad.takeDamage(first, 1); squad.takeDamage(first, 99);
  assert.equal(first.getObjectByName('electrical-arcs')?.visible, false);
});

test('both wingmen use the player-style spatial arcs and retain damage-dependent intensity', () => {
  const scene = new THREE.Scene(), player = new THREE.Object3D();
  const model = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 6), new THREE.MeshBasicMaterial());
  const squad = createAlliedSquadron({ scene, player, model, getTargets: () => [], hitTarget: () => {} });
  squad.setEncounter(2, 3);
  const reference = createElectricDamage({ root: new THREE.Object3D(), size: 8, spatial: true });
  reference.setDamaged(true);
  for (const root of squad.getCombatRoots()) {
    squad.takeDamage(root, 1);
    const effect = root.getObjectByName('electrical-arcs');
    const lowCount = effect.geometry.drawRange.count, lowSeverity = effect.userData.electricSeverity;
    squad.takeDamage(root, 70);
    const position = effect.geometry.getAttribute('position');
    assert.deepEqual(position.array, reference.mesh.geometry.getAttribute('position').array);
    const direction = base => new THREE.Vector3().fromBufferAttribute(position, base + 32).sub(new THREE.Vector3().fromBufferAttribute(position, base)).normalize();
    const a=direction(0), b=direction(72), c=direction(144);
    assert.ok(Math.abs(a.dot(new THREE.Vector3().crossVectors(b,c))) > .1, 'arcs extend in multiple spatial directions');
    assert.ok(effect.geometry.drawRange.count > lowCount && effect.userData.electricSeverity > lowSeverity);
  }
  reference.dispose();
});

test('player and enemy damage activates electrical arcs and clears them on heal or destruction', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { PlayerController } = await server.ssrLoadModule('/src/player.ts');
    const { EnemySquadron, EnemyType } = await server.ssrLoadModule('/src/enemy.ts');
    const scene = new THREE.Scene();
    const player = new PlayerController({}, scene, { baseSpeed: 4.6, boostMultiplier: 26, maxHealth: 100, flameOffsets: [] }, {}, {});
    assert.equal(player.root.getObjectByName('electrical-arcs'), undefined);
    player.takeDamage(5);
    const playerArcs=player.root.getObjectByName('electrical-arcs');
    assert.ok(playerArcs?.visible);
    const slight=playerArcs.geometry.drawRange.count;
    const slightSeverity=playerArcs.userData.electricSeverity;
    assert.ok(slightSeverity>0 && slightSeverity<.1, 'lightly damaged player has rare bursts');
    player.takeDamage(45);
    const moderate=playerArcs.geometry.drawRange.count;
    assert.ok(playerArcs.userData.electricSeverity>slightSeverity, 'burst frequency increases with player damage');
    player.takeDamage(25);
    const severe=playerArcs.geometry.drawRange.count;
    assert.ok(slight>0 && moderate>slight && severe>moderate, 'more damage exposes more arcs');
    assert.equal(severe,playerArcs.geometry.attributes.position.count, 'existing full effect is reached at 75% damage');
    const position = playerArcs.geometry.attributes.position;
    const direction = base => new THREE.Vector3().fromBufferAttribute(position, base + 32).sub(new THREE.Vector3().fromBufferAttribute(position, base)).normalize();
    const a = direction(0), b = direction(72), c = direction(144);
    assert.ok(Math.abs(a.dot(new THREE.Vector3().crossVectors(b, c))) > .1, 'player arcs extend in several distinct three-dimensional directions');
    player.fullyHeal(); assert.equal(player.root.getObjectByName('electrical-arcs')?.visible, false);
    player.takeDamage(2); player.destroy(); assert.equal(player.root.getObjectByName('electrical-arcs')?.visible, false);
    player.reset(); assert.equal(player.root.getObjectByName('electrical-arcs')?.visible, false);

    const squad = new EnemySquadron({}, scene, '', { trigger() {} }, false);
    const root = new THREE.Object3D(); scene.add(root);
    const enemy = { root, type: EnemyType.Fighter, health: 3, shield: 0, archetype: { health: 3 },
      boundingRadius: 8, healthBar: { fill: new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()) } };
    squad.enemies.push(enemy); squad.damageEnemy(0, () => {});
    assert.ok(root.getObjectByName('electrical-arcs')?.visible);
    let disposed = false;
    root.getObjectByName('electrical-arcs').geometry.addEventListener('dispose', () => { disposed = true; });
    squad.damageEnemy(0, () => {}); squad.damageEnemy(0, () => {});
    assert.equal(root.parent, null); assert.equal(root.getObjectByName('electrical-arcs'), undefined);
    assert.ok(disposed, 'destroyed fighters release their effect geometry');

    const shieldedRoot = new THREE.Object3D(); scene.add(shieldedRoot);
    const shielded = { root: shieldedRoot, type: EnemyType.Fighter, health: 3, shield: 1, shieldMax: 1, archetype: { health: 3 },
      boundingRadius: 8, healthBar: { fill: new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()) } };
    squad.enemies.push(shielded); squad.damageEnemy(0, () => {});
    assert.equal(shieldedRoot.getObjectByName('electrical-arcs'), undefined, 'shield-only hits do not imply hull damage');
  } finally { await server.close(); }
});

test('the stationary wreck receives one bounded electrical draw', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const source = new THREE.Group(); source.add(new THREE.Mesh(new THREE.BoxGeometry(8,3,5), new THREE.MeshBasicMaterial()));
  const wreck = createDestroyedCapitalWreck({ source });
  const arcs = wreck.group.getObjectByName('electrical-arcs');
  assert.ok(arcs?.isMesh && arcs.visible);
  assert.equal(arcs.userData.electricSeverity, 1, 'the wreck keeps its full-strength bursts');
  assert.equal(arcs.geometry.attributes.position.count, 18 * 72, '30% more surface locations still share one bounded draw');
  assert.equal(wreck.group.userData.playerCollision, true);
});

test('wreck arcs use independent rates and phases while fighter timing stays unchanged', async () => {
  const { createDestroyedCapitalWreck } = await import('../src/destroyed-capital.js');
  const source = new THREE.Group(); source.add(new THREE.Mesh(new THREE.BoxGeometry(8,3,5), new THREE.MeshBasicMaterial()));
  const wreck = createDestroyedCapitalWreck({ source });
  const arcs = wreck.group.getObjectByName('electrical-arcs');
  const rates = arcs.geometry.getAttribute('timingRate'), phases = arcs.geometry.getAttribute('timingPhase');
  assert.ok(rates && phases, 'each arc stores its own rate and phase');
  const distinctRates = new Set(), distinctPhases = new Set();
  for (let i = 0; i < rates.count; i += 36) {
    distinctRates.add(rates.getX(i)); distinctPhases.add(phases.getX(i));
    for (let j = 1; j < 36; j++) assert.equal(rates.getX(i+j), rates.getX(i), 'segments of one arc move together');
  }
  assert.equal(distinctRates.size, rates.count / 36); assert.equal(distinctPhases.size, phases.count / 36);
  const renderer = { getDrawingBufferSize(v) { v.set(1280,720); } };
  arcs.onBeforeRender(renderer); assert.equal(arcs.material.uniforms.independentTiming.value, 1);
  const fighter = createElectricDamage({ root: new THREE.Group() }); fighter.setDamaged(true);
  fighter.mesh.onBeforeRender(renderer); assert.equal(arcs.material.uniforms.independentTiming.value, 0, 'shared material restores default timing for ships');
  fighter.dispose();
});

test('electric bursts become more frequent with damage and remain independent per ship', () => {
  const renderer={getDrawingBufferSize(v){v.set(1280,720);}};
  const a=createElectricDamage({root:new THREE.Group(),size:8}),b=createElectricDamage({root:new THREE.Group(),size:8});
  a.setSeverity(.1);a.setDamaged(true);b.setSeverity(.8);b.setDamaged(true);
  assert.equal(a.mesh.material,b.mesh.material,'ships continue to share the shader');
  a.mesh.onBeforeRender(renderer);const low=a.mesh.material.uniforms.damageSeverity.value;
  b.mesh.onBeforeRender(renderer);const high=b.mesh.material.uniforms.damageSeverity.value;
  a.mesh.onBeforeRender(renderer);const lowAgain=a.mesh.material.uniforms.damageSeverity.value;
  assert.equal(low,.1);assert.equal(high,.8);assert.equal(lowAgain,.1);
  assert.match(a.mesh.material.vertexShader,/arcAvailability/, 'damage controls temporal burst availability');
  a.dispose();b.dispose();
});

test('allied and enemy fighter electrical severity increases as hull health falls', async () => {
  const renderer={getDrawingBufferSize(v){v.set(1280,720);}};
  const scene=new THREE.Scene(),player=new THREE.Group(),model=new THREE.Mesh(new THREE.BoxGeometry(4,2,6),new THREE.MeshBasicMaterial());
  const allies=createAlliedSquadron({scene,player,model,getTargets:()=>[],hitTarget:()=>{}});allies.setEncounter(2,1);
  const ally=allies.getCombatRoots()[0];allies.takeDamage(ally,1);
  const allyEffect=ally.getObjectByName('electrical-arcs');allyEffect.onBeforeRender(renderer);
  const allyLow=allyEffect.material.uniforms.damageSeverity.value;
  allies.takeDamage(ally,5);allyEffect.onBeforeRender(renderer);const allyHigh=allyEffect.material.uniforms.damageSeverity.value;
  assert.ok(allyLow>0 && allyLow<.2 && allyHigh>allyLow);
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  try {
    const {EnemySquadron,EnemyType}=await server.ssrLoadModule('/src/enemy.ts');
    const squad=new EnemySquadron({},scene,'',{trigger(){}},false),root=new THREE.Group();scene.add(root);
    const enemy={root,type:EnemyType.AlphaWing,health:12,shield:0,archetype:{health:12},boundingRadius:8,hitFlashTimer:0};
    squad.enemies.push(enemy);squad.updateHealthFill=()=>{};
    squad.damageEnemy(0,()=>{});const enemyEffect=root.getObjectByName('electrical-arcs');enemyEffect.onBeforeRender(renderer);
    const enemyLow=enemyEffect.material.uniforms.damageSeverity.value;
    for(let i=0;i<5;i++)squad.damageEnemy(0,()=>{});
    enemyEffect.onBeforeRender(renderer);const enemyHigh=enemyEffect.material.uniforms.damageSeverity.value;
    assert.ok(enemyLow>0 && enemyLow<.2 && enemyHigh>enemyLow);
  } finally {await server.close();}
});
