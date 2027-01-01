// OPFS files stay on this device, inside the browser's origin-scoped storage.
export function createJsonStore({ storage = null, getDirectory = null } = {}) {
  const key = name => `starwarsshooter.${name}.v1`;
  return {
    async load(name) {
      try { const text = storage?.getItem(key(name)); if (text) return JSON.parse(text); } catch { /* try OPFS */ }
      try {
        const dir = await getDirectory?.(); if (!dir) return null;
        const file = await (await dir.getFileHandle(`${name}.json`)).getFile();
        return JSON.parse(await file.text());
      } catch { return null; }
    },
    async save(name, value) {
      const text = JSON.stringify(value, null, 2); let saved = false;
      try { if (storage) { storage.setItem(key(name), text); saved = true; } } catch { /* try OPFS */ }
      try {
        const dir = await getDirectory?.();
        if (dir) { const handle = await dir.getFileHandle(`${name}.json`, {create:true}); const writer = await handle.createWritable(); await writer.write(text); await writer.close(); saved = true; }
      } catch { /* local storage remains available */ }
      return saved;
    }
  };
}
