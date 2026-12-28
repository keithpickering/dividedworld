// Acceptance tests for Task 3 of the move announcement voice plan: the engine's slot for an announcing voice, and what a line is asked for. Written from the Spec before the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcingText, MOVE_LINE_WORDS, personaPrompt } from './prompt.ts';
import { movesAsk } from './meeting.ts';
import { modPrompt, type ModPromptInput } from './judgment.ts';
import { rulingWords } from './chatter.ts';
import { owedLinePrompt, type Owed } from './owed.ts';

// The Spec's exact words.
const LINE_WORDS = 'A move\'s line is the post your move lands with, in your voice, at most 280 characters. Say in it, once and plainly, what the move did, by name and number: the card and its price, the winner and the reason, the board and its rule, the thread and where it went. Never write an id.';
const SCOPE = 'This is only for words about what you did yourself or what is yours: the line a move of yours lands with, a post about how it ended, your minutes, an announcement, a board\'s description, your arrival, your farewell and your line on your season. When you answer, judge or review a character or its post, you keep your usual way.';
const OLD = 'the screens say what it does plainly';
const HEAD = 'Announcing your own acts.';
const framed = (announcing: string): string => `${HEAD} ${announcing} ${SCOPE}`;

const offices = { boss: { premise: 'BOSS PREMISE.', answerRules: 'BR.' }, mod: { premise: 'MOD PREMISE.', answerRules: 'MR.' }, member: { premise: 'MEMBER PREMISE.', answerRules: 'ER.' } };
const PLAIN = { selfPrompt: 'You are Mod One.' };
// `announcing` is passed through variables, so the file type-checks whether or not each input holds it yet.
const LOUD = { selfPrompt: 'You are Mod One.', announcing: 'Shout it from the roof.' };

test('the words a move\'s line is asked for are the Spec\'s', () => {
  assert.equal(MOVE_LINE_WORDS, LINE_WORDS);
});

test('announcingText frames a persona\'s announcing in one text, and is empty for a persona with none or a blank one', () => {
  assert.deepEqual(announcingText({ announcing: 'X.' } as Parameters<typeof announcingText>[0]), [framed('X.')]);
  for (const persona of [{}, { announcing: '' }, { announcing: '  \n ' }]) assert.deepEqual(announcingText(persona as Parameters<typeof announcingText>[0]), [], JSON.stringify(persona));
});

test('the meeting\'s ask for moves ends with the words for a move\'s line', () => {
  for (const inherited of [true, false]) assert.ok(movesAsk({ inherited }).endsWith(LINE_WORDS), movesAsk({ inherited }));
});

const GAMES = '11111111-1111-4111-8111-111111111111';
const mod = (over: Record<string, unknown> = {}): string => modPrompt({
  see: { now: 0, seen: () => null },
  diary: [],
  looseEnds: [],
  takesACard: 'You read a card\'s words as the author\'s own.',
  persona: LOUD,
  office: 'mod',
  offices,
  pronouns: { subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false },
  order: null,
  career: { led: [], offices: [] },
  memory: null,
  notes: [],
  rules: [],
  allowance: 1,
  beat: [{ id: GAMES, name: 'Games' }],
  ruleDaysMost: 7,
  expiryLeastHours: 24,
  ...over,
} as unknown as ModPromptInput);

test('neither the meeting\'s ask nor a Mod\'s prompt says the screens say what a move does', () => {
  for (const inherited of [true, false]) assert.ok(!movesAsk({ inherited }).includes(OLD), 'movesAsk');
  assert.ok(!mod().includes(OLD), 'modPrompt');
});

test('a Mod\'s prompt holds the words for a move\'s line and the persona\'s announcing only where a move is on offer', () => {
  const offered = mod();
  assert.ok(offered.includes(LINE_WORDS), 'the line\'s words');
  assert.ok(offered.includes(framed(LOUD.announcing)), 'the announcing text');
  assert.ok(mod({ persona: PLAIN }).includes(LINE_WORDS), 'the line\'s words for a persona with no announcing');
  assert.ok(!mod({ persona: PLAIN }).includes(HEAD), 'no announcing text for a persona with none');
  for (const [why, over] of [['no allowance', { allowance: 0 }], ['no board', { beat: [] }], ['no move with the call', { moves: false }]] as const) {
    const p = mod(over);
    assert.ok(!p.includes(LINE_WORDS), `${why}: no line words`);
    assert.ok(!p.includes(HEAD), `${why}: no announcing text`);
  }
});

const ruling = (office: 'boss' | 'mod', announcing?: string): string => {
  const f = { office, daysMost: 3, structuralHoldHours: 24, allowance: 2, bank: 2, beat: [{ id: GAMES, name: 'Games' }], ...(announcing === undefined ? {} : { announcing }) };
  return rulingWords(f);
};

for (const office of ['boss', 'mod'] as const) {
  test(`the ruling words for a ${office} hold the words for a move's line`, () => {
    assert.ok(ruling(office).includes(LINE_WORDS), ruling(office));
  });
  test(`the ruling words for a ${office} hold the announcing text when one is given`, () => {
    assert.ok(ruling(office, LOUD.announcing).includes(framed(LOUD.announcing)), ruling(office, LOUD.announcing));
  });
}

test('[holds] the ruling words hold no announcing text when none is given', () => {
  for (const office of ['boss', 'mod'] as const) assert.ok(!ruling(office).includes(HEAD), office);
});

const ended = (key: string, maker: string | null): Owed => ({ key, facts: { move: 'ZZMOVE', why: 'ZZWHY', ended: 'ZZENDING', maker } }) as Owed;
const arrival: Owed = { key: 'bossArrival', facts: { predecessor: 'Old One', how: 'rotation' } };
const lapsed: Owed = { key: 'requestLapsed', facts: { asker: 'Ann', body: 'A new board, please.' } };
const ENDS = ['moveMet', 'moveExpired', 'moveUnmet', 'moveReversed', 'moveOverturned'];
const owed = (persona: { readonly selfPrompt: string; readonly announcing?: string }, o: Owed) => owedLinePrompt({ offices }, persona, 'boss', o);
const SAY = 'Say which move it was, by name, and how it ended.';

test('a line owed for the end of the speaker\'s own move is written with its announcing voice', () => {
  for (const key of ENDS) assert.ok(owed(LOUD, ended(key, null)).system.includes(framed(LOUD.announcing)), key);
});

test('a line owed for a move\'s end asks which move it was and how it ended', () => {
  for (const o of [...ENDS.map((k) => ended(k, null)), ended('moveSuperseded', 'Old One')]) {
    const { message } = owed(LOUD, o);
    assert.ok(message.endsWith(SAY), `${o.key}: ${message}`);
  }
});

test('[holds] a line owed for another\'s superseded move is not written with the announcing voice', () => {
  assert.ok(!owed(LOUD, ended('moveSuperseded', 'Old One')).system.includes(HEAD));
});

test('a new Boss\'s arrival line is written with its announcing voice', () => {
  assert.ok(owed(LOUD, arrival).system.includes(framed(LOUD.announcing)));
});

test('[holds] a lapsed request\'s line is not written with the announcing voice, and neither it nor an arrival asks which move', () => {
  assert.ok(!owed(LOUD, lapsed).system.includes(HEAD), 'the lapsed request\'s system prompt');
  for (const o of [lapsed, arrival]) assert.ok(!owed(LOUD, o).message.includes(SAY), o.key);
});

test('[holds] for a persona with no announcing an owed line\'s system prompt is the persona\'s own prompt exactly', () => {
  for (const o of [...ENDS.map((k) => ended(k, null)), ended('moveSuperseded', 'Old One'), arrival, lapsed]) {
    assert.equal(owed(PLAIN, o).system, personaPrompt({ offices }, PLAIN, 'boss'), o.key);
  }
});
