/** What the stylesheet must hold that no page in a test draws (cut-to-pieces.css). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('./cut-to-pieces.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, on, does]) => ({ on: on!.split(/,(?![^(]*\))/).map((s) => s.trim()), does: does! }));

test('a piece is placed by its `transform` alone: a `scale` of its own would scale the way there too, and a lifted piece would jump from under the pointer', () => {
  const own = rules.filter(({ on }) => on.some((s) => /\.dw-cut-piece(\[[^\]]*\])*$/.test(s)));
  assert.ok(own.length > 2);
  for (const { on, does } of own) assert.doesNotMatch(does, /(^|[\s;])(scale|rotate|translate|transform)\s*:/, on.join());
});

test('only the row\'s own content area is held to its height, not one of another post\'s inside its words', () => {
  const held = rules.filter(({ does }) => does.includes('--dw-cut-area')).flatMap(({ on }) => on);
  assert.deepEqual(held, ['[data-kb-post-row][data-dw-cut] > [data-kb-content-area]']);
});

test('a finger scrolls the page from a piece until there is a heap to press', () => {
  const held = rules.filter(({ does }) => /touch-action:\s*none/.test(does)).flatMap(({ on }) => on);
  assert.deepEqual(held, [".dw-cut[data-phase='heap'] .dw-cut-hit"]);
});

test('until the cut the live row is what shows, with no seam of a copy over it, and at the end it shows through again', () => {
  const hidden = (phase: string) => rules.some(({ on, does }) => on.some((s) => s.includes(`[data-phase='${phase}']`) && s.includes('.dw-cut-hole')) && /opacity:\s*0/.test(does));
  assert.deepEqual(['whole', 'glimpse', 'slice', 'burst', 'heap', 'ending'].filter(hidden), ['whole', 'glimpse', 'ending']);
});

test('pieces that wait for their copies are hidden by their opacity too: a copied picture has a `visibility` of its own, which would show through theirs', () => {
  const [waits, ...more] = rules.filter(({ on }) => on.some((s) => s.includes('[data-waits]')));
  assert.equal(more.length, 0);
  assert.match(waits!.does, /visibility:\s*hidden/);
  assert.match(waits!.does, /opacity:\s*0/);
});
