/**
 * The segments' modules, held to the run sheet (docs/plans/2026-12-21-effects-deck-plan.md, Tasks 11 to 15): each segment a task films has its module,
 * the module exports `take`, and it names only posts of its own run-sheet entry. A post is named by its id as the sheet writes it (a snapshot's id, or a
 * written post's key such as `saying-own-1`); a module that names a post of another segment, or a snapshot id the sheet gives no segment, would film a
 * post its entry does not hold. Each task adds its segments' ids to SEGMENTS.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkTake, loadTake, readSheet, segmentFile } from './shoot.mjs';

const SEGMENTS = [
  /* Task 14 */
  '19-you-were-saying', '20-heads-will-roll', '21-jimmy-wails', '22-graffiti', '23-its-curtains', '24-stick-around',
];

const sheet = readSheet();
/** Every post id the sheet holds, and every snapshot-shaped id (a UUID), in a module's source. */
const allPosts = new Set(sheet.flatMap((e) => (e.posts ?? []).map((p) => p.post)));
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

/** The posts `source` names that are not `entry`'s own: any of the sheet's post ids, and any UUID at all. */
export function strangers(source, entry) {
  const own = new Set((entry.posts ?? []).map((p) => p.post));
  const named = new Set([...source.matchAll(UUID)].map((m) => m[0]));
  for (const id of allPosts) if (source.includes(id)) named.add(id);
  return [...named].filter((id) => !own.has(id)).sort();
}

test('strangers finds a post of another segment and a UUID the entry does not hold, and passes the entry\'s own', () => {
  const entry = { posts: [{ post: '00000000-0000-4000-8000-00000000000b' }, { post: 'saying-own-1' }] };
  assert.deepEqual(strangers(`const a = '00000000-0000-4000-8000-00000000000b'; const b = 'saying-own-1';`, entry), []);
  assert.deepEqual(strangers(`const a = 'present-own-1'; const b = '00000000-0000-4000-8000-0000000000ff';`, entry), ['00000000-0000-4000-8000-0000000000ff', 'present-own-1']);
});

for (const id of SEGMENTS) {
  test(`${id}: its module exists, exports \`take\`, and names only posts of its run-sheet entry`, async () => {
    const entry = sheet.find((e) => e.id === id);
    assert.ok(entry, `the run sheet holds ${id}`);
    const mod = await loadTake(id);
    checkTake(segmentFile(id), mod);
    assert.deepEqual(strangers(readFileSync(segmentFile(id), 'utf8'), entry), [], `${id} names posts its entry does not hold`);
  });
}
