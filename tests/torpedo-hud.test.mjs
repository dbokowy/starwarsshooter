import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { updateTorpedoAmmoHud } from '../src/torpedo-hud.js';

const fake = () => ({attrs:{},hidden:false,classes:new Set(),
  setAttribute(name,value){this.attrs[name]=value;},getAttribute(name){return this.attrs[name] ?? null;},
  classList:{toggle(name,on){on ? this.owner.classes.add(name) : this.owner.classes.delete(name);}}});

test('torpedo HUD shows two supplied icons and fades exactly the spent ammunition', () => {
  const panel=fake(),icons=[fake(),fake()];for(const icon of icons)icon.classList.owner=icon;
  for(const count of [2,1,0,2]) {
    updateTorpedoAmmoHud({panel,icons,level:2,count,assetPath:'/starwarsshooter/assets'});
    assert.equal(panel.hidden,false);
    assert.equal(panel.attrs['aria-label'],`Torpedy: ${count} z 2`);
    icons.forEach((icon,i)=>{
      assert.equal(icon.classes.has('empty'),i>=count);
      assert.equal(icon.attrs.src,`/starwarsshooter/assets/${i>=count?'torpedo-empty.svg':'torpedo.svg'}`);
    });
  }
  updateTorpedoAmmoHud({panel,icons,level:1,count:0,assetPath:'/assets'});
  assert.equal(panel.hidden,true,'torpedoes remain exclusive to the second map');
});

test('the exact supplied icons are included and ammunition sits outside the speed panel', async () => {
  const [full,empty,html] = await Promise.all(['public/assets/torpedo.svg','public/assets/torpedo-empty.svg','index.html'].map(p=>readFile(p)));
  assert.equal(createHash('sha256').update(full).digest('hex'),'a0be6e63635f18524cda5cd17730263a06b7a4335ac5edbf4615159406e4ae38');
  assert.equal(createHash('sha256').update(empty).digest('hex'),'5c4011d496591fb54fd7677b67884c30730cf2384732182ddf5ab41e712143e5');
  const markup=html.toString();
  assert.ok(markup.indexOf('id="torpedo-hud"') < markup.indexOf('id="hud"'));
  assert.equal((markup.match(/class="torpedo-icon"/g)||[]).length,2);
  assert.ok(markup.includes('id="debug-reset-torpedoes"'));
  assert.doesNotMatch(markup.slice(markup.indexOf('class="bar bar-speed"'),markup.indexOf('class="bar bar-shield"')),/torpedo/i);
});
