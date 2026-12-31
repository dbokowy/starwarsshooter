/** Share one P-07 load and allow a fresh attempt if it fails. */
export function createTorpedoPreloader({ torpedoes, load }) {
  let pending = null;
  return function prepareTorpedoes() {
    if (torpedoes.ready) return Promise.resolve();
    if (!pending) {
      pending = Promise.resolve().then(load).then(asset => {
        torpedoes.setAsset(asset);
        if (!torpedoes.ready) throw new Error('Torpeda P-07 nie jest gotowa');
      }).finally(() => { pending = null; });
    }
    return pending;
  };
}
