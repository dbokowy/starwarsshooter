import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('HUD shows speed before health and removes explanatory captions', () => {
  assert.ok(html.indexOf('class="bar bar-speed"') < html.indexOf('class="bar bar-shield"'));
  assert.doesNotMatch(html, /class="(?:team-label|status-key|sub)"/);
  assert.match(html, /id="enemy-icons"[^>]*aria-label=/);
  assert.match(html, /id="ally-icons"[^>]*aria-label=/);
});

test('turbo status is compact and remains available to assistive technology', { skip: !html.includes('id="turbo-hud"') }, () => {
  const turbo = html.match(/<div id="turbo-hud"[\s\S]*?<\/div>/)?.[0];
  assert.ok(turbo);
  assert.match(turbo, /class="turbo-symbol"/);
  assert.match(turbo, /class="sr-only"[^>]*>Turbo/);
  assert.match(turbo, /id="turbo-state"/);
  assert.doesNotMatch(turbo, /<kbd\b|id="turbo-key"/);
  assert.match(turbo, /id="turbo-meter-fill"/);
  assert.match(html, /id="help-turbo"/,'the control remains in the help screen');
  assert.doesNotMatch(turbo, /<span>TURBO/);
});
