import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createServer } from 'vite';

test('remapping flight keys works and opening settings clears held keys', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  try {
    const win=new EventTarget();win.matchMedia=()=>({matches:false});globalThis.window=win;
    globalThis.document={body:{classList:{add(){},remove(){}}}};
    const canvas=new EventTarget();canvas.style={};
    const {createInputController}=await server.ssrLoadModule('/src/controls.ts');
    const controller=createInputController(canvas,()=>{});
    function key(type,code,repeat=false){const e=new Event(type);Object.defineProperties(e,{code:{value:code},repeat:{value:repeat}});win.dispatchEvent(e)}
    key('keydown','KeyA');assert.equal(controller.state.yawLeft,true);
    controller.setEnabled(false);assert.equal(controller.state.yawLeft,false);
    key('keydown','KeyA');assert.equal(controller.state.yawLeft,false);
    controller.setBindings({...controller.getBindings(),yawLeft:['KeyJ']});controller.setEnabled(true);
    key('keydown','KeyA');assert.equal(controller.state.yawLeft,false);
    key('keydown','KeyJ');assert.equal(controller.state.yawLeft,true);key('keyup','KeyJ');assert.equal(controller.state.yawLeft,false);
    controller.dispose();
  } finally {globalThis.window=oldWindow;globalThis.document=oldDocument;await server.close()}
});

test('turbo activates once per key press, honors remapping and is disabled in settings', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  try {
    const win=new EventTarget();win.matchMedia=()=>({matches:false});globalThis.window=win;
    globalThis.document={body:{classList:{add(){},remove(){}}}};
    const canvas=new EventTarget();canvas.style={};let uses=0, shots=0;
    const {createInputController}=await server.ssrLoadModule('/src/controls.ts');
    const controller=createInputController(canvas,()=>{},()=>uses++,()=>shots++);
    function key(type,code,repeat=false){const e=new Event(type);Object.defineProperties(e,{code:{value:code},repeat:{value:repeat}});win.dispatchEvent(e)}
    key('keydown','KeyF');key('keydown','KeyF',true);key('keyup','KeyF');assert.equal(uses,1);
    key('keydown','Space');key('keydown','Space',true);key('keyup','Space');assert.equal(shots,1);
    key('keydown','KeyR');assert.equal(controller.state.up,true);assert.equal(shots,1);key('keyup','KeyR');assert.equal(controller.state.up,false);
    controller.setBindings({...controller.getBindings(),turbo:['KeyY']});
    key('keydown','Space');key('keyup','Space');key('keydown','KeyY');assert.equal(uses,2);assert.equal(shots,2);
    controller.setEnabled(false);key('keydown','KeyY');key('keydown','Space');assert.equal(uses,2);assert.equal(shots,2);controller.dispose();
  } finally {globalThis.window=oldWindow;globalThis.document=oldDocument;await server.close()}
});

test('touch turbo button activates only on press and respects disabled input', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  try {
    const win=new EventTarget();win.matchMedia=()=>({matches:true});globalThis.window=win;
    const turbo=new EventTarget(), root={classList:{add(){},remove(){}}};
    globalThis.document={body:{classList:{add(){},remove(){}}},getElementById:id=>id==='mobile-ui'?root:id==='mobile-turbo'?turbo:null};
    const canvas=new EventTarget();canvas.style={};let uses=0;
    const {createInputController}=await server.ssrLoadModule('/src/controls.ts');
    const controller=createInputController(canvas,()=>{},()=>uses++);
    turbo.dispatchEvent(new Event('pointerdown',{cancelable:true}));turbo.dispatchEvent(new Event('pointerup'));assert.equal(uses,1);
    controller.setEnabled(false);turbo.dispatchEvent(new Event('pointerdown',{cancelable:true}));assert.equal(uses,1);
    controller.dispose();turbo.dispatchEvent(new Event('pointerdown',{cancelable:true}));assert.equal(uses,1);
  } finally {globalThis.window=oldWindow;globalThis.document=oldDocument;await server.close()}
});

test('touch torpedo button fires once per tap and respects disabled input', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  try {
    const win=new EventTarget();win.matchMedia=()=>({matches:true});globalThis.window=win;
    const torpedo=new EventTarget(), root={classList:{add(){},remove(){}}};
    globalThis.document={body:{classList:{add(){},remove(){}}},getElementById:id=>id==='mobile-ui'?root:id==='mobile-torpedo'?torpedo:null};
    const canvas=new EventTarget();canvas.style={};let uses=0;
    const {createInputController}=await server.ssrLoadModule('/src/controls.ts');
    const controller=createInputController(canvas,()=>{},()=>{},()=>uses++);
    torpedo.dispatchEvent(new Event('pointerdown',{cancelable:true}));torpedo.dispatchEvent(new Event('pointerup'));assert.equal(uses,1);
    controller.setEnabled(false);torpedo.dispatchEvent(new Event('pointerdown',{cancelable:true}));assert.equal(uses,1);
    controller.dispose();torpedo.dispatchEvent(new Event('pointerdown',{cancelable:true}));assert.equal(uses,1);
  } finally {globalThis.window=oldWindow;globalThis.document=oldDocument;await server.close()}
});


test('space prevents browser activation during flight but not when typing', async () => {
  const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  try {const win=new EventTarget();win.matchMedia=()=>({matches:false});globalThis.window=win;
    globalThis.document={body:{classList:{add(){},remove(){}}}};const canvas=new EventTarget();canvas.style={};let uses=0;
    const {createInputController}=await server.ssrLoadModule('/src/controls.ts');const controller=createInputController(canvas,()=>{},()=>{},()=>uses++);
    const event=new Event('keydown',{cancelable:true});Object.defineProperty(event,'code',{value:'Space'});win.dispatchEvent(event);
    assert.equal(event.defaultPrevented,true);assert.equal(uses,1);
    const typing=new Event('keydown',{cancelable:true});Object.defineProperties(typing,{code:{value:'Space'},target:{value:{tagName:'INPUT'}}});win.dispatchEvent(typing);
    assert.equal(typing.defaultPrevented,false);assert.equal(uses,1);controller.dispose();
  } finally {globalThis.window=oldWindow;globalThis.document=oldDocument;await server.close()}
});
