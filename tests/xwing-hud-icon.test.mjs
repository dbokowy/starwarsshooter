import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('player lives and wingmen share the supplied X-wing HD icon', async () => {
  assert.ok(existsSync('public/assets/x-wing-hd.svg'), 'the supplied icon is bundled with the game');
  const [icon, html, css] = await Promise.all([
    readFile('public/assets/x-wing-hd.svg'),
    readFile('index.html', 'utf8'),
    readFile('src/style.css', 'utf8'),
  ]);
  assert.equal(createHash('sha256').update(icon).digest('hex'), '69724ddce582000fef1604e17eedd726b1c0890227697eee85075b4acd271301');
  assert.equal((html.match(/class="ally-icon life-icon"/g) || []).length, 3);
  assert.equal((html.match(/class="ally-icon"/g) || []).length, 2);
  const rule = css.match(/\.ally-icon\s*\{([^}]+)\}/)?.[1];
  assert.ok(rule, 'both HUD sections use the shared icon style');
  assert.match(rule, /mask:\s*url\(['"]?\/assets\/x-wing-hd\.svg/);
  assert.match(rule, /-webkit-mask:\s*url\(['"]?\/assets\/x-wing-hd\.svg/);
  assert.match(css, /\.ally-slot\.down\s+\.ally-icon\s*\{/);
  assert.match(css, /\.player-lives\s+\.life-icon\.down\s*\{/);
});
