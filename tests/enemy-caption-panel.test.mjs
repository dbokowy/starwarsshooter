import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('enemy presentation reuses the cruiser warning panel and retains accessible unit name',()=>{
 const panel=html.match(/<div id="enemy-presentation-caption"[^>]*>[\s\S]*?<\/div>/)?.[0];
 assert.ok(panel);
 assert.match(panel,/class="[^"]*cruiser-warning[^\"]*enemy-presentation-caption/);
 assert.match(panel,/role="status"[^>]*aria-live="polite"[^>]*hidden/);
 assert.match(panel,/NOWA WROGA JEDNOSTKA/);
 assert.match(panel,/id="enemy-presentation-name"/);
});
