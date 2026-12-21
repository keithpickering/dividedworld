/**
 * Acceptance, Task 2: the score, the page's sound written down (docs/plans/2026-12-21-effects-deck-plan.md).
 * planScore(score, { length }) turns events in the page's seconds into steps in seconds from `zero`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planScore } from './score-plan.mjs';

type Ev = { t: number; op: string; node?: number; args: unknown[] };
type Step = { at: number; op: string; node?: number; args: unknown[] };
const plan = (zero: number, events: Ev[], length = 100): Step[] => planScore({ zero, events }, { length });
const near = (a: unknown, b: number, msg: string) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 1e-6, `${msg}: ${String(a)} is not ${b}`);
const steps = (all: Step[], op: string, node?: number) => all.filter((s) => s.op === op && (node === undefined || s.node === node));

test('an event after zero is a step at t - zero, and steps are ordered by at, then by the events\' order', () => {
  const out = plan(2, [
    { t: 1, op: 'create', node: 1, args: ['gain'] },
    { t: 5, op: 'connect', node: 1, args: ['destination'] },
    { t: 3.5, op: 'param', node: 1, args: ['gain', 'value', 0.4] },
    { t: 3.5, op: 'param', node: 1, args: ['gain', 'value', 0.9] },
    { t: 2.5, op: 'create', node: 2, args: ['gain'] },
  ]);
  const after = out.filter((s) => s.at > 0);
  const ats = after.map((s) => s.at);
  near(ats[0], 0.5, 'first step');
  assert.deepEqual(ats.map((a) => Math.round(a * 1000)), [500, 1500, 1500, 3000]);
  const same = after.filter((s) => Math.abs(s.at - 1.5) < 1e-9);
  assert.deepEqual(same.map((s) => s.args[2]), [0.4, 0.9], 'at one time, the events\' order');
  for (let i = 1; i < out.length; i++) assert.ok(out[i]!.at >= out[i - 1]!.at, 'ordered by at');
  assert.equal(out.length, out.filter((s) => s.at >= 0).length);
});

test('times inside args in the page\'s seconds (start, stop, an automation\'s time) are moved to seconds from zero', () => {
  const out = plan(2, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 2 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'create', node: 3, args: ['gain'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 2.5, op: 'start', node: 2, args: [5, 0.25] },
    { t: 2.5, op: 'stop', node: 2, args: [6] },
    { t: 2.5, op: 'param', node: 3, args: ['gain', 'setValueAtTime', 0.4, 4] },
    { t: 2.5, op: 'param', node: 3, args: ['gain', 'linearRampToValueAtTime', 1, 4.5] },
  ]);
  const start = steps(out, 'start', 2).find((s) => s.at > 0)!;
  assert.ok(start, 'a start step after zero');
  near(start.at, 0.5, 'start step time');
  near(start.args[0], 3, 'start when');
  near(start.args[1], 0.25, 'start offset is not a time of the page and stays');
  near(steps(out, 'stop', 2)[0]!.args[0], 4, 'stop when');
  const set = steps(out, 'param', 3).find((s) => s.args[1] === 'setValueAtTime' && s.at > 0)!;
  near(set.args[2], 0.4, 'the value stays');
  near(set.args[3], 2, 'setValueAtTime time');
  near(steps(out, 'param', 3).find((s) => s.args[1] === 'linearRampToValueAtTime' && s.at > 0)!.args[3], 2.5, 'ramp end time');
});

test('a media event\'s media time is not a time of the page and is left as it is', () => {
  const out = plan(2, [
    { t: 0, op: 'create', node: 1, args: ['mediaElementSource'] },
    { t: 3, op: 'media', node: 1, args: ['seeked', 7.25] },
  ]);
  const m = steps(out, 'media')[0]!;
  near(m.at, 1, 'media step time');
  assert.deepEqual(m.args, ['seeked', 7.25]);
});

test('an event before zero is not a step at its own time: nodes made and connections still made are carried in at 0', () => {
  const out = plan(2, [
    { t: 0.5, op: 'create', node: 1, args: ['gain'] },
    { t: 0.6, op: 'create', node: 2, args: ['biquad'] },
    { t: 0.7, op: 'connect', node: 1, args: [2] },
    { t: 0.8, op: 'connect', node: 2, args: ['destination'] },
    { t: 0.9, op: 'connect', node: 1, args: ['destination'] },
    { t: 1.0, op: 'disconnect', node: 1, args: ['destination'] },
  ]);
  assert.ok(out.length > 0, 'something is carried in');
  for (const s of out) assert.equal(s.at, 0, `a step at ${s.at}: nothing before zero is at its own time`);
  assert.deepEqual(steps(out, 'create').map((s) => [s.node, s.args[0]]).sort(), [[1, 'gain'], [2, 'biquad']]);
  const conns = steps(out, 'connect').map((s) => `${s.node}>${s.args[0]}`).sort();
  assert.deepEqual(conns, ['1>2', '2>destination']);
});

test('a connection disconnected (all of it) before zero is not carried', () => {
  const out = plan(5, [
    { t: 0, op: 'create', node: 1, args: ['gain'] },
    { t: 0, op: 'connect', node: 1, args: ['destination'] },
    { t: 1, op: 'disconnect', node: 1, args: [] },
  ]);
  assert.equal(steps(out, 'connect').length, 0);
  assert.equal(steps(out, 'create').length, 1, 'the node itself still stands');
});

test('every set before zero is carried in at 0', () => {
  const out = plan(5, [
    { t: 0, op: 'create', node: 1, args: ['bufferSource'] },
    { t: 0, op: 'create', node: 2, args: ['biquad'] },
    { t: 1, op: 'set', node: 1, args: ['loop', true] },
    { t: 1, op: 'set', node: 1, args: ['loopStart', 0.5] },
    { t: 1, op: 'set', node: 2, args: ['type', 'lowpass'] },
  ]);
  const sets = steps(out, 'set').map((s) => `${s.node}:${s.args[0]}=${String(s.args[1])}`).sort();
  assert.deepEqual(sets, ['1:loop=true', '1:loopStart=0.5', '2:type=lowpass']);
  for (const s of steps(out, 'set')) assert.equal(s.at, 0);
});

test('a param\'s value as it stands at zero is carried in at 0', () => {
  const out = plan(5, [
    { t: 0, op: 'create', node: 1, args: ['gain'] },
    { t: 1, op: 'param', node: 1, args: ['gain', 'value', 0.3] },
    { t: 2, op: 'param', node: 1, args: ['gain', 'value', 0.7] },
  ]);
  const p = steps(out, 'param', 1).filter((s) => s.args[0] === 'gain');
  assert.ok(p.length >= 1, 'a param step is carried');
  const last = p[p.length - 1]!;
  assert.equal(last.at, 0);
  assert.deepEqual(last.args, ['gain', 'setValueAtTime', 0.7, 0], 'the value that stands, carried as a set at 0');
});

test('a ramp under way at zero is carried as its value at zero and a ramp from there to its end', () => {
  const out = plan(2, [
    { t: 0, op: 'create', node: 1, args: ['gain'] },
    { t: 1, op: 'param', node: 1, args: ['gain', 'setValueAtTime', 0, 1] },
    { t: 1, op: 'param', node: 1, args: ['gain', 'linearRampToValueAtTime', 1, 3] },
  ]);
  const p = steps(out, 'param', 1).filter((s) => s.at === 0);
  const ramp = p.find((s) => s.args[1] === 'linearRampToValueAtTime');
  assert.ok(ramp, 'a ramp is carried in');
  assert.equal(ramp.args[0], 'gain');
  near(ramp.args[2], 1, 'ramp end value');
  near(ramp.args[3], 1, 'ramp end time, from zero');
  const before = p.slice(0, p.indexOf(ramp)).filter((s) => s.args[1] === 'setValueAtTime');
  assert.ok(before.length >= 1, 'the value at zero is set before the ramp');
  const v = before[before.length - 1]!;
  assert.equal(v.args[0], 'gain');
  near(v.args[2], 0.5, 'the ramp\'s value at zero (halfway)');
  near(v.args[3], 0, 'the set is at 0');
});

test('a source started and not stopped by zero is carried as a start at 0 whose offset is how far it had played', () => {
  const out = plan(2.5, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 2 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 0, op: 'start', node: 2, args: [1, 0.5] },
  ]);
  const s = steps(out, 'start', 2);
  assert.equal(s.length, 1);
  assert.equal(s[0]!.at, 0);
  near(s[0]!.args[0], 0, 'start when');
  near(s[0]!.args[1], 2.0, 'offset: 0.5 plus 1.5 s played');
});

test('a looped source\'s offset at zero is wrapped between its loopStart and loopEnd', () => {
  const out = plan(4.5, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 2 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 0, op: 'set', node: 2, args: ['loop', true] },
    { t: 0, op: 'set', node: 2, args: ['loopStart', 1] },
    { t: 0, op: 'set', node: 2, args: ['loopEnd', 3] },
    { t: 0, op: 'start', node: 2, args: [0.5] },
  ]);
  // played 4 s from 0: to loopEnd at 3 s, then 1 s into the loop's 1..3 → 2.
  const s = steps(out, 'start', 2);
  assert.equal(s.length, 1);
  near(s[0]!.args[1], 2, 'offset wrapped into the loop');
});

test('a looped source with no loopStart or loopEnd wraps by its buffer\'s duration', () => {
  const out = plan(5, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 2 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 0, op: 'set', node: 2, args: ['loop', true] },
    { t: 0, op: 'start', node: 2, args: [0.5] },
  ]);
  // played 4.5 s of a 2 s buffer: 0.5.
  near(steps(out, 'start', 2)[0]!.args[1], 0.5, 'offset wrapped by the duration');
});

test('a start made before zero whose when is at or after zero is carried as a start at 0, its when moved and its offset unchanged', () => {
  const out = plan(4, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 2 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 1, op: 'start', node: 2, args: [6, 0.25] },
  ]);
  const s = steps(out, 'start', 2);
  assert.equal(s.length, 1);
  assert.equal(s[0]!.at, 0);
  near(s[0]!.args[0], 2, 'when, from zero');
  near(s[0]!.args[1], 0.25, 'offset');
});

test('a media element playing at zero is carried as play with its mediaTime advanced by how long it had played', () => {
  const out = plan(3, [
    { t: 0, op: 'create', node: 1, args: ['mediaElementSource'] },
    { t: 1, op: 'media', node: 1, args: ['play', 0.5] },
  ]);
  const m = steps(out, 'media', 1);
  assert.equal(m.length, 1);
  assert.equal(m[0]!.at, 0);
  assert.equal(m[0]!.args[0], 'play');
  near(m[0]!.args[1], 2.5, 'mediaTime: 0.5 plus 2 s played');
});

test('a media element paused at zero is carried as pause with its mediaTime', () => {
  const out = plan(5, [
    { t: 0, op: 'create', node: 1, args: ['mediaElementSource'] },
    { t: 1, op: 'media', node: 1, args: ['play', 0] },
    { t: 2, op: 'media', node: 1, args: ['pause', 1] },
  ]);
  const m = steps(out, 'media', 1);
  assert.equal(m.length, 1);
  assert.equal(m[0]!.at, 0);
  assert.equal(m[0]!.args[0], 'pause');
  near(m[0]!.args[1], 1, 'mediaTime');
});

test('a media element\'s last volume is carried as volume', () => {
  const out = plan(5, [
    { t: 0, op: 'create', node: 1, args: ['mediaElementSource'] },
    { t: 1, op: 'media', node: 1, args: ['volume', 0.8] },
    { t: 1.5, op: 'media', node: 1, args: ['play', 0] },
    { t: 2, op: 'media', node: 1, args: ['volume', 0.4] },
  ]);
  const vol = steps(out, 'media', 1).filter((s) => s.args[0] === 'volume');
  assert.equal(vol.length, 1);
  assert.equal(vol[0]!.at, 0);
  near(vol[0]!.args[1], 0.4, 'volume');
  assert.ok(steps(out, 'media', 1).some((s) => s.args[0] === 'play'), 'and it is carried playing');
});

test('a source that had stopped by zero is not carried', () => {
  const out = plan(5, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 2 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 1, op: 'start', node: 2, args: [1] },
    { t: 2, op: 'stop', node: 2, args: [3] },
  ]);
  assert.equal(steps(out, 'start').length, 0);
  assert.equal(steps(out, 'create').length, 2, 'the nodes it made still stand');
});

test('it throws an Error naming the event\'s index and op for a node used before its create', () => {
  const events: Ev[] = [
    { t: 0, op: 'create', node: 1, args: ['gain'] },
    { t: 1, op: 'connect', node: 1, args: ['destination'] },
    { t: 2, op: 'create', node: 2, args: ['gain'] },
    { t: 3, op: 'param', node: 9, args: ['gain', 'value', 1] },
  ];
  assert.throws(() => plan(0, events), (e: unknown) => e instanceof Error && e.message.includes('3') && e.message.includes('param'));
});

test('it throws naming the event for a connect to an id never created', () => {
  const events: Ev[] = [
    { t: 0, op: 'create', node: 1, args: ['gain'] },
    { t: 0, op: 'connect', node: 1, args: [7] },
  ];
  assert.throws(() => plan(0, events), (e: unknown) => e instanceof Error && e.message.includes('1') && e.message.includes('connect'));
});

test('it throws naming the event for a start on a source with no buffer set', () => {
  const events: Ev[] = [
    { t: 0, op: 'create', node: 1, args: ['gain'] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 1, op: 'start', node: 2, args: [1] },
  ];
  assert.throws(() => plan(0, events), (e: unknown) => e instanceof Error && e.message.includes('2') && e.message.includes('start'));
});

test('it throws naming the event for an event with t - zero > length, and takes one exactly at length', () => {
  const ok: Ev[] = [{ t: 12, op: 'create', node: 1, args: ['gain'] }];
  assert.doesNotThrow(() => plan(2, ok, 10));
  const events: Ev[] = [
    { t: 0, op: 'create', node: 1, args: ['gain'] },
    { t: 1, op: 'create', node: 2, args: ['gain'] },
    { t: 2, op: 'create', node: 3, args: ['gain'] },
    { t: 3, op: 'create', node: 4, args: ['gain'] },
    { t: 12.5, op: 'create', node: 5, args: ['gain'] },
  ];
  assert.throws(() => plan(2, events, 10), (e: unknown) => e instanceof Error && e.message.includes('4') && e.message.includes('create'));
});
