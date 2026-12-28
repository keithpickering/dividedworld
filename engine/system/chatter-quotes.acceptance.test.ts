// Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 6): the pool's prompt says how to quote, and repairChatter turns the marker into a real quote. Pure code, through chatter.ts; nothing is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatterPrompt, repairChatter, type ChatterInput, type RepairFacts } from './chatter.ts';
import type { QuotablePost } from './quotes.ts';

const GUIDANCE = 'To quote a post you are shown, write [quote #12]their exact words[/quote], with the post\'s own number, and your answer on the line under it. Copy only the words you are answering, exactly as they stand, at most 280 characters. Quote when different parts of your post answer different characters or different points: each quote goes right before the part that answers it, at most 5 in one post. When you speak to everyone at once, or your whole post makes one point, quote nobody; a tag is enough.';

const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
const frame = { premise: 'OFFICE-PREMISE-MEMBER', answerRules: 'OFFICE-ANSWER-RULES' };
type Read = NonNullable<ChatterInput['read']>;
const shown = (act: string, seq: number, body: string) => ({
  act, seq, at: '2026-12-28T09:00:00.000Z', author: `char-${seq}`, name: `Poster${seq}`, pronouns: null, body, replyTo: null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null,
  marks: { you: false, answering: true, repliesToYou: false, quotesYou: false }, thirdPerson: body, tier: 1,
});
const readOf = (posts: ReturnType<typeof shown>[]): Read => ({ posts, omitted: 0, answered: posts.map((p) => p.act), through: posts.length }) as unknown as Read;
const READ = readOf([shown('p1', 1, 'A post shown.')]);
const input = (o: Partial<ChatterInput> = {}): ChatterInput => ({
  premise: 'POOL-PREMISE-LINE', persona: { selfPrompt: 'SELF-PROMPT-LINE', officeLines: {} }, office: 'member', offices: { boss: frame, mod: frame, member: frame }, pronouns: she,
  career: { led: [], offices: [] }, memory: null, notes: [], title: null, read: READ, trigger: 'answered', now: Date.parse('2026-12-28T10:00:00Z'),
  see: { now: Date.parse('2026-12-28T10:00:00Z'), seen: () => null }, diary: [], looseEnds: [], takesACard: 'TAKES-A-CARD-LINE', points: null, offeredCards: [], startThread: false, spinning: false,
  limits: { readMost: 40_000, postMaxLength: 1500, titleMaxLength: 40 }, ...o,
}) as unknown as ChatterInput;
const PITCH = { subject: 'Is SMB3 overrated?', source: null, board: 'General Discussion' };

test('a reply to a post it is shown is told how to quote', () => {
  const { system } = chatterPrompt(input());
  assert.ok(system.includes(GUIDANCE), `the guidance is not in the prompt:\n${system}`);
});

for (const [what, i] of [
  ['a thread start', input({ startThread: true })], ['a spin', input({ startThread: true, spinning: true })], ['a pitch', input({ startThread: true, pitch: PITCH })],
  ['a reply with nothing to read', input({ read: null })], ['a reply with no post shown', input({ read: readOf([]) })],
] as const) {
  test(`[holds] ${what} is not told how to quote`, () => {
    assert.ok(!chatterPrompt(i).system.includes('To quote a post you are shown'), what);
  });
}

const act = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const quotable: readonly QuotablePost[] = [{ act: act(12), seq: 12, own: 'Honestly, SMB3 is overrated and you know it.', body: 'Honestly, SMB3 is overrated and you know it.' }];
const facts = (o: Partial<RepairFacts> = {}): RepairFacts => ({ postMaxLength: 20_000, titleMaxLength: 120, askedTitle: false, offered: [], quotable, ...o });
const repair = (words: string, o: Partial<RepairFacts> = {}) => repairChatter({ words, ...(o.askedTitle ? { title: 'A title' } : {}) }, facts(o));
const words = (r: ReturnType<typeof repairChatter>) => { assert.ok(r.ok, JSON.stringify(r)); return r.answer.words; };
const named = (r: ReturnType<typeof repairChatter>) => r.trims.map((t) => `${t.path}:${t.predicate}`);
const QUOTED = `[quote=${act(12)}]SMB3 is overrated and you know it[/quote]`;

test('a reply\'s marker becomes a real quote', () => {
  const r = repair('[quote #12]smb3 is overrated and you know it[/quote] I do not.');
  assert.equal(words(r), `${QUOTED}\nI do not.`);
  assert.deepEqual(r.trims, []);
});

test('the trims of the quotes are among the answer\'s trims', () => {
  const r = repair('Before. [quote #12]nobody said this[/quote] After.');
  assert.equal(words(r).split(/\s+/).join(' '), 'Before. After.');
  assert.deepEqual(named(r), ['words:quoteFound']);
});

test('the persona\'s wordsMost bounds its own words and not the quote', () => {
  const fits = repair('[quote #12]SMB3 is overrated and you know it[/quote] I do not.', { wordsMost: 20 });
  assert.equal(words(fits), `${QUOTED}\nI do not.`, 'the quote does not count');
  assert.deepEqual(fits.trims, []);
  const long = repair('[quote #12]SMB3 is overrated and you know it[/quote] I do not. And I will go on and on about why that is so', { wordsMost: 20 });
  assert.equal(words(long), `${QUOTED}\nI do not.`, 'the words past it are cut');
  assert.deepEqual(named(long), ['words:maxLength(20)']);
});

const WRITTEN = [
  'Well. [quote #12]SMB3 is overrated[/quote] No.', `Well. [quote=${act(12)}]SMB3 is overrated[/quote] No.`, 'Well. [quote=Spritey]hi[/quote] No.', 'Well. [QUOTE]hi[/QUOTE] No.',
  'Well. [quote #12]never closed. No.', 'Well.[/quote] No.',
];

test('a post that was asked a title holds no quote, whatever was written', () => {
  for (const w of WRITTEN) {
    const got = words(repair(w, { askedTitle: true }));
    assert.ok(!/\[\/?quote/i.test(got), `${w} → ${got}`);
    assert.ok(got.startsWith('Well.') && got.endsWith('No.'), `the words around stay: ${got}`);
  }
});

test('with no posts to quote, the words hold no quote', () => {
  for (const w of WRITTEN) {
    const got = words(repair(w, { quotable: undefined }));
    assert.ok(!/\[\/?quote/i.test(got), `${w} → ${got}`);
    assert.ok(got.startsWith('Well.') && got.endsWith('No.'), `the words around stay: ${got}`);
  }
});

test('words that are only a quote fail as blank words do', () => {
  const r = repair('[quote #12]SMB3 is overrated[/quote]');
  assert.deepEqual(r.ok ? { ok: true, words: r.answer.words } : { ok: false, path: r.path, predicate: r.predicate }, { ok: false, path: 'words', predicate: 'nonEmpty' });
});
