import test from 'node:test';
import assert from 'node:assert/strict';
import { createJsonStore } from '../src/json-store.js';

test('JSON is persisted in browser storage and a named local file when OPFS is available', async () => {
  const local = new Map(), files = new Map();
  const storage = { getItem:k=>local.get(k) ?? null, setItem:(k,v)=>local.set(k,v) };
  const directory = { async getFileHandle(name, options) {
    if (!files.has(name) && !options?.create) throw new Error('missing');
    return { async createWritable() { return { write:async text=>files.set(name,text), close:async()=>{} }; },
      async getFile() { return { text:async()=>files.get(name) }; } };
  } };
  const store = createJsonStore({storage, getDirectory:async()=>directory});
  assert.equal(await store.save('waves', {value:42}), true);
  assert.deepEqual(JSON.parse(files.get('waves.json')), {value:42});
  assert.deepEqual(await store.load('waves'), {value:42});
  local.clear(); assert.deepEqual(await store.load('waves'), {value:42});
});

test('storage failures are reported without claiming a successful save', async () => {
  const store = createJsonStore({storage:{setItem(){throw Error()},getItem(){throw Error()}},getDirectory:async()=>{throw Error()}});
  assert.equal(await store.save('ranking', []), false);
  assert.equal(await store.load('ranking'), null);
});
