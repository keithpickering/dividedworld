/**
 * Acceptance (the debut band plan, Task 4): the debut's beats. `eventTimeline('debut')` has the shape the event band's Task 2 Spec
 * gives every story (times in milliseconds from the start, "after" and "before" strict, "the beat of X" the one beat whose part is X, a
 * beat's end `at + ms`), and the rows below for a debut: the star and the eyebrow come in, the name slams in after 1200, the hit lands
 * inside the slam and punches the pane and flares the bloom, the glint crosses, a ghost drifts, and the line and the foot fade in.
 * Beside it, the five other stories' timelines and rest cues stay as they were.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventTimeline, restCue } from './event-timeline.ts';
import type { Beat, EventTimeline } from './event-timeline.ts';
import type { EventStory } from './event.ts';

const debut = (pace?: number): EventTimeline => eventTimeline('debut', pace);
const beatsOf = (t: EventTimeline, part: string): Beat[] => t.beats.filter((b) => b.part === part);
const theBeat = (t: EventTimeline, part: string): Beat => {
  const got = beatsOf(t, part);
  assert.equal(got.length, 1, `one beat of ${part}, got ${got.length}`);
  return got[0]!;
};
const end = (b: Beat): number => b.at + b.ms;
const hitAt = (t: EventTimeline): number => {
  assert.equal(typeof t.hitAt, 'number');
  return t.hitAt as number;
};

test('[holds] beats and stings are each in ascending time, every at an integer of 0 or more and every ms an integer above 0', () => {
  const t = debut();
  for (const list of [t.beats, t.stings]) {
    for (let i = 0; i < list.length; i++) {
      assert.ok(Number.isInteger(list[i]!.at) && list[i]!.at >= 0, `at of ${JSON.stringify(list[i])}`);
      if (i > 0) assert.ok(list[i - 1]!.at <= list[i]!.at, `${JSON.stringify(list[i - 1])} before ${JSON.stringify(list[i])}`);
    }
  }
  for (const b of t.beats) assert.ok(Number.isInteger(b.ms) && b.ms > 0, `ms of ${JSON.stringify(b)}`);
});

test('[holds] the first beat opens the window at 0, and the first sting is the one open, at 0', () => {
  const t = debut();
  assert.equal(t.beats[0]!.at, 0);
  assert.equal(t.beats[0]!.part, 'window');
  assert.equal(t.beats[0]!.move, 'open');
  assert.equal(t.stings[0]!.at, 0);
  assert.equal(t.stings[0]!.cue, 'open');
  assert.equal(t.stings.filter((s) => s.cue === 'open').length, 1);
});

test('[holds] the seams run in one beat starting at 100 or sooner', () => {
  const seams = theBeat(debut(), 'seams');
  assert.equal(seams.move, 'run');
  assert.ok(seams.at <= 100);
});

test('[holds] the star wipes in and the eyebrow fades in, the star starting first, both before 1200', () => {
  const t = debut();
  const star = theBeat(t, 'star');
  const eyebrow = theBeat(t, 'eyebrow');
  assert.equal(star.move, 'wipe');
  assert.equal(eyebrow.move, 'fade');
  assert.ok(star.at < eyebrow.at);
  assert.ok(star.at < 1200 && eyebrow.at < 1200);
});

test('the name slams in, starting at or after 1200', () => {
  const name = theBeat(debut(), 'name');
  assert.equal(name.move, 'slam');
  assert.ok(name.at >= 1200, `the name starts at ${name.at}`);
});

test('the hit lands after the name starts and at or before its end, and there is no thickening of the air', () => {
  const t = debut();
  const name = theBeat(t, 'name');
  assert.ok(hitAt(t) > name.at, `hit ${t.hitAt} after the name starts at ${name.at}`);
  assert.ok(hitAt(t) <= end(name), `hit ${t.hitAt} at or before the name ends at ${end(name)}`);
  assert.equal(t.thickensAt, null);
});

test('exactly one sting is the hit, at hitAt, and an arrive sting is at the name\'s start', () => {
  const t = debut();
  const hits = t.stings.filter((s) => s.cue === 'hit');
  assert.equal(hits.length, 1);
  assert.equal(hits[0]!.at, hitAt(t));
  assert.ok(t.stings.some((s) => s.cue === 'arrive' && s.at === theBeat(t, 'name').at), `an arrive at ${theBeat(t, 'name').at}: ${JSON.stringify(t.stings)}`);
});

test('at the hit the pane punches, the bloom flares, and one glint crosses, starting at or after it', () => {
  const t = debut();
  assert.ok(beatsOf(t, 'pane').some((b) => b.move === 'punch' && b.at === hitAt(t)), JSON.stringify(beatsOf(t, 'pane')));
  assert.ok(beatsOf(t, 'bloom').some((b) => b.move === 'flare' && b.at === hitAt(t)), JSON.stringify(beatsOf(t, 'bloom')));
  const glint = theBeat(t, 'glint');
  assert.equal(glint.move, 'glint');
  assert.ok(glint.at >= hitAt(t));
});

test('one ghost beat drifts', () => {
  assert.equal(theBeat(debut(), 'ghost').move, 'drift');
});

test('the air has no beat, and neither has any beat of a class\'s plate, cut or mount', () => {
  const t = debut();
  for (const part of ['air', 'from', 'blade', 'chevron', 'plate', 'shutters', 'mount', 'scan']) {
    assert.deepEqual(beatsOf(t, part), [], `no beat of ${part}`);
  }
});

test('no sting is empty or blade', () => {
  assert.deepEqual(debut().stings.filter((s) => s.cue === 'empty' || s.cue === 'blade'), []);
});

test('the line and the foot each fade in one beat, the line at or after the hit and the foot at or after the line', () => {
  const t = debut();
  const line = theBeat(t, 'line');
  const foot = theBeat(t, 'foot');
  assert.equal(line.move, 'fade');
  assert.equal(foot.move, 'fade');
  assert.ok(line.at >= hitAt(t), `line ${line.at} at or after the hit ${t.hitAt}`);
  assert.ok(foot.at >= line.at);
});

test('endsAt is the latest end of any beat and at most 5000', () => {
  const t = debut();
  assert.equal(t.endsAt, Math.max(...t.beats.map(end)));
  assert.ok(t.endsAt <= 5000);
  assert.ok(t.endsAt > hitAt(t));
});

test('every beat\'s move is one of the glass\'s moves, or run on the seams', () => {
  const MOVES = ['open', 'wipe', 'rise', 'slam', 'punch', 'glint', 'drain', 'part', 'cross', 'sweep', 'fade', 'flare', 'drift'];
  for (const b of debut().beats) {
    if (b.part === 'seams') assert.equal(b.move, 'run');
    else assert.ok(MOVES.includes(b.move), `${b.part} ${b.move}`);
  }
});

// ---- pace

test('[holds] the default pace is a pace of 1', () => {
  assert.deepEqual(eventTimeline('debut'), eventTimeline('debut', 1));
});

test('a pace carries the same beats and stings in the same order with the same parts, moves and cues, and every time is the rounded default\'s times the pace', () => {
  const base = debut();
  assert.equal(typeof base.hitAt, 'number');
  const rounded = (n: number, pace: number): number => Math.round(n * pace);
  for (const pace of [0.1, 0.5, 0.7, 1.3, 2, 3.7]) {
    const t = debut(pace);
    assert.equal(t.beats.length, base.beats.length);
    assert.equal(t.stings.length, base.stings.length);
    t.beats.forEach((b, i) => {
      const o = base.beats[i]!;
      assert.equal(b.part, o.part);
      assert.equal(b.move, o.move);
      assert.equal(b.at, rounded(o.at, pace), `at of beat ${i} at pace ${pace}`);
      assert.equal(b.ms, Math.max(1, rounded(o.ms, pace)), `ms of beat ${i} at pace ${pace}`);
    });
    t.stings.forEach((s, i) => {
      assert.equal(s.cue, base.stings[i]!.cue);
      assert.equal(s.at, rounded(base.stings[i]!.at, pace), `at of sting ${i} at pace ${pace}`);
    });
    assert.equal(t.hitAt, rounded(base.hitAt as number, pace));
    assert.equal(t.endsAt, rounded(base.endsAt, pace));
    assert.equal(t.thickensAt, null);
  }
});

test('[holds] a pace that is 0, below 0, NaN or infinite throws a RangeError', () => {
  for (const pace of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => eventTimeline('debut', pace), RangeError);
  }
});

// ---- rest cue, and the other stories

test('[holds] a debut drawn at rest sounds the hit', () => {
  assert.equal(restCue('debut'), 'hit');
});

type Snapshot = { beats: [number, number, string, string][]; stings: [number, string][]; hitAt: number | null; thickensAt: number | null; endsAt: number; rest: string };
const SNAPSHOTS: Record<Exclude<EventStory, 'debut'>, Snapshot> = {
  'unseal': {
    beats: [[0, 520, 'window', 'open'], [60, 900, 'seams', 'run'], [300, 420, 'star', 'wipe'], [450, 420, 'eyebrow', 'fade'], [500, 2600, 'ghost', 'drift'], [520, 560, 'name', 'rise'], [1200, 380, 'plate', 'wipe'], [2350, 300, 'shutters', 'part'], [2440, 420, 'pane', 'punch'], [2440, 1500, 'bloom', 'flare'], [2440, 1500, 'air', 'turn'], [2560, 700, 'glint', 'glint'], [3050, 520, 'line', 'fade'], [3200, 520, 'foot', 'fade']],
    stings: [[0, 'open'], [560, 'latch'], [1530, 'latch'], [2230, 'blade'], [2440, 'hit']],
    hitAt: 2440, thickensAt: null, endsAt: 3940, rest: 'hit',
  },
  'cut-slam': {
    beats: [[0, 520, 'window', 'open'], [60, 900, 'seams', 'run'], [300, 420, 'star', 'wipe'], [450, 420, 'eyebrow', 'fade'], [500, 2600, 'ghost', 'drift'], [520, 560, 'name', 'rise'], [1200, 380, 'from', 'wipe'], [2200, 260, 'blade', 'cross'], [2340, 520, 'from', 'drain'], [2900, 300, 'chevron', 'fade'], [3020, 300, 'plate', 'slam'], [3235, 420, 'pane', 'punch'], [3235, 1500, 'bloom', 'flare'], [3235, 1500, 'air', 'turn'], [3355, 700, 'glint', 'glint'], [3720, 520, 'line', 'fade'], [3870, 520, 'foot', 'fade']],
    stings: [[0, 'open'], [560, 'latch'], [2140, 'blade'], [3020, 'arrive'], [3235, 'hit']],
    hitAt: 3235, thickensAt: null, endsAt: 4735, rest: 'hit',
  },
  'cut-mount': {
    beats: [[0, 520, 'window', 'open'], [60, 900, 'seams', 'run'], [300, 420, 'star', 'wipe'], [450, 420, 'eyebrow', 'fade'], [520, 560, 'name', 'rise'], [1200, 380, 'from', 'wipe'], [2200, 260, 'blade', 'cross'], [2340, 520, 'from', 'drain'], [2900, 300, 'chevron', 'fade'], [3280, 420, 'mount', 'wipe'], [3720, 520, 'line', 'fade'], [3870, 520, 'foot', 'fade']],
    stings: [[0, 'open'], [560, 'latch'], [2140, 'blade'], [3580, 'latch']],
    hitAt: null, thickensAt: null, endsAt: 4390, rest: 'latch',
  },
  'slam': {
    beats: [[0, 520, 'window', 'open'], [60, 900, 'seams', 'run'], [300, 420, 'star', 'wipe'], [450, 420, 'eyebrow', 'fade'], [500, 2600, 'ghost', 'drift'], [520, 560, 'name', 'rise'], [1400, 300, 'plate', 'slam'], [1615, 420, 'pane', 'punch'], [1615, 1500, 'bloom', 'flare'], [1615, 1500, 'air', 'turn'], [1735, 700, 'glint', 'glint'], [2200, 520, 'line', 'fade'], [2350, 520, 'foot', 'fade']],
    stings: [[0, 'open'], [560, 'latch'], [1400, 'arrive'], [1615, 'hit']],
    hitAt: 1615, thickensAt: null, endsAt: 3115, rest: 'hit',
  },
  'scan': {
    beats: [[0, 520, 'window', 'open'], [60, 900, 'seams', 'run'], [300, 420, 'star', 'wipe'], [450, 420, 'eyebrow', 'fade'], [520, 560, 'name', 'rise'], [1200, 420, 'mount', 'wipe'], [1700, 1000, 'scan', 'sweep'], [2700, 1200, 'air', 'thicken'], [3100, 520, 'line', 'fade'], [3250, 520, 'foot', 'fade']],
    stings: [[0, 'open'], [560, 'latch'], [1500, 'latch'], [2700, 'empty']],
    hitAt: null, thickensAt: 2700, endsAt: 3900, rest: 'empty',
  },
};

for (const [story, want] of Object.entries(SNAPSHOTS) as [Exclude<EventStory, 'debut'>, Snapshot][]) {
  test(`[holds] the ${story} story's timeline and rest cue are unchanged`, () => {
    const t = eventTimeline(story);
    assert.deepEqual(t.beats.map((b) => [b.at, b.ms, b.part, b.move]), want.beats);
    assert.deepEqual(t.stings.map((s) => [s.at, s.cue]), want.stings);
    assert.equal(t.hitAt, want.hitAt);
    assert.equal(t.thickensAt, want.thickensAt);
    assert.equal(t.endsAt, want.endsAt);
    assert.equal(restCue(story), want.rest);
  });
}
