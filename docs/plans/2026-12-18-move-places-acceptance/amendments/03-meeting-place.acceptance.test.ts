// The meeting names a place for each move, its bundle and each request (docs/plans/2026-12-18-move-places-plan.md, Task 2): the parts' schemas ask for it, the prompt says what a place is,
// and the repair keeps a place the meeting was shown and records any other, never losing a move, a bundle or a ruling over it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MEETING_PARTS,
  MOVE_PLACE_WORDS,
  meetingSystemPrompt,
  partAsk,
  partRule,
  partSchema,
  repairAnswer,
  type PostingFacts,
  type PromptFacts,
  type RepairContext,
} from './meeting.ts';

const H = 3_600_000;
const NOW = Date.parse('2026-12-18T12:00:00Z');
const PRONOUNS = { subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false };
const BOARD = '11111111-1111-4111-8111-111111111111';
const OTHER_BOARD = '22222222-2222-4222-8222-222222222222';
const SHOWN = '33333333-3333-4333-8333-333333333333';
const SHOWN_TOO = 'abcdefab-cdef-4bcd-8fab-cdefabcdefab';
const HIDDEN_THREAD = '55555555-5555-4555-8555-555555555555';
const R_THREAD = 'DDDDDDDD-DDDD-4DDD-8DDD-DDDDDDDDDDDD';

const WORDS =
  'Each move lands as a post. Say where in "place": the id of a thread you were given, when the move answers something said in that thread, or "staff" for a thread of its own on the staff board, when it reaches beyond one thread. ' +
  'Your bundle lands in one place, which you name in "bundle_place" with your staff. For a request you fulfill, "here" lands its move in the request\'s thread and "staff" on the staff board.';

// What the repair and the prompt read of the settings, the phase and the persona files. Built here, as plain data, since an acceptance test reaches only its boundary.
const settings = {
  structuralHoldHours: 24, talkingPointsHours: 30, boardNameMaxLength: 60, moveExpiryLeastHours: 24, meetingFloorDays: 1, reactionCap: 3, moveExpiryMostDays: 42, bundleMostParts: 4, titleMaxLength: 120,
  staffRequests: { daysMost: 3, meetingMost: 10 },
  modBots: { allowanceMost: 3, ruleDaysMost: 7, visitHours: { least: 2, most: 12 }, patrolsPerDay: 6, patrolSample: 5, patrolPool: 20, cap: { punishments: 3, days: 7 } },
};
const phase = { phase: 'reign', numbers: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 }, clamps: [] };
const boss = { key: 'boss-a', name: 'Boss A', selfPrompt: 'You are a boss.', officeLines: {} };
const system = { nameStyle: () => [], nameStyleBrief: 'any name', offices: { boss: { premise: 'Boss premise.', answerRules: 'Boss rules.' }, mod: { premise: 'Mod premise.', answerRules: 'Mod rules.' }, member: { premise: 'Member premise.', answerRules: 'Member rules.' } }, realWorld: [] };

const ctx = (extra: Partial<RepairContext> = {}): RepairContext => ({
  settings, system, boss: 'boss-a', phase, bank: 8, now: NOW, boards: new Set([BOARD, OTHER_BOARD]), threads: new Set([SHOWN, SHOWN_TOO, R_THREAD.toLowerCase()]), isPublic: () => false, successorAllowed: false, successors: new Set(), mods: new Set(), rules: [],
  groups: { conferred: new Map(), capped: new Set(), held: new Set() },
  posting: new Set(['fangame']),
  requests: { shown: new Map([[7, { thread: R_THREAD, board: OTHER_BOARD }], [8, { thread: R_THREAD, board: OTHER_BOARD }], [9, { thread: R_THREAD, board: OTHER_BOARD }]]), postMaxLength: 120 },
  ...extra,
} as unknown as RepairContext);

/* ------------------------------------------------------------------ the parts' schemas ---- */

/** The properties a schema holds, in every object of it, counted as the provider counts them. */
const properties = (schema: unknown): number => {
  let total = 0;
  const walk = (node: any): void => {
    if (node === null || typeof node !== 'object') return;
    if (node.properties && typeof node.properties === 'object') total += Object.keys(node.properties).length;
    for (const v of Object.values(node)) walk(v);
  };
  walk(schema);
  return total;
};

// The provider allows 40 properties in a part. The moves part is 39 and the staff part 33 with the places; the bundle and the self part are as they were.
const WANT = { moves: 39, bundle: 40, staff: 33, self: 14 } as const;
for (const key of ['moves', 'bundle', 'staff', 'self'] as const) {
  const unchanged = key === 'bundle' || key === 'self';
  test(`${unchanged ? '[holds] ' : ''}the ${key} part's schema holds ${WANT[key]} properties, within the provider's 40`, () => {
    assert.equal(properties(partSchema(key)), WANT[key]);
    assert.ok(properties(partSchema(key)) <= 40);
  });
}

test('each move of the moves part asks for its place: a string, required', () => {
  const item = (partSchema('moves') as any).properties.moves.items;
  assert.equal(item.properties.place?.type, 'string');
  assert.ok(item.required.includes('place'), JSON.stringify(item.required));
});

test('in the rule a move\'s place is optional, so an answer that leaves it out still repairs', () => {
  const fields = (partRule('moves') as any).fields.moves.of.fields;
  assert.equal(fields.place?.type, 'string');
  assert.equal(fields.place?.optional, true);
});

test('the staff part asks for bundle_place, a string that is optional, and each request\'s place, here or staff, optional', () => {
  const schema = partSchema('staff') as any;
  assert.equal(schema.properties.bundle_place?.type, 'string');
  assert.ok(!schema.required.includes('bundle_place'), JSON.stringify(schema.required));
  const item = schema.properties.requests.items;
  assert.equal(item.properties.place?.type, 'string');
  assert.deepEqual(item.properties.place?.enum, ['here', 'staff']);
  assert.ok(!item.required.includes('place'), JSON.stringify(item.required));
  assert.equal((partRule('staff') as any).fields.bundle_place?.optional, true);
});

test('the staff part\'s ask names bundle_place', () => {
  assert.match(partAsk('staff', { successor: false }), /bundle_place/);
  assert.ok(MEETING_PARTS.find((p) => p.key === 'staff')!.ask.includes('bundle_place'));
});

/* ------------------------------------------------------------------ the prompt ---- */

test('MOVE_PLACE_WORDS is the owner\'s words, exactly', () => {
  assert.equal(MOVE_PLACE_WORDS, WORDS);
});

const posting = (key: string, name: string): PostingFacts => ({ key, name, pronouns: PRONOUNS, office: 'member', temperament: 'earnest', day: null, mood: null, hobby: null, beats: [], pitchable: true }) as PostingFacts;
const promptOf = (extra: Record<string, unknown> = {}): string =>
  meetingSystemPrompt({
    boss, bossPronouns: PRONOUNS, system, settings, phase, bank: 2, mods: [], characterName: () => 'someone', successorAllowed: false, roster: [], career: { led: [], offices: [] },
    posting: [posting('fangame', 'Fangame Fan')], pitchesLeft: 0, pitchBoards: [], sources: [],
    ...extra,
  } as unknown as PromptFacts);
const times = (text: string, part: string): number => text.split(part).length - 1;

test('the prompt includes the words about a move\'s place once, at every meeting', () => {
  assert.equal(times(promptOf(), WORDS), 1);
  // A bank that cannot pay for a bundle is offered none, so its prompt has the words without the bundle's sentence (docs/plans/2026-12-20-bundle-turn-plan.md, Task 1).
  const poor = promptOf({ bank: 0, requestsWaiting: 3 });
  assert.equal(times(poor, WORDS.replace('Your bundle lands in one place, which you name in "bundle_place" with your staff. ', '')), 1);
  assert.ok(!poor.includes('bundle_place'));
  assert.equal(times(promptOf({ pitchesLeft: 2, pitchBoards: [{ slug: 'general', name: 'General' }], sources: ['f1'] }), WORDS), 1);
});

/* ------------------------------------------------------------------ the repair: moves ---- */

const move = (extra: Record<string, unknown> = {}) => ({
  kind: 'renameBoard',
  params: { board: BOARD, name: 'Pirate Puns Palace', premise: 'Everything about puns.' },
  demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } },
  go_live_at: new Date(NOW + 30 * H).toISOString(),
  expires_in_hours: 72,
  why: 'Because.',
  ...extra,
});
const ok = (raw: unknown, extra: Partial<RepairContext> = {}) => {
  const r = repairAnswer(raw, ctx(extra));
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};
const placeTrims = (r: { trims: readonly { path: string; predicate: string; before: unknown; after: unknown }[] }) => r.trims.filter((t) => /place/.test(t.path));
/** The trim a place leaves: its predicate and counts are the Spec's; its path is `<list>.<i>.place` or `<list>[<i>].place`, which the Spec's `<i>` writes as a dotted index and the engine's other trims write in brackets. */
const trimAt = (r: { trims: readonly { path: string; predicate: string; before: unknown; after: unknown }[] }, list: string, i: number, predicate: string) =>
  r.trims.filter((t) => new RegExp(`^${list}(\\.${i}|\\[${i}\\])\\.place$`).test(t.path) && t.predicate === predicate && t.before === 1 && t.after === 0);

test('a move\'s place that is absent, blank or "staff" is no place, and records nothing', () => {
  for (const place of [undefined, '', '   ', 'staff', ' STAFF ', 'Staff']) {
    const r = ok({ moves: [place === undefined ? move() : move({ place })] });
    assert.equal(r.moves.length, 1, String(place));
    assert.equal(r.moves[0]!.place, null, JSON.stringify(place));
    assert.deepEqual(placeTrims(r), [], JSON.stringify(place));
  }
});

test('a move\'s place that is a thread the meeting was shown is kept, lowercased, and records nothing', () => {
  for (const [said, kept] of [[SHOWN, SHOWN], [SHOWN.toUpperCase(), SHOWN], [`  ${SHOWN_TOO.toUpperCase()}  `, SHOWN_TOO]] as const) {
    const r = ok({ moves: [move({ place: said })] });
    assert.equal(r.moves[0]!.place, kept, said);
    assert.deepEqual(placeTrims(r), [], said);
  }
});

test('a move\'s place that is a thread the meeting was not shown, or no thread, is no place and is recorded as isShownThread, and the move is kept whole', () => {
  for (const place of [HIDDEN_THREAD, 'the general thread', 'here', BOARD]) {
    const r = ok({ moves: [move({ place })] });
    assert.equal(r.moves.length, 1, place);
    assert.equal(r.moves[0]!.place, null, place);
    assert.equal(r.moves[0]!.kind, 'renameBoard', place);
    assert.deepEqual(r.moves[0]!.params, { board: BOARD, name: 'Pirate Puns Palace', premise: 'Everything about puns.' }, place);
    assert.equal(trimAt(r, 'moves', 0, 'isShownThread').length, 1, `${place}: ${JSON.stringify(r.trims)}`);
  }
});

test('each move of an answer has its own place', () => {
  const r = ok({ moves: [move({ place: SHOWN }), move({ place: 'staff' }), move({ place: SHOWN_TOO })] });
  assert.deepEqual(r.moves.map((m) => m.place), [SHOWN, null, SHOWN_TOO]);
});

/* ------------------------------------------------------------------ the repair: the bundle ---- */

const part = (extra: Record<string, unknown> = {}) => ({ kind: 'createBoard', params: { name: 'Pirate Puns Palace', premise: 'Puns.', description: 'Arr.' }, why: 'Because.', ...extra });
const own = (extra: Record<string, unknown> = {}) => ({ bundle: { name: 'One story', parts: [part({ role: 'a' }), part({ role: 'b', params: { name: 'Pirate Puns Palace Two', premise: 'More.', description: 'Arr.' } })] }, ...extra });

test('the Boss\'s own bundle lands where bundle_place says: a shown thread, lowercased, for the bundle as a whole', () => {
  for (const [said, kept] of [[SHOWN, SHOWN], [SHOWN_TOO.toUpperCase(), SHOWN_TOO]] as const) {
    const r = ok(own({ bundle_place: said }));
    assert.equal(r.bundles.length, 1);
    assert.equal(r.bundles[0]!.place, kept, said);
    assert.equal(r.bundles[0]!.parts.length, 2);
    assert.deepEqual(placeTrims(r), [], said);
  }
});

test('a bundle_place that is absent, blank or "staff" is no place, and records nothing', () => {
  for (const said of [undefined, '', '  ', 'staff', 'STAFF']) {
    const r = ok(own(said === undefined ? {} : { bundle_place: said }));
    assert.equal(r.bundles[0]!.place, null, JSON.stringify(said));
    assert.deepEqual(placeTrims(r), [], JSON.stringify(said));
  }
});

test('a bundle_place that is not a thread the meeting was shown is no place, recorded as bundle_place, isShownThread, and the bundle is kept whole', () => {
  for (const said of [HIDDEN_THREAD, 'somewhere', 'here']) {
    const r = ok(own({ bundle_place: said }));
    assert.equal(r.bundles.length, 1, said);
    assert.equal(r.bundles[0]!.place, null, said);
    assert.equal(r.bundles[0]!.parts.length, 2, said);
    assert.deepEqual(r.trims.filter((t) => t.path === 'bundle_place'), [{ path: 'bundle_place', predicate: 'isShownThread', before: 1, after: 0 }], said);
  }
});

test('[holds] a bundle_place with no bundle of its own answered is read as nothing, and records nothing', () => {
  for (const said of [SHOWN, HIDDEN_THREAD]) {
    const r = ok({ moves: [], bundle_place: said });
    assert.equal(r.bundles.length, 0);
    assert.deepEqual(placeTrims(r), [], said);
  }
});

/* ------------------------------------------------------------------ the repair: the requests ---- */

const grant = (id: number, extra: Record<string, unknown> = {}) => ({
  id, ruling: 'fulfill', line: 'Fine. Done.',
  move: { kind: 'moveThread', params: { thread: R_THREAD.toLowerCase(), board: BOARD, into: '', name: '', premise: '' }, expires_in_hours: 0, why: 'The meeting says yes.' },
  ...extra,
});

test('a fulfill that says "here" lands its move in the request\'s own thread, lowercased', () => {
  const r = ok({ moves: [], requests: [grant(7, { place: 'here' }), grant(8, { place: ' HERE ' })] });
  assert.deepEqual(r.requests.map((x) => [x.id, x.ruling, x.place]), [[7, 'fulfill', R_THREAD.toLowerCase()], [8, 'fulfill', R_THREAD.toLowerCase()]]);
  assert.deepEqual(placeTrims(r), []);
});

test('a fulfill that says "staff", or says nothing, or says it blank, lands on the staff board: place null, nothing recorded', () => {
  const r = ok({ moves: [], requests: [grant(7, { place: 'staff' }), grant(8), grant(9, { place: '' })] });
  assert.deepEqual(r.requests.map((x) => [x.id, x.ruling, x.place]), [[7, 'fulfill', null], [8, 'fulfill', null], [9, 'fulfill', null]]);
  assert.deepEqual(placeTrims(r), []);
  const upper = ok({ moves: [], requests: [grant(7, { place: ' STAFF ' })] });
  assert.equal(upper.requests[0]!.place, null);
  assert.deepEqual(placeTrims(upper), []);
});

test('a fulfill\'s place that is neither here nor staff is no place and is recorded as isPlace, and the ruling and its move stand', () => {
  for (const place of ['elsewhere', SHOWN]) {
    const r = ok({ moves: [], requests: [grant(7, { place })] });
    assert.equal(r.requests.length, 1, place);
    assert.equal(r.requests[0]!.ruling, 'fulfill', place);
    assert.equal(r.requests[0]!.place, null, place);
    assert.ok(r.requests[0]!.move !== null, place);
    assert.equal(trimAt(r, 'requests', 0, 'isPlace').length, 1, `${place}: ${JSON.stringify(r.trims)}`);
  }
});

test('a reject has no place, whatever it said, and records nothing for "here"', () => {
  const r = ok({ moves: [], requests: [{ id: 7, ruling: 'reject', line: 'No.', place: 'here' }, { id: 8, ruling: 'reject', line: 'No.', place: 'staff' }, { id: 9, ruling: 'reject', line: 'No.' }] });
  assert.deepEqual(r.requests.map((x) => [x.id, x.ruling, x.place]), [[7, 'reject', null], [8, 'reject', null], [9, 'reject', null]]);
  assert.deepEqual(placeTrims(r), []);
});

test('a fulfill the bank cannot pay is a reject, and has no place', () => {
  const r = ok({ moves: [], requests: [grant(7, { place: 'here' }), grant(8, { place: 'here' })] }, { bank: 1 });
  assert.deepEqual(r.requests.map((x) => [x.id, x.ruling, x.place]), [[7, 'fulfill', R_THREAD.toLowerCase()], [8, 'reject', null]]);
});

test('[holds] a place never costs the answer a move, a bundle or a ruling: the same answer without any places repairs to the same moves, bundle and rulings', () => {
  const withPlaces = ok({ ...own({ bundle_place: SHOWN }), moves: [move({ place: SHOWN_TOO })], requests: [grant(7, { place: 'here' })] });
  const without = ok({ ...own(), moves: [move()], requests: [grant(7)] });
  const strip = (r: typeof withPlaces) => ({
    moves: r.moves.map(({ place: _place, ...m }) => m),
    bundles: r.bundles.map(({ place: _place, ...b }) => b),
    requests: r.requests.map(({ place: _place, ...x }) => x),
  });
  assert.deepEqual(strip(withPlaces), strip(without));
  assert.equal(withPlaces.moves.length, 1);
  assert.equal(withPlaces.bundles.length, 1);
  assert.equal(withPlaces.requests.length, 1);
});
