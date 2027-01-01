import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { normalizeSettings } from '../src/game-settings.js';
import { createSettingsPanel } from '../src/settings-panel.js';

function setup() {
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
  class Element {
    constructor(id=''){this.id=id;this.hidden=false;this.value='';this.checked=false;this.textContent='';this.dataset={};this.children=[];this.handlers={};this.classList={toggle(){}};}
    addEventListener(type,fn){(this.handlers[type]??=[]).push(fn)}
    dispatch(type,extra={}){for(const fn of this.handlers[type]??[])fn({target:this,preventDefault(){},stopImmediatePropagation(){},...extra})}
    append(...items){this.children.push(...items)}
    replaceChildren(...items){this.children=[...items]}
    querySelectorAll(){return this.children.flatMap(row=>row.children.filter(item=>item.type==='button'))}
    setAttribute(){} removeAttribute(){} focus(){document.activeElement=this}
  }
  const nodes=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
  const oldDoc=globalThis.document,oldWindow=globalThis.window,windowEvents={};
  globalThis.document={activeElement:null,getElementById:id=>nodes[id]??null,createElement:()=>new Element(),createTextNode:text=>({textContent:text})};
  globalThis.window={addEventListener:(type,fn)=>{(windowEvents[type]??=[]).push(fn)}};
  const applied=[], previews=[], initial=normalizeSettings({}); let opens=0,closes=0;
  const panel=createSettingsPanel({initial,onChange:value=>applied.push(value),onAudioPreview:(value,kind)=>previews.push({value,kind}),onOpen:()=>opens++,onClose:()=>closes++});
  const click=id=>nodes[id].dispatch('click'), input=(id,value)=>{nodes[id].value=String(value);nodes[id].dispatch('input')};
  const key=code=>{for(const fn of windowEvents.keydown??[])fn({code,repeat:false,preventDefault(){},stopImmediatePropagation(){}})};
  const restore=()=>{globalThis.document=oldDoc;globalThis.window=oldWindow};
  return {html,nodes,panel,applied,previews,initial,click,input,key,restore,get opens(){return opens},get closes(){return closes}};
}

test('audio is previewed immediately, canceled on close and committed only on Save',()=>{
  const p=setup();try {
    p.click('settings-open');p.input('setting-music',30);p.input('setting-sfx',25);
    assert.deepEqual(p.previews.map(x=>x.kind),['music','sfx']);
    assert.equal(p.previews[0].value.musicVolume,.3);assert.equal(p.previews[1].value.sfxVolume,.25);
    assert.equal(p.applied.length,0);
    p.click('settings-close');assert.equal(p.previews.at(-1).kind,'restore');
    assert.equal(p.previews.at(-1).value.musicVolume,.7);assert.equal(p.previews.at(-1).value.sfxVolume,1);
    p.click('settings-open');p.input('setting-sfx',40);p.click('settings-done');
    assert.equal(p.applied.at(-1).sfxVolume,.4);assert.equal(p.previews.at(-1).value.sfxVolume,.4);
    p.click('settings-open');p.input('setting-music',10);p.key('Escape');
    assert.equal(p.previews.at(-1).value.musicVolume,.7);assert.equal(p.previews.at(-1).value.sfxVolume,.4);
  }finally{p.restore()}
});

test('mute and restoring defaults preview audio without committing other settings',()=>{
  const p=setup();try {
    p.click('settings-open');p.nodes['setting-mute'].checked=true;p.nodes['setting-mute'].dispatch('change');
    assert.equal(p.previews.at(-1).value.musicMuted,true);assert.equal(p.applied.length,0);
    p.input('setting-sfx',20);p.click('settings-reset');
    assert.equal(p.previews.at(-1).value.sfxVolume,1);assert.equal(p.previews.at(-1).value.musicMuted,false);
    p.click('settings-close');assert.equal(p.applied.length,0);
  }finally{p.restore()}
});

test('settings edits remain drafts until Save; closing with X or Escape cancels them',()=>{
  const p=setup();try {
    p.click('settings-open');p.input('setting-music',32);p.nodes['setting-difficulty'].value='hard';p.nodes['setting-difficulty'].dispatch('change');
    assert.equal(p.applied.length,0,'editing must not apply or persist changes');
    p.click('settings-close');assert.equal(p.applied.length,0);assert.equal(p.panel.isOpen,false);
    p.click('settings-open');assert.equal(p.nodes['setting-music'].value,'70');assert.equal(p.nodes['setting-difficulty'].value,'normal');
    p.input('setting-music',45);p.key('Escape');assert.equal(p.applied.length,0);
    p.click('settings-open');assert.equal(p.nodes['setting-music'].value,'70');
    p.input('setting-music',35);p.nodes['setting-difficulty'].value='hard';p.nodes['setting-difficulty'].dispatch('change');p.click('settings-done');
    assert.equal(p.applied.length,1);assert.equal(p.applied[0].musicVolume,.35);assert.equal(p.applied[0].difficulty,'hard');assert.equal(p.panel.isOpen,false);
    p.click('settings-open');assert.equal(p.nodes['setting-music'].value,'35');assert.equal(p.nodes['setting-difficulty'].value,'hard');
  }finally{p.restore()}
});

test('key remapping and defaults are drafts; Escape cancels key capture before closing',()=>{
  const p=setup();try {
    p.click('settings-open');const yaw=p.nodes['settings-bindings'].children[2].children[1];yaw.dispatch('click');p.key('KeyJ');
    assert.equal(p.applied.length,0);p.click('settings-close');p.click('settings-open');
    assert.match(p.nodes['settings-bindings'].children[2].children[1].textContent,/A/);
    p.nodes['settings-bindings'].children[2].children[1].dispatch('click');p.key('KeyJ');p.click('settings-done');
    assert.deepEqual(p.applied[0].bindings.yawLeft,['KeyJ']);
    p.click('settings-open');p.click('settings-reset');assert.equal(p.applied.length,1);p.key('Escape');
    p.click('settings-open');assert.match(p.nodes['settings-bindings'].children[2].children[1].textContent,/J/);
    p.nodes['settings-bindings'].children[2].children[1].dispatch('click');p.key('Escape');assert.equal(p.panel.isOpen,true,'first Escape cancels capture');p.key('Escape');assert.equal(p.panel.isOpen,false);
    p.click('settings-open');p.click('settings-reset');p.click('settings-done');assert.deepEqual(p.applied[1].bindings.yawLeft,['KeyA','ArrowLeft']);
  }finally{p.restore()}
});

test('dialog has Save instead of return-to-game buttons and the lexicon still has a close button',()=>{
  const p=setup();try {
    assert.match(p.html,/<button id="settings-done"[^>]*>Zapisz<\/button>/);
    assert.doesNotMatch(p.html,/id="lexicon-(?:done|back)"/);
    assert.match(p.html,/id="lexicon-close"/);
  }finally{p.restore()}
});

test('external settings changes remain the saved baseline when an edit is cancelled',()=>{
  const p=setup();try {
    p.panel.setSettings(normalizeSettings({musicMuted:true,musicVolume:.2}));
    p.click('settings-open');assert.equal(p.nodes['setting-mute'].checked,true);assert.equal(p.nodes['setting-music'].value,'20');
    p.input('setting-music',85);p.click('settings-close');p.click('settings-open');
    assert.equal(p.nodes['setting-music'].value,'20');assert.equal(p.nodes['setting-mute'].checked,true);assert.equal(p.applied.length,0);
  }finally{p.restore()}
});

test('graphics quality is a saved setting and cancelled edits do not apply',()=>{
  const p=setup();try {
    p.click('settings-open'); assert.equal(p.nodes['setting-graphics'].value,'high');
    p.nodes['setting-graphics'].value='low'; p.nodes['setting-graphics'].dispatch('change'); p.click('settings-close');
    p.click('settings-open'); assert.equal(p.nodes['setting-graphics'].value,'high');
    p.nodes['setting-graphics'].value='medium'; p.nodes['setting-graphics'].dispatch('change'); p.click('settings-done');
    assert.equal(p.applied[0].graphicsQuality,'medium');
  }finally{p.restore()}
});

test('radar visibility is a draft until saved and survives reopening',()=>{
  const p=setup();try {
    p.click('settings-open');assert.equal(p.nodes['setting-radar'].checked,true);
    p.nodes['setting-radar'].checked=false;p.nodes['setting-radar'].dispatch('change');p.click('settings-close');
    p.click('settings-open');assert.equal(p.nodes['setting-radar'].checked,true);
    p.nodes['setting-radar'].checked=false;p.nodes['setting-radar'].dispatch('change');p.click('settings-done');
    assert.equal(p.applied.at(-1).radarVisible,false);
    p.click('settings-open');assert.equal(p.nodes['setting-radar'].checked,false);
  }finally{p.restore()}
});
