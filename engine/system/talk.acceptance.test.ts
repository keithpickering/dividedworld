// The talk's rules (docs/plans/2026-12-28-staff-meeting-plan.md, Task 5; boundary engine/system/talk.ts and pool.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TALK_KEEP, TALK_POST_MOST, TALK_SEATS, TALK_STOP, nextSpeaker, repairTurn, talkSeats, type Floor, type TalkTurn } from './talk.ts';
import { keepOdds } from './pool.ts';

test('the talk has four seats, stops at twelve posts, keeps 0.8 and holds a post of 800', () => {
  assert.deepEqual([TALK_SEATS, TALK_STOP, TALK_KEEP, TALK_POST_MOST], [4, 12, 0.8, 800]);
});

/* ---------------------------------------------------------------------------------------------------------- the seats ---- */

const roster = ['boss', 'mod-a', 'mod-b', 'mem-a', 'mem-b', 'mem-c', 'idle'];
const offices = { boss: 'boss', 'mem-a': 'member', 'mem-b': 'member', 'mod-a': 'mod', 'mod-b': 'mod' };
const seats = (o: Partial<Parameters<typeof talkSeats>[0]> = {}) => talkSeats({ boss: 'boss', roster, offices, lastTalked: {}, ...o });

test('the Boss sits first, then the Mods, then the members, even where a member has waited longer', () => {
  assert.deepEqual(seats({ lastTalked: { 'mod-a': 900, 'mod-b': 800, 'mem-a': 1, 'mem-b': 2 } }), ['boss', 'mod-b', 'mod-a', 'mem-a']);
});

test('within a group the one who talked longest ago sits first', () => {
  assert.deepEqual(seats({ lastTalked: { 'mod-a': 5, 'mod-b': 3, 'mem-a': 20, 'mem-b': 10 } }), ['boss', 'mod-b', 'mod-a', 'mem-b']);
});

test('one who never talked, null or missing, sits before any time, the time zero among them', () => {
  assert.deepEqual(seats({ lastTalked: { 'mod-a': 0, 'mod-b': null, 'mem-a': 0 } }), ['boss', 'mod-b', 'mod-a', 'mem-b']);
});

test('ties go in roster order, whatever order the offices list them in', () => {
  const backwards = { 'mem-c': 'member', 'mem-b': 'member', 'mem-a': 'member', 'mod-b': 'mod', 'mod-a': 'mod', boss: 'boss' };
  assert.deepEqual(seats({ offices: backwards, seats: 6 }), ['boss', 'mod-a', 'mod-b', 'mem-a', 'mem-b', 'mem-c']);
  assert.deepEqual(seats({ offices: backwards, seats: 6, lastTalked: { 'mod-a': 7, 'mod-b': 7, 'mem-a': 7, 'mem-b': 7, 'mem-c': 7 } }), ['boss', 'mod-a', 'mod-b', 'mem-a', 'mem-b', 'mem-c']);
  assert.deepEqual(seats({ offices: backwards, lastTalked: { 'mod-a': null } }), ['boss', 'mod-a', 'mod-b', 'mem-a']);
});

test('the seats are cut to the number asked, the Boss counted, and to four where none is asked', () => {
  assert.equal(seats().length, 4);
  assert.deepEqual(seats({ seats: 2 }), ['boss', 'mod-a']);
  assert.deepEqual(seats({ seats: 1 }), ['boss']);
});

test('any other office has no seat', () => {
  assert.deepEqual(seats({ offices: { ...offices, idle: 'benched', 'mem-c': 'waiting' }, seats: 20 }), ['boss', 'mod-a', 'mod-b', 'mem-a', 'mem-b']);
});

test('a key that is not in the roster has no seat, whatever office it is given', () => {
  assert.deepEqual(seats({ offices: { ...offices, ghost: 'mod', phantom: 'member' }, seats: 20 }), ['boss', 'mod-a', 'mod-b', 'mem-a', 'mem-b']);
});

test('the Boss is never seated twice, whatever office the offices give it', () => {
  for (const office of ['boss', 'mod', 'member']) assert.deepEqual(seats({ offices: { ...offices, boss: office }, seats: 3 }), ['boss', 'mod-a', 'mod-b'], office);
});

/* ------------------------------------------------------------------------------------------------------- who is next ---- */

const S = ['a', 'b', 'c', 'd'];
const t = (staff: string, floor: Floor = 'settled', to: string | null = null): TalkTurn => ({ staff, body: `${staff} speaks.`, floor, with: to });
const round = () => [t('a'), t('b'), t('c'), t('d')];
const never = () => { throw new Error('the dice were rolled where none should be'); };
const rolls = (value: number) => {
  const got = { times: 0 };
  return { got, rng: () => { got.times++; return value; } };
};

test('with no post the first seat opens', () => {
  assert.deepEqual(nextSpeaker([], S, never), { staff: 'a', because: 'opens', from: null });
});

test('each seat speaks once in seat order before the floor opens, even over a waiting disagreement', () => {
  assert.deepEqual(nextSpeaker([t('a', 'disagree', 'b')], S, never), { staff: 'b', because: 'round', from: null });
  assert.deepEqual(nextSpeaker([t('a'), t('b', 'disagree', 'a'), t('c')], S, never), { staff: 'd', because: 'round', from: null });
  assert.deepEqual(nextSpeaker([t('a'), t('c')], S, never), { staff: 'b', because: 'round', from: null });
});

test('a talk of twelve posts is stopped, whatever is still waiting', () => {
  const long = [...round(), ...Array.from({ length: 8 }, (_, i) => t(i % 2 ? 'b' : 'a', 'disagree', i % 2 ? 'a' : 'b'))];
  assert.equal(long.length, 12);
  assert.deepEqual(nextSpeaker(long, S, never), { staff: null, because: 'stopped' });
  assert.notEqual(nextSpeaker(long.slice(0, 11), S, never).because, 'stopped');
});

test('a stop of its own number stops the talk there, before the round is over', () => {
  assert.deepEqual(nextSpeaker([t('a'), t('b')], S, never, { stop: 2 }), { staff: null, because: 'stopped' });
});

test('where everybody has settled the talk is over', () => {
  assert.deepEqual(nextSpeaker(round(), S, never), { staff: null, because: 'settled' });
});

test('a disagreement is answered by the one it is with, without rolling the dice', () => {
  assert.deepEqual(nextSpeaker([t('a'), t('b'), t('c', 'disagree', 'a'), t('d')], S, never), { staff: 'a', because: 'disagree', from: 'c' });
});

test('a claim is answered once the one it is of has spoken after it', () => {
  assert.deepEqual(nextSpeaker([t('a', 'disagree', 'b'), t('b'), t('c'), t('d')], S, never), { staff: null, because: 'settled' });
});

test('the oldest unanswered disagreement is taken first', () => {
  assert.deepEqual(nextSpeaker([t('a'), t('b', 'disagree', 'a'), t('c', 'disagree', 'b'), t('d', 'disagree', 'c')], S, never), { staff: 'a', because: 'disagree', from: 'b' });
});

test('a disagreement is taken before an older wish for more', () => {
  assert.deepEqual(nextSpeaker([t('a'), t('b', 'more', 'a'), t('c', 'disagree', 'a'), t('d')], S, never), { staff: 'a', because: 'disagree', from: 'c' });
});

test('a claim with nobody, with the speaker or with no seat is of the first seat that is not the speaker', () => {
  for (const to of [null, 'c', 'stranger']) {
    assert.deepEqual(nextSpeaker([t('a'), t('b'), t('c', 'disagree', to), t('d')], S, never), { staff: 'a', because: 'disagree', from: 'c' }, String(to));
  }
  for (const to of [null, 'a', 'stranger']) {
    assert.deepEqual(nextSpeaker([t('a', 'disagree', to), t('b'), t('c'), t('d'), t('a', 'disagree', to)], S, never), { staff: 'b', because: 'disagree', from: 'a' }, String(to));
  }
});

test('only a seat\'s latest turn makes its claim', () => {
  assert.deepEqual(nextSpeaker([t('a'), t('b'), t('c'), t('d', 'disagree', 'a'), t('d')], S, never), { staff: null, because: 'settled' });
});

test('a turn by somebody with no seat now makes no claim', () => {
  assert.deepEqual(nextSpeaker([...round(), t('gone', 'disagree', 'a')], S, never), { staff: null, because: 'settled' });
});

test('a disagreement goes back and forth until one of the two settles', () => {
  const turns = [t('a'), t('b'), t('c', 'disagree', 'a'), t('d')];
  turns.push(t('a', 'disagree', 'c'));
  assert.deepEqual(nextSpeaker(turns, S, never), { staff: 'c', because: 'disagree', from: 'a' });
  turns.push(t('c', 'disagree', 'a'));
  assert.deepEqual(nextSpeaker(turns, S, never), { staff: 'a', because: 'disagree', from: 'c' });
  turns.push(t('a'));
  assert.deepEqual(nextSpeaker(turns, S, never), { staff: null, because: 'settled' });
});

/** The round, with `c` wanting more from `a`, and `after` further turns in which nobody answers it. */
const wanting = (after: number) => [t('a'), t('b'), t('c', 'more', 'a'), t('d'), ...Array.from({ length: after }, () => t('b'))];

test('a wish for more right after the round is always answered, and the dice are rolled once', () => {
  const { got, rng } = rolls(0.999999);
  assert.deepEqual(nextSpeaker(wanting(0), S, rng), { staff: 'a', because: 'more', from: 'c' });
  assert.equal(got.times, 1);
});

test('the odds of going on fall by the keep with each post after the round', () => {
  for (const after of [1, 2, 4]) {
    const odds = keepOdds(after, 0.8);
    const under = rolls(odds - 0.001);
    assert.deepEqual(nextSpeaker(wanting(after), S, under.rng), { staff: 'a', because: 'more', from: 'c' }, `under, ${after}`);
    const at = rolls(odds);
    assert.deepEqual(nextSpeaker(wanting(after), S, at.rng), { staff: null, because: 'faded' }, `at, ${after}`);
    assert.deepEqual([under.got.times, at.got.times], [1, 1]);
  }
});

test('a keep of its own number changes the odds', () => {
  assert.deepEqual(nextSpeaker(wanting(1), S, () => 0.6, { keep: 0.5 }), { staff: null, because: 'faded' });
  assert.deepEqual(nextSpeaker(wanting(1), S, () => 0.4, { keep: 0.5 }), { staff: 'a', because: 'more', from: 'c' });
});

test('the oldest unanswered wish for more is the one rolled for', () => {
  assert.deepEqual(nextSpeaker([t('a'), t('b', 'more', 'a'), t('c', 'more', 'b'), t('d', 'more', 'c')], S, () => 0), { staff: 'a', because: 'more', from: 'b' });
});

test('the only seat there is makes no claim, so the talk is settled', () => {
  for (const floor of ['disagree', 'more'] as const) {
    for (const to of [null, 'a', 'b']) assert.deepEqual(nextSpeaker([t('a', floor, to)], ['a'], never), { staff: null, because: 'settled' }, `${floor} ${to}`);
  }
});

/* ---------------------------------------------------------------------------------------------------------- one post ---- */

const who = { speaker: 'a', seats: S };
const repaired = (raw: { body: unknown; floor?: unknown; with?: unknown }) => {
  const r = repairTurn({ floor: 'settled', with: null, ...raw }, who);
  assert.ok(r, 'the turn is kept');
  return r;
};

test('a good turn is kept as the speaker\'s, with its body trimmed', () => {
  assert.deepEqual(repairTurn({ body: '  I object.\n', floor: 'disagree', with: 'b' }, who), { staff: 'a', body: 'I object.', floor: 'disagree', with: 'b' });
});

test('a body that is not text, or is blank, gives no turn', () => {
  assert.equal(repaired({ body: 'Words.' }).body, 'Words.');
  for (const body of ['', '   \n ', 7, null, undefined, ['Words.']]) assert.equal(repairTurn({ body, floor: 'more', with: 'b' }, who), null, JSON.stringify(body));
});

test('a floor off the list is settled, with nobody', () => {
  for (const floor of ['angry', '', 3, null]) {
    const r = repaired({ body: 'Words.', floor, with: 'b' });
    assert.deepEqual([r.floor, r.with], ['settled', null], JSON.stringify(floor));
  }
});

test('whom it wants to hear from is kept only where it is another seat and the floor is not settled', () => {
  for (const floor of ['more', 'disagree']) {
    assert.equal(repaired({ body: 'Words.', floor, with: 'c' }).with, 'c');
    for (const to of ['a', 'stranger', '', 4, null]) assert.equal(repaired({ body: 'Words.', floor, with: to }).with, null, `${floor} ${JSON.stringify(to)}`);
  }
  assert.equal(repaired({ body: 'Words.', floor: 'settled', with: 'c' }).with, null);
});

test('a body of exactly 800 is kept whole', () => {
  const body = `${'A'.repeat(399)}. ${'B'.repeat(398)}.`;
  assert.equal(body.length, 800);
  assert.equal(repaired({ body }).body, body);
});

test('a longer body is cut at the end of the last whole sentence that fits', () => {
  for (const mark of ['.', '!', '?']) {
    const first = `${'A'.repeat(300)}. ${'C'.repeat(300)}${mark}`;
    assert.equal(repaired({ body: `${first} ${'B'.repeat(500)}.` }).body, first, mark);
  }
});

test('a longer body with no sentence that fits is cut at the bound', () => {
  assert.equal(repaired({ body: 'x'.repeat(900) }).body, 'x'.repeat(800));
});

test('the cut at the bound never goes through a surrogate pair', () => {
  assert.equal(repaired({ body: `${'x'.repeat(799)}\u{1F600}${'y'.repeat(50)}` }).body, 'x'.repeat(799));
});
