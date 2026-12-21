// A persona's size, the room's size and the bound (docs/plans/2026-12-21-staff-voices-plan.md, Task 1): what the pool's prompt says of how long a persona writes and of how long the post it answers is,
// the roster's check of a persona's `length`, and the bound `repairChatter` cuts a reply to. Pure code, through chatter.ts, instance.ts and the instance's own roster; nothing is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_WORDS_MOST, chatterPrompt, repairChatter, type ChatterInput } from './chatter.ts';
import { instanceProblems } from '../rules/instance.ts';
import { instance as dividedWorld } from '../../instances/divided-world/index.ts';

const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
const frame = { premise: 'OFFICE-PREMISE-MEMBER', answerRules: 'OFFICE-ANSWER-RULES' };
type Read = NonNullable<ChatterInput['read']>;
type Length = { readonly usual: string; readonly most: number };

const post = (act: string, seq: number, body: string, answering: boolean, thirdPerson = `${body} (as a third person reads it)`) => ({
  act, seq, at: '2026-12-21T09:00:00.000Z', author: `char-${seq}`, name: `Poster${seq}`, pronouns: null, body, replyTo: null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null,
  marks: { you: false, answering, repliesToYou: false, quotesYou: false }, thirdPerson, tier: answering ? 1 : 5,
});
const readOf = (posts: ReturnType<typeof post>[], answered: string[]): Read => ({ posts, omitted: 0, answered, through: posts.length }) as unknown as Read;

// The postMaxLength of 1500 is one number the rest of the prompt does not hold, so `at most 1500 characters` can only be the words' line.
const limits = { readMost: 40_000, postMaxLength: 1500, titleMaxLength: 40 };
const input = (o: Partial<ChatterInput> = {}): ChatterInput => ({
  premise: 'POOL-PREMISE-LINE',
  persona: { selfPrompt: 'SELF-PROMPT-LINE', officeLines: {} },
  office: 'member',
  offices: { boss: frame, mod: frame, member: frame },
  pronouns: she,
  career: { led: [], offices: [] },
  memory: null,
  notes: [],
  title: null,
  read: null,
  trigger: 'answered',
  now: Date.parse('2026-12-21T10:00:00Z'),
  see: { now: Date.parse('2026-12-21T10:00:00Z'), seen: () => null },
  diary: [],
  looseEnds: [],
  takesACard: 'TAKES-A-CARD-LINE',
  points: null,
  offeredCards: [],
  startThread: false,
  spinning: false,
  limits,
  ...o,
}) as unknown as ChatterInput;

const A_LINE_OR_TWO: Length = { usual: 'a line or two', most: 300 };
const reply = (o: Partial<ChatterInput> = {}) => input({ startThread: false, ...o });
const opening = (o: Partial<ChatterInput> = {}) => input({ startThread: true, ...o });
const pitched = (o: Partial<ChatterInput> = {}) => input({ startThread: true, pitch: { subject: 'Is SMB3 overrated?', source: null, board: 'General Discussion' }, ...o });

const TODAY = 'Your words are a post on the board, in your own voice, at most 1500 characters.';
const USUAL_REPLY = (usual: string, most: number) => `Your words are a post on the board, in your own voice. You usually write ${usual}, and a reply of yours is never more than ${most} characters.`;
const USUAL_OPENING = (usual: string) => `You usually write ${usual}; an opening post may run longer when it has a subject to set up.`;
const room = (n: number) => `The newest post you are answering is ${n} characters long. A short post gets a short answer.`;
const count = (text: string, part: string) => text.split(part).length - 1;

/* ------------------------------------------------------------------------------------------------ a persona's size --- */

test('a reply from a persona with a length is told how it usually writes and its own bound, and no longer the engine\'s', () => {
  const { system } = chatterPrompt(reply({ length: A_LINE_OR_TWO }));
  assert.ok(system.includes(USUAL_REPLY('a line or two', 300)), system);
  assert.ok(!system.includes('at most 1500 characters'), 'the engine\'s bound is not said');
});

test('the reply\'s bound is the persona\'s most, held to the engine\'s own bound', () => {
  const small = chatterPrompt(reply({ length: A_LINE_OR_TWO, limits: { ...limits, postMaxLength: 200 } })).system;
  assert.ok(small.includes(USUAL_REPLY('a line or two', 200)), 'postMaxLength 200 under most 300');
  const huge = chatterPrompt(reply({ length: { usual: 'a lot', most: 5000 }, limits: { ...limits, postMaxLength: 20_000 } })).system;
  assert.ok(huge.includes(USUAL_REPLY('a lot', CHATTER_WORDS_MOST)), 'CHATTER_WORDS_MOST under most 5000');
});

test('an opening post keeps the engine\'s line and then says how the persona usually writes and that an opening post may run longer', () => {
  for (const [what, i] of [['a thread start', opening({ length: A_LINE_OR_TWO })], ['a spin', opening({ length: A_LINE_OR_TWO, spinning: true })], ['a pitch', pitched({ length: A_LINE_OR_TWO })]] as const) {
    const { system } = chatterPrompt(i);
    const today = system.indexOf(TODAY);
    const usual = system.indexOf(USUAL_OPENING('a line or two'));
    assert.ok(today >= 0, `${what}: the engine's line, as it stands`);
    assert.ok(usual > today, `${what}: the size comes after the engine's line`);
    assert.ok(!system.includes('never more than'), `${what}: no reply bound`);
  }
});

test('[holds] without a length the line is today\'s, for a reply and for an opening post', () => {
  for (const i of [reply(), opening(), pitched(), reply({ length: undefined })]) {
    const { system } = chatterPrompt(i);
    assert.ok(system.includes(TODAY), system);
    assert.ok(!system.includes('You usually write'));
    assert.ok(!system.includes('never more than'));
  }
});

test('a usual longer than 80 characters or over several lines is shown clipped, on one line', () => {
  const long = Array.from({ length: 20 }, (_, i) => `word${String(i).padStart(2, '0')}`).map((w, i) => w + (i % 5 === 4 ? '\n' : i % 5 === 2 ? '\t\t' : ' ')).join('').trim();
  const flat = long.replace(/\s+/g, ' ');
  assert.ok(flat.length > 100 && flat[80] !== ' ' && flat[79] !== ' ', 'the case: a one-line text of over 100 characters with no space at the clip');
  for (const { system } of [chatterPrompt(reply({ length: { usual: long, most: 300 } })), chatterPrompt(opening({ length: { usual: long, most: 300 } }))]) {
    const line = system.split('\n').find((l) => l.includes('You usually write'));
    assert.ok(line !== undefined, 'the line is there, in one piece');
    assert.ok(line.includes(flat.slice(0, 79)), 'its first 79 characters, whitespace made single spaces');
    assert.ok(!line.includes(flat.slice(0, 81)), 'and not its 81st');
  }
});

/* ----------------------------------------------------------------------------------------------------- the room --- */

test('a reply that answers a post says how long the newest post it answers is, once, with or without a length', () => {
  const read = readOf([post('p1', 1, 'a'.repeat(120), true)], ['p1']);
  for (const length of [undefined, A_LINE_OR_TWO]) {
    const { system } = chatterPrompt(reply({ read, ...(length ? { length } : {}) }));
    assert.equal(count(system, room(120)), 1, system);
    assert.equal(count(system, 'The newest post you are answering'), 1);
  }
});

test('the room is the length of the body as the read shows it, of the last id the read answers that is among its posts', () => {
  const older = post('old', 1, 'o'.repeat(300), true, 't'.repeat(999));
  const newer = post('new', 2, 'n'.repeat(40), true, 't'.repeat(999));
  const read = readOf([older, newer], ['new', 'old']);
  assert.ok(chatterPrompt(reply({ read })).system.includes(room(300)), 'the last id of `answered`, not the last post of the thread, and `body`, not `thirdPerson`');
  const gone = readOf([older, newer], ['old', 'gone']);
  assert.ok(chatterPrompt(reply({ read: gone })).system.includes(room(300)), 'an id the read has no post for is passed over');
});

test('[holds] an opening post, a reply with no read and a reply whose read answers nothing say nothing of the room', () => {
  const read = readOf([post('p1', 1, 'a'.repeat(120), true)], ['p1']);
  const answersNothing = readOf([post('p1', 1, 'a'.repeat(120), false)], []);
  const notShown = readOf([post('p1', 1, 'a'.repeat(120), false)], ['elsewhere']);
  for (const i of [opening({ read }), opening({ read, length: A_LINE_OR_TWO }), pitched(), reply({ read: null }), reply({ read: answersNothing }), reply({ read: answersNothing, length: A_LINE_OR_TWO }), reply({ read: notShown })]) {
    const { system } = chatterPrompt(i);
    assert.ok(!system.includes('The newest post you are answering'), system);
    assert.ok(!system.includes('A short post gets a short answer.'));
  }
});

/* ---------------------------------------------------------------------------------------------------- the bound --- */

const SENTENCE = 'Aaaa bbbb cccc. ';
const sentences = (n: number): string => SENTENCE.repeat(Math.ceil(n / SENTENCE.length)).slice(0, n).trim();
const facts = { postMaxLength: 20_000, titleMaxLength: 40, askedTitle: false, offered: [] };
const repaired = (words: string, f: Partial<Parameters<typeof repairChatter>[1]> = {}, extra: Record<string, unknown> = {}) => {
  const out = repairChatter({ words, ...extra }, { ...facts, ...f });
  assert.ok(out.ok, JSON.stringify(out));
  return out;
};

test('a reply is cut to the persona\'s wordsMost at a sentence, and the trim is named for that bound', () => {
  const words = sentences(900);
  const out = repaired(words, { wordsMost: 300 });
  assert.ok(out.answer.words.length <= 300, String(out.answer.words.length));
  assert.ok(out.answer.words.length >= 60, 'at the last sentence that fits, not a stub');
  assert.ok(out.answer.words.endsWith('.'), 'ends at a sentence');
  assert.ok(words.startsWith(out.answer.words));
  assert.deepEqual(out.trims, [{ path: 'words', predicate: 'maxLength(300)', before: words.length, after: out.answer.words.length }]);
});

test('[holds] a reply under the persona\'s wordsMost is kept whole, with no trim', () => {
  const words = sentences(200);
  const out = repaired(words, { wordsMost: 300 });
  assert.equal(out.answer.words, words);
  assert.deepEqual(out.trims, []);
});

test('the bound is the least of the persona\'s, the instance\'s postMaxLength and the engine\'s', () => {
  const words = sentences(900);
  const byPost = repaired(words, { wordsMost: 300, postMaxLength: 200 });
  assert.ok(byPost.answer.words.length <= 200);
  assert.equal(byPost.trims[0]?.predicate, 'maxLength(200)');
  const one = repaired('Hello there. And more.', { wordsMost: 1 });
  assert.ok(one.answer.words.length <= 1, 'a whole number of at least 1 is a bound');
  assert.equal(one.trims[0]?.predicate, 'maxLength(1)');
});

test('[holds] a wordsMost above the engine\'s bound changes nothing: the bound is CHATTER_WORDS_MOST', () => {
  const words = sentences(2400);
  const out = repaired(words, { wordsMost: 5000 });
  assert.ok(out.answer.words.length <= CHATTER_WORDS_MOST);
  assert.equal(out.trims[0]?.predicate, `maxLength(${CHATTER_WORDS_MOST})`);
});

test('[holds] an opening post, which was asked for a title, is held to today\'s bound and not the persona\'s', () => {
  const words = sentences(900);
  const out = repaired(words, { wordsMost: 300, askedTitle: true }, { title: 'A title' });
  assert.equal(out.answer.words, words);
  assert.deepEqual(out.trims, []);
});

test('[holds] without a wordsMost the bound is today\'s', () => {
  const words = sentences(900);
  const out = repaired(words);
  assert.equal(out.answer.words, words);
  assert.deepEqual(out.trims, []);
});

test('[holds] a wordsMost that is not a whole number of at least 1 is ignored', () => {
  const words = sentences(900);
  for (const wordsMost of [0, -300, 299.5, Number.NaN, Number.POSITIVE_INFINITY, '300' as unknown as number]) {
    const out = repaired(words, { wordsMost });
    assert.equal(out.answer.words, words, String(wordsMost));
    assert.deepEqual(out.trims, [], String(wordsMost));
  }
});

/* ------------------------------------------------------------------------------------------- the roster's check --- */

const KEY = 'fangame';
type World = typeof dividedWorld;
const withLength = (length: unknown): World => ({
  ...dividedWorld,
  system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === KEY ? ({ ...p, length } as unknown as typeof p) : p)) },
});
const about = (problems: string[]) => problems.filter((p) => p.includes(KEY) && p.includes('length'));

test('[holds] the roster holds the persona this file changes', () => {
  assert.ok(dividedWorld.system.roster.some((p) => p.key === KEY));
});

test('[holds] a persona with no length, and one with a good length, has no problem for it', () => {
  assert.deepEqual(about(instanceProblems(dividedWorld)), []);
  for (const length of [A_LINE_OR_TWO, { usual: 'x'.repeat(80), most: 100 }, { usual: 'a memo', most: CHATTER_WORDS_MOST }]) {
    assert.deepEqual(instanceProblems(withLength(length)), [], JSON.stringify(length));
  }
});

test('a length whose usual is blank, not text, over one line or over 80 characters is a problem naming the persona and length', () => {
  for (const usual of ['', '   ', 'x'.repeat(81), 'two\nlines', 'a\rb', 123, undefined, null]) {
    assert.ok(about(instanceProblems(withLength({ usual, most: 300 }))).length >= 1, JSON.stringify(usual));
  }
});

test('a length whose most is not a whole number from 100 to CHATTER_WORDS_MOST is a problem naming the persona and length', () => {
  for (const most of [99, 0, -300, CHATTER_WORDS_MOST + 1, 300.5, '300', Number.NaN, undefined, null]) {
    assert.ok(about(instanceProblems(withLength({ usual: 'a line or two', most }))).length >= 1, JSON.stringify(most));
  }
});

test('a length that is no object is a problem naming the persona and length', () => {
  for (const length of ['a line or two', 300, ['a line or two', 300], {}]) {
    assert.ok(about(instanceProblems(withLength(length))).length >= 1, JSON.stringify(length));
  }
});

test('only the persona whose length fails is named', () => {
  const problems = instanceProblems(withLength({ usual: '', most: 300 }));
  assert.ok(about(problems).length >= 1, 'it is named');
  assert.ok(problems.every((p) => !p.includes('ontopic') && !p.includes('quality-control')), problems.join('\n'));
});
