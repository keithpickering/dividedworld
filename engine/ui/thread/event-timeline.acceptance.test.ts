/**
 * Acceptance (the event band plan, Task 2): the moves and the entrance's beats. The glass's move names, and the pure
 * timeline each band story plays: its beats, its stings, when the plate lands or the air thickens, when it ends, how
 * pace scales it, and what a band at rest sounds once.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVE_NAMES } from '../glass/moves.ts';
import { eventTimeline, restCue } from './event-timeline.ts';
import type { Beat, EventCue, EventPart, EventTimeline, Sting } from './event-timeline.ts';
import type { EventStory } from './event.ts';

const STORIES: readonly EventStory[] = ['unseal', 'cut-slam', 'cut-mount', 'slam', 'scan'];
const HIT_STORIES: readonly EventStory[] = ['unseal', 'cut-slam', 'slam'];
const MISS_STORIES: readonly EventStory[] = ['cut-mount', 'scan'];
const PARTS: readonly EventPart[] = ['window', 'seams', 'star', 'eyebrow', 'name', 'ghost', 'from', 'blade', 'chevron',
  'plate', 'shutters', 'mount', 'scan', 'pane', 'bloom', 'glint', 'air', 'line', 'foot'];
const MOVES: readonly string[] = ['open', 'wipe', 'rise', 'slam', 'punch', 'glint', 'drain', 'part', 'cross', 'sweep', 'fade', 'flare', 'drift', 'unroll', 'pop', 'ram'];

const beatsOf = (t: EventTimeline, part: EventPart): Beat[] => t.beats.filter((b) => b.part === part);
const stingsOf = (t: EventTimeline, cue: EventCue): Sting[] => t.stings.filter((s) => s.cue === cue);
const end = (b: Beat): number => b.at + b.ms;
/** The one beat of a part, asserting there is exactly one. */
const one = (t: EventTimeline, part: EventPart): Beat => {
  const got = beatsOf(t, part);
  assert.equal(got.length, 1, `exactly one ${part} beat, got ${got.length}`);
  return got[0]!;
};
const each = (stories: readonly EventStory[], fn: (t: EventTimeline, story: EventStory) => void): void => {
  for (const story of stories) fn(eventTimeline(story), story);
};
const num = (v: number | null): number => {
  assert.equal(typeof v, 'number');
  return v as number;
};

// ---- the glass's moves

test('the glass names thirteen moves, in the spec\'s order', () => {
  assert.deepEqual([...MOVE_NAMES], MOVES);
});

// ---- every story

test('beats and stings are each in ascending order of at', () => {
  each(STORIES, (t, story) => {
    assert.ok(t.beats.length > 0, `${story} has beats`);
    assert.ok(t.stings.length > 0, `${story} has stings`);
    for (let i = 1; i < t.beats.length; i++) assert.ok(t.beats[i]!.at >= t.beats[i - 1]!.at, `${story} beat ${i}`);
    for (let i = 1; i < t.stings.length; i++) assert.ok(t.stings[i]!.at >= t.stings[i - 1]!.at, `${story} sting ${i}`);
  });
});

test('every beat and sting is on whole milliseconds, an at of 0 or more and an ms above 0', () => {
  each(STORIES, (t, story) => {
    assert.ok(t.beats.length > 0);
    for (const b of t.beats) {
      assert.ok(Number.isInteger(b.at) && b.at >= 0, `${story} ${b.part} at ${b.at}`);
      assert.ok(Number.isInteger(b.ms) && b.ms > 0, `${story} ${b.part} ms ${b.ms}`);
    }
    for (const s of t.stings) assert.ok(Number.isInteger(s.at) && s.at >= 0, `${story} ${s.cue} at ${s.at}`);
  });
});

test('the first beat opens the window at 0', () => {
  each(STORIES, (t) => {
    const first = t.beats[0]!;
    assert.equal(first.at, 0);
    assert.equal(first.part, 'window');
    assert.equal(first.move, 'open');
  });
});

test('the first sting is open at 0 and no other sting is open', () => {
  each(STORIES, (t) => {
    assert.deepEqual({ ...t.stings[0]! }, { at: 0, cue: 'open' });
    assert.equal(stingsOf(t, 'open').length, 1);
  });
});

test('the seams run in one beat that starts at 100ms or sooner', () => {
  each(STORIES, (t) => {
    const seams = one(t, 'seams');
    assert.equal(seams.move, 'run');
    assert.ok(seams.at <= 100);
  });
});

test('the star wipes, the eyebrow fades and the name rises, one beat each', () => {
  each(STORIES, (t) => {
    assert.equal(one(t, 'star').move, 'wipe');
    assert.equal(one(t, 'eyebrow').move, 'fade');
    assert.equal(one(t, 'name').move, 'rise');
  });
});

test('the star starts before the eyebrow, the eyebrow at or before the name, and all three before 1200ms', () => {
  each(STORIES, (t) => {
    const star = one(t, 'star');
    const eyebrow = one(t, 'eyebrow');
    const name = one(t, 'name');
    assert.ok(star.at < eyebrow.at);
    assert.ok(eyebrow.at <= name.at);
    for (const b of [star, eyebrow, name]) assert.ok(b.at < 1200);
  });
});

const LATE: readonly EventPart[] = ['from', 'blade', 'chevron', 'plate', 'shutters', 'mount', 'scan', 'bloom', 'glint', 'pane'];

test('no beat of the cut, plate, mount, scan, bloom, glint or pane starts before 1200ms', () => {
  each(STORIES, (t, story) => {
    for (const b of t.beats) {
      if (LATE.includes(b.part)) assert.ok(b.at >= 1200, `${story} ${b.part} starts at ${b.at}`);
    }
  });
});

test('the line and the foot fade, one beat each', () => {
  each(STORIES, (t) => {
    assert.equal(one(t, 'line').move, 'fade');
    assert.equal(one(t, 'foot').move, 'fade');
  });
});

test('the line starts at or after every beat of the cut, plate, mount, scan, bloom, glint and pane', () => {
  each(STORIES, (t, story) => {
    const line = one(t, 'line');
    const earlier = t.beats.filter((b) => LATE.includes(b.part));
    assert.ok(earlier.length > 0);
    for (const b of earlier) assert.ok(line.at >= b.at, `${story} line ${line.at} before ${b.part} ${b.at}`);
  });
});

test('the foot starts at or after the line', () => {
  each(STORIES, (t) => assert.ok(one(t, 'foot').at >= one(t, 'line').at));
});

test('the entrance ends when its last beat ends, and within 5000ms', () => {
  each(STORIES, (t, story) => {
    assert.ok(t.beats.length > 0);
    assert.equal(t.endsAt, Math.max(...t.beats.map(end)), story);
    assert.ok(t.endsAt <= 5000, `${story} ends at ${t.endsAt}`);
  });
});

test('a beat\'s move is run on the seams, turn or thicken on the air, and a named move on every other part', () => {
  each(STORIES, (t, story) => {
    for (const b of t.beats) {
      assert.ok(PARTS.includes(b.part), `${story}: ${b.part} is a part`);
      if (b.part === 'seams') assert.equal(b.move, 'run');
      else if (b.part === 'air') assert.ok(b.move === 'turn' || b.move === 'thicken', `${story} air ${b.move}`);
      else assert.ok(MOVES.includes(b.move) && (MOVE_NAMES as readonly string[]).includes(b.move), `${story} ${b.part} ${b.move}`);
    }
  });
});

// ---- the stories that land a plate: unseal, cut-slam, slam

test('a story that lands a plate has a hitAt, no thickensAt, and one hit sting at hitAt', () => {
  each(HIT_STORIES, (t, story) => {
    assert.equal(typeof t.hitAt, 'number', story);
    assert.equal(t.thickensAt, null);
    const hits = stingsOf(t, 'hit');
    assert.equal(hits.length, 1);
    assert.equal(hits[0]!.at, t.hitAt);
  });
});

test('the pane punches, the bloom flares and the air turns, each starting at hitAt', () => {
  each(HIT_STORIES, (t, story) => {
    const at = num(t.hitAt);
    assert.ok(t.beats.some((b) => b.part === 'pane' && b.move === 'punch' && b.at === at), `${story} pane punch`);
    assert.ok(t.beats.some((b) => b.part === 'bloom' && b.move === 'flare' && b.at === at), `${story} bloom flare`);
    assert.ok(t.beats.some((b) => b.part === 'air' && b.move === 'turn' && b.at === at), `${story} air turn`);
  });
});

test('one glint crosses at or after hitAt and one ghost word drifts', () => {
  each(HIT_STORIES, (t) => {
    const glint = one(t, 'glint');
    assert.equal(glint.move, 'glint');
    assert.ok(glint.at >= num(t.hitAt));
    assert.equal(one(t, 'ghost').move, 'drift');
  });
});

test('a story that lands a plate has no mount, no scan and no empty sting', () => {
  each(HIT_STORIES, (t) => {
    assert.ok(t.beats.length > 0);
    assert.equal(beatsOf(t, 'mount').length, 0);
    assert.equal(beatsOf(t, 'scan').length, 0);
    assert.equal(stingsOf(t, 'empty').length, 0);
  });
});

// ---- the stories that name no class to land on: cut-mount, scan

test('a story that names no class has no hitAt, no hit sting, and none of the plate\'s effects', () => {
  each(MISS_STORIES, (t, story) => {
    assert.equal(t.hitAt, null, story);
    assert.ok(t.beats.length > 0);
    assert.equal(stingsOf(t, 'hit').length, 0);
    for (const part of ['bloom', 'glint', 'ghost', 'plate', 'shutters'] as const) assert.equal(beatsOf(t, part).length, 0, `${story} ${part}`);
    assert.equal(t.beats.some((b) => b.part === 'pane' && b.move === 'punch'), false);
    assert.equal(t.beats.some((b) => b.part === 'air' && b.move === 'turn'), false);
  });
});

// ---- unseal

test('unseal: the plate wipes, then the shutters part, and the plate lands within the shutters\' beat', () => {
  const t = eventTimeline('unseal');
  const plate = one(t, 'plate');
  const shutters = one(t, 'shutters');
  assert.equal(plate.move, 'wipe');
  assert.equal(shutters.move, 'part');
  assert.ok(shutters.at > plate.at);
  const hit = num(t.hitAt);
  assert.ok(hit >= shutters.at && hit <= end(shutters));
});

test('unseal: a latch sting, then a blade sting, both before hitAt', () => {
  const t = eventTimeline('unseal');
  const hit = num(t.hitAt);
  const blades = stingsOf(t, 'blade');
  assert.ok(blades.length > 0);
  assert.ok(blades.some((b) => b.at < hit), 'a blade sting before hitAt');
  assert.ok(
    blades.some((b) => b.at < hit && stingsOf(t, 'latch').some((l) => l.at < b.at)),
    'a latch sting before that blade sting',
  );
});

test('unseal: no from, blade or chevron beat', () => {
  const t = eventTimeline('unseal');
  assert.ok(t.beats.length > 0);
  for (const part of ['from', 'blade', 'chevron'] as const) assert.equal(beatsOf(t, part).length, 0, part);
});

// ---- the cut: cut-slam, cut-mount

test('a cut: the left class wipes in, then drains', () => {
  each(['cut-slam', 'cut-mount'], (t, story) => {
    const from = beatsOf(t, 'from');
    assert.equal(from.length, 2, story);
    assert.equal(from[0]!.move, 'wipe');
    assert.equal(from[1]!.move, 'drain');
  });
});

test('a cut: the blade crosses once, after the wipe ends and at or before the drain starts', () => {
  each(['cut-slam', 'cut-mount'], (t, story) => {
    const [wipe, drain] = beatsOf(t, 'from') as [Beat, Beat];
    assert.ok(wipe && drain);
    const cross = one(t, 'blade');
    assert.equal(cross.move, 'cross');
    assert.ok(cross.at > end(wipe), `${story} cross ${cross.at} after wipe ends ${end(wipe)}`);
    assert.ok(cross.at <= drain.at, `${story} cross ${cross.at} by drain ${drain.at}`);
  });
});

test('a cut: a blade sting lands within 100ms before the cross starts, or at its start', () => {
  each(['cut-slam', 'cut-mount'], (t, story) => {
    const cross = one(t, 'blade');
    assert.ok(stingsOf(t, 'blade').some((s) => s.at >= cross.at - 100 && s.at <= cross.at), story);
  });
});

test('a cut: the chevron fades in at or after the drain starts', () => {
  each(['cut-slam', 'cut-mount'], (t, story) => {
    const drain = beatsOf(t, 'from')[1]!;
    assert.ok(drain, story);
    const chevron = one(t, 'chevron');
    assert.equal(chevron.move, 'fade');
    assert.ok(chevron.at >= drain.at);
  });
});

// ---- cut-slam

test('cut-slam: the plate slams in at or after the drain starts, with an arrive sting at the slam\'s start', () => {
  const t = eventTimeline('cut-slam');
  const drain = beatsOf(t, 'from')[1]!;
  assert.ok(drain);
  const plate = one(t, 'plate');
  assert.equal(plate.move, 'slam');
  assert.ok(plate.at >= drain.at);
  assert.ok(stingsOf(t, 'arrive').some((s) => s.at === plate.at));
});

test('cut-slam: the plate lands after the slam starts and at or before it ends', () => {
  const t = eventTimeline('cut-slam');
  const plate = one(t, 'plate');
  const hit = num(t.hitAt);
  assert.ok(hit > plate.at && hit <= end(plate));
});

// ---- cut-mount

test('cut-mount: the mount wipes in at or after the drain starts, and a latch sting comes at or after its start', () => {
  const t = eventTimeline('cut-mount');
  const drain = beatsOf(t, 'from')[1]!;
  assert.ok(drain);
  const mount = one(t, 'mount');
  assert.equal(mount.move, 'wipe');
  assert.ok(mount.at >= drain.at);
  assert.ok(stingsOf(t, 'latch').some((s) => s.at >= mount.at));
});

test('cut-mount: the air does not thicken and no sting is empty', () => {
  const t = eventTimeline('cut-mount');
  assert.equal(t.thickensAt, null);
  assert.ok(t.stings.length > 0);
  assert.equal(stingsOf(t, 'empty').length, 0);
});

// ---- slam

test('slam: the plate slams in, with an arrive sting at its start, and lands after the slam starts and by its end', () => {
  const t = eventTimeline('slam');
  const plate = one(t, 'plate');
  assert.equal(plate.move, 'slam');
  assert.ok(stingsOf(t, 'arrive').some((s) => s.at === plate.at));
  const hit = num(t.hitAt);
  assert.ok(hit > plate.at && hit <= end(plate));
});

test('slam: no from, blade, chevron or shutters beat', () => {
  const t = eventTimeline('slam');
  assert.ok(t.beats.length > 0);
  for (const part of ['from', 'blade', 'chevron', 'shutters'] as const) assert.equal(beatsOf(t, part).length, 0, part);
});

// ---- scan

test('scan: the mount wipes in, then the scan sweeps, starting after the mount starts', () => {
  const t = eventTimeline('scan');
  const mount = one(t, 'mount');
  const scan = one(t, 'scan');
  assert.equal(mount.move, 'wipe');
  assert.equal(scan.move, 'sweep');
  assert.ok(scan.at > mount.at);
});

test('scan: the air thickens at thickensAt, which is at or after the sweep starts, with one empty sting there', () => {
  const t = eventTimeline('scan');
  const at = num(t.thickensAt);
  assert.ok(at >= one(t, 'scan').at);
  assert.ok(t.beats.some((b) => b.part === 'air' && b.move === 'thicken' && b.at === at));
  const empties = stingsOf(t, 'empty');
  assert.equal(empties.length, 1);
  assert.equal(empties[0]!.at, at);
});

test('scan: no from, blade or chevron beat', () => {
  const t = eventTimeline('scan');
  assert.ok(t.beats.length > 0);
  for (const part of ['from', 'blade', 'chevron'] as const) assert.equal(beatsOf(t, part).length, 0, part);
});

test('only the scan thickens the air', () => {
  for (const story of STORIES.filter((s) => s !== 'scan')) {
    const t = eventTimeline(story);
    assert.ok(t.beats.length > 0);
    assert.equal(t.thickensAt, null, story);
    assert.equal(t.beats.some((b) => b.move === 'thicken'), false, story);
  }
});

// ---- pace

test('no pace is pace 1', () => {
  for (const story of STORIES) {
    assert.ok(eventTimeline(story).beats.length > 0);
    assert.deepEqual(eventTimeline(story), eventTimeline(story, 1));
  }
});

const PACES = [0.1, 0.5, 0.75, 1.5, 2, 3.7];

test('a pace keeps the same beats and stings in order with the same parts, moves and cues', () => {
  for (const story of STORIES) {
    const base = eventTimeline(story);
    assert.ok(base.beats.length > 0);
    for (const pace of PACES) {
      const t = eventTimeline(story, pace);
      assert.deepEqual(t.beats.map((b) => [b.part, b.move]), base.beats.map((b) => [b.part, b.move]), `${story} x${pace}`);
      assert.deepEqual(t.stings.map((s) => s.cue), base.stings.map((s) => s.cue), `${story} x${pace}`);
    }
  }
});

test('a pace scales every at, ms, hitAt, thickensAt and endsAt, rounded, with an ms never below 1', () => {
  for (const story of STORIES) {
    const base = eventTimeline(story);
    assert.ok(base.beats.length > 0);
    for (const pace of PACES) {
      const t = eventTimeline(story, pace);
      base.beats.forEach((b, i) => {
        assert.equal(t.beats[i]!.at, Math.round(b.at * pace), `${story} x${pace} ${b.part} at`);
        assert.equal(t.beats[i]!.ms, Math.max(1, Math.round(b.ms * pace)), `${story} x${pace} ${b.part} ms`);
      });
      base.stings.forEach((s, i) => assert.equal(t.stings[i]!.at, Math.round(s.at * pace), `${story} x${pace} ${s.cue}`));
      assert.equal(t.hitAt, base.hitAt === null ? null : Math.round(base.hitAt * pace));
      assert.equal(t.thickensAt, base.thickensAt === null ? null : Math.round(base.thickensAt * pace));
      assert.equal(t.endsAt, Math.round(base.endsAt * pace));
    }
  }
});

test('a very small pace never gives a beat an ms below 1', () => {
  for (const story of STORIES) {
    const t = eventTimeline(story, 0.0001);
    assert.ok(t.beats.length > 0);
    for (const b of t.beats) assert.ok(b.ms >= 1 && Number.isInteger(b.ms));
  }
});

test('a pace of 0, below 0, NaN or infinite throws a RangeError', () => {
  for (const story of STORIES) {
    assert.ok(eventTimeline(story).beats.length > 0);
    for (const pace of [0, -1, -0.5, NaN, Infinity, -Infinity]) {
      assert.throws(() => eventTimeline(story, pace), RangeError, `${story} pace ${pace}`);
    }
  }
});

// ---- the rest cue

test('a band at rest sounds hit for unseal, cut-slam and slam', () => {
  for (const story of HIT_STORIES) assert.equal(restCue(story), 'hit', story);
});

test('a band at rest sounds empty for scan and latch for cut-mount', () => {
  assert.equal(restCue('scan'), 'empty');
  assert.equal(restCue('cut-mount'), 'latch');
});
