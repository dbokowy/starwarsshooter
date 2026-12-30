import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

test('enemy explosion restores the original expanding model with bright yellow glow', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ExplosionManager } = await server.ssrLoadModule('/src/explosions.ts');
    const base=new THREE.Group();base.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));
    const scene=new THREE.Scene(),loader={load:(_path,done)=>done({scene:base,animations:[]})};
    const manager=new ExplosionManager(loader,scene,'/assets',{});await manager.init();
    manager.trigger(new THREE.Vector3(),16,undefined,{brightCloud:true,silent:true});
    const enemy=scene.children[0], model=enemy.getObjectByName('explosion-model');
    const glow=enemy.getObjectByName('explosion-fire'), particles=enemy.getObjectByName('explosion-particles');
    assert.ok(model && glow && particles?.isPoints, 'original model, glow and particles are present');
    const flame = enemy.getObjectByName('explosion-particle-fire');
    assert.ok(flame?.isPoints && flame.geometry.attributes.position.count <= 80, 'a bounded fire layer is added');
    const before = Array.from(flame.geometry.attributes.position.array);
    assert.ok(glow.material.color.r > .95 && glow.material.color.g > .8 && glow.material.color.b < .5, 'glow is bright yellow');
    const initial=enemy.scale.x; manager.update(.2);
    assert.notDeepEqual(Array.from(flame.geometry.attributes.position.array), before, 'flame particles animate');
    assert.ok(enemy.scale.x > initial * 5, 'original group expands into a fireball');
    assert.ok(enemy.getObjectByName('explosion-core').material.opacity > .5, 'bright spherical center is retained');
    manager.update(1.1);
    assert.equal(scene.children.length,0,'the effect is removed after its lifetime');
  } finally { await server.close(); }
});

test('heavy-ship impacts use a restrained short-lived core compared with fighter explosions', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ExplosionManager } = await server.ssrLoadModule('/src/explosions.ts');
    const base=new THREE.Group();base.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));
    const scene=new THREE.Scene(),loader={load:(_path,done)=>done({scene:base,animations:[]})};
    const manager=new ExplosionManager(loader,scene,'/assets',{});await manager.init();
    manager.trigger(new THREE.Vector3(),16,undefined,{naturalImpact:true,silent:true});
    manager.trigger(new THREE.Vector3(100,0,0),16,undefined,{silent:true});
    manager.update(.15);
    const impact=scene.children[0].getObjectByName('explosion-core'), fighter=scene.children[1].getObjectByName('explosion-core');
    assert.ok(scene.children.every(e => e.getObjectByName('explosion-particle-fire')?.isPoints));
    assert.ok(impact.scale.x < fighter.scale.x*.7,'the impact is not dominated by a perfectly round ball');
    assert.ok(impact.material.opacity < fighter.material.opacity*.75,'the bright core recedes faster');
  } finally { await server.close(); }
});

test('enemy explosion has a yellow fireball separate from neutral impacts', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ExplosionManager } = await server.ssrLoadModule('/src/explosions.ts');
    const base = new THREE.Group(); base.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    const scene = new THREE.Scene(), loader = { load: (_path, done) => done({ scene: base, animations: [] }) };
    const manager = new ExplosionManager(loader, scene, '/assets', {});
    await manager.init();
    manager.trigger(new THREE.Vector3(), 16, undefined, { brightCloud: true });
    manager.trigger(new THREE.Vector3(100, 0, 0), 16);
    manager.update(.08);
    const [enemy, other] = scene.children;
    const enemyFire = enemy.getObjectByName('explosion-fire'), otherFire = other.getObjectByName('explosion-fire');
    assert.ok(enemyFire.material.color.b < otherFire.material.color.b, 'enemy glow is distinctly more yellow');
    assert.ok(enemyFire.material.opacity > 0 && otherFire.material.opacity > 0);
  } finally { await server.close(); }
});

test('fighter explosions use a bright near-white core and restrained accents', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ExplosionManager } = await server.ssrLoadModule('/src/explosions.ts');
    const base = new THREE.Group(); base.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    const scene = new THREE.Scene(), loader = { load: (_path, done) => done({ scene: base, animations: [] }) };
    const manager = new ExplosionManager(loader, scene, '/assets', {});
    await manager.init(); manager.trigger(new THREE.Vector3(), 16); manager.update(.16);
    const explosion = scene.children[0], core = explosion.getObjectByName('explosion-core');
    const fire = explosion.getObjectByName('explosion-fire'), ring = explosion.getObjectByName('explosion-ring');
    const sparks = explosion.getObjectByName('explosion-sparks');
    assert.ok(core.material.color.b > .85, 'the spherical core is near-white');
    assert.ok(fire.material.color.b > .65, 'the surrounding fire is pale yellow');
    assert.ok(ring.material.opacity < .16, 'the shock ring is subtle');
    assert.ok(sparks.geometry.attributes.position.count / 2 <= 28, 'sparks do not form a dense cartoon starburst');
    const texture = fire.material.map, pixel = (64 * 128 + 96) * 4;
    assert.ok(texture.image.data[pixel + 2] >= 210, 'the halo texture retains a near-neutral blue component');
    assert.ok(core.material.opacity > .65, 'the spherical core remains bright after the first flash');
    assert.ok(core.scale.x * 2 < fire.scale.x * .5, 'the luminous halo extends well beyond the core');
  } finally { await server.close(); }
});

test('fighter explosions develop uneven ejecta and the bright core fades quickly', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ExplosionManager } = await server.ssrLoadModule('/src/explosions.ts');
    const base = new THREE.Group(); base.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    const scene = new THREE.Scene(), loader = { load: (_path, done) => done({ scene: base, animations: [] }) };
    const manager = new ExplosionManager(loader, scene, '/assets', {});
    await manager.init(); manager.trigger(new THREE.Vector3(), 16); manager.update(.16);
    const e = scene.children[0], fire = e.getObjectByName('explosion-fire'), core = e.getObjectByName('explosion-core');
    const texture = fire.material.map.image, alpha = (x, y) => texture.data[(y * texture.width + x) * 4 + 3];
    const c = texture.width / 2, d = Math.round(texture.width * .21);
    const samples = [alpha(c+d,c),alpha(c-d,c),alpha(c,c+d),alpha(c,c-d)];
    assert.ok(Math.max(...samples) - Math.min(...samples) > 24, 'ejecta is visibly irregular at equal distances from the center');
    assert.ok(core.material.opacity > .65, 'the first bright sphere remains visible');
    assert.ok(e.getObjectByName('explosion-ring').material.opacity < .05, 'no obvious circular shock ring');
    const debris = e.getObjectByName('explosion-debris');
    assert.ok(debris?.isInstancedMesh && debris.count >= 6 && debris.count <= 12, 'a bounded set of solid fragments is rendered in one draw');
    const before = Array.from(debris.instanceMatrix.array);
    manager.update(.39);
    assert.ok(core.material.opacity < .25, 'the core no longer looks like a persistent white bulb');
    assert.ok(fire.material.opacity > 0, 'ejecta remains visible after the initial flash');
    assert.notDeepEqual(Array.from(debris.instanceMatrix.array), before, 'fragments disperse during the explosion');
  } finally { await server.close(); }
});

test('explosions have independent animated layers, moving sparks and bounded lifetime', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ExplosionManager } = await server.ssrLoadModule('/src/explosions.ts');
    const base = new THREE.Group();
    const sourceMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    base.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sourceMaterial));
    const loader = { load: (_path, done) => done({ scene: base, animations: [] }) };
    const scene = new THREE.Scene(), manager = new ExplosionManager(loader, scene, '/assets', {});
    await manager.init();
    manager.trigger(new THREE.Vector3(0, 0, 0), 16);
    manager.trigger(new THREE.Vector3(100, 0, 0), 16);
    const [first, second] = scene.children;
    assert.ok(first.getObjectByName('explosion-flash') && first.getObjectByName('explosion-fire') && first.getObjectByName('explosion-ring'));
    const core = first.getObjectByName('explosion-core'), secondCore = second.getObjectByName('explosion-core');
    assert.ok(core?.isMesh && core.geometry.type === 'SphereGeometry', 'a glowing spherical core is present');
    assert.equal(core.geometry, secondCore.geometry, 'core geometry is shared');
    assert.notEqual(core.material, secondCore.material, 'each core can fade independently');
    const sparks = first.getObjectByName('explosion-sparks');
    assert.ok(sparks?.isLineSegments, 'outward sparks are present');
    const before = Array.from(sparks.geometry.attributes.position.array);
    const firstModel = first.getObjectByName('explosion-model'), secondModel = second.getObjectByName('explosion-model');
    assert.notEqual(firstModel.children[0].material, secondModel.children[0].material);
    assert.equal(sourceMaterial.color.getHex(), 0xffffff, 'source asset material is untouched');
    manager.update(.25);
    assert.ok(core.material.opacity > 0 && core.scale.x > 0, 'core remains visible after the initial flash');
    assert.notDeepEqual(Array.from(sparks.geometry.attributes.position.array), before);
    assert.ok(first.getObjectByName('explosion-ring').scale.x > 0);
    manager.update(2);
    assert.equal(scene.children.length, 0, 'completed explosions leave the scene');
    for (let i = 0; i < 20; i++) manager.trigger(new THREE.Vector3(i, 0, 0), 12);
    assert.ok(scene.children.length <= 12, 'simultaneous explosions are bounded');
  } finally { await server.close(); }
});

test('a visual-only explosion does not create or play audio', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  try {
    const { ExplosionManager } = await server.ssrLoadModule('/src/explosions.ts');
    const base = new THREE.Group(); base.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial()));
    const scene = new THREE.Scene(), loader = { load: (_path, done) => done({ scene: base, animations: [] }) };
    const manager = new ExplosionManager(loader, scene, '/assets', {});
    await manager.init(); manager.setSoundBuffer({});
    assert.doesNotThrow(() => manager.trigger(new THREE.Vector3(), 60, undefined, {silent:true}));
    assert.ok(scene.getObjectByName('explosion'), 'the visual effect is still created');
  } finally { await server.close(); }
});
