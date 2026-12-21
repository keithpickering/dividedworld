/**
 * The run sheet's own checks (docs/plans/2026-12-21-effects-deck-plan.md, Task 9): what the acceptance test beside it does not hold. Segment ids are unique,
 * every segment says what happens, a real post is one the sample world has (visible, with a character), the three author beats sit on a seat's own post, and Glitter Bomb's
 * drag has a second post of one author to run past.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const sheet: any[] = read('./run-sheet.json');
const world = read('./world.sample.json');
const expect = (v: unknown, msg?: string) => ({
  toBeGreaterThan: (n: number) => assert.ok((v as number) > n, msg),
  toBe: (x: unknown) => assert.equal(v, x, msg),
  toBeDefined: () => assert.notEqual(v, undefined, msg),
  not: { toBeNull: () => assert.notEqual(v, null, msg), toBe: (x: unknown) => assert.notEqual(v, x, msg) },
});
const segments = sheet.filter((e) => e && 'card' in e && e.id !== 'pile-up');

const acts = new Map<string, any>();
for (const t of world.threads) for (const page of t.pages) for (const a of page.acts) acts.set(a.id, a);

describe('the run sheet, beyond the acceptance test', () => {
  test('there are segments, and their ids are unique', () => {
    expect(segments.length).toBeGreaterThan(0);
    const ids = sheet.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('every segment has beats, an examples array and at least one post', () => {
    expect(segments.length).toBeGreaterThan(0);
    for (const s of segments) {
      expect(typeof s.beats === 'string' && s.beats.length > 0, `${s.id}: beats`).toBe(true);
      expect(Array.isArray(s.examples), `${s.id}: examples`).toBe(true);
      expect(Array.isArray(s.posts) && s.posts.length > 0, `${s.id}: posts`).toBe(true);
    }
  });

  test('every real post is a visible post Act of the sample world with a character, and carries no author', () => {
    expect(segments.length).toBeGreaterThan(0);
    for (const s of segments) for (const p of s.posts) {
      if (!p.real) continue;
      const act = acts.get(p.post);
      expect(act, `${s.id}: ${p.post} is not in the sample world`).toBeDefined();
      expect(act.kind, `${s.id}: ${p.post} is not a post`).toBe('post');
      expect(act.character, `${s.id}: ${p.post} has no character`).not.toBeNull();
      expect(act.hidden, `${s.id}: ${p.post} is hidden`).not.toBe(true);
      expect('author' in p, `${s.id}: a real post has no author`).toBe(false);
    }
  });

  test('the author beats sit on a seat\'s own post', () => {
    for (const card of ['autocorrect', 'you-were-saying', 'present-for-you']) {
      const s = segments.find((x) => x.card === card);
      expect(s, `there is a ${card} segment`).toBeDefined();
      expect(s.posts.some((p: any) => p.real === false && p.author === s.seat), `${card}: no seat-authored post`).toBe(true);
    }
  });

  test('Glitter Bomb\'s drag has the bombed character\'s other posts to run past: one author holds two or more of its posts', () => {
    const s = segments.find((x) => x.card === 'glitter-bomb');
    expect(s, 'there is a glitter-bomb segment').toBeDefined();
    const authorOf = (p: any) => (p.real ? `real:${acts.get(p.post)?.character}` : `seat:${p.author}`);
    const counts = new Map<string, number>();
    for (const p of s.posts) counts.set(authorOf(p), (counts.get(authorOf(p)) ?? 0) + 1);
    expect(Math.max(0, ...counts.values()) >= 2, `glitter-bomb: no author holds two of its posts`).toBe(true);
  });
});
