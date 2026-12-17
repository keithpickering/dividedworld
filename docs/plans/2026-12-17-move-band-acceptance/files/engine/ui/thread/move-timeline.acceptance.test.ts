/**
 * Acceptance (the move band plan, Task 4): the move band's beats. `moveTimeline(story, pace?, turnover?)` is the opening every story shares, the
 * story's own beats and stings, the hit where a story has one with a punch, and the line and the foot after it; times in milliseconds from the start.
 * A turnover leaves out the opening, and a pace scales every time. `moveRestCue` is the cue a band at rest has.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveRestCue, moveTimeline } from './move-timeline.ts';
import type { MoveBeat, MoveTimeline } from './move-timeline.ts';
import type { MoveStory } from './move-card.ts';

const STORIES: readonly MoveStory[] = ['land', 'met', 'drain', 'struck', 'short', 'handover'];
const PARTS = ['window', 'seams', 'star', 'eyebrow', 'name', 'ghost', 'chip', 'meter', 'scan', 'blade', 'chevron', 'plate', 'pane', 'bloom', 'glint', 'line', 'foot'];
const S = 1200;
type Sting = MoveTimeline['stings'][number];
const b = (at: number, ms: number, part: MoveBeat['part'], move: MoveBeat['move']): MoveBeat => ({ at, ms, part, move });
const st = (at: number, cue: Sting['cue']): Sting => ({ at, cue });

const OPENING_BEATS: readonly MoveBeat[] = [b(0, 520, 'window', 'open'), b(60, 900, 'seams', 'run'), b(300, 420, 'star', 'wipe'), b(450, 420, 'eyebrow', 'fade'), b(520, 560, 'name', 'rise'), b(500, 2600, 'ghost', 'drift')];
const OPENING_STINGS: readonly Sting[] = [st(0, 'open'), st(560, 'latch')];

interface Row { readonly beats: readonly MoveBeat[]; readonly stings: readonly Sting[]; readonly hitAt: number; readonly punch: boolean; readonly end: number }
const ROWS: Readonly<Record<MoveStory, Row>> = {
  land: { beats: [b(S + 200, 300, 'chip', 'slam'), b(S + 515, 700, 'meter', 'wipe')], stings: [st(S + 200, 'arrive'), st(S + 415, 'hit')], hitAt: S + 415, punch: true, end: S + 1115 },
  met: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 700, 260, 'meter', 'wipe'), b(S + 1150, 260, 'blade', 'cross'), b(S + 1290, 520, 'chip', 'drain'), b(S + 1750, 300, 'chevron', 'fade'), b(S + 1900, 300, 'plate', 'slam')],
    stings: [st(S + 700, 'latch'), st(S + 1090, 'blade'), st(S + 1900, 'arrive'), st(S + 2115, 'hit')], hitAt: S + 2115, punch: true, end: S + 2700,
  },
  drain: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 1300, 900, 'chip', 'drain'), b(S + 1900, 300, 'chevron', 'fade'), b(S + 2050, 600, 'plate', 'wipe')],
    stings: [st(S + 2050, 'latch'), st(S + 2050, 'hit')], hitAt: S + 2050, punch: false, end: S + 2700,
  },
  struck: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 1000, 300, 'plate', 'pop'), b(S + 1200, 260, 'blade', 'cross'), b(S + 1260, 300, 'chevron', 'fade'), b(S + 1340, 520, 'chip', 'drain')],
    stings: [st(S + 1000, 'arrive'), st(S + 1140, 'blade'), st(S + 1230, 'hit')], hitAt: S + 1230, punch: true, end: S + 1900,
  },
  short: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 400, 1000, 'scan', 'sweep'), b(S + 1350, 260, 'blade', 'cross'), b(S + 1490, 520, 'chip', 'drain'), b(S + 1900, 300, 'chevron', 'fade'), b(S + 2050, 300, 'plate', 'slam')],
    stings: [st(S + 1290, 'blade'), st(S + 2050, 'arrive'), st(S + 2265, 'hit')], hitAt: S + 2265, punch: true, end: S + 2850,
  },
  handover: {
    beats: [b(S, 380, 'chip', 'wipe'), b(S + 600, 700, 'chip', 'drain'), b(S + 1500, 300, 'chevron', 'fade'), b(S + 1600, 500, 'plate', 'wipe')],
    stings: [st(S + 1600, 'latch'), st(S + 1700, 'hit')], hitAt: S + 1700, punch: false, end: S + 2200,
  },
};

/** The beats the Spec gives a story at pace 1, whole: the opening's, the story's, the hit's where it has a punch, and the line and the foot. */
const hit = (h: number): MoveBeat[] => [b(h, 420, 'pane', 'punch'), b(h, 1500, 'bloom', 'flare'), b(h + 120, 700, 'glint', 'glint')];
const wantBeats = (story: MoveStory): MoveBeat[] => {
  const r = ROWS[story];
  return [...OPENING_BEATS, ...r.beats, ...(r.punch ? hit(r.hitAt) : []), b(r.end, 520, 'line', 'fade'), b(r.end + 150, 520, 'foot', 'fade')];
};
const wantStings = (story: MoveStory): Sting[] => [...OPENING_STINGS, ...ROWS[story].stings];
const key = (x: { at: number; ms?: number; part?: string; move?: string; cue?: string }): string => JSON.stringify([x.at, x.ms ?? 0, x.part ?? '', x.move ?? '', x.cue ?? '']);
const canon = <T extends { at: number; ms?: number; part?: string; move?: string; cue?: string }>(list: readonly T[]): T[] => [...list].sort((p, q) => (key(p) < key(q) ? -1 : key(p) > key(q) ? 1 : 0));
const latestEnd = (beats: readonly MoveBeat[]): number => Math.max(...beats.map((x) => x.at + x.ms));
const ascending = (list: readonly { at: number }[]): boolean => list.every((x, i) => i === 0 || list[i - 1]!.at <= x.at);

test('every story\'s beats are the opening, the story\'s, the hit where it has a punch, and the line and the foot, and nothing else', () => {
  for (const story of STORIES) assert.deepEqual(canon(moveTimeline(story).beats), canon(wantBeats(story)), story);
});

test('every story\'s stings are the opening\'s and the story\'s, and nothing else', () => {
  for (const story of STORIES) assert.deepEqual(canon(moveTimeline(story).stings), canon(wantStings(story)), story);
});

test('the beats and the stings are each in ascending time', () => {
  for (const story of STORIES) {
    const t = moveTimeline(story);
    assert.ok(ascending(t.beats), `${story}: beats`);
    assert.ok(ascending(t.stings), `${story}: stings`);
  }
});

test('hitAt is the hit\'s time in each story, and the hit sting is there', () => {
  for (const story of STORIES) {
    const t = moveTimeline(story);
    assert.equal(t.hitAt, ROWS[story].hitAt, story);
    assert.ok(t.stings.some((s) => s.cue === 'hit' && s.at === t.hitAt), `${story}: a hit sting at hitAt`);
  }
});

test('a story with a punch has the pane punched, the bloom flared and the glint crossing at the hit; one without has none of them', () => {
  for (const story of STORIES) {
    const t = moveTimeline(story);
    const of = (part: string) => t.beats.filter((x) => x.part === part);
    if (ROWS[story].punch) {
      assert.deepEqual(of('pane'), [b(t.hitAt, 420, 'pane', 'punch')], story);
      assert.deepEqual(of('bloom'), [b(t.hitAt, 1500, 'bloom', 'flare')], story);
      assert.deepEqual(of('glint'), [b(t.hitAt + 120, 700, 'glint', 'glint')], story);
    } else {
      for (const part of ['pane', 'bloom', 'glint']) assert.deepEqual(of(part), [], `${story}: ${part}`);
    }
  }
});

test('endsAt is the latest end of any beat, and at most 5000, in every story', () => {
  for (const story of STORIES) {
    const t = moveTimeline(story);
    assert.equal(t.endsAt, latestEnd(t.beats), story);
    assert.ok(t.endsAt <= 5000, `${story}: ${t.endsAt}`);
  }
  assert.equal(moveTimeline('short').endsAt, S + 2265 + 1500);
});

test('no beat has the part air and none names a part outside the move band\'s', () => {
  for (const story of STORIES) for (const x of moveTimeline(story).beats) {
    assert.notEqual(x.part as string, 'air', story);
    assert.ok(PARTS.includes(x.part), `${story}: ${x.part}`);
    assert.ok(Number.isInteger(x.at) && x.at >= 0 && Number.isInteger(x.ms) && x.ms > 0, `${story}: ${JSON.stringify(x)}`);
  }
});

test('a turnover leaves out the opening\'s six beats and its two stings, and every other time is 1100 sooner', () => {
  for (const story of STORIES) {
    const d = moveTimeline(story);
    const t = moveTimeline(story, 1, true);
    const gone = new Set(['window', 'seams', 'star', 'eyebrow', 'name', 'ghost']);
    const wantB = canon(wantBeats(story).filter((x) => !gone.has(x.part)).map((x) => ({ ...x, at: x.at - 1100 })));
    const wantS = canon(wantStings(story).filter((s) => !OPENING_STINGS.some((o) => o.at === s.at && o.cue === s.cue)).map((s) => ({ ...s, at: s.at - 1100 })));
    assert.deepEqual(canon(t.beats), wantB, `${story}: beats`);
    assert.deepEqual(canon(t.stings), wantS, `${story}: stings`);
    assert.equal(t.hitAt, d.hitAt - 1100, `${story}: hitAt`);
    assert.equal(t.endsAt, latestEnd(t.beats), `${story}: endsAt`);
    assert.ok(ascending(t.beats) && ascending(t.stings), `${story}: ascending`);
    for (const part of gone) assert.equal(t.beats.filter((x) => x.part === part).length, 0, `${story}: ${part}`);
  }
});

test('a story\'s own latch and blade stings stay in a turnover; only the opening\'s are gone', () => {
  const t = moveTimeline('met', 1, true);
  assert.ok(t.stings.some((s) => s.cue === 'latch' && s.at === S + 700 - 1100));
  assert.ok(!t.stings.some((s) => s.cue === 'open'));
  assert.equal(moveTimeline('drain', 1, true).stings.filter((s) => s.cue === 'latch').length, 1);
  assert.equal(moveTimeline('land', 1, true).stings.filter((s) => s.cue === 'latch').length, 0);
});

test('a pace scales every time: the beats and stings are those at pace 1, in the same order, each at, ms, hitAt and endsAt rounded from the pace-1 value times the pace', () => {
  for (const story of STORIES) for (const turnover of [false, true]) for (const pace of [0.5, 0.75, 1.5, 2, 0.001, 0.333]) {
    const one = moveTimeline(story, 1, turnover);
    const t = moveTimeline(story, pace, turnover);
    assert.deepEqual(t.beats, one.beats.map((x) => ({ ...x, at: Math.round(x.at * pace), ms: Math.max(1, Math.round(x.ms * pace)) })), `${story} ${turnover} ${pace}: beats`);
    assert.deepEqual(t.stings, one.stings.map((s) => ({ ...s, at: Math.round(s.at * pace) })), `${story} ${turnover} ${pace}: stings`);
    assert.equal(t.hitAt, Math.round(one.hitAt * pace), `${story} ${turnover} ${pace}: hitAt`);
    assert.equal(t.endsAt, Math.round(one.endsAt * pace), `${story} ${turnover} ${pace}: endsAt`);
  }
});

test('a pace of 1 is the default, and so is a turnover of false', () => {
  for (const story of STORIES) {
    assert.deepEqual(moveTimeline(story, 1), moveTimeline(story));
    assert.deepEqual(moveTimeline(story, undefined, true), moveTimeline(story, 1, true));
    assert.deepEqual(moveTimeline(story, 1, false), moveTimeline(story));
  }
});

test('a pace that is not a finite number above 0 throws a RangeError', () => {
  for (const pace of [0, -1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => moveTimeline('land', pace), RangeError, String(pace));
    assert.throws(() => moveTimeline('met', pace, true), RangeError, `turnover ${pace}`);
  }
});

test('the timeline is pure: a call changes nothing a later call returns', () => {
  const first = moveTimeline('struck');
  const kept = structuredClone(first);
  moveTimeline('struck', 0.5, true);
  assert.deepEqual(moveTimeline('struck'), kept);
  assert.deepEqual(first, kept);
});

test('the rest cue is the hit, in every story', () => {
  for (const story of STORIES) assert.equal(moveRestCue(story), 'hit', story);
});
