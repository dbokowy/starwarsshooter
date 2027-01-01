import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createGameMenu } from '../src/game-menu.js';

function setup() {
  class Element {
    constructor(id) {this.id=id;this.hidden=false;this.handlers={};this.attributes={};}
    addEventListener(type, handler) {(this.handlers[type] ??= []).push(handler);}
    dispatch(type, data={}) {for(const handler of this.handlers[type] ?? []) handler({target:this, ...data});}
    setAttribute(name, value) {this.attributes[name]=value;}
    focus() {this.focused=true;}
  }
  const button=new Element('menu-toggle'), menu=new Element('game-menu');
  const actions=['settings-open','lexicon-open','campaign-open-menu','fullscreen-btn','menu-restart'].map(id=>new Element(id));
  menu.querySelectorAll=()=>actions;
  const wrapper={contains:target=>[button,menu,...actions].includes(target)};
  const oldWindow=globalThis.window,oldDocument=globalThis.document,events={};
  globalThis.window={addEventListener:(type,fn)=>{(events[type]??=[]).push(fn)}};
  globalThis.document={addEventListener:(type,fn)=>{(events[type]??=[]).push(fn)}};
  let opens=0,closes=0,restarts=0,allow=true;
  const controller=createGameMenu({button,menu,wrapper,canOpen:()=>allow,onOpen:()=>opens++,onClose:()=>closes++,onRestart:()=>restarts++});
  const emit=(type,event)=>{for(const handler of events[type]??[])handler(event)};
  return {button,menu,actions,controller,emit,set allow(value){allow=value},get opens(){return opens},get closes(){return closes},get restarts(){return restarts},restore(){globalThis.window=oldWindow;globalThis.document=oldDocument}};
}

test('menu opens once, pauses, and Escape closes and restores focus',()=>{
  const p=setup();try {
    assert.equal(p.menu.hidden,true);p.button.dispatch('click');assert.equal(p.menu.hidden,false);assert.equal(p.opens,1);assert.equal(p.button.attributes['aria-expanded'],'true');
    let stopped=false;p.emit('keydown',{code:'Escape',repeat:false,preventDefault(){},stopImmediatePropagation(){stopped=true}});
    assert.equal(p.menu.hidden,true);assert.equal(p.closes,1);assert.equal(p.button.focused,true);assert.ok(stopped);
    p.allow=false;p.button.dispatch('click');assert.equal(p.menu.hidden,true);assert.equal(p.opens,1);
  }finally{p.restore()}
});

test('selecting an action closes the menu before the action and restart fires only when selected',()=>{
  const p=setup();try {
    p.button.dispatch('click');p.actions[0].dispatch('click');assert.equal(p.menu.hidden,true);assert.equal(p.closes,1);assert.equal(p.restarts,0);
    p.button.dispatch('click');p.actions.at(-1).dispatch('click');assert.equal(p.menu.hidden,true);assert.equal(p.restarts,1);assert.equal(p.closes,2);
    p.button.dispatch('click');p.emit('pointerdown',{target:{}});assert.equal(p.menu.hidden,true);assert.equal(p.closes,3);
  }finally{p.restore()}
});
