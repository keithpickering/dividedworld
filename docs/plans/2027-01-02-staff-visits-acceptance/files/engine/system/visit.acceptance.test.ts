// The answer in an opened thread: its schema and its repair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repairVisit, visitSchema, type VisitFacts } from './visit.ts';
import type { OfferedReactions } from './reactions.ts';
import { schemaProblems } from './schema.ts';

const reactions: OfferedReactions = { on: [{ act: 'a3', name: '3' }], feelings: [{ key: 'fire', emoji: '🔥' }, { key: 'salute', emoji: '🫡' }], cap: 3, left: [] };
const facts = (o: Partial<VisitFacts> = {}): VisitFacts => ({ mayPost: true, posts: [{ act: 'a1', seq: 1 }, { act: 'a3', seq: 3 }], reactions, limits: { postMaxLength: 2000 }, ...o });
const properties = (f: VisitFacts) => (visitSchema(f) as any).properties as Record<string, any>;
/** A post's number as the schema asks for it. */
const number = (n: number): unknown => (properties(facts())?.to?.type === 'string' ? String(n) : n);
const WORDS = 'That one was mine.';
const react = [{ on: '3', feeling: 'fire' }];

test('where the persona may post, the schema asks for the choice first, then has the words and the post answered', () => {
  const s = visitSchema(facts()) as any;
  assert.equal(Object.keys(s.properties)[0], 'choice');
  assert.deepEqual(s.properties.choice.enum, ['reply', 'quiet']);
  assert.ok(s.required.includes('choice'));
  assert.ok('words' in s.properties && 'to' in s.properties);
});

test('where it may not, the schema has no choice, words or post answered; `reactions` is there and required exactly where offered', () => {
  for (const mayPost of [true, false]) {
    for (const offered of [reactions, null]) {
      const s = visitSchema(facts({ mayPost, reactions: offered })) as any;
      for (const key of ['choice', 'words', 'to']) assert.equal(key in s.properties, mayPost, `${key}, mayPost ${mayPost}`);
      assert.equal('reactions' in s.properties, offered !== null);
      assert.equal((s.required ?? []).includes('reactions'), offered !== null);
    }
  }
});

test('the schema, with sixteen feelings and everything offered, has no problem for the provider', () => {
  const feelings = Array.from({ length: 16 }, (_, n) => ({ key: `feeling-${n}`, emoji: String.fromCodePoint(0x1f600 + n) }));
  const posts = Array.from({ length: 30 }, (_, n) => ({ act: `a${n + 1}`, seq: n + 1 }));
  const on = posts.map((p) => ({ act: p.act, name: String(p.seq) }));
  assert.deepEqual(schemaProblems(visitSchema(facts({ posts, reactions: { on, feelings, cap: 3, left: [], line: 'A line.' } }))), []);
});

test('a reply gives the words and the numbered post\'s Act, or none; quiet, or no leave to post, gives no reply', () => {
  const reply = (raw: unknown, f = facts()) => repairVisit(raw, f).reply;
  const to = (r: ReturnType<typeof reply>) => { assert.ok(r); return [r.words, r.to]; };
  assert.deepEqual(to(reply({ choice: 'reply', words: WORDS, to: number(3), reactions: [] })), [WORDS, 'a3']);
  assert.deepEqual(to(reply({ choice: 'reply', words: WORDS, reactions: [] })), [WORDS, null]);
  assert.deepEqual(to(reply({ choice: 'reply', words: WORDS, to: number(99), reactions: [] })), [WORDS, null]);
  assert.deepEqual(to(reply({ words: WORDS, to: number(1) })), [WORDS, 'a1']);
  assert.equal(reply({ choice: 'quiet', words: WORDS, to: number(3) }), null);
  assert.equal(reply({ choice: 'reply', words: WORDS, to: number(3) }, facts({ mayPost: false })), null);
  assert.equal(reply({ words: WORDS }, facts({ mayPost: false })), null);
});

test('an empty reply gives no reply and a why, and keeps the reactions', () => {
  for (const words of ['', '   ']) {
    const out = repairVisit({ choice: 'reply', words, reactions: react }, facts());
    assert.equal(out.reply, null);
    assert.ok(typeof out.why === 'string' && out.why.length > 0);
    assert.deepEqual(out.reactions, [{ act: 'a3', kind: 'fire' }]);
  }
});

test('the reactions are those offered, none where none were, and nothing throws', () => {
  assert.deepEqual(repairVisit({ choice: 'quiet', reactions: react }, facts()).reactions, [{ act: 'a3', kind: 'fire' }]);
  assert.deepEqual(repairVisit({ reactions: react }, facts({ mayPost: false })).reactions, [{ act: 'a3', kind: 'fire' }]);
  assert.deepEqual(repairVisit({ choice: 'quiet', reactions: react }, facts({ reactions: null })).reactions, []);
  for (const raw of [undefined, null, 'reply', 7, [], {}, { choice: 5, words: 5, to: {}, reactions: 'fire' }]) {
    for (const f of [facts(), facts({ mayPost: false, reactions: null })]) {
      const out = repairVisit(raw, f);
      assert.deepEqual(out.reactions, [], JSON.stringify(raw));
      assert.equal(out.reply, null, JSON.stringify(raw));
    }
  }
});
