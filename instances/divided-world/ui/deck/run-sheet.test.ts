/**
 * The run sheet's own checks (docs/plans/2026-12-21-effects-deck-plan.md, Task 9; docs/plans/2026-12-23-deck-real-posts-plan.md, Task 1): what the
 * acceptance test beside it does not hold. Segment ids are unique and every segment says what happens. An entry's `world`, where it has one, is
 * `snapshot` (world.json; the sample otherwise), and its posts are looked up there. A real post is one that world has (visible, with a character); a
 * look named for one of its `examples` is a theme, with a mode for `house` alone; the three author beats sit on a post its author can be seated on;
 * Glitter Bomb's drag has a second post of one author to run past; and no entry on the snapshot seats the film's own Snuckles, whose class is made up
 * and would show beside the real Snuckles's posts (a module that names him is caught by tools/deck/segments.test.mjs). Each check is a function of an entry, so it is also held to entries made
 * wrong on purpose.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const sheet: any[] = read('./run-sheet.json');
const segments = sheet.filter((e) => e && 'card' in e && e.id !== 'pile-up');
/* The themes: the house one and each sheet beside it. */
const themes = ['house', ...readdirSync(new URL('../themes/', import.meta.url)).filter((f) => f.endsWith('.css')).map((f) => f.slice(0, -4))];

const actsOf = (world: any) => new Map<string, any>(world.threads.flatMap((t: any) => t.pages.flatMap((p: any) => p.acts)).map((a: any) => [a.id, a]));
const worlds = { sample: actsOf(read('./world.sample.json')), snapshot: actsOf(read('./world.json')) };
/** The Acts of the world an entry's posts are looked up in; a word that names no world has none. */
const actsFor = (s: any): Map<string, any> => (s.world === undefined ? worlds.sample : s.world === 'snapshot' ? worlds.snapshot : new Map());

const AUTHOR_BEATS = ['autocorrect', 'you-were-saying', 'present-for-you'];

function worldFaults(s: any): string[] {
  return s.world === undefined || s.world === 'snapshot' ? [] : [`${s.id}: world is "${s.world}", and only "snapshot" may be said`];
}

function lookFaults(s: any): string[] {
  return Object.entries<any>(s.looks ?? {}).flatMap(([example, { look, mode, ...rest }]) => [
    ...(s.examples.includes(example) ? [] : [`${s.id}: a look for "${example}", which is none of its examples`]),
    ...(themes.includes(look) ? [] : [`${s.id}: ${example}'s look "${look}" is no theme`]),
    ...(look === 'house' ? (mode === 'light' || mode === 'dark' ? [] : [`${s.id}: ${example}'s house needs a mode`]) : mode === undefined ? [] : [`${s.id}: ${example}: only house has a mode`]),
    ...Object.keys(rest).map((k) => `${s.id}: ${example}'s look holds "${k}"`),
  ]);
}

function realPostFaults(s: any): string[] {
  const acts = actsFor(s);
  return s.posts.filter((p: any) => p.real).flatMap((p: any) => {
    const act = acts.get(p.post);
    if (!act) return [`${s.id}: ${p.post} is not in its world`];
    return [
      ...(act.kind === 'post' ? [] : [`${s.id}: ${p.post} is not a post`]),
      ...(act.character ? [] : [`${s.id}: ${p.post} has no character`]),
      ...(act.hidden === true ? [`${s.id}: ${p.post} is hidden`] : []),
      ...('author' in p ? [`${s.id}: a real post has no author`] : []),
    ];
  });
}

/* On the sample only a seat's own post has a player the stage can sit as; on the snapshot a real post's author is one too (`author:<name>`). */
function authorFaults(s: any): string[] {
  if (!AUTHOR_BEATS.includes(s.card)) return [];
  const own = s.posts.some((p: any) => (p.real ? s.world === 'snapshot' && Boolean(actsFor(s).get(p.post)?.character) : p.author === s.seat));
  return own ? [] : [`${s.id}: no post its author can be seated on`];
}

function dragFaults(s: any): string[] {
  if (s.card !== 'glitter-bomb') return [];
  const authorOf = (p: any) => (p.real ? `real:${actsFor(s).get(p.post)?.character ?? `missing ${p.post}`}` : `seat:${p.author}`);
  const counts = new Map<string, number>();
  for (const p of s.posts) counts.set(authorOf(p), (counts.get(authorOf(p)) ?? 0) + 1);
  return Math.max(0, ...counts.values()) >= 2 ? [] : [`${s.id}: no author holds two of its posts`];
}

/* The real Snuckles is in the snapshot's threads: he is seated as `author:Snuckles`, and the film's never is there. */
function snucklesFaults(s: any): string[] {
  return s.world === 'snapshot' && s.seat === 'snuckles' ? [`${s.id}: the film's Snuckles is seated on the real posts: use another seat, or "author:Snuckles"`] : [];
}

describe('the run sheet, beyond the acceptance test', () => {
  test('there are segments, and their ids are unique', () => {
    assert.ok(segments.length > 0, 'the sheet has segments');
    const ids = sheet.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, 'segment ids are unique');
  });

  test('every segment has beats, an examples array and at least one post', () => {
    assert.ok(segments.length > 0, 'the sheet has segments');
    for (const s of segments) {
      assert.ok(typeof s.beats === 'string' && s.beats.length > 0, `${s.id}: beats`);
      assert.ok(Array.isArray(s.examples), `${s.id}: examples`);
      assert.ok(Array.isArray(s.posts) && s.posts.length > 0, `${s.id}: posts`);
    }
  });

  test('every entry\'s world is the sample or the snapshot, and its looks are for its examples', () => {
    assert.deepEqual(segments.flatMap((s) => [...worldFaults(s), ...lookFaults(s)]), []);
  });

  test('every real post is a visible post Act of its world with a character, and carries no author', () => {
    assert.ok(segments.length > 0, 'the sheet has segments');
    assert.deepEqual(segments.flatMap(realPostFaults), []);
  });

  test('the author beats sit on a post its author can be seated on', () => {
    for (const card of AUTHOR_BEATS) assert.ok(segments.some((s) => s.card === card), `there is a ${card} segment`);
    assert.deepEqual(segments.flatMap(authorFaults), []);
  });

  test('no segment on the real posts seats the film\'s Snuckles', () => {
    assert.ok(segments.length > 0, 'the sheet has segments');
    assert.deepEqual(sheet.flatMap(snucklesFaults), []);
  });

  test('Glitter Bomb\'s drag has the bombed character\'s other posts to run past: one author holds two or more of its posts', () => {
    assert.ok(segments.some((s) => s.card === 'glitter-bomb'), 'there is a glitter-bomb segment');
    assert.deepEqual(segments.flatMap(dragFaults), []);
  });
});

/* The two worlds' own posts: two of one author and one of another, in each. */
const [mine, theirs] = ((): [any[], any] => {
  const posts = [...worlds.snapshot.values()];
  const two = posts.find((a) => posts.filter((b) => b.character === a.character).length >= 2);
  return [posts.filter((b) => b.character === two.character).slice(0, 2), posts.find((b) => b.character !== two.character)];
})();
const sampled = [...worlds.sample.values()].find((a) => a.kind === 'post');
const real = (act: any) => ({ post: act.id, real: true });
const entry = (over: object) => ({ id: '99-made-up', card: 'glitter-bomb', seat: 'accountant', world: 'snapshot', examples: ['one', 'two'], posts: mine.map(real), ...over });
const faults = (s: any) => [worldFaults, lookFaults, realPostFaults, authorFaults, dragFaults, snucklesFaults].flatMap((f) => f(s));

describe('the run sheet\'s checks, on made-up entries', () => {
  test('an entry on the snapshot passes: a look for each example, and its real posts found in world.json', () => {
    const looks = { one: { look: 'midnight' }, two: { look: 'house', mode: 'dark' } };
    for (const card of ['glitter-bomb', ...AUTHOR_BEATS]) assert.deepEqual(faults(entry({ card, looks })), [], card);
  });

  /* An id that only the other world has tells a lookup in the wrong one apart. */
  test('a world that is no world, and a post looked up in the other world, are caught', () => {
    const only = (from: Map<string, any>, other: Map<string, any>) => [...from.values()].find((a) => a.kind === 'post' && !other.has(a.id));
    assert.match(faults(entry({ world: 'sample' })).join(), /world is "sample"/);
    assert.match(faults(entry({ posts: [{ post: 'ffffffff-ffff-4fff-8fff-ffffffffffff', real: true }] })).join(), /is not in its world/);
    assert.match(faults(entry({ world: undefined, posts: [real(only(worlds.snapshot, worlds.sample))] })).join(), /is not in its world/);
    assert.match(faults(entry({ posts: mine.map((a) => ({ ...real(a), author: 'accountant' })) })).join(), /a real post has no author/);
  });

  test('a look that is for no example, no theme, or a mode it cannot hold, is caught', () => {
    const cases: [object, RegExp][] = [
      [{ three: { look: 'midnight' } }, /"three", which is none of its examples/],
      [{ one: { look: 'sepia' } }, /"sepia" is no theme/],
      [{ one: { look: 'house' } }, /house needs a mode/],
      [{ one: { look: 'midnight', mode: 'dark' } }, /only house has a mode/],
      [{ one: { look: 'midnight', motion: 'full' } }, /holds "motion"/],
    ];
    for (const [looks, said] of cases) assert.match(faults(entry({ looks })).join(), said);
  });

  test('the film\'s Snuckles seated on the snapshot is caught; on the sample, or as the real one, he is not', () => {
    assert.match(faults(entry({ seat: 'snuckles' })).join(), /the film's Snuckles is seated on the real posts/);
    assert.deepEqual(faults(entry({ seat: 'author:Snuckles' })), []);
    assert.doesNotMatch(faults(entry({ seat: 'snuckles', world: undefined })).join(), /the film's Snuckles/);
  });

  test('an author beat with no post to seat its author on is caught, and so is a drag with nothing to run past', () => {
    const seats = [{ post: 'x', real: false, author: 'wholesome' }, { post: 'y', real: false, author: 'wholesome' }];
    assert.match(faults(entry({ card: 'autocorrect', world: undefined, posts: seats })).join(), /no post its author can be seated on/);
    assert.match(faults(entry({ card: 'autocorrect', world: undefined, posts: [real(sampled)] })).join(), /no post its author can be seated on/);
    assert.match(faults(entry({ posts: [real(mine[0]), real(theirs)] })).join(), /no author holds two/);
  });
});
