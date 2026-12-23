/**
 * Every take's module exists, exports `take`, and names only posts of its run-sheet entry (docs/plans/2026-12-21-effects-deck-plan.md, Tasks 11 to
 * 15). A segment module says which posts it films in `export const posts`, and writes no other post's id or key into its source. A PR that adds
 * takes appends their ids to SEGMENTS.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { alternateFor } from './segments/pile-up.mjs';
import { readSheet, segmentFile } from './shoot.mjs';

const SEGMENTS = [
  '01-whoops', '02-kick-me', '03-autocorrect', '04-feelin-fab', '05-feelin-glam', '06-steel-chair', '07-whodunnit', '08-tune-it-out',
  '09-laugh-track', '10-below-the-fold', '11-hot-box', '12-blind-study', '13-glitter-bomb', '14-this', '15-adflock', '16-time-machine',
  '17-console-slog', '18-present-for-you', '19-you-were-saying', '20-heads-will-roll', '21-jimmy-wails', '22-graffiti', '23-its-curtains',
  '24-stick-around', 'pile-up', 'end',
];

/** Post keys as a module's source writes them: a snapshot Act id, or a post a take writes itself (`autocorrect-own-1`). */
const WRITTEN = /(['"`])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z-]+-own-\d+)\1/g;

const sheet = readSheet();
for (const id of SEGMENTS) {
  test(`${id}: its module exists, exports take, and names only posts of its run-sheet entry`, async () => {
    const entry = sheet.find((e) => e.id === id);
    assert.ok(entry, `the run sheet holds ${id}`);
    const file = segmentFile(id);
    assert.ok(existsSync(file), `${file} is missing`);
    const mod = await import(pathToFileURL(file).href);
    assert.equal(typeof mod.take, 'function', `${file} exports take`);
    assert.ok(Array.isArray(mod.posts), `${file} exports posts, an array`);
    /* The pile-up and the end card film the stage's own thread and name no post in the sheet. */
    const allowed = new Set((entry.posts ?? []).map((p) => p.post));
    for (const post of mod.posts) assert.ok(allowed.has(post), `${file} exports the post ${post}, which ${id}'s entry does not hold`);
    for (const [, , written] of readFileSync(file, 'utf8').matchAll(WRITTEN)) assert.ok(allowed.has(written), `${file} writes the post ${written}, which ${id}'s entry does not hold`);
  });
}

test('pile-up: a refused card is replaced by the sheet\'s alternate for it, and any other failure is not', () => {
  const entry = sheet.find((e) => e.id === 'pile-up');
  const refused = new Error("accountant's tune-it-out on post 2 was refused: not now");
  assert.deepEqual(alternateFor(entry, 'tune-it-out', refused), { card: 'adflock', replaces: 'tune-it-out', reason: refused.message });
  assert.equal(alternateFor(entry, 'its-curtains', refused), null);
  assert.equal(alternateFor(entry, 'whoops', refused), null);
  assert.equal(alternateFor(entry, 'tune-it-out', new Error('the thread has no post 2')), null);
});
