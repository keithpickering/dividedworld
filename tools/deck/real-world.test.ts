/** real-world.ts, which writes the film's world.json from the owner's real posts (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 1). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { differences, listing, realWorld, textOf, type RealThread } from './real-world.ts';

const read = (name: string) => readFileSync(new URL(`../../instances/divided-world/ui/deck/${name}`, import.meta.url), 'utf8');
const posts = JSON.parse(read('real-posts.json')) as RealThread[];
const world = () => read('world.json');

test('world.json is what the script writes', async () => {
  assert.deepEqual(differences(world(), textOf(await realWorld(posts))), []);
  assert.equal(world(), textOf(await realWorld(posts)));
});

test('a changed word is caught, naming where', async () => {
  const want = textOf(await realWorld(posts));
  const poisoned = want.replaceAll('Fangame dis', 'Fangame dat');
  assert.notEqual(poisoned, want, 'the poison went in');
  const said = differences(poisoned, want);
  assert.ok(said.length > 0, 'the difference is found');
  assert.match(said.join('\n'), /threads\[0\]\.pages\[0\]\.acts\[0\].*body/);
  assert.match(said.join('\n'), /Fangame dat/);
});

test('a difference of layout alone is caught too', async () => {
  const want = textOf(await realWorld(posts));
  assert.ok(differences(JSON.stringify(JSON.parse(want)), want).length > 0);
  assert.ok(differences('not json', want).length > 0);
});

test('the same bytes on whatever day it is run', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-03-01T00:00:00Z') });
  const first = textOf(await realWorld(posts));
  t.mock.timers.setTime(Date.parse('2031-08-09T10:11:12Z'));
  const second = textOf(await realWorld(posts));
  assert.equal(first.length > 1000, true, 'it wrote a world');
  assert.equal(second, first);
});

test('every body of world.json is the real post\'s, letter for letter, with a quote naming the thread\'s post by its number', () => {
  const shot = JSON.parse(world());
  assert.equal(shot.threads.length, posts.length);
  shot.threads.forEach((thread: any, i: number) => {
    const acts = thread.pages.flatMap((p: any) => p.acts);
    const numberOf = new Map<string, number>(acts.map((a: any) => [a.id, a.seq]));
    const bodies = acts.map((a: any) => (a.currentPayload.body as string).replace(/\[quote=([^\]#]+)\]/g, (_, id) => `[quote=#${numberOf.get(id)}]`));
    assert.deepEqual(bodies, posts[i]!.posts.map((p) => p.body), posts[i]!.title);
    assert.deepEqual(acts.map((a: any) => a.createdAt), posts[i]!.posts.map((p) => new Date(p.at).toISOString()));
    assert.equal(thread.thread.title, posts[i]!.title);
  });
});

test('world.json holds no address, account, class or reaction', () => {
  const text = world();
  assert.ok(text.length > 1000, 'there is a world to read');
  for (const no of ['@example', '"email"', '"account"', 'jabroni']) assert.ok(!text.includes(no), `it holds ${no}`);
  for (const t of JSON.parse(text).threads) {
    for (const page of t.pages) {
      assert.deepEqual(page.plays, []);
      for (const a of page.acts) assert.equal(a.kind, 'post');
      assert.deepEqual(Object.values(page.tallies), page.acts.map(() => ({})), 'no post has a reaction');
      assert.deepEqual([page.counts, page.mine, page.voters], [[], [], []]);
    }
    for (const p of Object.values<any>(t.profiles)) { assert.deepEqual(p.reveals, []); assert.deepEqual(p.turns, []); }
  }
});

test('a quote of a number that is not an earlier post of its thread is refused', async () => {
  const bad = (n: number) => [{ key: 'k', board: 'General', title: 'T', posts: [{ by: 'A', body: 'one', at: '2026-11-18T00:00:00Z' }, { by: 'B', body: `[quote=#${n}]one[/quote]`, at: '2026-11-18T00:01:00Z' }] }];
  for (const n of [2, 3, 0]) await assert.rejects(realWorld(bad(n)), new RegExp(`#${n}`));
});

test('--list names each post by its thread\'s key and number, with its Act id and author', async () => {
  const shot = await realWorld(posts);
  const lines = listing(shot, posts);
  assert.equal(lines.length, posts.reduce((n, t) => n + t.posts.length, 0));
  const first = shot.threads[0]!.pages[0]!.acts[0]!;
  assert.ok(lines[0]!.startsWith(`no-more-fangames#1  ${first.id}  Hotel Mario: Every day I hear da same thing.`), lines[0]);
});

test('no id of world.json is one of the sample\'s, so a run-sheet entry that forgets its `world` names no post rather than another', () => {
  const idsOf = (name: string) => new Set<string>(JSON.parse(read(name)).threads.flatMap((t: any) => [t.id, ...Object.keys(t.profiles), ...t.pages.flatMap((p: any) => p.acts.map((a: any) => a.id))]));
  const real = idsOf('world.json');
  assert.ok(real.size > 36);
  assert.deepEqual([...idsOf('world.sample.json')].filter((id) => real.has(id)), []);
});
