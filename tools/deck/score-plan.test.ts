/** Builder tests for planScore beyond the acceptance spec: the ramp kinds, setTarget, partial disconnects, ties, several carried sources, a late stop, and the page-side helpers. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addAutomation, planScore, stateAt } from './score-plan.mjs';

type Ev = { t: number; op: string; node?: number; args: unknown[] };
type Step = { at: number; op: string; node?: number; args: unknown[] };
const plan = (zero: number, events: Ev[], length = 100): Step[] => planScore({ zero, events }, { length });
const near = (a: unknown, b: number, msg: string) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 1e-6, `${msg}: ${String(a)} is not ${b}`);
const gain: Ev = { t: 0, op: 'create', node: 1, args: ['gain'] };

test('a carried exponential ramp keeps its method and is interpolated geometrically', () => {
  const out = plan(2, [gain,
    { t: 1, op: 'param', node: 1, args: ['gain', 'setValueAtTime', 1, 1] },
    { t: 1, op: 'param', node: 1, args: ['gain', 'exponentialRampToValueAtTime', 4, 3] },
  ]);
  const p = out.filter((s) => s.op === 'param');
  assert.deepEqual(p.map((s) => s.args[1]), ['setValueAtTime', 'exponentialRampToValueAtTime']);
  near(p[0]!.args[2], 2, 'halfway of 1..4 geometrically');
  near(p[1]!.args[2], 4, 'end value');
  near(p[1]!.args[3], 1, 'end time from zero');
});

test('a setTargetAtTime under way at zero is carried as the value at zero and the approach from there', () => {
  const out = plan(3, [gain,
    { t: 1, op: 'param', node: 1, args: ['gain', 'setValueAtTime', 0, 1] },
    { t: 1, op: 'param', node: 1, args: ['gain', 'setTargetAtTime', 1, 1, 2] },
  ]);
  const p = out.filter((s) => s.op === 'param');
  assert.deepEqual(p.map((s) => s.args[1]), ['setValueAtTime', 'setTargetAtTime']);
  near(p[0]!.args[2], 1 - Math.exp(-1), 'value after 2 s of a time constant of 2');
  assert.deepEqual(p[1]!.args.slice(0, 2), ['gain', 'setTargetAtTime']);
  near(p[1]!.args[2], 1, 'target');
  near(p[1]!.args[3], 0, 'from zero');
  near(p[1]!.args[4], 2, 'time constant');
});

test('events scheduled before zero for times after it are carried at their time from zero, and a cancel before zero clears them', () => {
  const out = plan(2, [gain,
    { t: 0, op: 'param', node: 1, args: ['gain', 'setValueAtTime', 0.5, 0] },
    { t: 0, op: 'param', node: 1, args: ['gain', 'setValueAtTime', 0.9, 5] },
    { t: 0, op: 'param', node: 1, args: ['gain', 'linearRampToValueAtTime', 0, 6] },
  ]);
  assert.deepEqual(out.filter((s) => s.op === 'param').map((s) => s.args.slice(1)),
    [['setValueAtTime', 0.5, 0], ['setValueAtTime', 0.9, 3], ['linearRampToValueAtTime', 0, 4]]);
  const cancelled = plan(2, [gain,
    { t: 0, op: 'param', node: 1, args: ['gain', 'setValueAtTime', 0.5, 0] },
    { t: 0, op: 'param', node: 1, args: ['gain', 'setValueAtTime', 0.9, 5] },
    { t: 1, op: 'param', node: 1, args: ['gain', 'cancelScheduledValues', 4] },
  ]);
  assert.deepEqual(cancelled.filter((s) => s.op === 'param').map((s) => s.args.slice(1)), [['setValueAtTime', 0.5, 0]]);
});

test('a disconnect of one connection before zero leaves the others carried', () => {
  const out = plan(5, [gain, { t: 0, op: 'create', node: 2, args: ['gain'] },
    { t: 1, op: 'connect', node: 1, args: ['destination'] },
    { t: 1, op: 'connect', node: 1, args: [2] },
    { t: 2, op: 'disconnect', node: 1, args: [2] },
  ]);
  assert.deepEqual(out.filter((s) => s.op === 'connect').map((s) => [s.node, s.args[0]]), [[1, 'destination']]);
});

test('ties at one time keep the events\' order, the carried steps come before steps at zero, and an event exactly at zero is a step at 0', () => {
  const out = plan(2, [gain,
    { t: 2, op: 'param', node: 1, args: ['gain', 'value', 0.1] },
    { t: 2, op: 'param', node: 1, args: ['gain', 'value', 0.2] },
    { t: 2, op: 'param', node: 1, args: ['gain', 'value', 0.3] },
  ]);
  assert.deepEqual(out.map((s) => [s.op, s.at]), [['create', 0], ['param', 0], ['param', 0], ['param', 0]]);
  assert.deepEqual(out.filter((s) => s.op === 'param').map((s) => s.args[2]), [0.1, 0.2, 0.3]);
});

test('several carried sources each get their own offset, a looped one wraps, and a one-shot long over is dropped', () => {
  const out = plan(10, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 4 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'create', node: 3, args: ['bufferSource'] },
    { t: 0, op: 'create', node: 4, args: ['bufferSource'] },
    ...[2, 3, 4].map((n): Ev => ({ t: 0, op: 'set', node: n, args: ['buffer', 1] })),
    { t: 0, op: 'set', node: 3, args: ['loop', true] },
    { t: 1, op: 'start', node: 2, args: [8] },
    { t: 1, op: 'start', node: 3, args: [1, 1] },
    { t: 1, op: 'start', node: 4, args: [8] },
    { t: 1, op: 'stop', node: 4, args: [20] },
  ]);
  const starts = out.filter((s) => s.op === 'start');
  assert.deepEqual(starts.map((s) => s.node), [2, 3, 4]);
  near(starts[0]!.args[1], 2, 'one-shot, 2 s in');
  near(starts[1]!.args[1], (1 + 9) % 4, 'looped: 1 + 9 s wrapped by 4');
  const dropped = plan(10, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 4 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 1, op: 'start', node: 2, args: [1] },
  ]);
  assert.equal(dropped.filter((s) => s.op === 'start').length, 0, 'ended on its own long before zero');
});

test('a stop made before zero whose when is after zero is carried after its start, its when from zero', () => {
  const out = plan(2, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 9 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 0, op: 'start', node: 2, args: [0] },
    { t: 1, op: 'stop', node: 2, args: [5] },
  ]);
  const tail = out.filter((s) => s.op === 'start' || s.op === 'stop');
  assert.deepEqual(tail.map((s) => s.op), ['start', 'stop']);
  near(tail[0]!.args[1], 2, 'offset');
  assert.deepEqual([tail[1]!.at, tail[1]!.args[0]], [0, 3]);
});

test('a source that plays at a changed rate has played that much further', () => {
  const out = plan(3, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 100 }] },
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 0, op: 'param', node: 2, args: ['playbackRate', 'setValueAtTime', 2, 0] },
    { t: 0, op: 'start', node: 2, args: [0] },
  ]);
  near(out.find((s) => s.op === 'start')!.args[1], 6, 'three seconds at twice the rate');
});

test('a media element seeked while playing counts from the seek; seeked while paused stays paused', () => {
  const out = plan(10, [{ t: 0, op: 'create', node: 1, args: ['mediaElementSource'] },
    { t: 1, op: 'media', node: 1, args: ['play', 0] },
    { t: 4, op: 'media', node: 1, args: ['seeked', 20] }]);
  assert.deepEqual(out.filter((s) => s.op === 'media').map((s) => s.args[0]), ['play']);
  near(out.find((s) => s.op === 'media')!.args[1], 26, '20 plus 6 s since the seek');
  const paused = plan(10, [{ t: 0, op: 'create', node: 1, args: ['mediaElementSource'] }, { t: 4, op: 'media', node: 1, args: ['seeked', 3] }]);
  assert.deepEqual(paused.filter((s) => s.op === 'media').map((s) => s.args), [['pause', 3]]);
});

test('a source made after zero is validated as before: a start with no buffer throws, and the error names the index in the original order', () => {
  assert.throws(() => plan(0, [{ t: 5, op: 'create', node: 2, args: ['bufferSource'] }, { t: 1, op: 'create', node: 1, args: ['gain'] }, { t: 6, op: 'start', node: 2, args: [6] }]), /event 2 \(start\)/);
});

test('the page-side helpers: stateAt reads a timeline at a time, addAutomation keeps it ordered and cancels', () => {
  const tl: unknown[] = [];
  addAutomation(tl as never, 'linearRampToValueAtTime', [1, 4], 0);
  addAutomation(tl as never, 'setValueAtTime', [0, 2], 0);
  near(stateAt(tl as never, 1, 7).value, 7, 'before any event it is the initial value');
  near(stateAt(tl as never, 3, 7).value, 0.5, 'halfway up the ramp that began at the set');
  near(stateAt(tl as never, 9, 7).value, 1, 'after the ramp');
  addAutomation(tl as never, 'cancelScheduledValues', [3], 0);
  near(stateAt(tl as never, 9, 7).value, 0, 'the ramp is cancelled');
  assert.throws(() => addAutomation(tl as never, 'bend', [1], 0), /bend/);
});

test('a later stop replaces an earlier one, as Web Audio\'s does, before zero and after it', () => {
  const src = (n: number): Ev[] => [
    { t: 0, op: 'create', node: n, args: ['bufferSource'] },
    { t: 0, op: 'set', node: n, args: ['buffer', 1] },
    { t: 0, op: 'start', node: n, args: [0] },
  ];
  const out = plan(2, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 9 }] },
    ...src(2), { t: 1, op: 'stop', node: 2, args: [1.5] }, { t: 1.2, op: 'stop', node: 2, args: [6] },
  ]);
  const stops = out.filter((s) => s.op === 'stop');
  assert.deepEqual(stops.map((s) => [s.at, s.args[0]]), [[0, 4]], 'carried, with the later stop');
});

test('a source whose buffer was set to null has no buffer: its start throws', () => {
  assert.throws(() => plan(0, [
    { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 0, op: 'set', node: 2, args: ['buffer', null] },
    { t: 1, op: 'start', node: 2, args: [1] },
  ]), (e: Error) => /\b2\b/.test(e.message) && /start/.test(e.message));
});

const buf9 = (d: number): Ev[] => [
  { t: 0, op: 'create', node: 1, args: ['buffer', { duration: d }] },
  { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
  { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
];

test('a start whose when is already past starts when it was called, not at its when', () => {
  const out = plan(10, [
    { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 100 }] },
    { t: 5, op: 'create', node: 2, args: ['bufferSource'] },
    { t: 5, op: 'set', node: 2, args: ['buffer', 1] },
    { t: 5, op: 'start', node: 2, args: [0] },
  ]);
  near(out.find((s) => s.op === 'start')!.args[1], 5, 'played five seconds, not ten');
});

test('loop points follow Web Audio: loopStart >= loopEnd or loopEnd 0 loops the whole buffer', () => {
  const at = (loopStart: number, loopEnd: number, played: number) => {
    const out = plan(played, [...buf9(4),
      { t: 0, op: 'set', node: 2, args: ['loop', true] },
      { t: 0, op: 'set', node: 2, args: ['loopStart', loopStart] },
      { t: 0, op: 'set', node: 2, args: ['loopEnd', loopEnd] },
      { t: 0, op: 'start', node: 2, args: [0] }]);
    return out.find((s) => s.op === 'start')!.args[1];
  };
  near(at(1, 3, 6.5), 2.5, 'loop 1..3 in a 4 s buffer: 1 + (6.5 - 1) % 2 = 2.5');
  near(at(3, 2, 5), 1, 'loopStart >= loopEnd loops the whole 4 s');
  near(at(1, 0, 5), 1, 'loopEnd 0 loops the whole buffer');
});

test('a create of an id that exists, and a set buffer of an id never created or not a buffer, throw naming the index and op', () => {
  assert.throws(() => plan(0, [gain, { t: 0, op: 'create', node: 1, args: ['gain'] }]), /event 1 \(create\)/);
  assert.throws(() => plan(0, [...buf9(4), { t: 0, op: 'set', node: 2, args: ['buffer', 77] }]), /event 3 \(set\)/);
  assert.throws(() => plan(0, [...buf9(4), { t: 0, op: 'set', node: 2, args: ['buffer', 2] }]), /event 3 \(set\)/);
  assert.doesNotThrow(() => plan(0, [...buf9(4), { t: 0, op: 'set', node: 2, args: ['buffer', null] }]));
});

test('an event up to 1 ms past the length is taken at its own time, since the page\'s clock is rounded; one further past is refused', () => {
  const at = (t: number): Ev[] => [{ t, op: 'create', node: 1, args: ['gain'] }];
  const taken = plan(2, at(3.0001), 1);
  assert.equal(taken.length, 1);
  near(taken[0]!.at, 1.0001, 'one clock step past the end, kept where it was stamped');
  assert.doesNotThrow(() => plan(0, at(1.001), 1), 'the whole millisecond');
  assert.throws(() => plan(2, at(3.0011), 1), /event 0 \(create\): .*past the length 1$/);
});

test('a take whose clock ran ahead, as the camera\'s did when a page loaded things, is refused', () => {
  const frames = 60, ahead = 1.1193; // the page's time after 60 frames under virtual time's 'advance' policy
  const events: Ev[] = Array.from({ length: frames }, (_, i) => ({ t: 2 + ((i + 1) / frames) * ahead, op: 'create', node: i, args: ['gain'] }));
  assert.throws(() => plan(2, events, frames / 60), /event 53 \(create\): .*past the length 1$/);
});
