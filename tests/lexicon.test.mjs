import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { LEXICON_ENTRIES } from '../src/lexicon-data.js';

test('encyklopedia obejmuje statki i kluczowe mechaniki obecne w grze', () => {
  const ids = new Set(LEXICON_ENTRIES.map(entry => entry.id));
  for (const id of ['xwing','wingmen','tie-fighter','tie-ln','tie-in','tie-advanced','lambda','imperial-destroyers','venator','frigate','flight','waves','weapons','torpedoes','pickups','terrain','death-star','wreck','capital-battle']) assert.ok(ids.has(id), `Brakuje hasła ${id}`);
  assert.equal(ids.size, LEXICON_ENTRIES.length, 'Identyfikatory są niepowtarzalne');
  for (const entry of LEXICON_ENTRIES) {
    assert.ok(entry.title && entry.category && entry.summary && entry.paragraphs?.length, entry.id);
    for (const image of entry.images || []) {
      assert.ok(existsSync(`public/assets/lexicon/${image.file}`), image.file);
      if (image.author) assert.ok(image.source && image.licenseUrl && image.license, image.file);
    }
  }
});
