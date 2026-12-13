/**
 * Tune It Out's dials, as numbers (docs/plans/2026-11-27-season-two-cards-design.md, section 4.1): which station the fine tuning is nearest, how thick the snow and how fast the
 * roll, whether both dials are within tolerance, and where a channel goes when its signal slips. Pure, no DOM. Each test names the defect it is for.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/tuning.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catchRoll, knobFrame, deal, fresh, nudge, settingsOf, signal, slip, stateWords, turnedBy, type Plane, type TuneSettings } from './tuning.ts';

const S: TuneSettings = { snowWidth: 0.18, rollWidth: 0.18, tolerance: 0.025, channelWidth: 0.08 };
const STATION: Plane = { x: 0.6, y: 0.4 };
const CH: Plane[] = [{ x: 0.2, y: 0.8 }, { x: 0.9, y: 0.1 }];
const at = (x: number, y: number) => ({ x, y });
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

test('on the station both faults are gone, and the dials lock', () => {
  const s = signal(at(0.6, 0.4), STATION, CH, S);
  assert.deepEqual([s.on, s.snow, s.roll, s.locked], ['post', 0, 0, true]);
});

test('fine tuning alone owns the snow: moving it off thickens the snow, never the roll', () => {
  const near = signal(at(0.55, 0.4), STATION, [], S);
  const far = signal(at(0.35, 0.4), STATION, [], S);
  assert.ok(near.snow > 0 && far.snow > near.snow, `${near.snow} then ${far.snow}`);
  assert.equal(near.roll, 0);
  assert.equal(far.roll, 0);
});

test('vertical hold alone owns the roll: moving it off speeds the roll, never the snow', () => {
  const near = signal(at(0.6, 0.45), STATION, [], S);
  const far = signal(at(0.6, 0.7), STATION, [], S);
  assert.ok(near.roll > 0 && far.roll > near.roll, `${near.roll} then ${far.roll}`);
  assert.equal(near.snow, 0);
  assert.equal(far.snow, 0);
});

test('the falloffs are wide: a dial a whole width off is still short of the worst, and the settings set the width', () => {
  const s = signal(at(0.6 + 0.18, 0.4), STATION, [], S);
  close(s.snow, 1 - Math.exp(-0.5));
  const tight = signal(at(0.6 + 0.18, 0.4), STATION, [], { ...S, snowWidth: 0.09 });
  assert.ok(tight.snow > s.snow);
});

test('the lock needs both dials in tolerance: one is not enough, and the edge is out', () => {
  assert.equal(signal(at(0.6 + 0.02, 0.4 - 0.02), STATION, [], S).locked, true);
  assert.equal(signal(at(0.6 + 0.03, 0.4), STATION, [], S).locked, false, 'fine tuning off');
  assert.equal(signal(at(0.6, 0.4 + 0.03), STATION, [], S).locked, false, 'hold off');
  assert.equal(signal(at(0.6 + 0.025, 0.4), STATION, [], S).locked, false, 'exactly the tolerance is out');
});

test('a channel\'s station wins the picture near it, with its own snow and roll, and never locks', () => {
  const s = signal(at(0.2, 0.8), STATION, CH, S);
  assert.equal(s.on, 0);
  assert.deepEqual([s.snow, s.roll, s.locked], [0, 0, false]);
  const edge = signal(at(0.2 + 0.05, 0.5), STATION, CH, S);
  assert.equal(edge.on, 0);
  assert.ok(edge.snow > 0 && edge.roll > 0);
  assert.equal(signal(at(0.9, 0.1), STATION, CH, S).on, 1);
});

test('away from every channel the picture is the post\'s, and the post wins where its own fall is stronger than a channel\'s', () => {
  assert.equal(signal(at(0.45, 0.4), STATION, CH, S).on, 'post');
  /* A channel whose fine tuning sits near the post's: the post is nearer for most of the way between. */
  const near: Plane[] = [{ x: 0.66, y: 0.1 }];
  assert.equal(signal(at(0.6, 0.4), STATION, near, S).on, 'post');
  assert.equal(signal(at(0.66, 0.4), STATION, near, S).on, 0);
});

test('a slip moves a channel at least a fifth of the plane from the post\'s station, inside the plane, whatever the dice say', () => {
  for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
    const seq = [r, 1 - r, r, 1 - r, r, 1 - r];
    let i = 0;
    const moved = slip(CH[0]!, STATION, () => seq[i++ % seq.length]!);
    assert.ok(Math.hypot(moved.x - STATION.x, moved.y - STATION.y) >= 0.2, `${JSON.stringify(moved)} is too near`);
    assert.ok(moved.x >= 0 && moved.x <= 1 && moved.y >= 0 && moved.y <= 1);
  }
  /* Dice that keep landing on the station still give a place away from it. */
  const stuck = slip(CH[0]!, STATION, () => 0.6);
  assert.ok(Math.hypot(stuck.x - STATION.x, stuck.y - STATION.y) >= 0.2);
});

test('a dial is clamped to its range, and a fresh set is never already locked', () => {
  assert.equal(nudge(0.99, 0.05), 1);
  assert.equal(nudge(0.01, -0.05), 0);
  close(nudge(0.5, 0.008), 0.508);
  let n = 0;
  const dice = () => { n += 1; return ((n * 0.6180339887) % 1); };
  for (let k = 0; k < 50; k++) {
    const f = fresh(dice, 3, S);
    assert.equal(f.channels.length, 3);
    assert.equal(signal(f.dials, f.station, f.channels, S).locked, false);
    assert.ok(f.station.x >= 0.1 && f.station.x <= 0.9 && f.station.y >= 0.1 && f.station.y <= 0.9);
    for (const c of f.channels) assert.ok(Math.hypot(c.x - f.station.x, c.y - f.station.y) >= 0.2);
  }
  assert.deepEqual(fresh(() => 0.5, 0, S).channels, []);
});

test('the state in words says the snow and the roll separately, so a reader knows which dial is left', () => {
  const words = (snow: number, roll: number, on: 'post' | number = 'post', locked = false) => stateWords({ on, snow, roll, locked });
  assert.equal(words(0.95, 0.95), 'Static heavy, picture rolling');
  assert.equal(words(0.5, 0.2), 'Static thick, picture drifting');
  assert.equal(words(0.2, 0.01), 'Static light, picture steady');
  assert.equal(words(0.01, 0.01), 'Static clear, picture steady');
  assert.equal(words(0.01, 0.9), 'Static clear, picture rolling');
  assert.equal(words(0, 0, 'post', true), 'Tuned in');
  assert.equal(words(0.2, 0.9, 1), 'Another channel, picture rolling');
  assert.equal(words(0.9, 0.9, 1), 'Static heavy, picture rolling', 'a channel lost in the snow reads as snow');
});

test('a quarter turn round a dial of one and a half turns is a sixth of its range, the short way round, either way', () => {
  close(turnedBy(0, Math.PI / 2, 1.5), 1 / 6);
  close(turnedBy(Math.PI / 2, 0, 1.5), -1 / 6);
  close(turnedBy(Math.PI - 0.1, -Math.PI + 0.1, 1), 0.2 / (2 * Math.PI));
});

test('the settings are read with the plan\'s defaults where an instance gives none, and as given where it does', () => {
  assert.deepEqual(settingsOf({}), { snowWidth: 0.18, rollWidth: 0.18, tolerance: 0.025, step: 0.008, turns: 1.5, channels: 3, channelWidth: 0.08, segmentMs: 12000, mostRoll: 2.2 });
  assert.equal(settingsOf({ 'tuneItOut.step': 0.02, 'tuneItOut.channels': 1 }).step, 0.02);
  assert.equal(settingsOf({ 'tuneItOut.channels': 1 }).channels, 1);
});

test('the roll catches with a small bounce: it runs from where it was to a whole screen, passes it a little and settles on it', () => {
  close(catchRoll(0.3, 0), 0.3);
  close(catchRoll(0.3, 1), 1);
  const path = Array.from({ length: 21 }, (_, i) => catchRoll(0.3, i / 20));
  assert.ok(Math.max(...path) > 1 && Math.max(...path) < 1.1, `it passes the whole screen by ${Math.max(...path) - 1}`);
});

test('a step never exceeds the lock window: at the widest step and narrowest tolerance the arrow keys still land in it, wherever the station is', () => {
  const c = settingsOf({ 'tuneItOut.step': 0.03, 'tuneItOut.tolerance': 0.005 });
  assert.ok(c.step <= 2 * c.tolerance, `step ${c.step} against a window of ${2 * c.tolerance}`);
  assert.equal(settingsOf({ 'tuneItOut.step': 0.008 }).step, 0.008, 'a step inside the window is as set');
  for (let station = 0.1; station <= 0.9; station += 0.0137) {
    let x = 0;
    let locked = false;
    for (let i = 0; i < 400 && !locked; i++) { x = nudge(x, c.step); locked = Math.abs(x - station) < c.tolerance; }
    assert.ok(locked, `stepping up never locked station ${station}`);
    x = 1; locked = false;
    for (let i = 0; i < 400 && !locked; i++) { x = nudge(x, -c.step); locked = Math.abs(x - station) < c.tolerance; }
    assert.ok(locked, `stepping down never locked station ${station}`);
  }
});

/** Dice that walk a fixed sequence, so a deal is repeatable. */
const dice = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]!; };
const FIVE = ['a', 'b', 'c', 'd', 'e'];

test('a deal of three from five keys has no repeat, whatever the dice say', () => {
  for (const seed of [0, 0.1, 0.5, 0.99]) {
    const d = deal(3, FIVE, dice(seed, 1 - seed, 0.37));
    assert.equal(d.length, 3);
    assert.equal(new Set(d).size, 3, d.join());
    for (const k of d) assert.ok(FIVE.includes(k));
  }
});

test('a deal of three from two keys repeats round: every key is used, and none past the library', () => {
  const d = deal(3, ['x', 'y'], dice(0.2, 0.8, 0.5));
  assert.equal(d.length, 3);
  assert.deepEqual(new Set(d), new Set(['x', 'y']));
});

test('a kept key survives where it is, and the rest are dealt around it without repeating it', () => {
  const d = deal(3, FIVE, dice(0, 0, 0, 0), [undefined, 'c', undefined]);
  assert.equal(d[1], 'c');
  assert.equal(new Set(d).size, 3);
});

test('a kept key the library lost is dealt again, and a nothing-to-deal library deals nothing', () => {
  const d = deal(2, ['a', 'b', 'c'], dice(0.5), ['gone', 'b']);
  assert.equal(d[1], 'b');
  assert.ok(['a', 'c'].includes(d[0]!), d[0]);
  assert.deepEqual(deal(2, [], dice(0.5)), []);
  assert.deepEqual(deal(0, FIVE, dice(0.5)), []);
});

test('a keep with a repeat is honored once while the library has spare keys, and the repeat is dealt again', () => {
  const d = deal(2, ['a', 'b', 'c'], dice(0.5), ['a', 'a']);
  assert.equal(d[0], 'a');
  assert.notEqual(d[1], 'a');
  assert.equal(new Set(d).size, 2);
  /* with no spare key a repeat stays */
  assert.deepEqual(deal(2, ['a'], dice(0.5), ['a', 'a']), ['a', 'a']);
});

test('dice that answer exactly 1 stay in range', () => {
  const d = deal(3, FIVE, () => 1);
  assert.equal(d.length, 3);
  assert.equal(new Set(d).size, 3);
  for (const k of d) assert.ok(FIVE.includes(k));
});

test('a keep longer than the stations is ignored past them', () => {
  assert.deepEqual(deal(2, FIVE, dice(0.5), ['e', 'd', 'c', 'b']).slice(0, 2), ['e', 'd']);
  assert.equal(deal(2, FIVE, dice(0.5), ['e', 'd', 'c', 'b']).length, 2);
});

test('a one-key library is dealt to three stations', () => {
  assert.deepEqual(deal(3, ['solo'], dice(0.5)), ['solo', 'solo', 'solo']);
});

test('the same dice give the same deal', () => {
  assert.deepEqual(deal(4, FIVE, dice(0.3, 0.9, 0.1, 0.6)), deal(4, FIVE, dice(0.3, 0.9, 0.1, 0.6)));
});

test('a fresh set is dealt a key for each station from the keys it is given', () => {
  const f = fresh(dice(0.2, 0.7, 0.4), 3, S, FIVE);
  assert.equal(f.deal.length, 3);
  assert.equal(new Set(f.deal).size, 3);
});

test('a knob\'s frame is the nearest picture of its strip, counted round within one flute, from either way round', () => {
  // 12 flutes and 15 frames: a picture every 2 degrees, and the flute repeats every 30.
  assert.equal(knobFrame(-0, 12, 15), 0);
  assert.ok(!Object.is(knobFrame(-0.4, 12, 15), -0));
  assert.equal(knobFrame(2.9, 12, 15), 1);
  assert.equal(knobFrame(-1.1, 12, 15), 14);
  assert.equal(knobFrame(-28.9, 12, 15), 1);
  assert.equal(knobFrame(30 * 1000 + 4, 12, 15), 2);
  // Two frames across a flute of 90 degrees: 45 apart.
  assert.equal(knobFrame(44, 4, 2), 1);
  assert.equal(knobFrame(70, 4, 2), 0);
});
