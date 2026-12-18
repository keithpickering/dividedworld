/**
 * The builder's tests for the move band's beats (the move band plan, Task 4), beside the laid acceptance test: what it leaves out. A turnover with a
 * pace, a tiny pace's ms never below 1, a bad pace's RangeError for every story, only known moves and parts, and five seconds for every story at pace 1.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveRestCue, moveTimeline } from './move-timeline.ts';
import { MOVE_NAMES } from '../glass/moves.ts';
import type { MoveStory } from './move-card.ts';

const STORIES: readonly MoveStory[] = ['land', 'met', 'drain', 'struck', 'short', 'handover'];

test('a turnover at a pace is the pace-1 turnover scaled: at, ms, hitAt and endsAt rounded', () => {
  for (const story of STORIES) for (const pace of [0.5, 1.5, 2.25]) {
    const one = moveTimeline(story, 1, true);
    const t = moveTimeline(story, pace, true);
    assert.deepEqual(t.beats.map((x) => [x.at, x.ms, x.part, x.move]), one.beats.map((x) => [Math.round(x.at * pace), Math.max(1, Math.round(x.ms * pace)), x.part, x.move]), `${story} ${pace}`);
    assert.equal(t.hitAt, Math.round(one.hitAt * pace), `${story} ${pace}: hitAt`);
    assert.equal(t.endsAt, Math.round(one.endsAt * pace), `${story} ${pace}: endsAt`);
  }
});

test('an ms is never below 1 at a tiny pace, and every at stays a non-negative integer', () => {
  for (const story of STORIES) for (const turnover of [false, true]) {
    const t = moveTimeline(story, 1e-9, turnover);
    for (const x of t.beats) assert.ok(x.ms >= 1 && Number.isInteger(x.ms) && Number.isInteger(x.at) && x.at >= 0, `${story}: ${JSON.stringify(x)}`);
    assert.ok(t.beats.some((x) => x.ms === 1), story);
  }
});

test('a pace that is zero, negative, NaN or infinite throws a RangeError in every story, with and without a turnover', () => {
  for (const story of STORIES) for (const pace of [0, -0, -2, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => moveTimeline(story, pace), RangeError, `${story} ${pace}`);
    assert.throws(() => moveTimeline(story, pace, true), RangeError, `${story} ${pace} turnover`);
  }
});

test('every beat\'s move is one of the game\'s moves or run', () => {
  const known = new Set<string>([...MOVE_NAMES, 'run']);
  for (const story of STORIES) for (const turnover of [false, true]) for (const x of moveTimeline(story, 1, turnover).beats) {
    assert.ok(known.has(x.move), `${story}: ${x.part} ${x.move}`);
  }
});

test('every story ends within 5000 ms, with and without a turnover, and a turnover never ends later', () => {
  for (const story of STORIES) {
    const d = moveTimeline(story);
    const t = moveTimeline(story, 1, true);
    assert.ok(d.endsAt <= 5000, `${story}: ${d.endsAt}`);
    assert.ok(t.endsAt <= d.endsAt, story);
  }
});

test('the rest cue is a hit even where the story has no punch', () => {
  assert.equal(moveRestCue('drain'), 'hit');
  assert.equal(moveRestCue('handover'), 'hit');
});
