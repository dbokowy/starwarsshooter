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
