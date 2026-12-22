/**
 * Acceptance tests for Task 3 of The Pound: `ownerReadProblems` from tools/check-owner-reads.mjs, on migrations made up
 * here. Written from the Spec before the code.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownerReadProblems } from './check-owner-reads.mjs';

/** A view that reads the mask's owner now. */
const now = (name: string) => `create view ${name} as\n  select c.id, h.at\n  from characters c join history h on h.character = c.id\n  where c.owner = auth.uid();\n`;
/** A view that reads who held the mask at the row's moment. */
const held = (name: string) => `create or replace view ${name} as\n  select c.id, h.at\n  from characters c join history h on h.character = c.id\n  where held_by(c.id, auth.uid(), h.at);\n`;
/** A view that reads the caller's stretches. */
const stretched = (name: string) => `create or replace view ${name} as\n  select h.character, h.at\n  from stretches_of(auth.uid()) s join history h on h.character = s.character and h.at >= s.from_at and h.at < s.until;\n`;

const sql = (...texts: string[]) => texts.map((text, i) => ({ path: `supabase/migrations/${String(i + 1).padStart(4, '0')}_made.sql`, text }));
const none = { now: [] as string[], then: [] as string[], payer: [] as string[] };
const problems = (files: { path: string; text: string }[], lists: Partial<typeof none>): string[] => ownerReadProblems(files, { ...none, ...lists });

/** Exactly one problem, and it names `name`. */
function only(found: string[], name: string, what: string): void {
  assert.equal(found.length, 1, `${what}: one problem, found ${JSON.stringify(found)}`);
  assert.match(found[0]!, new RegExp(`\\b${name}\\b`), `${what}: it names ${name}`);
}

test('a view that reads the owner and is in no list is named; a listed one is not', () => {
  const files = sql(now('my_alpha') + now('my_bravo'), held('my_charlie'), stretched('my_delta'), now('my_echo'));
  only(problems(files, { now: ['my_alpha'], then: ['my_charlie', 'my_delta'], payer: ['my_bravo'] }), 'my_echo', 'one view unlisted');
});

test('a view that reads no owner needs no list, beside one that does', () => {
  const files = sql('create view open_view as\n  select c.id from characters c;\n', now('my_alpha'));
  only(problems(files, {}), 'my_alpha', 'an open view and an owned one');
});

test('a listed name that no definition has is named, in each list', () => {
  const files = sql(now('my_alpha'), held('my_charlie'));
  for (const list of ['now', 'then', 'payer'] as const) {
    const lists = { now: ['my_alpha'], then: ['my_charlie'], payer: [] as string[] };
    lists[list] = [...lists[list], 'my_ghost'];
    only(problems(files, lists), 'my_ghost', `a ghost in ${list}`);
  }
});

test('a view listed in then must call held_by or stretches_of', () => {
  const files = sql(held('my_charlie'), stretched('my_delta'), now('my_alpha'));
  only(problems(files, { then: ['my_charlie', 'my_delta', 'my_alpha'] }), 'my_alpha', 'one then view reading the owner now');
});

test('only the newest definition of a name counts', () => {
  const replaced = (name: string) => now(name).replace('create view', 'create or replace view');
  only(problems(sql(held('my_charlie'), replaced('my_charlie')), { then: ['my_charlie'] }), 'my_charlie', 'held_by dropped by a later migration');
  const files = sql(
    now('my_alpha') + now('my_bravo'),
    held('my_alpha') + 'create or replace view my_bravo as\n  select c.id from characters c;\n',
    now('my_echo'),
  );
  only(problems(files, { then: ['my_alpha'] }), 'my_echo', 'a later migration puts two views right');
});
