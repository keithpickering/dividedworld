// The bundle turn is offered and run only where the bank can pay for it (docs/plans/2026-12-20-bundle-turn-plan.md, Task 1): the engine says when a bundle is offered, when its turn
// runs, what a turn for the successor alone asks, and tells the Boss all of it in the prompt and in the turn's ask.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUNDLE_LEAST,
  BUNDLE_TURN_WORDS,
  MEETING_FIELDS,
  MEETING_PARTS,
  MOVE_PLACE_WORDS,
  MOVE_PLACE_WORDS_NO_BUNDLE,
  SUCCESSOR_RULE,
  bundleLeft,
  bundleOffered,
  bundleTurn,
  meetingSystemPrompt,
  movesAnswered,
  partAsk,
  partSchema,
  successorSchema,
  type MeetingPartKey,
  type PostingFacts,
  type PromptFacts,
} from './meeting.ts';

const PRONOUNS = { subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false };

// The owner's words, exactly as the spec writes them.
const TURN_WORDS = 'A bundle is at least two moves. Its turn comes only if your moves leave at least two in your bank: each move you make now is one fewer for a bundle, and if your moves leave fewer than two, there is no bundle this meeting.';
const BUNDLE_SENTENCE = 'Your bundle lands in one place, which you name in "bundle_place" with your staff. ';
const BUNDLE_WORDS = 'A bundle is for moves that tell one story.';
const MOVE_PLACE_WORDS_NO_BUNDLE_LITERAL = MOVE_PLACE_WORDS.replace(BUNDLE_SENTENCE, '');
const BUNDLE_LINE_END = 'otherwise it is a board\'s id, or blank.';

/* ------------------------------------------------------------------------------ the numbers ---- */

test('a bundle is at least two moves', () => {
  assert.equal(BUNDLE_LEAST, 2);
});

test('bundleOffered: true exactly when the whole bank and the bundle\'s most parts both reach two', () => {
  const table: readonly (readonly [number, number, boolean])[] = [[1.99, 4, false], [2, 4, true], [2.5, 2, true], [5, 1, false], [-1, 4, false], [Number.NaN, 4, false]];
  for (const [bank, bundleMostParts, want] of table) assert.equal(bundleOffered({ bank, bundleMostParts }), want, `bank ${bank}, most ${bundleMostParts}`);
});

test('bundleOffered: a bank that is not a finite number is false', () => {
  for (const bank of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) assert.equal(bundleOffered({ bank, bundleMostParts: 4 }), false, String(bank));
});

test('bundleOffered: a bundleMostParts that is not a finite number is false', () => {
  for (const bundleMostParts of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) assert.equal(bundleOffered({ bank: 5, bundleMostParts }), false, String(bundleMostParts));
});

test('movesAnswered: the length of the value\'s moves list, whatever the entries hold, and 0 for anything else', () => {
  assert.equal(movesAnswered({ moves: ['a', 'b'] }), 2);
  assert.equal(movesAnswered({ moves: [null, undefined, 7, { kind: 'nothing' }] }), 4, 'the entries are counted whatever they hold');
  assert.equal(movesAnswered({ moves: [] }), 0);
  assert.equal(movesAnswered({}), 0);
  assert.equal(movesAnswered({ moves: 'x' }), 0);
  assert.equal(movesAnswered(null), 0);
  assert.equal(movesAnswered(undefined), 0);
  assert.equal(movesAnswered([1, 2]), 0);
});

test('bundleLeft: the whole bank less the moves answered, never below 0', () => {
  const table: readonly (readonly [number, number, number])[] = [[3.86, 2, 1], [5.9, 1, 4], [1.5, 3, 0], [0.4, 0, 0], [4, 2, 2]];
  for (const [bank, answered, want] of table) assert.equal(bundleLeft({ bank, movesAnswered: answered }), want, `bank ${bank}, answered ${answered}`);
});

test('bundleLeft: a bank that is not a finite number leaves 0', () => {
  for (const bank of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) assert.equal(bundleLeft({ bank, movesAnswered: 0 }), 0, String(bank));
});

test('bundleTurn: a bundle where it is offered and the bank leaves two, else the successor where one may be named, else none', () => {
  const table: readonly (readonly [boolean, number, number, boolean, string])[] = [
    [true, 5.9, 1, false, 'bundle'],
    [true, 4, 2, false, 'bundle'],
    [true, 3.86, 2, false, 'none'],
    [true, 3.86, 2, true, 'successor'],
    [false, 9, 0, false, 'none'],
    [false, 9, 0, true, 'successor'],
    [true, 5.9, 1, true, 'bundle'],
    [true, Number.NaN, 0, false, 'none'],
  ];
  for (const [offered, bank, answered, successor, want] of table) {
    assert.equal(bundleTurn({ offered, bank, movesAnswered: answered, successor }), want, `offered ${offered}, bank ${bank}, answered ${answered}, successor ${successor}`);
  }
});

/* ------------------------------------------------------------------------ the successor-only turn ---- */

test('successorSchema is built as a part\'s schema is: the bundle part\'s top-level keys, the successor alone in its properties, and required where the bundle part requires it', () => {
  const schema = successorSchema() as any;
  const bundle = partSchema('bundle') as any;
  assert.deepEqual(Object.keys(schema).sort(), Object.keys(bundle).sort());
  assert.deepEqual(Object.keys(schema.properties), ['successor']);
  assert.deepEqual(schema.properties.successor, bundle.properties.successor);
  assert.equal((schema.required ?? []).includes('successor'), (bundle.required ?? []).includes('successor'));
  assert.deepEqual(schema.required ?? [], (bundle.required ?? []).filter((k: string) => k === 'successor'));
  assert.equal(schema.additionalProperties, bundle.additionalProperties);
  assert.equal(schema.type, bundle.type);
});

test('SUCCESSOR_RULE is an object rule of the successor field alone', () => {
  assert.deepEqual(SUCCESSOR_RULE, { type: 'object', fields: { successor: MEETING_FIELDS['successor'] } });
});

/* -------------------------------------------------------------------------------- the words ---- */

test('BUNDLE_TURN_WORDS is the owner\'s words, exactly', () => {
  assert.equal(BUNDLE_TURN_WORDS, TURN_WORDS);
});

test('MOVE_PLACE_WORDS_NO_BUNDLE is MOVE_PLACE_WORDS without its bundle sentence', () => {
  assert.ok(MOVE_PLACE_WORDS.includes(BUNDLE_SENTENCE), 'the sentence is in MOVE_PLACE_WORDS, which is unchanged');
  assert.equal(MOVE_PLACE_WORDS_NO_BUNDLE, MOVE_PLACE_WORDS.replace(BUNDLE_SENTENCE, ''));
  assert.ok(!MOVE_PLACE_WORDS_NO_BUNDLE.includes('bundle_place'));
});

/* ------------------------------------------------------------------------------- partAsk ---- */

const KEYS = MEETING_PARTS.map((p) => p.key) as readonly MeetingPartKey[];
// Today's ask for the bundle turn where no successor may be named.
const BUNDLE_ASK_NO_SUCCESSOR = 'Your moves stand as you answered them. This turn is your bundle: answer bundle if you compose one, and leave it out if you do not.';
const todays = (key: MeetingPartKey, successor: boolean): string => (key === 'bundle' && !successor ? BUNDLE_ASK_NO_SUCCESSOR : MEETING_PARTS.find((p) => p.key === key)!.ask);

test('[holds] partAsk with no bundle option, or bundle: true, gives today\'s ask for every key', () => {
  for (const key of KEYS) {
    for (const successor of [false, true]) {
      assert.equal(partAsk(key, { successor }), todays(key, successor), `${key}, successor ${successor}`);
      assert.equal(partAsk(key, { successor, bundle: true }), todays(key, successor), `${key}, successor ${successor}, bundle true`);
    }
  }
});

test('[holds] partAsk with no bundle: the moves ask is as it is today', () => {
  for (const successor of [false, true]) assert.equal(partAsk('moves', { successor, bundle: false }), MEETING_PARTS[0].ask);
});

test('partAsk with no bundle: the bundle turn is the successor alone', () => {
  assert.equal(
    partAsk('bundle', { successor: true, bundle: false }),
    'Your moves stand as you answered them. They leave fewer than two moves in your bank, so there is no bundle this meeting. This turn is your successor: answer successor if you name one, and leave it out if you do not.',
  );
});

test('partAsk with no bundle and no successor: there is no bundle turn to ask, and it throws', () => {
  assert.throws(() => partAsk('bundle', { successor: false, bundle: false }), (e: unknown) => e instanceof Error && e.message.includes('no bundle turn'));
});

test('partAsk with no bundle: the staff ask says there is no bundle and drops bundle_place', () => {
  for (const successor of [false, true]) {
    assert.equal(
      partAsk('staff', { successor, bundle: false }),
      'What you answered stands, and there is no bundle this meeting. This turn is your staff: answer orders and patrols, and points, the talking points you give each persona that posts, requests if any wait for your ruling, and pitch if a persona has a thread worth pitching.',
    );
  }
});

test('partAsk with no bundle: the self ask says there is no bundle', () => {
  for (const successor of [false, true]) {
    assert.equal(
      partAsk('self', { successor, bundle: false }),
      'What you answered stands, and there is no bundle this meeting. This last turn is yourself: answer the minutes of the meeting you just held, and beats, farewell, handoff and recap if you were given beats to play or told to write a farewell.',
    );
  }
});

/* ------------------------------------------------------------------------------ the prompt ---- */

const settings = {
  structuralHoldHours: 24, talkingPointsHours: 30, boardNameMaxLength: 60, moveExpiryLeastHours: 24, meetingFloorDays: 1, reactionCap: 3, moveExpiryMostDays: 42, bundleMostParts: 4, titleMaxLength: 120,
  staffRequests: { daysMost: 3, meetingMost: 10 },
  modBots: { allowanceMost: 3, ruleDaysMost: 7, visitHours: { least: 2, most: 12 }, patrolsPerDay: 6, patrolSample: 5, patrolPool: 20, cap: { punishments: 3, days: 7 } },
};
const phase = { phase: 'reign', numbers: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 }, clamps: [] };
const boss = { key: 'boss-a', name: 'Boss A', selfPrompt: 'You are a boss.', officeLines: {} };
const system = { nameStyle: () => [], nameStyleBrief: 'any name', offices: { boss: { premise: 'Boss premise.', answerRules: 'Boss rules.' }, mod: { premise: 'Mod premise.', answerRules: 'Mod rules.' }, member: { premise: 'Member premise.', answerRules: 'Member rules.' } }, realWorld: [] };
const posting = (key: string, name: string): PostingFacts => ({ key, name, pronouns: PRONOUNS, office: 'member', temperament: 'earnest', day: null, mood: null, hobby: null, beats: [], pitchable: true }) as PostingFacts;
const promptOf = (extra: Record<string, unknown> = {}, over: { bundleMostParts?: number } = {}): string =>
  meetingSystemPrompt({
    boss, bossPronouns: PRONOUNS, system, settings: { ...settings, ...over }, phase, bank: 5, mods: [], characterName: () => 'someone', successorAllowed: false, roster: [{ key: 'other-boss', name: 'Other Boss', pronouns: PRONOUNS }], career: { led: [], offices: [] },
    posting: [posting('fangame', 'Fangame Fan')], pitchesLeft: 0, pitchBoards: [], sources: [],
    ...extra,
  } as unknown as PromptFacts);
const offered = (extra: Record<string, unknown> = {}): string => promptOf({ bank: 5, ...extra });
const notOffered = (extra: Record<string, unknown> = {}): string => promptOf({ bank: 1, ...extra });
const times = (text: string, part: string): number => text.split(part).length - 1;
/** The "How you answer" paragraph, from its first words to the prompt's end. */
const answerOf = (prompt: string): string => {
  const at = prompt.indexOf('How you answer. The meeting is answered in ');
  assert.ok(at >= 0, 'the prompt has the "How you answer" sentence');
  return prompt.slice(at);
};

test('offered: the prompt holds the place words and the bundle line, and the turn words once, on its own line right after that line', () => {
  for (const prompt of [offered(), offered({ successorAllowed: true })]) {
    assert.equal(times(prompt, MOVE_PLACE_WORDS), 1);
    assert.equal(times(prompt, BUNDLE_WORDS), 1);
    assert.equal(times(prompt, TURN_WORDS), 1);
    const lineEnd = prompt.indexOf(BUNDLE_LINE_END, prompt.indexOf(BUNDLE_WORDS));
    assert.ok(lineEnd > 0, 'the bundle line ends where it did');
    assert.ok(prompt.slice(lineEnd).startsWith(`${BUNDLE_LINE_END}\n${TURN_WORDS}`), 'the turn words are on their own line, directly after the bundle line');
  }
});

test('not offered: the prompt holds the place words without the bundle sentence and nothing of a bundle', () => {
  for (const prompt of [notOffered(), notOffered({ successorAllowed: true })]) {
    assert.equal(times(prompt, MOVE_PLACE_WORDS_NO_BUNDLE_LITERAL), 1);
    assert.ok(!prompt.includes(BUNDLE_SENTENCE));
    for (const gone of [BUNDLE_WORDS, TURN_WORDS, 'bundle_place', '"bundle"']) assert.ok(!prompt.includes(gone), gone);
  }
});

test('not offered because the instance allows no bundle of two parts: the same', () => {
  const prompt = promptOf({ bank: 9 }, { bundleMostParts: 1 });
  assert.ok(!prompt.includes(BUNDLE_WORDS) && !prompt.includes(TURN_WORDS) && !prompt.includes('bundle_place') && !prompt.includes('"bundle"'));
  assert.equal(times(prompt, MOVE_PLACE_WORDS_NO_BUNDLE_LITERAL), 1);
});

test('a bank of two offers it and a bank of one and nine tenths does not', () => {
  assert.ok(promptOf({ bank: 2 }).includes(TURN_WORDS));
  assert.ok(!promptOf({ bank: 1.9 }).includes(TURN_WORDS));
});

test('the "How you answer" sentence, offered and no successor allowed: up to four turns, and the bundle only if the moves leave two', () => {
  const text = answerOf(offered());
  assert.ok(text.includes('in up to four turns'), text);
  assert.ok(text.includes('then the "bundle" part (bundle, successor), only if your moves leave at least two in your bank'), text);
});

test('the "How you answer" sentence, offered and a successor allowed: four turns, and the successor alone where the moves leave fewer than two', () => {
  const text = answerOf(offered({ successorAllowed: true }));
  assert.ok(text.includes('in four turns'), text);
  assert.ok(!text.includes('in up to four turns'), text);
  assert.ok(text.includes('then the "bundle" part (bundle, successor; successor alone if your moves leave fewer than two in your bank)'), text);
});

test('the "How you answer" sentence, not offered and a successor allowed: four turns, the successor part, no bundle part', () => {
  const text = answerOf(notOffered({ successorAllowed: true }));
  assert.ok(text.includes('in four turns'), text);
  assert.ok(text.includes('then the "successor" part (successor)'), text);
  assert.ok(!text.includes('"bundle" part'), text);
});

test('the "How you answer" sentence, not offered and no successor allowed: three turns, neither part', () => {
  const text = answerOf(notOffered());
  assert.ok(text.includes('in three turns'), text);
  assert.ok(!text.includes('"bundle" part') && !text.includes('"successor" part'), text);
});

test('the "How you answer" sentence names the turns in order, and the staff part leaves out bundle_place where no bundle is offered', () => {
  const order = (text: string, parts: readonly string[]): void => {
    const at = parts.map((p) => text.indexOf(`the "${p}" part`));
    assert.ok(at.every((i) => i >= 0), `${parts.join(', ')}: ${JSON.stringify(at)}`);
    assert.deepEqual([...at].sort((a, b) => a - b), at, `the turns are named in order: ${parts.join(', ')}`);
  };
  order(answerOf(offered()), ['moves', 'bundle', 'staff', 'self']);
  order(answerOf(notOffered({ successorAllowed: true })), ['moves', 'successor', 'staff', 'self']);
  order(answerOf(notOffered()), ['moves', 'staff', 'self']);
  const staffList = (text: string): string => text.slice(text.indexOf('the "staff" part ('), text.indexOf('the "self" part'));
  assert.ok(staffList(answerOf(offered())).includes('bundle_place'), 'a bundle is offered, so its place is asked with the staff');
  assert.ok(!staffList(answerOf(notOffered())).includes('bundle_place'));
  assert.ok(!staffList(answerOf(notOffered({ successorAllowed: true }))).includes('bundle_place'));
});

test('[holds] the "How you answer" paragraph still ends by asking for the structure only', () => {
  for (const prompt of [offered(), notOffered(), notOffered({ successorAllowed: true })]) assert.ok(answerOf(prompt).endsWith('Answer only in the structure you are asked for.'));
});

test('every other line of the prompt is unchanged: the offered prompt less what the offer adds is the not-offered prompt', () => {
  const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
  const strip = (prompt: string): string => {
    const bundleLine = prompt.slice(prompt.indexOf(BUNDLE_WORDS), prompt.indexOf(BUNDLE_LINE_END, prompt.indexOf(BUNDLE_WORDS)) + BUNDLE_LINE_END.length);
    const without = prompt.replace(bundleLine, '').replace(TURN_WORDS, '').replace(MOVE_PLACE_WORDS, MOVE_PLACE_WORDS_NO_BUNDLE_LITERAL);
    return squash(without.slice(0, without.indexOf('How you answer. ')));
  };
  for (const successorAllowed of [false, true]) {
    const withOffer = promptOf({ bank: 5, successorAllowed });
    const without = promptOf({ bank: 5, successorAllowed }, { bundleMostParts: 1 });
    assert.equal(strip(withOffer), squash(without.slice(0, without.indexOf('How you answer. '))), `successor allowed ${successorAllowed}`);
  }
});
