// The meeting asks for a pitch (docs/plans/2026-12-18-staff-pitches-plan.md, Task 4): the staff part answers a `pitch` beside the
// points, the prompt tells the meeting what it may pitch and for whom, and the repair keeps what it can and records the rest,
// never rejecting a paid answer over it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MEETING_PARTS,
  PITCH_INTEREST_MOST,
  PITCH_SUBJECT_MOST,
  meetingSystemPrompt,
  partRule,
  partSchema,
  repairAnswer,
  type PostingFacts,
  type PromptFacts,
  type RepairContext,
} from './meeting.ts';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const PRONOUNS = { subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false };

// What the repair and the prompt read of the settings, the phase and the persona files. Built here, as plain data, since an
// acceptance test reaches only its boundary: the casts are the only thing standing in for the engine's own fixtures.
const settings = {
  structuralHoldHours: 24, talkingPointsHours: 30, boardNameMaxLength: 60, moveExpiryLeastHours: 24, meetingFloorDays: 1, reactionCap: 3, moveExpiryMostDays: 42, bundleMostParts: 4, titleMaxLength: 120,
  staffRequests: { daysMost: 3, meetingMost: 10 },
  modBots: { allowanceMost: 3, ruleDaysMost: 7, visitHours: { least: 2, most: 12 }, patrolsPerDay: 6, patrolSample: 5, patrolPool: 20, cap: { punishments: 3, days: 7 } },
};
const phase = { phase: 'reign', numbers: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 }, clamps: [] };
const boss = { key: 'boss-a', name: 'Boss A', selfPrompt: 'You are a boss.', officeLines: {} };
const system = { nameStyle: () => [], nameStyleBrief: 'any name', offices: { boss: { premise: 'Boss premise.', answerRules: 'Boss rules.' }, mod: { premise: 'Mod premise.', answerRules: 'Mod rules.' }, member: { premise: 'Member premise.', answerRules: 'Member rules.' } }, realWorld: [] };

const ctx = (extra: Partial<RepairContext> = {}): RepairContext => ({
  settings, system, boss: 'boss-a', phase, bank: 5, now: NOW, boards: new Set(), threads: new Set(), isPublic: () => false, successorAllowed: false, successors: new Set(), mods: new Set(), rules: [],
  groups: { conferred: new Map(), capped: new Set(), held: new Set() },
  posting: new Set(['fangame', 'ontopic']),
  pitchable: new Set(['fangame']),
  pitchBoards: new Set(['video-games', 'general']),
  sources: new Set(['f1', 'f2', 'd1']),
  pitchesLeft: 2,
  ...extra,
} as unknown as RepairContext);

const GOOD = { staff: 'fangame', board: 'video-games', subject: 'Is the Game Maker 5 era underrated?', interest: 'unfinished Mario fangames', source: 'f2' };
const repaired = (pitch: unknown, extra: Partial<RepairContext> = {}) => {
  const r = repairAnswer({ moves: [], pitch }, ctx(extra));
  assert.ok(r.ok, `a pitch never costs the answer: ${JSON.stringify(r)}`);
  return r as typeof r & { pitch: { staff: string; board: string; subject: string; interest: string; source: string | null } | null };
};
const pitchTrims = (r: { trims: readonly { path: string; predicate: string }[] }) => r.trims.filter((t) => t.path === 'pitch' || t.path.startsWith('pitch.'));

/* ------------------------------------------------------------------ the part ---- */

test('the bounds on a pitch are 200 characters of subject and 120 of interest', () => {
  assert.equal(PITCH_SUBJECT_MOST, 200);
  assert.equal(PITCH_INTEREST_MOST, 120);
});

test('the staff part answers bundle_place, orders, patrols, points, requests and pitch, and its schema holds a pitch object of five strings within the provider\'s 40 properties', () => {
  assert.deepEqual(MEETING_PARTS.find((p) => p.key === 'staff')!.fields, ['bundle_place', 'orders', 'patrols', 'points', 'requests', 'pitch']);
  const schema = partSchema('staff') as any;
  const pitch = schema.properties.pitch;
  assert.equal(pitch.type, 'object');
  assert.deepEqual(Object.keys(pitch.properties).sort(), ['board', 'interest', 'source', 'staff', 'subject']);
  for (const [name, p] of Object.entries<any>(pitch.properties)) assert.equal(p.type, 'string', name);
  let total = 0;
  const walk = (node: any): void => {
    if (node === null || typeof node !== 'object') return;
    if (node.properties && typeof node.properties === 'object') total += Object.keys(node.properties).length;
    for (const v of Object.values(node)) walk(v);
  };
  walk(schema);
  assert.ok(total <= 40, `${total} properties`);
});

test('the pitch is optional in the staff part\'s rule', () => {
  const rule = partRule('staff') as any;
  assert.equal(rule.fields.pitch.type, 'object');
  assert.equal(rule.fields.pitch.optional, true);
});

/* ------------------------------------------------------------------ the prompt ---- */

const posting = (key: string, name: string, extra: Partial<PostingFacts> = {}): PostingFacts => ({
  key, name, pronouns: PRONOUNS, office: 'member', temperament: 'earnest', day: null, mood: null, hobby: null, beats: [], pitchable: true, ...extra,
} as PostingFacts);

const promptOf = (extra: Record<string, unknown> = {}): string =>
  meetingSystemPrompt({
    boss, bossPronouns: PRONOUNS, system, settings, phase, bank: 2, mods: [], characterName: () => 'someone', successorAllowed: false, roster: [], career: { led: [], offices: [] },
    posting: [posting('fangame', 'Fangame Fan', { hobby: 'tomatoes', beats: ['general'] }), posting('ontopic', 'Off Topic Bot', { hobby: null, beats: ['pointless-post-palace'] }), posting('oldtimer', 'Old Timer', { pitchable: false, hobby: 'stamps', beats: ['help'] })],
    pitchesLeft: 2,
    pitchBoards: [{ slug: 'video-games', name: 'Video Games' }, { slug: 'general', name: 'General' }],
    sources: ['f1', 'd1'],
    ...extra,
  } as unknown as PromptFacts);

test('with pitches left and personas that can pitch, the prompt lists each pitchable persona with its hobby and beats and each pitch board', () => {
  const text = promptOf();
  assert.match(text, /^- fangame: Fangame Fan\. Hobby: tomatoes\. Beats: general$/m);
  assert.match(text, /^- ontopic: Off Topic Bot\. Hobby: none yet\. Beats: pointless-post-palace$/m);
  assert.ok(!/^- oldtimer: Old Timer\. Hobby:/m.test(text), 'a persona whose voice cannot write a title is not listed');
  assert.match(text, /^- video-games: Video Games$/m);
  assert.match(text, /^- general: General$/m);
});

test('a persona with no beats is listed as having none', () => {
  const text = promptOf({ posting: [posting('fangame', 'Fangame Fan', { hobby: 'tomatoes', beats: [] })] });
  assert.match(text, /^- fangame: Fangame Fan\. Hobby: tomatoes\. Beats: none$/m);
});

test('the prompt says how many pitches the week has left', () => {
  const eight = promptOf({ pitchesLeft: 8 });
  const nine = promptOf({ pitchesLeft: 9 });
  assert.notEqual(eight, nine);
  assert.match(eight, /\b8\b/);
  assert.match(nine, /\b9\b/);
});

test('with no pitches left the prompt says not to pitch and lists no persona or board for it', () => {
  const text = promptOf({ pitchesLeft: 0 });
  assert.match(text, /\bpitch/i);
  assert.ok(!/^- fangame: Fangame Fan\. Hobby:/m.test(text));
  assert.ok(!/^- video-games: Video Games$/m.test(text));
});

test('with no persona that can pitch the prompt says not to pitch, and lists no board for it', () => {
  const text = promptOf({ posting: [posting('oldtimer', 'Old Timer', { pitchable: false })] });
  assert.match(text, /\bpitch/i);
  assert.ok(!/^- video-games: Video Games$/m.test(text));
});

/* ------------------------------------------------------------------ the repair ---- */

test('[holds] an answer with no pitch, a null pitch or a pitch of blank fields has no pitch and records nothing', () => {
  const blank = { staff: '', board: '', subject: '', interest: '', source: '' };
  for (const [name, pitch] of [['absent', undefined], ['null', null], ['blank', blank]] as const) {
    const r = repaired(pitch);
    assert.equal(r.pitch, null, name);
    assert.deepEqual(pitchTrims(r), [], name);
  }
});

test('a pitch with every field good is kept as answered, trimmed of outer whitespace, and records nothing', () => {
  const r = repaired({ staff: ' fangame ', board: ' video-games ', subject: '  Is the Game Maker 5 era underrated?  ', interest: ' unfinished Mario fangames ', source: ' f2 ' });
  assert.deepEqual(r.pitch, { staff: 'fangame', board: 'video-games', subject: 'Is the Game Maker 5 era underrated?', interest: 'unfinished Mario fangames', source: 'f2' });
  assert.deepEqual(pitchTrims(r), []);
});

test('a pitch when the week has no room is dropped and recorded as pitch, weekHasRoom', () => {
  const r = repaired(GOOD, { pitchesLeft: 0 });
  assert.equal(r.pitch, null);
  assert.ok(r.trims.some((t) => t.path === 'pitch' && t.predicate === 'weekHasRoom'), JSON.stringify(r.trims));
});

test('a pitch naming a persona that is not pitchable is dropped and recorded as pitch.staff, pitchablePersona', () => {
  for (const staff of ['ontopic', 'nobody']) {
    const r = repaired({ ...GOOD, staff });
    assert.equal(r.pitch, null, staff);
    assert.ok(r.trims.some((t) => t.path === 'pitch.staff' && t.predicate === 'pitchablePersona'), `${staff}: ${JSON.stringify(r.trims)}`);
  }
});

test('a pitch with a blank subject is dropped and recorded as pitch.subject, nonBlank', () => {
  const r = repaired({ ...GOOD, subject: '   ' });
  assert.equal(r.pitch, null);
  assert.ok(r.trims.some((t) => t.path === 'pitch.subject' && t.predicate === 'nonBlank'), JSON.stringify(r.trims));
});

test('a subject of 230 characters is kept, cut at a word to at most 200, and the trim is recorded', () => {
  const subject = 'abcd '.repeat(45) + 'abcde';
  assert.equal(subject.length, 230);
  const r = repaired({ ...GOOD, subject });
  assert.ok(r.pitch, 'the pitch is kept');
  assert.ok(r.pitch.subject.length <= 200, String(r.pitch.subject.length));
  assert.ok(r.pitch.subject.length >= 100, 'cut at the last word that fits, not far short of it');
  assert.ok(r.pitch.subject.split(' ').every((w) => w === 'abcd'), 'cut at a word');
  assert.ok(r.trims.some((t) => t.path === 'pitch.subject' && t.before === 230 && t.after === r.pitch!.subject.length), JSON.stringify(r.trims));
});

test('an interest of 150 characters is kept, cut at a word to at most 120, and the trim is recorded', () => {
  const interest = 'abcd '.repeat(29) + 'abcde';
  assert.equal(interest.length, 150);
  const r = repaired({ ...GOOD, interest });
  assert.ok(r.pitch, 'the pitch is kept');
  assert.ok(r.pitch.interest.length <= 120, String(r.pitch.interest.length));
  assert.ok(r.pitch.interest.length >= 60);
  assert.ok(r.pitch.interest.split(' ').every((w) => w === 'abcd'), 'cut at a word');
  assert.ok(r.trims.some((t) => t.path === 'pitch.interest' && t.before === 150 && t.after === r.pitch!.interest.length), JSON.stringify(r.trims));
});

test('a board that is not a pitch board is kept as the empty board and recorded as pitch.board, shownBoard', () => {
  const r = repaired({ ...GOOD, board: 'nowhere' });
  assert.ok(r.pitch, 'the pitch is kept');
  assert.equal(r.pitch.board, '');
  assert.equal(r.pitch.subject, GOOD.subject);
  assert.ok(r.trims.some((t) => t.path === 'pitch.board' && t.predicate === 'shownBoard'), JSON.stringify(r.trims));
});

test('a blank board is the beats\' to decide and records nothing', () => {
  const r = repaired({ ...GOOD, board: '' });
  assert.equal(r.pitch?.board, '');
  assert.deepEqual(pitchTrims(r), []);
});

test('a source that was shown is kept as its id and records nothing', () => {
  for (const source of ['f2', 'd1']) {
    const r = repaired({ ...GOOD, source });
    assert.equal(r.pitch?.source, source);
    assert.deepEqual(pitchTrims(r), [], source);
  }
});

test('a source that was not shown is kept as no source and recorded as pitch.source, shownSource', () => {
  const r = repaired({ ...GOOD, source: 'f9' });
  assert.ok(r.pitch, 'the pitch is kept');
  assert.equal(r.pitch.source, null);
  assert.ok(r.trims.some((t) => t.path === 'pitch.source' && t.predicate === 'shownSource'), JSON.stringify(r.trims));
});

test('an empty source is kept as no source and records nothing', () => {
  const r = repaired({ ...GOOD, source: '' });
  assert.ok(r.pitch, 'the pitch is kept');
  assert.equal(r.pitch.source, null);
  assert.deepEqual(pitchTrims(r), []);
});

test('a pitch is repaired in the same pass as the points, and neither costs the other', () => {
  const r = repairAnswer({ moves: [], points: [{ staff: 'fangame', line: 'Watch the Mario boards.' }], pitch: GOOD }, ctx());
  assert.ok(r.ok);
  assert.deepEqual(r.points, [{ staff: 'fangame', line: 'Watch the Mario boards.' }]);
  assert.equal((r as any).pitch.staff, 'fangame');
});
