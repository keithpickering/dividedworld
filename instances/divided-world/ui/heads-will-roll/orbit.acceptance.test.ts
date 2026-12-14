/**
 * Acceptance (the Heads Will Roll gravity plan, Task 1): the orbit. Sizes (`planetSize`, `headSize`), who is in the middle, the hub the moons
 * go round, the seven laws of a path, the four always-laws (inside, no jump, apart, determinism), "no word stays covered", and the set-downs.
 * Only what the plan's spec says is tested; the camera and how the paths are spread, turned and tipped are the builder's.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/heads-will-roll/orbit.acceptance.test.ts
 *
 * How it measures. Velocities are finite differences of `bodies()` and `hub()` between steps of 1/60 s. The equal-areas quantity is
 * `x * dz/dt - z * dx/dt`, taken as `(x0 * z1 - x1 * z0) / dt` between two steps (which is exactly that quantity at the midpoint, so it needs no
 * slack). A body's `pace` at a step is compared with the speed measured across the step, against the mean of the pace before and after; there
 * the 5% the spec gives is widened by 0.1 px a second, only so that a body at rest is not held to a ratio of nothing. "No glide is running" is
 * `ORBIT.settleSeconds` after the last change, plus one step.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ORBIT, byMass, createOrbit, headMass, headSize, planetSize, reelSeconds, type AreaBox, type Body, type HeadSpec, type Orbit, type OrbitSettings, type ProjectedHead } from './orbit.ts';

const DT = 1 / 60;
const TOL = ORBIT.tolerance;
const BOXES: readonly AreaBox[] = [{ width: 320, height: 200 }, { width: 640, height: 250 }, { width: 640, height: 900 }, { width: 1100, height: 300 }];
const BOX_640: AreaBox = { width: 640, height: 250 };
const boxName = (b: AreaBox) => `${b.width} x ${b.height}`;

// --- Posts -------------------------------------------------------------------------------------------------------------------------------------

const kind = (id: string, count: number, local = false): HeadSpec => (local ? { id, count, local: true } : { id, count });
const REACT: HeadSpec = { id: 'react', count: 0, react: true };
/** One planet; 5/9 is under the rival share (0.6), so with any `suns` it is alone in the middle. */
const SINGLE: readonly HeadSpec[] = [kind('a', 9), kind('b', 5), kind('c', 3), kind('d', 2), kind('e', 1), kind('f', 1), REACT];
/** A planet and a rival (6/9), then moons. */
const PAIR: readonly HeadSpec[] = [kind('a', 9), kind('b', 6), kind('c', 3), kind('d', 2), kind('e', 1), REACT];
/** Four heads each at least 0.6 of the heaviest, then moons. */
const QUAD: readonly HeadSpec[] = [kind('a', 10), kind('b', 9), kind('c', 8), kind('d', 7), kind('e', 2), kind('f', 1), REACT];
/** The post of law 7 and of the sizes table: one planet of count 9, moons of 3, 2, 1, 1 and the React head. */
const LAW7: readonly HeadSpec[] = [kind('a', 9), kind('b', 3), kind('c', 2), kind('d', 1), kind('e', 1), REACT];
const ALONE: readonly HeadSpec[] = [REACT];

const withSuns = (suns: number): Partial<OrbitSettings> => ({ suns });

function build(box: AreaBox, heads: readonly HeadSpec[], seed = 1, settings: Partial<OrbitSettings> = {}): Orbit {
  const orbit = createOrbit(box, { seed, settings });
  orbit.setHeads(heads);
  return orbit;
}

function advance(orbit: Orbit, seconds: number, dt = DT): void {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) orbit.step(dt);
}

/** Past a glide: `settleSeconds` after the last change, and one step. */
function settle(orbit: Orbit): void { advance(orbit, ORBIT.settleSeconds + DT); }

// --- Frames ------------------------------------------------------------------------------------------------------------------------------------

interface Frame { readonly t: number; readonly bodies: readonly Body[]; readonly hub: { X: number; Y: number; Z: number }; readonly shown: readonly ProjectedHead[] }

function snap(orbit: Orbit, t: number): Frame {
  return { t, bodies: orbit.bodies().map((b) => ({ ...b })), hub: { ...orbit.hub() }, shown: orbit.project().map((p) => ({ ...p })) };
}

/** `seconds` of steps of `dt`, with the state before the first step, and after each step. */
function record(orbit: Orbit, seconds: number, dt = DT): Frame[] {
  const frames = [snap(orbit, 0)];
  const n = Math.round(seconds / dt);
  for (let i = 1; i <= n; i++) { orbit.step(dt); frames.push(snap(orbit, i * dt)); }
  return frames;
}

/** A run long enough for every body to make its trip round once (and a little more). */
function recordTrip(orbit: Orbit): Frame[] {
  const periods = orbit.bodies().map((b) => b.period);
  return record(orbit, Math.max(2, 1.05 * Math.max(...periods)));
}

/** Where a body is, about what it goes round: the origin for a middle head, `hub()` for a moon. */
function about(f: Frame, i: number): { x: number; y: number; z: number } {
  const b = f.bodies[i]!;
  return b.middle ? { x: b.X, y: b.Y, z: b.Z } : { x: b.X - f.hub.X, y: b.Y - f.hub.Y, z: b.Z - f.hub.Z };
}

const flatOf = (o: { x: number; z: number }) => Math.hypot(o.x, o.z);
const middleIds = (orbit: Orbit) => orbit.bodies().filter((b) => b.middle).map((b) => b.id);

// --- The unchanged surface ---------------------------------------------------------------------------------------------------------------------

test('headMass: a count, an Overreaction times overMass, the React head none, never under one for a kind [holds]', () => {
  const s = { overMass: 3 };
  assert.equal(headMass({ id: 'a', count: 5 }, s), 5);
  assert.equal(headMass({ id: 'a', count: 0 }, s), 1);
  assert.equal(headMass({ id: 'a', count: 4, local: true }, s), 12);
  assert.equal(headMass({ id: 'r', count: 7, react: true }, s), 0);
});

test('reelSeconds: reelBase plus reelPerSpeed times the speed [holds]', () => {
  const r = { reelBase: 0.8, reelPerSpeed: 0.12 };
  assert.equal(reelSeconds(0, r), 0.8);
  assert.ok(Math.abs(reelSeconds(5, r) - 1.4) < 1e-12);
  assert.equal(reelSeconds(-3, r), 0.8);
});

test('byMass: the React head last, then the heaviest first, ties by id [holds]', () => {
  const list = [
    { id: 'z', react: false, mass: 2 }, { id: 'r', react: true, mass: 0 }, { id: 'b', react: false, mass: 2 },
    { id: 'm', react: false, mass: 9 }, { id: 'a', react: false, mass: 1 },
  ];
  assert.deepEqual([...list].sort(byMass).map((h) => h.id), ['m', 'b', 'z', 'a', 'r']);
});

test('ORBIT: the defaults, mostStep, and the new constants have the plan\'s values', () => {
  assert.deepEqual(ORBIT.defaults, { overMass: 2, suns: 2, mostTurns: 0.5, reelBase: 0.8, reelPerSpeed: 0.12 });
  assert.equal(ORBIT.mostStep, 0.05);
  assert.equal(ORBIT.planetHeight, 0.56);
  assert.equal(ORBIT.planetWidth, 0.22);
  assert.equal(ORBIT.planetMost, 240);
  assert.equal(ORBIT.fall, 0.8);
  assert.equal(ORBIT.least, 18);
  assert.equal(ORBIT.reactSize, 26);
  assert.equal(ORBIT.rival, 0.6);
  assert.equal(ORBIT.sweepSeconds, 32);
  assert.equal(ORBIT.settleSeconds, 1.2);
  assert.equal(ORBIT.mostGlide, 16);
  assert.equal(ORBIT.mostSpeed, 240);
  assert.equal(ORBIT.leastPeriod, 6);
  assert.equal(ORBIT.mostTip, 0.21);
  assert.equal(ORBIT.tolerance, 0.03);
});

test('ORBIT: the constants of the old drifting suns, rings and walls are gone', () => {
  for (const gone of ['perRoot', 'share', 'drift', 'home', 'ringGap', 'mostRingSpeed', 'mostPush', 'ringTolerance']) {
    assert.equal(Object.hasOwn(ORBIT, gone), false, `ORBIT.${gone} is gone`);
  }
});

test('project: every head in tab order, and the perspective, depth and rank agree [holds]', () => {
  const orbit = build(BOX_640, PAIR);
  advance(orbit, 5);
  const shown = orbit.project();
  const expected = PAIR.map((h) => ({ id: h.id, react: h.react === true, mass: headMass(h, ORBIT.defaults) })).sort(byMass).map((h) => h.id);
  assert.deepEqual(shown.map((p) => p.id), expected);
  for (const a of shown) for (const b of shown) {
    if (a.depth > b.depth) {
      assert.ok(a.rank < b.rank, `${a.id} is farther than ${b.id}, so it ranks lower`);
      assert.ok(a.scale < b.scale, `${a.id} is farther than ${b.id}, so its scale is smaller`);
    }
  }
  assert.deepEqual([...shown.map((p) => p.rank)].sort((x, y) => x - y), shown.map((_, i) => i), 'ranks are 0 up to the head count less one');
});

test('the settings option reaches the orbit: an Overreaction head weighs overMass times its count [holds]', () => {
  const orbit = createOrbit(BOX_640, { seed: 1, settings: { overMass: 5 } });
  orbit.setHeads([kind('a', 3, true), kind('b', 4)]);
  assert.deepEqual(orbit.project().map((p) => [p.id, p.mass]), [['a', 15], ['b', 4]]);
});

test('step: a step is at most mostStep, so step(1) is step(0.05) [holds]', () => {
  const a = build(BOX_640, PAIR);
  const b = build(BOX_640, PAIR);
  a.step(1);
  b.step(ORBIT.mostStep);
  assert.deepEqual(a.project(), b.project());
});

// --- Sizes -------------------------------------------------------------------------------------------------------------------------------------

test('planetSize: the least of the height share, the width share and the ceiling, never under least', () => {
  assert.ok(Math.abs(planetSize({ width: 640, height: 250 }) - 140) < 0.01);
  assert.ok(Math.abs(planetSize({ width: 320, height: 480 }) - 70.4) < 0.01);
  assert.ok(Math.abs(planetSize({ width: 2000, height: 1000 }) - 240) < 0.01);
  assert.ok(Math.abs(planetSize({ width: 400, height: 250 }) - 88) < 0.01, 'the width share is the least');
  assert.ok(Math.abs(planetSize({ width: 100, height: 30 }) - 18) < 0.01);
  assert.equal(planetSize({ width: 0, height: 300 }), ORBIT.least);
  assert.equal(planetSize({ width: 300, height: 0 }), ORBIT.least);
  assert.equal(planetSize({ width: 0, height: 0 }), ORBIT.least);
});

test('headSize: the sizes table', () => {
  const table: readonly [AreaBox, number, number, boolean, number][] = [
    [{ width: 640, height: 250 }, 9, 9, false, 140],
    [{ width: 640, height: 250 }, 5, 9, false, 87.49],
    [{ width: 640, height: 250 }, 1, 9, false, 24.14],
    [{ width: 640, height: 250 }, 1, 40, false, 18],
    [{ width: 640, height: 250 }, 0, 9, true, 26],
    [{ width: 320, height: 480 }, 4, 4, false, 70.4],
    [{ width: 2000, height: 1000 }, 7, 7, false, 240],
    [{ width: 100, height: 30 }, 3, 3, false, 18],
    [{ width: 100, height: 30 }, 0, 3, true, 18],
  ];
  for (const [box, mass, top, react, size] of table) {
    const got = headSize(mass, react, box, top);
    assert.ok(Math.abs(got - size) < 0.01, `${boxName(box)} mass ${mass} top ${top} react ${react}: ${got}, wanted ${size}`);
  }
});

test('headSize: a top of 0 or under the mass gives the planet\'s size; a kind is never over the planet nor under least', () => {
  for (const box of BOXES) {
    const planet = planetSize(box);
    assert.ok(Math.abs(headSize(9, false, box, 0) - planet) < 1e-9, `${boxName(box)}: top 0`);
    assert.ok(Math.abs(headSize(9, false, box, 5) - planet) < 1e-9, `${boxName(box)}: top under mass`);
    for (const [mass, top] of [[1, 9], [2, 9], [8, 9], [3, 3], [1, 500], [20, 20]] as const) {
      const size = headSize(mass, false, box, top);
      assert.ok(size >= ORBIT.least - 1e-9 && size <= planet + 1e-9, `${boxName(box)} ${mass}/${top}: ${size}`);
      if (planet * Math.pow(mass / top, ORBIT.fall) >= ORBIT.least) {
        assert.ok(Math.abs(size - planet * Math.pow(mass / top, ORBIT.fall)) < 1e-9, `${boxName(box)} ${mass}/${top} falls by 0.8`);
      }
    }
  }
});

test('headSize: the React head is reactSize, or the planet\'s size where that is less, whatever the mass and top', () => {
  assert.ok(Math.abs(headSize(0, true, { width: 640, height: 250 }, 9) - 26) < 1e-9);
  assert.ok(Math.abs(headSize(0, true, { width: 640, height: 250 }, 0) - 26) < 1e-9);
  assert.ok(Math.abs(headSize(0, true, { width: 320, height: 200 }, 4) - 26) < 1e-9, 'a 320 x 200 planet is 70.4');
  assert.ok(Math.abs(headSize(0, true, { width: 120, height: 100 }, 4) - 26) < 1e-9, 'a 120 x 100 planet is 26.4');
  assert.ok(Math.abs(headSize(0, true, { width: 60, height: 100 }, 4) - 18) < 1e-9, 'a 60 wide planet is 18 (least), under 26');
});

/** The spec's size, written out again so it does not lean on `headSize`. */
function ownSize(mass: number, react: boolean, box: AreaBox, top: number): number {
  const planet = Math.max(ORBIT.least, Math.min(0.56 * box.height, 0.22 * box.width, 240));
  if (react) return Math.min(26, planet);
  return Math.min(planet, Math.max(ORBIT.least, top > 0 && top >= mass ? planet * Math.pow(mass / top, 0.8) : planet));
}

function checkSizes(label: string, orbit: Orbit, heads: readonly HeadSpec[], box: AreaBox, settings: Pick<OrbitSettings, 'overMass'>): void {
  const masses = heads.map((h) => ({ id: h.id, react: h.react === true, mass: headMass(h, settings) }));
  const top = Math.max(0, ...masses.filter((m) => !m.react).map((m) => m.mass));
  const want = new Map(masses.map((m) => [m.id, ownSize(m.mass, m.react, box, top)]));
  for (const b of orbit.bodies()) assert.ok(Math.abs(b.size - want.get(b.id)!) < 1e-9, `${label}: body ${b.id} is ${b.size}, wanted ${want.get(b.id)}`);
  for (const p of orbit.project()) assert.ok(Math.abs(p.size - want.get(p.id)!) < 1e-9, `${label}: shown ${p.id} is ${p.size}, wanted ${want.get(p.id)}`);
}

test('inside the orbit every head\'s size is headSize with the heaviest kind as top', () => {
  for (const box of BOXES) {
    for (const [name, heads] of [['SINGLE', SINGLE], ['PAIR', PAIR], ['QUAD', QUAD], ['ALONE', ALONE]] as const) {
      const orbit = build(box, heads);
      checkSizes(`${name} ${boxName(box)}`, orbit, heads, box, ORBIT.defaults);
      advance(orbit, 3);
      checkSizes(`${name} ${boxName(box)} after 3 s`, orbit, heads, box, ORBIT.defaults);
    }
  }
  const box = BOX_640;
  const planet = build(box, LAW7);
  const sizes = new Map(planet.bodies().map((b) => [b.id, b.size]));
  assert.ok(Math.abs(sizes.get('a')! - 140) < 0.01);
  assert.ok(Math.abs(sizes.get('react')! - 26) < 0.01);
});

test('sizes follow setHeads, setSettings and setBox (an Overreaction head, a new heaviest kind, a resize)', () => {
  const box = BOX_640;
  const orbit = build(box, [kind('a', 4), kind('b', 2), REACT]);
  checkSizes('start', orbit, [kind('a', 4), kind('b', 2), REACT], box, ORBIT.defaults);
  const heads2 = [kind('a', 4), kind('b', 2, true), kind('c', 12), REACT];
  orbit.setHeads(heads2);
  advance(orbit, 2);
  checkSizes('setHeads', orbit, heads2, box, ORBIT.defaults);
  orbit.setSettings({ overMass: 9 });
  advance(orbit, 2);
  checkSizes('overMass 9', orbit, heads2, box, { overMass: 9 });
  const big: AreaBox = { width: 1100, height: 300 };
  orbit.setBox(big);
  advance(orbit, 2);
  checkSizes('setBox', orbit, heads2, big, { overMass: 9 });
});

// --- The middle --------------------------------------------------------------------------------------------------------------------------------

test('the middle: the heaviest kind alone when the next is under the rival share', () => {
  for (const suns of [1, 2, 3, 4]) {
    assert.deepEqual(middleIds(build(BOX_640, SINGLE, 1, withSuns(suns))), ['a'], `suns ${suns}`);
  }
});

test('the middle: a rival of at least the rival share is in the middle beside the planet, when suns is 2 or more', () => {
  assert.deepEqual(middleIds(build(BOX_640, PAIR, 1, withSuns(2))), ['a', 'b']);
  assert.deepEqual(middleIds(build(BOX_640, PAIR, 1, withSuns(3))), ['a', 'b'], 'only two are rivals');
  assert.deepEqual(middleIds(build(BOX_640, PAIR, 1, withSuns(4))), ['a', 'b']);
  assert.deepEqual(middleIds(build(BOX_640, PAIR, 1, withSuns(1))), ['a'], 'suns 1 is the planet alone');
});

test('the middle: a rival at exactly 0.6 of the planet is in; just under is out', () => {
  const at = middleIds(build(BOX_640, [kind('a', 10), kind('b', 6), kind('c', 1), REACT], 1, withSuns(2)));
  assert.deepEqual(at, ['a', 'b'], '6 of 10 is at 0.6');
  const bigAt = middleIds(build(BOX_640, [kind('a', 100), kind('b', 60), REACT], 1, withSuns(2)));
  assert.deepEqual(bigAt, ['a', 'b'], '60 of 100 is at 0.6');
  const under = middleIds(build(BOX_640, [kind('a', 100), kind('b', 59), REACT], 1, withSuns(2)));
  assert.deepEqual(under, ['a'], '59 of 100 is just under 0.6');
  const overMass = middleIds(build(BOX_640, [kind('a', 5, true), kind('b', 6), REACT], 1, withSuns(2)));
  assert.deepEqual(overMass, ['a', 'b'], 'an Overreaction head weighs 10; 6 of 10 is at 0.6');
});

/** A box tall enough that four rivals on one ellipse clear every point: the middle holds as many as `suns` asks there (#1706). */
const BOX_TALL: AreaBox = { width: 640, height: 900 };

test('the middle: suns 1 to 4 on a post of rivals puts that many heads in the middle, heaviest first, in a box where that many clear', () => {
  for (const suns of [1, 2, 3, 4]) {
    assert.deepEqual(middleIds(build(BOX_TALL, QUAD, 1, withSuns(suns))), ['a', 'b', 'c', 'd'].slice(0, suns), `suns ${suns}`);
  }
});

test('the middle: holds only as many rivals as the box can clear; in 640 x 250 three or four on one ellipse leave points covered for good, so suns 3 and 4 give the heaviest two and the rest are moons (#1706)', () => {
  for (const suns of [3, 4]) {
    const bodies = build(BOX_640, QUAD, 1, withSuns(suns)).bodies();
    assert.deepEqual(bodies.filter((b) => b.middle).map((b) => b.id), ['a', 'b'], `suns ${suns}`);
    for (const id of ['c', 'd']) assert.equal(bodies.find((b) => b.id === id)!.middle, false, `suns ${suns}: ${id} is a moon`);
  }
});

test('the middle: suns is rounded and at least one', () => {
  assert.deepEqual(middleIds(build(BOX_TALL, QUAD, 1, withSuns(2.4))), ['a', 'b']);
  assert.deepEqual(middleIds(build(BOX_TALL, QUAD, 1, withSuns(2.6))), ['a', 'b', 'c']);
  assert.deepEqual(middleIds(build(BOX_TALL, QUAD, 1, withSuns(0))), ['a']);
  assert.deepEqual(middleIds(build(BOX_TALL, QUAD, 1, withSuns(0.2))), ['a']);
});

test('the middle: kinds of equal mass go in byMass order (by id)', () => {
  const heads = [kind('m', 5), kind('k', 5), kind('z', 5), kind('c', 5), REACT];
  assert.deepEqual(middleIds(build(BOX_TALL, heads, 1, withSuns(3))), ['c', 'k', 'm']);
});

test('the middle: the React head is a moon on a post with kinds, and the middle head when it is the post\'s only head', () => {
  for (const suns of [1, 2, 4]) {
    const withKinds = build(BOX_640, PAIR, 1, withSuns(suns)).bodies();
    assert.equal(withKinds.find((b) => b.id === 'react')!.middle, false, `suns ${suns} with kinds`);
    const alone = build(BOX_640, ALONE, 1, withSuns(suns)).bodies();
    assert.equal(alone.length, 1);
    assert.equal(alone[0]!.middle, true, `suns ${suns} alone`);
  }
});

test('the middle: a head that is not in the middle is a moon, and bodies() is in tab order', () => {
  const bodies = build(BOX_640, PAIR, 1, withSuns(2)).bodies();
  assert.deepEqual(bodies.map((b) => [b.id, b.middle]), [['a', true], ['b', true], ['c', false], ['d', false], ['e', false], ['react', false]]);
  const heads = [kind('x', 1), REACT, kind('y', 3), kind('w', 3)];
  assert.deepEqual(build(BOX_640, heads).bodies().map((b) => b.id), ['w', 'y', 'x', 'react']);
});

test('the middle follows a change of heads and of suns', () => {
  const orbit = build(BOX_TALL, PAIR, 1, withSuns(2));
  assert.deepEqual(middleIds(orbit), ['a', 'b']);
  orbit.setSettings({ suns: 1 });
  assert.deepEqual(middleIds(orbit), ['a']);
  orbit.setHeads([kind('a', 4), kind('b', 6), kind('c', 6), REACT]);
  orbit.setSettings({ suns: 3 });
  assert.deepEqual(middleIds(orbit), ['b', 'c', 'a']);
  orbit.setHeads([REACT]);
  assert.deepEqual(middleIds(orbit), ['react']);
});

// --- hub() -------------------------------------------------------------------------------------------------------------------------------------

function expectedHub(bodies: readonly Body[]): { X: number; Y: number; Z: number } {
  const mids = bodies.filter((b) => b.middle);
  const w = mids.map((b) => Math.max(1, b.mass));
  const total = w.reduce((a, c) => a + c, 0);
  const at = (key: 'X' | 'Y' | 'Z') => mids.reduce((sum, b, i) => sum + b[key] * w[i]!, 0) / total;
  return { X: at('X'), Y: at('Y'), Z: at('Z') };
}

function checkHub(label: string, orbit: Orbit): void {
  const hub = orbit.hub();
  const want = expectedHub(orbit.bodies());
  for (const k of ['X', 'Y', 'Z'] as const) assert.ok(Math.abs(hub[k] - want[k]) <= 1, `${label}: hub.${k} ${hub[k]}, wanted ${want[k]}`);
}

test('hub: a lone planet\'s own place', () => {
  for (const box of BOXES) {
    const orbit = build(box, SINGLE);
    settle(orbit);
    for (let i = 0; i < 40; i++) {
      advance(orbit, 0.5);
      const planet = orbit.bodies().find((b) => b.middle)!;
      const hub = orbit.hub();
      for (const k of ['X', 'Y', 'Z'] as const) assert.ok(Math.abs(hub[k] - planet[k]) <= 1, `${boxName(box)} at ${i * 0.5} s: hub.${k}`);
    }
  }
});

test('hub: the React head alone is its own place', () => {
  const orbit = build(BOX_640, ALONE);
  settle(orbit);
  for (let i = 0; i < 20; i++) {
    advance(orbit, 0.7);
    const me = orbit.bodies()[0]!;
    for (const k of ['X', 'Y', 'Z'] as const) assert.ok(Math.abs(orbit.hub()[k] - me[k]) <= 1, `hub.${k}`);
  }
});

test('hub: the origin for a pair of middle heads', () => {
  for (const box of BOXES) {
    const orbit = build(box, PAIR, 1, withSuns(2));
    settle(orbit);
    for (let i = 0; i < 40; i++) {
      advance(orbit, 0.5);
      const hub = orbit.hub();
      assert.ok(Math.abs(hub.X) <= 1 && Math.abs(hub.Y) <= 1 && Math.abs(hub.Z) <= 1, `${boxName(box)} at ${i * 0.5} s: hub ${JSON.stringify(hub)}`);
    }
  }
});

test('hub: the middle heads\' center of mass, each mass at least 1', () => {
  for (const [heads, suns] of [[SINGLE, 2], [PAIR, 2], [QUAD, 3], [QUAD, 4], [ALONE, 2]] as const) {
    for (const box of BOXES) {
      const orbit = build(box, heads, 2, withSuns(suns));
      settle(orbit);
      for (let i = 0; i < 12; i++) { advance(orbit, 1.3); checkHub(`${boxName(box)} suns ${suns} at step ${i}`, orbit); }
    }
  }
});

// --- The laws ----------------------------------------------------------------------------------------------------------------------------------

interface LawPost { readonly name: string; readonly heads: readonly HeadSpec[]; readonly suns: number }
const LAW_POSTS: readonly LawPost[] = [
  { name: 'one planet', heads: SINGLE, suns: 2 },
  { name: 'a pair', heads: PAIR, suns: 2 },
  { name: 'a planet and its rival as a moon (suns 1)', heads: PAIR, suns: 1 },
  { name: 'four middle heads', heads: QUAD, suns: 4 },
  { name: 'the React head alone', heads: ALONE, suns: 2 },
];

const lawCache = new Map<string, Frame[]>();
/** A settled orbit, recorded for a trip round, per box and post; cached because several cases read it. */
function lawFrames(box: AreaBox, post: LawPost): Frame[] {
  const key = `${boxName(box)}|${post.name}`;
  let frames = lawCache.get(key);
  if (!frames) {
    const orbit = build(box, post.heads, 1, withSuns(post.suns));
    settle(orbit);
    frames = recordTrip(orbit);
    lawCache.set(key, frames);
  }
  return frames;
}

const eachRun = (visit: (label: string, frames: Frame[]) => void) => {
  for (const box of BOXES) for (const post of LAW_POSTS) visit(`${boxName(box)}, ${post.name}`, lawFrames(box, post));
};

function law1(label: string, frames: readonly Frame[]): void {
  const last = frames[frames.length - 1]!;
  for (let i = 0; i < last.bodies.length; i++) {
    const period = last.bodies[i]!.period;
    assert.ok(last.t >= period, `${label}: the recording (${last.t} s) covers a period (${period} s)`);
    let lo = Infinity, hi = 0;
    for (const f of frames) {
      const b = f.bodies[i]!;
      const flat = flatOf(about(f, i));
      assert.ok(flat >= b.near * (1 - TOL) - 1e-6 && flat <= b.far * (1 + TOL) + 1e-6, `${label}: ${b.id} flat distance ${flat} outside [${b.near}, ${b.far}] at ${f.t} s`);
      lo = Math.min(lo, flat); hi = Math.max(hi, flat);
    }
    const b = last.bodies[i]!;
    assert.ok(lo <= b.near * (1 + TOL) + 1e-6, `${label}: ${b.id} comes within tolerance of near ${b.near} (closest ${lo})`);
    assert.ok(hi >= b.far * (1 - TOL) - 1e-6, `${label}: ${b.id} comes within tolerance of far ${b.far} (farthest ${hi})`);
  }
}

test('law 1: the flat distance stays within [near, far] and over a period comes to both', () => {
  eachRun(law1);
});

function law2(label: string, frames: readonly Frame[]): void {
  const n = frames[0]!.bodies.length;
  for (let i = 0; i < n; i++) {
    const h: number[] = [];
    for (let k = 0; k + 1 < frames.length; k++) {
      const a = about(frames[k]!, i), b = about(frames[k + 1]!, i);
      h.push((a.x * b.z - b.x * a.z) / (frames[k + 1]!.t - frames[k]!.t));
    }
    const mean = h.reduce((x, y) => x + y, 0) / h.length;
    const body = frames[0]!.bodies[i]!;
    if (body.far > 1) assert.ok(Math.abs(mean) > 1e-3, `${label}: ${body.id} sweeps area (mean ${mean})`);
    for (const v of h) assert.ok(Math.abs(v - mean) <= TOL * Math.abs(mean) + 1e-9, `${label}: ${body.id} sweeps ${v} against a mean of ${mean}`);
  }
}

test('law 2: equal areas, one value all the way round', () => {
  eachRun(law2);
});

test('law 2: so it is quickest at near and slowest at far', () => {
  eachRun((label, frames) => {
    const last = frames[frames.length - 1]!;
    for (let i = 0; i < last.bodies.length; i++) {
      const b = last.bodies[i]!;
      if ((b.far - b.near) / (b.far + b.near) < 0.05) continue;
      let nearest = 0, farthest = 0;
      const flats = frames.map((f) => flatOf(about(f, i)));
      flats.forEach((v, k) => { if (v < flats[nearest]!) nearest = k; if (v > flats[farthest]!) farthest = k; });
      const speedAt = (k: number) => {
        const a = about(frames[k]!, i), c = about(frames[k + 1]!, i);
        return Math.hypot(c.x - a.x, c.z - a.z) / (frames[k + 1]!.t - frames[k]!.t);
      };
      const k1 = Math.min(nearest, frames.length - 2), k2 = Math.min(farthest, frames.length - 2);
      assert.ok(speedAt(k1) > speedAt(k2), `${label}: ${b.id} is quicker at near (${speedAt(k1)}) than at far (${speedAt(k2)})`);
    }
  });
});

test('law 3: pace is the measured speed about what it goes round, in X, Y and Z, to 5%', () => {
  eachRun((label, frames) => {
    for (let i = 0; i < frames[0]!.bodies.length; i++) {
      for (let k = 0; k + 1 < frames.length; k++) {
        const a = about(frames[k]!, i), b = about(frames[k + 1]!, i);
        const dt = frames[k + 1]!.t - frames[k]!.t;
        const measured = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / dt;
        const pace = (frames[k]!.bodies[i]!.pace + frames[k + 1]!.bodies[i]!.pace) / 2;
        assert.ok(Math.abs(pace - measured) <= 0.05 * measured + 0.1, `${label}: ${frames[k]!.bodies[i]!.id} pace ${pace}, measured ${measured} at ${frames[k]!.t} s`);
      }
    }
  });
});

test('law 4: the height above what it goes round is at most mostTip times the flat distance', () => {
  eachRun((label, frames) => {
    for (const f of frames) {
      for (let i = 0; i < f.bodies.length; i++) {
        const o = about(f, i);
        assert.ok(Math.abs(o.y) <= ORBIT.mostTip * flatOf(o) + 1e-6, `${label}: ${f.bodies[i]!.id} is ${o.y} high at flat distance ${flatOf(o)}`);
      }
    }
  });
});

test('law 5: a middle head\'s period is sweepSeconds, and it takes that long to come round', () => {
  eachRun((label, frames) => {
    const first = frames[0]!;
    first.bodies.forEach((b, i) => {
      if (!b.middle) return;
      assert.ok(Math.abs(b.period - ORBIT.sweepSeconds) <= 1e-6, `${label}: ${b.id} period ${b.period}`);
      const k = Math.round(b.period / DT);
      const a = about(first, i), c = about(frames[k]!, i);
      const apart = Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z);
      assert.ok(apart <= 2 * TOL * b.far + 1, `${label}: ${b.id} is ${apart} px from where it began after a period`);
    });
  });
});

test('law 5: a moon is back where it began after its period', () => {
  eachRun((label, frames) => {
    const first = frames[0]!;
    first.bodies.forEach((b, i) => {
      if (b.middle) return;
      const k = Math.round(b.period / DT);
      assert.ok(k < frames.length, `${label}: the recording covers ${b.id}'s period`);
      const a = about(first, i), c = about(frames[k]!, i);
      const apart = Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z);
      assert.ok(apart <= 2 * TOL * b.far + 1, `${label}: ${b.id} is ${apart} px from where it began after ${b.period} s`);
    });
  });
});

test('law 5: the moons\' periods follow one law, none under leastPeriod, none faster than mostSpeed, the constant the least that holds both', () => {
  let judged = 0;
  eachRun((label, frames) => {
    const first = frames[0]!;
    const moons = first.bodies.map((b, i) => ({ b, i })).filter((m) => !m.b.middle);
    if (moons.length === 0) return;
    judged++;
    const ks = moons.map(({ b }) => b.period / Math.pow((b.near + b.far) / 2, 1.5));
    const lo = Math.min(...ks), hi = Math.max(...ks);
    assert.ok(hi / lo <= 1.01 + 1e-9, `${label}: period over mean distance to the 1.5 differs across moons: ${ks.join(', ')}`);
    for (const { b } of moons) assert.ok(b.period >= ORBIT.leastPeriod * (1 - 1e-9), `${label}: ${b.id} period ${b.period} is under leastPeriod`);
    let fastest = 0;
    for (const f of frames) for (const { i } of moons) {
      const pace = f.bodies[i]!.pace;
      assert.ok(pace <= ORBIT.mostSpeed * (1 + 1e-9), `${label}: ${f.bodies[i]!.id} pace ${pace} passes mostSpeed`);
      fastest = Math.max(fastest, pace);
    }
    const shortest = Math.min(...moons.map(({ b }) => b.period));
    assert.ok(shortest <= ORBIT.leastPeriod * (1 + TOL) || fastest >= ORBIT.mostSpeed * (1 - TOL), `${label}: the constant is not the least: shortest period ${shortest}, fastest pace ${fastest}`);
  });
  assert.ok(judged > 0);
});

test('law 5: each posts moons keep to one law by themselves, also before any settling', () => {
  // Posts differ in their moons; each post keeps its moons to one law by itself.
  for (const heads of [LAW7, PAIR, SINGLE]) {
    const orbit = build(BOX_640, heads);
    settle(orbit);
    const moons = orbit.bodies().filter((b) => !b.middle);
    const ks = moons.map((b) => b.period / Math.pow((b.near + b.far) / 2, 1.5));
    assert.ok(Math.max(...ks) / Math.min(...ks) <= 1.01 + 1e-9, `${ks.join(', ')}`);
  }
});

test('law 6: moons in byMass order have far points that never decrease, the React head farthest out', () => {
  for (const box of BOXES) {
    for (const [heads, suns] of [[SINGLE, 2], [PAIR, 1], [PAIR, 2], [QUAD, 2], [QUAD, 4], [LAW7, 2]] as const) {
      const orbit = build(box, heads, 1, withSuns(suns));
      settle(orbit);
      const bodies = orbit.bodies();
      const moons = bodies.filter((b) => !b.middle);
      for (let i = 0; i + 1 < moons.length; i++) {
        assert.ok(moons[i]!.far <= moons[i + 1]!.far + 1e-9, `${boxName(box)} suns ${suns}: ${moons[i]!.id} far ${moons[i]!.far} then ${moons[i + 1]!.id} far ${moons[i + 1]!.far}`);
      }
      const react = bodies.find((b) => b.id === 'react')!;
      for (const m of moons) assert.ok(react.far >= m.far - 1e-9, `${boxName(box)} suns ${suns}: the React head is farthest out`);
    }
  }
});

test('law 7: on 640 x 250 with a planet of 9 and moons of 3, 2, 1, 1 and the React head, every path is an ellipse', () => {
  for (const suns of [1, 2, 3, 4]) {
    const orbit = build(BOX_640, LAW7, 1, withSuns(suns));
    for (const phase of ['at once', 'settled']) {
      if (phase === 'settled') settle(orbit);
      const bodies = orbit.bodies();
      const planet = bodies.find((b) => b.middle)!;
      assert.deepEqual(bodies.filter((b) => b.middle).map((b) => b.id), ['a']);
      const moons = bodies.filter((b) => !b.middle);
      assert.equal(moons.length, 5);
      for (const m of moons) {
        const e = (m.far - m.near) / (m.far + m.near);
        assert.ok(e >= 0.08 && e <= 0.4, `suns ${suns} ${phase}: ${m.id} eccentricity ${e}`);
        assert.ok(m.near > planet.size / 2, `suns ${suns} ${phase}: ${m.id} near ${m.near} is past the planet's half size ${planet.size / 2}`);
      }
      const outer = Math.max(...moons.map((m) => m.far));
      assert.ok(outer >= 0.45 * (BOX_640.width / 2), `suns ${suns} ${phase}: the outermost moon's far ${outer} is at least 45% of ${BOX_640.width / 2}`);
    }
  }
});

test('the laws hold from the first step of a new orbit, with no warm-up', () => {
  for (const post of LAW_POSTS) {
    const orbit = build(BOX_640, post.heads, 5, withSuns(post.suns));
    const frames = recordTrip(orbit);
    const label = `fresh, ${post.name}`;
    law1(label, frames); law2(label, frames);
    for (const f of frames) for (let i = 0; i < f.bodies.length; i++) {
      const o = about(f, i);
      assert.ok(Math.abs(o.y) <= ORBIT.mostTip * flatOf(o) + 1e-6, `${label}: tip`);
    }
  }
});

test('the laws hold again `settleSeconds` after a change of heads, of suns, of overMass and of the box', () => {
  const orbit = build(BOX_640, PAIR, 3, withSuns(2));
  advance(orbit, 3);
  const changes: readonly [string, () => void][] = [
    ['setHeads', () => orbit.setHeads([kind('a', 4), kind('b', 9), kind('d', 5), kind('g', 1), REACT])],
    ['setSettings suns', () => orbit.setSettings({ suns: 1 })],
    ['setSettings overMass', () => { orbit.setHeads([kind('a', 4), kind('b', 9), kind('d', 5, true), kind('g', 1), REACT]); orbit.setSettings({ overMass: 3 }); }],
    ['setBox', () => orbit.setBox({ width: 1100, height: 300 })],
    ['setHeads to the React head alone', () => orbit.setHeads(ALONE)],
    ['setHeads back to a pair', () => { orbit.setHeads(PAIR); orbit.setSettings({ suns: 2 }); }],
  ];
  for (const [name, change] of changes) {
    change();
    settle(orbit);
    const frames = recordTrip(orbit);
    law1(`after ${name}`, frames); law2(`after ${name}`, frames);
    for (const f of frames) for (let i = 0; i < f.bodies.length; i++) {
      const o = about(f, i);
      assert.ok(Math.abs(o.y) <= ORBIT.mostTip * flatOf(o) + 1e-6, `after ${name}: tip`);
    }
  }
});

// --- Always ------------------------------------------------------------------------------------------------------------------------------------

interface Run {
  readonly orbit: Orbit;
  readonly label: string;
  box: AreaBox;
  prev: Map<string, { x: number; y: number }>;
  readonly nextDt: () => number;
}

function centersOf(orbit: Orbit): Map<string, { x: number; y: number }> {
  return new Map(orbit.project().map((p) => [p.id, { x: p.x, y: p.y }]));
}

function checkInside(label: string, box: AreaBox, shown: readonly ProjectedHead[]): void {
  for (const p of shown) {
    const half = p.size * p.scale / 2;
    assert.ok(p.x - half >= -1e-6 && p.x + half <= box.width + 1e-6 && p.y - half >= -1e-6 && p.y + half <= box.height + 1e-6,
      `${label}: ${p.id} drawn at ${p.x.toFixed(1)}, ${p.y.toFixed(1)} with half ${half.toFixed(1)} leaves ${boxName(box)}`);
  }
}

function checkApart(label: string, orbit: Orbit): void {
  const mids = orbit.bodies().filter((b) => b.middle);
  for (let i = 0; i < mids.length; i++) for (let j = i + 1; j < mids.length; j++) {
    const a = mids[i]!, b = mids[j]!;
    const d = Math.hypot(a.X - b.X, a.Y - b.Y, a.Z - b.Z);
    assert.ok(d >= (a.size + b.size) / 2 - 1e-6, `${label}: middle heads ${a.id} and ${b.id} are ${d.toFixed(1)} apart, under ${(a.size + b.size) / 2}`);
  }
}

function stepChecked(run: Run, seconds: number): void {
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(run.nextDt(), left);
    run.orbit.step(dt);
    left -= dt;
    const shown = run.orbit.project();
    const where = `${run.label} t+${(seconds - left).toFixed(3)}`;
    checkInside(where, run.box, shown);
    checkApart(where, run.orbit);
    if (dt <= DT + 1e-12) {
      for (const p of shown) {
        const before = run.prev.get(p.id);
        if (!before) continue;
        const moved = Math.hypot(p.x - before.x, p.y - before.y);
        assert.ok(moved <= ORBIT.mostGlide + 1e-6, `${where}: ${p.id} moved ${moved.toFixed(2)} px in one step of ${dt.toFixed(4)} s`);
      }
    }
    run.prev = centersOf(run.orbit);
  }
}

/** A change to the heads or settings. `run.prev` stays what it was before it, so the step after is held to the whole move. */
function change(run: Run, apply: () => void): void { apply(); }

/** A resize places at once: the heads are inside the new box at once, and the step after is held from where they were placed. */
function resize(run: Run, box: AreaBox): void {
  run.orbit.setBox(box);
  run.box = box;
  checkInside(`${run.label} after setBox ${boxName(box)}`, box, run.orbit.project());
  run.prev = centersOf(run.orbit);
}

const STEP_SIZES = [DT, DT, 0.05, 0.02, 0.001, 0.033, DT, 0.0049];

function script(run: Run, suns: number): void {
  const a = (n: number) => kind('a', n);
  const o = run.orbit;
  stepChecked(run, 1.5);
  change(run, () => o.setHeads([a(4), kind('b', 8), kind('d', 2), kind('g', 5), REACT]));
  stepChecked(run, 1.5);
  change(run, () => o.setSettings({ suns: (suns % 4) + 1 }));
  stepChecked(run, 1.5);
  change(run, () => { o.setHeads([a(4), kind('b', 8), kind('g', 5, true), kind('h', 1), REACT]); o.setSettings({ overMass: 5 }); });
  stepChecked(run, 1.5);
  change(run, () => o.setHeads(QUAD));
  change(run, () => o.setSettings({ suns: 4 }));
  stepChecked(run, 1.5);
  change(run, () => o.setHeads(ALONE));
  stepChecked(run, 1);
  change(run, () => o.setHeads(PAIR));
  change(run, () => o.setSettings({ suns }));
  stepChecked(run, 1.5);
  const other = BOXES[(BOXES.findIndex((b) => b === run.box) + 1) % BOXES.length]!;
  resize(run, other);
  stepChecked(run, 1.5);
  change(run, () => o.setHeads([a(10), kind('b', 10), kind('c', 10), kind('d', 10), kind('e', 10), REACT]));
  stepChecked(run, 1.5);
  change(run, () => o.setSettings({ suns: 1 }));
  stepChecked(run, 1);
  change(run, () => o.setHeads([kind('b', 10), kind('c', 10), kind('x', 1)]));
  stepChecked(run, 1);
}

function runAlways(box: AreaBox, seed: number, suns: number, randomSteps: boolean): void {
  let i = 0;
  const orbit = build(box, PAIR, seed, withSuns(suns));
  const run: Run = { orbit, label: `${boxName(box)} seed ${seed} suns ${suns}${randomSteps ? ' random steps' : ''}`, box, prev: centersOf(orbit), nextDt: () => (randomSteps ? STEP_SIZES[(i++ * 5 + seed) % STEP_SIZES.length]! : DT) };
  script(run, suns);
}

for (const box of BOXES) {
  test(`laws 8, 9 and 10: inside, no jump, and middle heads apart, through changes of heads, suns, settings and box (${boxName(box)})`, () => {
    for (const suns of [1, 2, 3, 4]) {
      runAlways(box, 1, suns, false);
      runAlways(box, 2, suns, false);
    }
  });

  test(`laws 8 and 10 at steps of any size up to mostStep (${boxName(box)})`, () => {
    for (const suns of [1, 2, 3, 4]) runAlways(box, 3, suns, true);
  });
}

test('law 9: the jump bound holds for a step of 1/60 s from the first step of a new orbit, over many seeds', () => {
  for (const box of BOXES) {
    for (let seed = 10; seed < 16; seed++) {
      const orbit = build(box, QUAD, seed, withSuns(4));
      const run: Run = { orbit, label: `${boxName(box)} seed ${seed}`, box, prev: centersOf(orbit), nextDt: () => DT };
      stepChecked(run, 2);
    }
  }
});

test('law 11: the same seed, heads, box, settings and steps give the same project() and bodies()', () => {
  const play = (seed: number) => {
    const orbit = build(BOX_640, PAIR, seed, withSuns(2));
    const out: unknown[] = [];
    for (let k = 0; k < 6; k++) {
      advance(orbit, 0.7, 0.025);
      out.push(orbit.project(), orbit.bodies().map((b) => ({ ...b })), { ...orbit.hub() });
    }
    orbit.setHeads([kind('a', 3), kind('b', 8), REACT]);
    orbit.setSettings({ suns: 1 });
    advance(orbit, 2);
    out.push(orbit.project(), orbit.bodies().map((b) => ({ ...b })));
    return out;
  };
  assert.deepEqual(play(7), play(7));
});

test('law 11: the same seed gives the same project() [holds]', () => {
  const play = (seed: number) => {
    const orbit = build(BOX_640, PAIR, seed);
    advance(orbit, 4);
    orbit.setHeads([kind('a', 3), kind('b', 8), REACT]);
    advance(orbit, 2);
    return orbit.project();
  };
  assert.deepEqual(play(11), play(11));
});

test('law 11: heads that are not stepped do not move, and project() of no heads is empty [holds]', () => {
  const orbit = build(BOX_640, PAIR);
  const before = orbit.project();
  assert.deepEqual(orbit.project(), before);
  orbit.step(0);
  assert.deepEqual(orbit.project(), before);
  assert.deepEqual(createOrbit(BOX_640).project(), []);
  const emptied = build(BOX_640, PAIR);
  emptied.setHeads([]);
  assert.deepEqual(emptied.project(), []);
});

test('law 11: heads that are not stepped do not move in the space either, and bodies() of no heads is empty', () => {
  const orbit = build(BOX_640, PAIR);
  const before = orbit.bodies().map((b) => ({ ...b }));
  const hub = { ...orbit.hub() };
  assert.deepEqual(orbit.bodies().map((b) => ({ ...b })), before);
  assert.deepEqual({ ...orbit.hub() }, hub);
  assert.deepEqual(createOrbit(BOX_640).bodies(), []);
});

// --- No word stays covered ---------------------------------------------------------------------------------------------------------------------

const GRID = 8;

/** Marks the grid points under any of the discs (strictly inside). `covered` is cols x rows. */
function cover(box: AreaBox, discs: readonly { x: number; y: number; r: number }[], covered: Uint8Array, cols: number, rows: number): void {
  covered.fill(0);
  for (const d of discs) {
    const i0 = Math.max(0, Math.ceil((d.x - d.r) / GRID)), i1 = Math.min(cols - 1, Math.floor((d.x + d.r) / GRID));
    const j0 = Math.max(0, Math.ceil((d.y - d.r) / GRID)), j1 = Math.min(rows - 1, Math.floor((d.y + d.r) / GRID));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * GRID - d.x, dy = j * GRID - d.y;
      if (dx * dx + dy * dy < d.r * d.r) covered[j * cols + i] = 1;
    }
  }
  void box;
}

function gridOf(box: AreaBox): { cols: number; rows: number } { return { cols: Math.floor(box.width / GRID) + 1, rows: Math.floor(box.height / GRID) + 1 }; }

function middleDiscs(orbit: Orbit): { x: number; y: number; r: number }[] {
  const mids = new Set(middleIds(orbit));
  return orbit.project().filter((p) => mids.has(p.id)).map((p) => ({ x: p.x, y: p.y, r: p.size * p.scale / 2 }));
}

test('no word stays covered: over any sweepSeconds every point of the area has a moment when no middle head is over it, for every suns (four rivals at suns 3 and 4 among the posts)', () => {
  const spans = 48; // seconds recorded: any window of sweepSeconds that starts in the first 16 of them is inside
  const posts: readonly [string, readonly HeadSpec[], number][] = [
    ['one planet', SINGLE, 2], ['a pair', PAIR, 2], ['a pair with suns 1', PAIR, 1], ['four rivals with suns 3', QUAD, 3], ['four rivals with suns 4', QUAD, 4],
  ];
  for (const box of BOXES) {
    const { cols, rows } = gridOf(box);
    for (const [name, heads, suns] of posts) {
      const orbit = build(box, heads, 1, withSuns(suns));
      settle(orbit);
      const covered = new Uint8Array(cols * rows);
      const last = new Float64Array(cols * rows); // the time of the last moment each point was clear, the start counting as one
      const worst = new Float64Array(cols * rows);
      const samples = Math.round(spans * 30);
      for (let s = 1; s <= samples; s++) {
        orbit.step(DT); orbit.step(DT);
        const t = s / 30;
        cover(box, middleDiscs(orbit), covered, cols, rows);
        for (let p = 0; p < covered.length; p++) if (covered[p] === 0) { worst[p] = Math.max(worst[p]!, t - last[p]!); last[p] = t; }
      }
      for (let p = 0; p < covered.length; p++) {
        worst[p] = Math.max(worst[p]!, spans - last[p]!);
        assert.ok(worst[p]! <= ORBIT.sweepSeconds + 1e-6, `${boxName(box)} ${name}: the point at ${(p % cols) * GRID}, ${Math.floor(p / cols) * GRID} stays covered for ${worst[p]!.toFixed(2)} s`);
      }
    }
  }
});

// --- Set-downs ---------------------------------------------------------------------------------------------------------------------------------

interface Placed { readonly shown: readonly ProjectedHead[]; readonly bodies: readonly Body[] }
function placedAt(orbit: Orbit, n: number): Placed {
  orbit.setDown(n);
  return { shown: orbit.project().map((p) => ({ ...p })), bodies: orbit.bodies().map((b) => ({ ...b })) };
}
const placeKey = (p: Placed) => ({
  shown: p.shown.map((s) => [s.id, s.x, s.y, s.scale, s.size, s.depth, s.rank]),
  bodies: p.bodies.map((b) => [b.id, b.X, b.Y, b.Z, b.size, b.middle]),
});

test('setDown: a set-down depends only on the seed, heads, box, settings and n, not on steps taken before', () => {
  for (const box of BOXES) {
    const fresh = build(box, PAIR, 4, withSuns(2));
    const worn = build(box, PAIR, 4, withSuns(2));
    advance(worn, 7.3);
    for (const n of [0, 1, 2, 5, 17]) {
      assert.deepEqual(placeKey(placedAt(worn, n)), placeKey(placedAt(fresh, n)), `${boxName(box)} n ${n}`);
    }
    const first = placeKey(placedAt(fresh, 3));
    placedAt(fresh, 9);
    assert.deepEqual(placeKey(placedAt(fresh, 3)), first, 'the same n again, after another');
  }
});

test('setDown: a set-down does not depend on a change history: the same heads and settings reached another way give the same places', () => {
  const direct = build(BOX_640, PAIR, 6, withSuns(2));
  const roundabout = build(BOX_640, [kind('x', 2), REACT], 6, withSuns(1));
  advance(roundabout, 3);
  roundabout.setHeads(PAIR);
  roundabout.setSettings({ suns: 2 });
  advance(roundabout, 3);
  for (const n of [0, 1, 4]) assert.deepEqual(placeKey(placedAt(roundabout, n)), placeKey(placedAt(direct, n)), `n ${n}`);
});

const SETDOWN_POSTS: readonly [string, readonly HeadSpec[]][] = [['SINGLE', SINGLE], ['PAIR', PAIR], ['QUAD', QUAD], ['LAW7', LAW7]];

test('setDown: in every set-down every head is inside the area', () => {
  for (const box of BOXES) for (const [name, heads] of SETDOWN_POSTS) for (const suns of [1, 2, 3, 4]) for (const seed of [1, 2]) {
    const orbit = build(box, heads, seed, withSuns(suns));
    for (let n = 0; n < 12; n++) checkInside(`${boxName(box)} ${name} suns ${suns} seed ${seed} n ${n}`, box, placedAt(orbit, n).shown);
  }
});

test('setDown: in every set-down no head\'s center is inside the disc of a head with a higher rank', () => {
  for (const box of BOXES) for (const [name, heads] of SETDOWN_POSTS) for (const suns of [1, 2, 3, 4]) for (const seed of [1, 2]) {
    const orbit = build(box, heads, seed, withSuns(suns));
    for (let n = 0; n < 12; n++) {
      const { shown } = placedAt(orbit, n);
      for (const lower of shown) for (const higher of shown) {
        if (higher.rank <= lower.rank) continue;
        const d = Math.hypot(lower.x - higher.x, lower.y - higher.y);
        assert.ok(d >= higher.size * higher.scale / 2 - 1e-6, `${boxName(box)} ${name} suns ${suns} seed ${seed} n ${n}: ${lower.id}'s center is ${d.toFixed(1)} from ${higher.id}, inside its disc of radius ${(higher.size * higher.scale / 2).toFixed(1)}`);
      }
    }
  }
});

test('setDown: bodies() gives each head the pace it would have moving there, more than 0 on a post of two or more heads', () => {
  for (const box of BOXES) for (const [name, heads] of SETDOWN_POSTS) for (const suns of [1, 2, 4]) {
    const orbit = build(box, heads, 1, withSuns(suns));
    for (let n = 0; n < 8; n++) {
      for (const b of placedAt(orbit, n).bodies) {
        assert.ok(Number.isFinite(b.pace) && b.pace > 0, `${boxName(box)} ${name} suns ${suns} n ${n}: ${b.id} pace ${b.pace}`);
        if (!b.middle) assert.ok(b.pace <= ORBIT.mostSpeed * (1 + 1e-9), `${boxName(box)} ${name} suns ${suns} n ${n}: ${b.id} pace ${b.pace} passes mostSpeed`);
      }
    }
  }
  const two = build(BOX_640, [kind('a', 3), kind('b', 1)]);
  for (const b of placedAt(two, 0).bodies) assert.ok(b.pace > 0, 'two heads');
});

test('setDown: for every suns and any n, every point is clear of the middle heads\' discs in one of set-downs n to n + 3 (one planet and a pair at suns 1 and 2, four rivals at suns 3 and 4)', () => {
  const ns = [...Array.from({ length: 12 }, (_, i) => i), 40, 41, 97, 98, 99, 100];
  for (const box of BOXES) {
    const { cols, rows } = gridOf(box);
    const posts: readonly [string, readonly HeadSpec[], number][] = [['SINGLE', SINGLE, 1], ['SINGLE', SINGLE, 2], ['PAIR', PAIR, 1], ['PAIR', PAIR, 2], ['QUAD', QUAD, 3], ['QUAD', QUAD, 4]];
    for (const [name, heads, suns] of posts) for (const seed of [1, 3]) {
      const orbit = build(box, heads, seed, withSuns(suns));
      const clear = new Map<number, Uint8Array>();
      const covered = new Uint8Array(cols * rows);
      const clearOf = (n: number): Uint8Array => {
        let c = clear.get(n);
        if (!c) {
          orbit.setDown(n);
          cover(box, middleDiscs(orbit), covered, cols, rows);
          c = covered.map((v) => 1 - v);
          clear.set(n, c);
        }
        return c;
      };
      for (const n of ns) {
        const four = [0, 1, 2, 3].map((k) => clearOf(n + k));
        for (let p = 0; p < cols * rows; p++) {
          assert.ok(four.some((c) => c[p] === 1), `${boxName(box)} ${name} suns ${suns} seed ${seed}: the point at ${(p % cols) * GRID}, ${Math.floor(p / cols) * GRID} is covered in set-downs ${n} to ${n + 3}`);
        }
      }
    }
  }
});
