import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createServer } from 'vite';

class Element extends EventTarget {
  constructor(){super();this.style={};this.disabled=false;this.captures=new Set();this.classes=new Set();this.classList={add:(s)=>this.classes.add(s),remove:(s)=>this.classes.delete(s),toggle:(s,v)=>v?this.classes.add(s):this.classes.delete(s),contains:(s)=>this.classes.has(s)};}
  setPointerCapture(id){this.captures.add(id)}
  releasePointerCapture(id){this.captures.delete(id)}
  hasPointerCapture(id){return this.captures.has(id)}
  getBoundingClientRect(){return {left:0,top:0,width:140,height:140}}
}
function pointer(el,type,id=1,x=120,y=70){const e=new Event(type,{cancelable:true});Object.defineProperties(e,{pointerId:{value:id},clientX:{value:x},clientY:{value:y}});el.dispatchEvent(e)}

test('mobile buttons reflect held pointers, cancel safely, and suspend all input on pause',async()=>{
 const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
 const oldWindow=globalThis.window,oldDocument=globalThis.document;
 try {
  const win=new EventTarget();win.matchMedia=()=>({matches:true});const intervals=new Set();
  win.setInterval=(fn,ms)=>{const id=setInterval(fn,ms);intervals.add(id);return id};win.clearInterval=id=>{clearInterval(id);intervals.delete(id)};globalThis.window=win;
  const ids=['mobile-ui','mobile-pad','mobile-stick','mobile-fire','mobile-boost','mobile-roll-left','mobile-roll-right','mobile-turbo','mobile-torpedo'];
  const els=Object.fromEntries(ids.map(id=>[id,new Element()]));globalThis.document={body:new Element(),getElementById:id=>els[id]};
  const canvas=new Element();let shots=0,turbos=0;const {createInputController}=await server.ssrLoadModule('/src/controls.ts');
  const c=createInputController(canvas,()=>shots++,()=>turbos++);
  pointer(els['mobile-boost'],'pointerdown',1);assert.equal(c.state.boost,true);assert.ok(els['mobile-boost'].classList.contains('is-pressed'));
  pointer(els['mobile-boost'],'pointerup',2);assert.equal(c.state.boost,true,'another touch cannot release a held button');
  pointer(els['mobile-boost'],'pointercancel',1);assert.equal(c.state.boost,false);assert.ok(!els['mobile-boost'].classList.contains('is-pressed'));
  pointer(els['mobile-roll-left'],'pointerdown',3);assert.equal(c.state.rollLeft,true);await new Promise(r=>setTimeout(r,70));assert.equal(c.state.rollLeft,true,'a held roll survives a slow frame');
  pointer(els['mobile-roll-left'],'pointerup',3);await new Promise(r=>setTimeout(r,70));assert.equal(c.state.rollLeft,false,'release does not roll again');
  pointer(els['mobile-fire'],'pointerdown',4);assert.equal(shots,1);assert.equal(intervals.size,1);
  pointer(els['mobile-pad'],'pointerdown',5);assert.equal(c.state.yawRight,true);
  c.setEnabled(false);assert.equal(intervals.size,0,'pause cancels repeated fire');assert.equal(c.state.yawRight,false);assert.ok(!els['mobile-fire'].classList.contains('is-pressed'));
  pointer(els['mobile-boost'],'pointerdown',6);pointer(els['mobile-pad'],'pointerdown',7);pointer(els['mobile-turbo'],'pointerdown',8);
  assert.equal(c.state.boost,false);assert.equal(c.state.yawRight,false);assert.equal(turbos,0);
  c.setEnabled(true);pointer(els['mobile-pad'],'pointerdown',9);assert.equal(c.state.yawRight,true);pointer(els['mobile-pad'],'pointerup',9);assert.equal(c.state.yawRight,false);
  pointer(els['mobile-turbo'],'pointerdown',11);assert.equal(turbos,1);els['mobile-turbo'].disabled=true;
  pointer(win,'pointerup',11);assert.ok(!els['mobile-turbo'].classList.contains('is-pressed'));
  els['mobile-turbo'].disabled=false;pointer(els['mobile-turbo'],'pointerdown',12);assert.equal(turbos,2);pointer(els['mobile-turbo'],'pointerup',12);
  pointer(els['mobile-boost'],'pointerdown',10);win.dispatchEvent(new Event('blur'));assert.equal(c.state.boost,false,'losing focus clears held input');
  c.dispose();assert.equal(intervals.size,0);
 } finally {globalThis.window=oldWindow;globalThis.document=oldDocument;await server.close()}
});
