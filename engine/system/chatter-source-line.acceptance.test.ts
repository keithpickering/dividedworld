// The line, the room it takes, and what the persona is told (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 3; boundary
// engine/system/chatter.ts): `sourceLine` makes the line a pitched thread's opening post ends with, `repairPitch` leaves room for it, and
// `chatterPrompt` tells the persona the board adds it. (`instanceProblems` holding the template's shape is in
// instances/divided-world/system/source-line-shape.acceptance.test.ts: the engine imports no instance.) `feedLink` is not imported here:
// `sourceLine` holds its links to it, so the addresses below are ones it refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_WORDS_MOST, SOURCE_LINE_MOST, chatterPrompt, repairPitch, sourceLine, type ChatterInput } from './chatter.ts';

const URL1 = 'https://a.example/1';
const TEMPLATE = 'Source: {url}';
const link400 = 'https://a.example/' + 'x'.repeat(400 - 'https://a.example/'.length);

test('SOURCE_LINE_MOST is 480', () => {
  assert.equal(SOURCE_LINE_MOST, 480);
});

test('sourceLine: the template with its {url} replaced by the link', () => {
  assert.equal(sourceLine(TEMPLATE, URL1), 'Source: https://a.example/1');
  assert.equal(sourceLine('Read more at {url} (outside link)', URL1), 'Read more at https://a.example/1 (outside link)');
  assert.equal(sourceLine('{url}', URL1), URL1);
  assert.equal(sourceLine(TEMPLATE, 'https://a.example/a?b=1&c=2'), 'Source: https://a.example/a?b=1&c=2');
});

test('sourceLine: the link goes in as written; no replacement pattern of its own is read', () => {
  assert.equal(sourceLine(TEMPLATE, 'https://a.example/a$&b'), 'Source: https://a.example/a$&b');
  assert.equal(sourceLine(TEMPLATE, 'https://a.example/a$`b$\'c'), null, 'a backtick is no part of a link');
  assert.equal(sourceLine(TEMPLATE, 'https://a.example/$1$$'), 'Source: https://a.example/$1$$');
});

test('sourceLine: no template, or no link, is no line', () => {
  assert.equal(sourceLine(TEMPLATE, URL1), `Source: ${URL1}`, 'a template and a link make a line');
  assert.equal(sourceLine(undefined, URL1), null);
  assert.equal(sourceLine(TEMPLATE, null), null);
  assert.equal(sourceLine(TEMPLATE, undefined), null);
  assert.equal(sourceLine(undefined, null), null);
  assert.equal(sourceLine('Source:', URL1), null, 'a template with no {url}');
  assert.equal(sourceLine('', URL1), null);
  assert.equal(sourceLine('Source: {link}', URL1), null);
});

test('sourceLine: a link that is no link is no line', () => {
  assert.equal(sourceLine(TEMPLATE, URL1), `Source: ${URL1}`, 'a link makes a line');
  for (const bad of [
    '', '   ', 'javascript:alert(1)', 'ftp://a.example/1', '/relative/path', 'a.example/1', 'https://', 'https://a.example/a b', 'https://a.example/[b]', 'https://a.example/<b>',
    'https://a.example/a"b', 'https://a.example/a.', 'https://a.example/a)', 'https://a.example/a\nb', 'HTTPS://a.example/1', 'https://a.example/' + 'x'.repeat(400),
  ]) assert.equal(sourceLine(TEMPLATE, bad), null, JSON.stringify(bad));
});

test('sourceLine: a 400-character link makes a line of 408 characters', () => {
  assert.equal(link400.length, 400);
  const line = sourceLine(TEMPLATE, link400);
  assert.equal(line, `Source: ${link400}`);
  assert.equal(line!.length, 408);
});

test('sourceLine: a line longer than SOURCE_LINE_MOST is no line', () => {
  const room = SOURCE_LINE_MOST - link400.length;
  assert.equal(room, 80);
  const at = 'x'.repeat(room) + '{url}';
  assert.equal(sourceLine(at, link400)!.length, SOURCE_LINE_MOST, 'a line of exactly the most stands');
  assert.equal(sourceLine('y' + at, link400), null, 'a line one over does not');
  assert.equal(sourceLine('y'.repeat(200) + '{url}', URL1)!.length, 200 + URL1.length, 'the bound is on the line, not on the template');
});

// ---- repairPitch's reserve ----

const LIMITS = { titleMaxLength: 120, postMaxLength: 20_000 };
/** Sentences of exactly 40 characters, a space between: "Sentence number 000 is here and it is long. " is 43; these are 39 + the space. */
const sentence = (i: number) => `Sentence ${String(i).padStart(4, '0')} says its piece, plainly.`;
const words = (n: number) => Array.from({ length: n }, (_, i) => sentence(i)).join(' ');
const write = (w: string, extra: object = {}) => ({ decision: 'write', title: 'A title', words: w, reason: '', ...extra });

test('[holds] repairPitch with reserve 0, or none, answers as today', () => {
  const long = words(150);
  assert.ok(long.length > CHATTER_WORDS_MOST);
  const today = repairPitch(write(long), LIMITS);
  assert.deepEqual(repairPitch(write(long), { ...LIMITS, reserve: 0 }), today);
  assert.ok(today.ok);
  assert.ok(today.answer.decision === 'write' && today.answer.words.length <= CHATTER_WORDS_MOST && today.answer.words.length > CHATTER_WORDS_MOST - 60);
  const short = repairPitch(write('A short post.'), { ...LIMITS, reserve: 0 });
  assert.ok(short.ok && short.answer.decision === 'write' && short.answer.words === 'A short post.' && short.trims.length === 0);
});

test('repairPitch with a reserve cuts the words to the most less the reserve, at a sentence, naming the cut with that bound', () => {
  const long = words(150);
  for (const reserve of [29, 100, 410]) {
    const bound = CHATTER_WORDS_MOST - reserve;
    const got = repairPitch(write(long), { ...LIMITS, reserve });
    assert.ok(got.ok && got.answer.decision === 'write', JSON.stringify(got));
    const w = got.answer.words;
    assert.ok(w.length <= bound && w.length > bound - 60, `reserve ${reserve}: ${w.length} characters, bound ${bound}`);
    assert.ok(w.endsWith('plainly.') && long.startsWith(w), 'cut at a sentence, from the start');
    assert.deepEqual(got.trims, [{ path: 'words', predicate: `maxLength(${bound})`, before: long.length, after: w.length }]);
    // The cut is the one the bound alone would make.
    assert.deepEqual(got, repairPitch(write(long), { ...LIMITS, postMaxLength: bound }));
  }
});

test('repairPitch: the bound is the less of postMaxLength and CHATTER_WORDS_MOST, less the reserve', () => {
  const long = words(150);
  for (const [postMaxLength, reserve] of [[500, 29], [1000, 100], [2000, 50], [20_000, 29]] as const) {
    const bound = Math.min(postMaxLength, CHATTER_WORDS_MOST) - reserve;
    const got = repairPitch(write(long), { titleMaxLength: 120, postMaxLength, reserve });
    assert.ok(got.ok && got.answer.decision === 'write');
    assert.ok(got.answer.words.length <= bound && got.answer.words.length > bound - 60, `${postMaxLength} less ${reserve}: ${got.answer.words.length}`);
    assert.deepEqual(got.trims.map((t) => t.predicate), [`maxLength(${bound})`]);
  }
});

test('repairPitch: words that fit the room are not cut, and words one over it are', () => {
  const reserve = 29;
  const bound = CHATTER_WORDS_MOST - reserve;
  // A post of exactly the room, one long sentence.
  const exact = 'A' + 'a'.repeat(bound - 2) + '.';
  assert.equal(exact.length, bound);
  const fits = repairPitch(write(exact), { ...LIMITS, reserve });
  assert.ok(fits.ok && fits.answer.decision === 'write' && fits.answer.words === exact && fits.trims.length === 0, 'a post that fills the room is kept');
  const over = repairPitch(write(`${exact} B`), { ...LIMITS, reserve });
  assert.ok(over.ok && over.answer.decision === 'write' && over.answer.words.length <= bound, 'a post one over the room is cut');
  assert.equal(over.trims.length, 1);
  // Under the most, but over the room the reserve leaves: cut, though today's bound would keep it.
  const between = words(51);
  assert.ok(between.length > bound && between.length < CHATTER_WORDS_MOST, `${between.length}`);
  const cut = repairPitch(write(between), { ...LIMITS, reserve });
  assert.ok(cut.ok && cut.answer.decision === 'write' && cut.answer.words.length <= bound && cut.trims.length === 1);
  const kept = repairPitch(write(between), LIMITS);
  assert.ok(kept.ok && kept.answer.decision === 'write' && kept.answer.words === between && kept.trims.length === 0);
});

test('repairPitch: a reserve that is negative or not whole is 0', () => {
  const long = words(150);
  const cut = repairPitch(write(long), { ...LIMITS, reserve: 100 });
  assert.ok(cut.ok && cut.answer.decision === 'write' && cut.answer.words.length <= CHATTER_WORDS_MOST - 100, 'a whole reserve is read');
  const today = repairPitch(write(long), LIMITS);
  for (const reserve of [-1, -50, 0.5, 29.9, Number.NaN, -0.5]) assert.deepEqual(repairPitch(write(long), { ...LIMITS, reserve }), today, String(reserve));
  assert.deepEqual(repairPitch(write(long), { ...LIMITS, reserve: undefined }), today);
});

test('repairPitch: a pass is not changed by the reserve, and nor are the title and the note', () => {
  const cutBy = repairPitch(write(words(150)), { ...LIMITS, reserve: 400 });
  assert.ok(cutBy.ok && cutBy.answer.decision === 'write' && cutBy.answer.words.length <= CHATTER_WORDS_MOST - 400, 'the reserve is read');
  const pass = { decision: 'pass', title: '', words: '', reason: 'Not for me. '.repeat(40) };
  assert.deepEqual(repairPitch(pass, { ...LIMITS, reserve: 400 }), repairPitch(pass, LIMITS));
  const w = write('A post.', { title: 'A title that is quite a bit longer than the forty characters allowed here', note: 'Watch the replies.' });
  const small = { titleMaxLength: 40, postMaxLength: 20_000 };
  assert.deepEqual(repairPitch(w, { ...small, reserve: 400 }), repairPitch(w, small));
  assert.deepEqual(repairPitch(null, { ...small, reserve: 400 }), repairPitch(null, small));
  assert.deepEqual(repairPitch(write('   '), { ...small, reserve: 400 }), repairPitch(write('   '), small));
});

// ---- chatterPrompt ----

const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
const frame = { premise: 'OFFICE-PREMISE-MEMBER', answerRules: 'OFFICE-ANSWER-RULES' };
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
  limits: { readMost: 40_000, postMaxLength: 2000, titleMaxLength: 120 },
} as unknown as ChatterInput;

const SECRET = 'https://zz-link-host.test/unique-path-7?q=headline-token';
const pitched = (source: NonNullable<ChatterInput['pitch']>['source']) => ({ ...base, pitch: { subject: 'Is SMB3 overrated?', source, board: 'The Fan Corner' } }) as ChatterInput;
const TELL = 'The board adds the headline\'s link under your post, on a line of its own. Do not write a link or a source line yourself.';
const times = (text: string, part: string) => text.split(part).length - 1;

test('chatterPrompt: a pitch whose source has a link says, once, in the pitch\'s part of the system, that the board adds the link', () => {
  const { system } = chatterPrompt(pitched({ kind: 'feed', text: 'A studio shuts down', url: SECRET }));
  assert.equal(times(system, TELL), 1, 'said once');
  const pitchPart = system.split('\n\n').find((part) => part.includes('The suggested subject'));
  assert.ok(pitchPart, 'the pitch\'s part');
  assert.ok(pitchPart.includes(TELL), 'in the pitch\'s part');
});

test('chatterPrompt: the link itself is never shown: no part of the system or the message holds it', () => {
  const { system, message } = chatterPrompt(pitched({ kind: 'feed', text: 'A studio shuts down', url: SECRET }));
  for (const part of [SECRET, 'zz-link-host', 'unique-path-7', 'headline-token', 'https://zz', 'zz-link-host.test/unique']) {
    assert.ok(!system.includes(part) && !message.includes(part), part);
  }
  assert.ok(system.includes('A studio shuts down'), 'the headline\'s text is still quoted');
  assert.ok(system.includes(TELL), 'and the persona is told about the link');
});

test('[holds] chatterPrompt: with no link on the source, the prompt is today\'s and says nothing of a link', () => {
  const today = chatterPrompt(pitched({ kind: 'feed', text: 'A studio shuts down' }));
  for (const none of [{ kind: 'feed', text: 'A studio shuts down', url: null }, { kind: 'feed', text: 'A studio shuts down', url: undefined }] as const) {
    assert.deepEqual(chatterPrompt(pitched(none)), today);
  }
  assert.ok(!today.system.includes('The board adds the headline') && !/link/i.test(today.system.split('\n\n').find((p) => p.includes('The suggested subject')) ?? ''));
  const day = chatterPrompt(pitched({ kind: 'day', text: '1985: Super Mario Bros. released' }));
  assert.ok(!day.system.includes('The board adds the headline'));
  const bare = chatterPrompt(pitched(null));
  assert.ok(!bare.system.includes('The board adds the headline'));
});

test('[holds] chatterPrompt: a prompt that is no pitch never tells of a link', () => {
  assert.ok(!chatterPrompt(base).system.includes('The board adds the headline'));
});
