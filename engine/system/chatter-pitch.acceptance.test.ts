import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_WORDS_MOST, PITCH_PREMISE, PITCH_RULE, chatterPrompt, pitchSchema, repairPitch, type ChatterInput } from './chatter.ts';

const LIMITS = { titleMaxLength: 40, postMaxLength: 200 };
const SUBJECT = 'Is Super Mario Bros. 3 overrated?';
const BOARD = 'Pointless Post Palace';
const HEADLINE = 'Indie studio announces a surprise sequel to a cult platformer';
const DAY = '1985: Super Mario Bros. released in Japan';

const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
const frame = { premise: 'OFFICE-PREMISE-MEMBER', answerRules: 'OFFICE-ANSWER-RULES' };

/** A persona's pitch call as the run sends it: a thread start, not a spin, no card on offer, no thread to read. */
const base = {
  premise: 'POOL-PREMISE-LINE',
  persona: { selfPrompt: 'SELF-PROMPT-LINE', officeLines: {} },
  office: 'member',
  offices: { boss: frame, mod: frame, member: frame },
  pronouns: she,
  career: { led: [], offices: [] },
  memory: null,
  notes: ['Ann is up to something.'],
  title: null,
  read: null,
  trigger: 'answered',
  now: Date.parse('2026-12-18T10:00:00Z'),
  see: { now: Date.parse('2026-12-18T10:00:00Z'), seen: () => null },
  diary: [],
  looseEnds: [],
  takesACard: 'TAKES-A-CARD-LINE',
  points: { line: 'Keep the board lively.', slot: '2026-12-17T17:00:00Z' },
  offeredCards: [],
  startThread: true,
  spinning: false,
  limits: { readMost: 40_000, postMaxLength: 200, titleMaxLength: 40 },
} as unknown as ChatterInput;

const pitched = (pitch: NonNullable<ChatterInput['pitch']>): ChatterInput => ({ ...base, pitch });
const feed = pitched({ subject: SUBJECT, source: { kind: 'feed', text: HEADLINE }, board: BOARD });
const day = pitched({ subject: SUBJECT, source: { kind: 'day', text: DAY }, board: BOARD });
const bare = pitched({ subject: SUBJECT, source: null, board: BOARD });

test('the system holds the pitch premise: a suggestion from the staff meeting, never an instruction', () => {
  assert.ok(PITCH_PREMISE.length > 0, 'the premise is words');
  assert.match(PITCH_PREMISE, /staff meeting/i);
  assert.match(PITCH_PREMISE, /suggest/i);
  assert.ok(chatterPrompt(bare).system.includes(PITCH_PREMISE));
});

test('the system holds the subject and the board\'s name', () => {
  const { system } = chatterPrompt(bare);
  assert.ok(system.includes(SUBJECT), 'the subject');
  assert.ok(system.includes(BOARD), 'the board\'s name');
});

test('a feed source\'s text is held as written, introduced as a headline', () => {
  const { system } = chatterPrompt(feed);
  assert.ok(system.includes(HEADLINE));
  assert.match(system, /headline/i);
});

test('a day source\'s text is held as written, introduced as this day in history', () => {
  const { system } = chatterPrompt(day);
  assert.ok(system.includes(DAY));
  assert.match(system, /day in history/i);
});

test('[holds] with no source, no source text is in the system', () => {
  const { system } = chatterPrompt(bare);
  assert.ok(!system.includes(HEADLINE) && !system.includes(DAY));
});

test('it says to pass, with a reason in its own words, and to write a title of at most titleMaxLength and the opening post otherwise', () => {
  const { system } = chatterPrompt(bare);
  assert.match(system, /pass/i);
  assert.match(system, /write/i);
  assert.match(system, /own words/i);
  assert.match(system, /own voice/i);
  assert.ok(system.includes(`${LIMITS.titleMaxLength} characters`), 'the title bound');
  assert.match(system, /opening post/i);
});

test('the message is the first-post line, then the write-or-pass line', () => {
  const { message } = chatterPrompt(bare);
  assert.match(message, /^There is no thread yet; yours will be its first post\.\s+Write the title and the opening post, or pass\.$/);
});

test('[holds] no card is on offer, and the line on cards says so', () => {
  const { system } = chatterPrompt(bare);
  assert.match(system, /No card is on offer/);
});

test('[holds] everything else the system holds for a pick is there: the persona, the career, the notes, the talking point and the premise lines', () => {
  const { system } = chatterPrompt(bare);
  assert.ok(system.includes('OFFICE-PREMISE-MEMBER') && system.includes('SELF-PROMPT-LINE') && system.includes('OFFICE-ANSWER-RULES'), 'the persona in its office frame');
  assert.ok(system.includes('You have held no office before.'), 'the career');
  assert.ok(system.includes('Ann is up to something.'), 'the notes');
  assert.ok(system.includes('Keep the board lively.'), 'the talking point');
  assert.ok(system.includes('TAKES-A-CARD-LINE'), 'how it takes a card');
  assert.ok(system.includes('POOL-PREMISE-LINE'), 'the premise the run sends');
  assert.ok(system.trimEnd().endsWith('Answer only in the structure you are asked for.'));
});

const asObject = (v: unknown) => v as { type: string; properties: Record<string, { type?: string; enum?: string[] }>; required: string[] };

test('the schema is an object: decision an enum of write and pass; title, words, reason and note strings; note alone optional', () => {
  const s = asObject(pitchSchema());
  assert.equal(s.type, 'object');
  assert.deepEqual(Object.keys(s.properties ?? {}).sort(), ['decision', 'note', 'reason', 'title', 'words']);
  assert.deepEqual([...(s.properties.decision!.enum ?? [])].sort(), ['pass', 'write']);
  for (const k of ['title', 'words', 'reason', 'note']) assert.equal(s.properties[k]!.type, 'string', k);
  assert.deepEqual([...(s.required ?? [])].sort(), ['decision', 'reason', 'title', 'words']);
});

test('the rule is a rule for an object holding a decision', () => {
  assert.equal(PITCH_RULE.type, 'object');
  assert.ok('decision' in (PITCH_RULE as { fields: Record<string, unknown> }).fields);
});

const ok = (raw: unknown, limits = LIMITS) => {
  const r = repairPitch(raw, limits);
  assert.ok(r.ok, JSON.stringify(r));
  return r as Extract<typeof r, { ok: true }>;
};
const no = (raw: unknown) => {
  const r = repairPitch(raw, LIMITS);
  assert.ok(!r.ok, 'expected a rejection');
  return r as Extract<typeof r, { ok: false }>;
};

test('a clean write is kept as given', () => {
  const r = ok({ decision: 'write', title: 'Is SMB3 overrated?', words: 'Discuss.', reason: '' });
  assert.equal(r.answer.decision, 'write');
  const a = r.answer as Extract<typeof r.answer, { decision: 'write' }>;
  assert.equal(a.title, 'Is SMB3 overrated?');
  assert.equal(a.words, 'Discuss.');
  assert.equal(a.note, undefined);
  assert.deepEqual(r.trims, []);
});

test('a title over titleMaxLength is cut at a word, and the cut is recorded on title', () => {
  const title = 'Why the second Mario game on the console remains the weirdest one';
  const r = ok({ decision: 'write', title, words: 'Discuss.', reason: '' });
  const a = r.answer as Extract<typeof r.answer, { decision: 'write' }>;
  assert.ok(a.title.length > 0 && a.title.length <= LIMITS.titleMaxLength);
  assert.ok(title.startsWith(a.title), 'a cut, not a rewrite');
  assert.ok(title.length === a.title.length || title[a.title.length] === ' ', 'at a word');
  assert.ok(r.trims.some((t) => t.path === 'title'));
});

test('words over the post bound are cut, and the cut is recorded on words', () => {
  const words = 'word '.repeat(100).trim();
  const r = ok({ decision: 'write', title: 'T', words, reason: '' });
  const a = r.answer as Extract<typeof r.answer, { decision: 'write' }>;
  assert.ok(a.words.length > 0 && a.words.length <= LIMITS.postMaxLength);
  assert.ok(words.startsWith(a.words));
  assert.ok(r.trims.some((t) => t.path === 'words'));
});

test('words are also held to the most chatter words ever hold', () => {
  const words = 'word '.repeat(700).trim();
  assert.ok(words.length > CHATTER_WORDS_MOST);
  const r = ok({ decision: 'write', title: 'T', words, reason: '' }, { titleMaxLength: 40, postMaxLength: 100_000 });
  const a = r.answer as Extract<typeof r.answer, { decision: 'write' }>;
  assert.ok(a.words.length <= CHATTER_WORDS_MOST);
  assert.ok(r.trims.some((t) => t.path === 'words'));
});

test('a write with a blank title is not ok, and says title', () => {
  const r = no({ decision: 'write', title: '   ', words: 'Discuss.', reason: '' });
  assert.match(r.why, /title/);
});

test('a write with blank words is not ok, and says words', () => {
  const r = no({ decision: 'write', title: 'T', words: ' \n ', reason: '' });
  assert.match(r.why, /words/);
});

test('a note of 400 characters is cut to the note bound, and the cut is recorded on note', () => {
  const r = ok({ decision: 'write', title: 'T', words: 'Discuss.', reason: '', note: 'n'.repeat(400) });
  const a = r.answer as Extract<typeof r.answer, { decision: 'write' }>;
  assert.ok(a.note !== undefined && a.note.length > 0 && a.note.length < 400);
  assert.ok(r.trims.some((t) => t.path === 'note'));
});

test('a pass keeps its reason', () => {
  const r = ok({ decision: 'pass', title: '', words: '', reason: 'Not my scene.' });
  assert.equal(r.answer.decision, 'pass');
  assert.equal((r.answer as Extract<typeof r.answer, { decision: 'pass' }>).reason, 'Not my scene.');
});

test('a pass with a blank reason is still a pass, with the reason empty', () => {
  const r = ok({ decision: 'pass', title: '', words: '', reason: '  ' });
  assert.equal(r.answer.decision, 'pass');
  assert.equal((r.answer as Extract<typeof r.answer, { decision: 'pass' }>).reason, '');
});

test('a pass with a reason of 400 characters is cut to 280, and the cut is recorded on reason', () => {
  const r = ok({ decision: 'pass', title: '', words: '', reason: 'r'.repeat(400) });
  assert.equal((r.answer as Extract<typeof r.answer, { decision: 'pass' }>).reason.length, 280);
  assert.ok(r.trims.some((t) => t.path === 'reason'));
});

test('a decision that is missing or is not write or pass is not ok, and says decision', () => {
  assert.match(no({ title: 'T', words: 'W', reason: '' }).why, /decision/);
  assert.match(no({ decision: 'maybe', title: 'T', words: 'W', reason: '' }).why, /decision/);
});

test('an answer that is not an object is not ok, and says why', () => {
  for (const raw of [null, 'write', 7, ['write']]) assert.ok(no(raw).why.length > 0, JSON.stringify(raw));
});
