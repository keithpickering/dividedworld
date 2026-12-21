/**
 * The takes' modules (docs/plans/2026-12-21-effects-deck-plan.md, Tasks 11 to 15): each segment's module exists, exports `take`, and names only posts
 * of its run-sheet entry. A module says the posts it names in `export const posts` (the run sheet's post ids); every post id written anywhere in its
 * source, a snapshot's UUID or a deck-written post's `<name>-own-<n>`, must be one of them, so a take cannot reach for a post its entry does not hold.
 * Each task adds its segments' ids to SEGMENTS.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadTake, readSheet, segmentFile } from './shoot.mjs';

/** Task 13: segments 13 to 18. */
const SEGMENTS = ['13-glitter-bomb', '14-this', '15-adflock', '16-time-machine', '17-console-slog', '18-present-for-you'];

/** The post ids a module's source names: snapshot UUIDs and the deck's own written posts. */
export const namedPosts = (source) => [...new Set(source.match(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b[a-z]+-own-\d+\b/g) ?? [])];

const sheet = readSheet();

for (const id of SEGMENTS) {
  test(`${id}: its module exists, exports take, and names only posts of its run-sheet entry`, async () => {
    const entry = sheet.find((e) => e.id === id);
    assert.ok(entry, `the run sheet holds ${id}`);
    const mod = await loadTake(id);
    assert.equal(typeof mod.take, 'function');
    const allowed = new Set(entry.posts.map((p) => p.post));
    assert.ok(Array.isArray(mod.posts) && mod.posts.length > 0, `${id} exports \`posts\`, the run sheet's post ids it names`);
    for (const p of mod.posts) assert.ok(allowed.has(p), `${id} names post ${p}, which its run-sheet entry does not hold (it holds ${[...allowed].join(', ')})`);
    const declared = new Set(mod.posts);
    for (const p of namedPosts(readFileSync(segmentFile(id), 'utf8'))) assert.ok(declared.has(p), `${id}'s source names post ${p}, which its \`posts\` does not`);
  });
}

test('namedPosts finds snapshot ids and written posts, and nothing else', () => {
  assert.deepEqual(namedPosts(`'00000000-0000-4000-8000-00000000000b' "glitter-own-2" seq: 3, 'house'`), ['00000000-0000-4000-8000-00000000000b', 'glitter-own-2']);
});
