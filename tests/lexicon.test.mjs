import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LEXICON_ENTRIES } from '../src/lexicon-data.js';
import { TURBO_DURATION } from '../src/powerups.js';

test('opis turbo podaje czas zgodny z mechaniką gry', () => {
  const entry = LEXICON_ENTRIES.find(item => item.id === 'pickups');
  assert.ok(entry.paragraphs.some(text => text.includes(`trwa ${TURBO_DURATION} sekund`)));
});

test('level-two lexicon describes all six waves and the final shuttle', () => {
  const waves=LEXICON_ENTRIES.find(entry=>entry.id==='waves');
  assert.equal(waves.stats.length,6);
  assert.match(waves.stats[4],/4 TIE\/ln.*3 Interceptory.*1 Advanced/);
  assert.match(waves.stats[5],/Lambda.*2 Advanced.*4 TIE\/ln.*2 Interceptory/);
  assert.match(LEXICON_ENTRIES.find(entry=>entry.id==='lambda').paragraphs.join(' '),/szóstej fali/);
});

test('lexicon describes the level-one escort and expanded final waves', () => {
  assert.match(LEXICON_ENTRIES.find(entry=>entry.id==='wingmen').paragraphs.join(' '),/pierwszej mapie.*przed czwartą falą/);
  assert.match(LEXICON_ENTRIES.find(entry=>entry.id==='waves').paragraphs.join(' '),/5, 6 i 7 przeciwników/);
});

test('leksykon wyjaśnia Builder fal, jego ograniczenia oraz lokalny zapis', () => {
  const entry = LEXICON_ENTRIES.find(item => item.id === 'campaign-editor');
  assert.ok(entry);
  const text = `${entry.title} ${entry.summary} ${entry.paragraphs.join(' ')}`;
  for (const pattern of [/Builder fal/i, /\bK\b/, /12 fal/, /9 przeciwników/, /skrzydłow/i, /torped/i, /ostrzał/i, /JSON/, /przeglądarce/, /bez zapisu/i]) assert.match(text, pattern);
  assert.match(LEXICON_ENTRIES.find(item => item.id === 'waves').paragraphs.join(' '), /domyśln/i);
});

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


test('the HUD lexicon button has an accessible book icon and no visible text label', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const button = html.match(/<button id="lexicon-open"[\s\S]*?<\/button>/)?.[0];
  assert.ok(button);
  assert.match(button, /aria-label="Leksykon gry"/);
  assert.match(button, /<svg[^>]*aria-hidden="true"/);
  assert.doesNotMatch(button, />Leksykon<\/button>/);
});

test('settings do not contain a lexicon button and the HUD retains direct access', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../src/settings-panel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /id="settings-lexicon"/);
  assert.doesNotMatch(panel, /settings-lexicon/);
  assert.match(html, /id="lexicon-open"/);
  assert.match(panel, /el\('lexicon-open'\)\.addEventListener/);
});


test('the torpedo entry uses the current key binding and explains the two-second lock', () => {
  const entry=LEXICON_ENTRIES.find(item=>item.id==='torpedoes');const text=entry.paragraphs.join(' ');
  assert.match(text,/\{torpedo\}/);assert.match(text,/2 sekund/);assert.match(text,/czerwon/);
});
