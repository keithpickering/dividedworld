/**
 * The segments' modules, held without a browser (docs/plans/2026-12-21-effects-deck-plan.md, Task 11): each id in `SEGMENT_IDS` has a module,
 * the module exports `take`, and every post it names by id is one of its run-sheet entry's posts. Tasks 11 to 14 add their segments to the list.
 * A post addressed by its number in a thread (`seq`) is not an id and is not held here.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { alternateFor } from './segments/pile-up.mjs';
import { findSegment, loadTake, readSheet, segmentFile } from './shoot.mjs';

const SEGMENT_IDS = ['pile-up', 'end'];

/** A post's id as the run sheet writes one: a snapshot's UUID, or a take's own `<card>-own-<n>`. */
const POST_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b[a-z]+-own-\d+\b/g;

const sheet = readSheet(new URL('../../instances/divided-world/ui/deck/run-sheet.json', import.meta.url).pathname);

for (const id of SEGMENT_IDS) {
  test(`${id}: its module exists, exports \`take\`, and names only posts of its run-sheet entry`, async () => {
    const entry = findSegment(sheet, id);
    const mod = await loadTake(id);
    assert.equal(typeof mod.take, 'function');
    const held = new Set((entry.posts ?? []).map((p) => p.post));
    const named = readFileSync(segmentFile(id), 'utf8').match(POST_ID) ?? [];
    assert.deepEqual(named.filter((post) => !held.has(post)), []);
  });
}

test('pile-up: a refused card is replaced by the sheet\'s alternate for it, and any other failure is not', () => {
  const entry = findSegment(sheet, 'pile-up');
  const refused = new Error("wholesome's its-curtains on post 2 was refused: not now");
  assert.deepEqual(alternateFor(entry, 'its-curtains', refused), { card: 'below-the-fold', replaces: 'its-curtains', reason: refused.message });
  assert.equal(alternateFor(entry, 'tune-it-out', refused)?.card, 'adflock');
  assert.equal(alternateFor(entry, 'whoops', refused), null);
  assert.equal(alternateFor(entry, 'its-curtains', new Error('the thread has no post 2')), null);
});
