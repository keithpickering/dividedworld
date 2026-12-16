import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventTimeline, restCue } from './event-timeline.ts';
import type { EventStory } from './event.ts';

const STORIES: readonly EventStory[] = ['unseal', 'cut-slam', 'cut-mount', 'slam', 'scan'];

test('a story ends inside five seconds with its line and foot last', () => {
  for (const story of STORIES) {
    const t = eventTimeline(story);
    assert.ok(t.endsAt <= 5000, story);
    const line = t.beats.find((b) => b.part === 'line')!;
    const foot = t.beats.find((b) => b.part === 'foot')!;
    assert.ok(foot.at > line.at, story);
  }
});

test('the hit stories land a plate and the others thicken or stay empty', () => {
  assert.equal(eventTimeline('slam').hitAt, 1615);
  assert.equal(eventTimeline('cut-mount').hitAt, null);
  assert.equal(eventTimeline('scan').thickensAt, 2700);
  assert.equal(eventTimeline('unseal').thickensAt, null);
});

test('pace scales whole milliseconds and a bad pace throws', () => {
  const a = eventTimeline('cut-slam');
  const b = eventTimeline('cut-slam', 0.5);
  assert.equal(b.endsAt, Math.round(a.endsAt / 2));
  assert.ok(b.beats.every((x) => Number.isInteger(x.at) && x.ms >= 1));
  for (const bad of [0, -1, NaN, Infinity]) assert.throws(() => eventTimeline('slam', bad), RangeError);
});

test('the rest cue is the one the band would sound', () => {
  assert.deepEqual(STORIES.map(restCue), ['hit', 'hit', 'latch', 'hit', 'empty']);
});

test('the mount of a cut waits as the bench does, and the plain slam ends 800 after it starts', () => {
  const cut = eventTimeline('cut-mount');
  const drain = cut.beats.find((x) => x.part === 'from' && x.move === 'drain')!;
  const mount = cut.beats.find((x) => x.part === 'mount')!;
  assert.equal(mount.at, drain.at + 680 + 260);
  assert.equal(cut.stings.filter((x) => x.cue === 'latch').at(-1)!.at, mount.at + 300);
  const slam = eventTimeline('slam');
  const plate = slam.beats.find((x) => x.part === 'plate')!;
  const line = slam.beats.find((x) => x.part === 'line')!;
  assert.equal(line.at, plate.at + 800);
});

test('the debut slams its name at 1400, hits 215 after, and keeps the air out of it', () => {
  const t = eventTimeline('debut');
  const name = t.beats.filter((x) => x.part === 'name');
  assert.deepEqual(name.map((x) => [x.at, x.move]), [[1400, 'slam']]);
  assert.equal(t.hitAt, 1615);
  assert.ok(t.beats.some((x) => x.part === 'pane' && x.at === 1615));
  assert.ok(t.beats.some((x) => x.part === 'bloom' && x.at === 1615));
  assert.ok(!t.beats.some((x) => x.part === 'air' || x.part === 'plate'));
  assert.ok(t.beats.some((x) => x.part === 'ghost' && x.move === 'drift'));
  assert.equal(t.thickensAt, null);
  assert.equal(restCue('debut'), 'hit');
});

test('every story but the debut raises its name at 520 over 560, and the debut and the others use their own branch', () => {
  for (const story of STORIES) {
    const name = eventTimeline(story).beats.filter((x) => x.part === 'name');
    assert.deepEqual(name.map((x) => [x.at, x.ms, x.move]), [[520, 560, 'rise']], story);
  }
  assert.ok(!eventTimeline('debut').beats.some((x) => x.move === 'rise'));
  // the debut's branch is the debut's alone: the bench's mount and scan stories keep their own parts and no slam of a name
  for (const story of ['cut-mount', 'scan'] as const) assert.ok(!eventTimeline(story).beats.some((x) => x.part === 'name' && x.move === 'slam'), story);
  assert.ok(eventTimeline('scan').beats.some((x) => x.part === 'scan'));
  assert.ok(eventTimeline('cut-mount').beats.some((x) => x.part === 'mount'));
  assert.ok(!eventTimeline('debut').beats.some((x) => x.part === 'mount' || x.part === 'scan'));
});
