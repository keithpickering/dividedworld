/**
 * Heads Will Roll's orbit, the builder's own tests (docs/plans/2026-12-13-heads-will-roll-gravity-plan.md, Task 1): what the acceptance pack leaves to the
 * build. Here: a glide that chains, the wide box where a glide would be too fast, a resize that places at once, a box that is set again unchanged (nobody
 * moves) or by a fraction of a px (nothing differs), a box that is not a number or absurdly large, a set-down that survives a change and leaves without a
 * jump, one on very many kinds that is quick, the roll's cap, a degenerate box, a change that changes nothing moving nobody, a pair of close rivals that clears every point on the clock and
 * through four set-downs, three or four rivals that do the same because the middle holds only as many as the box can clear (#1706), a middle spaced
 * only as wide as clears, a remembered middle that is the middle searched afresh (after other boxes and moon counts, in another box with the same
 * planet size, and for a planet renamed at the same counts), and rivals that cannot be apart inside the space left out of the middle. Each test names
 * the defect it is for.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/heads-will-roll/orbit.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ORBIT, createOrbit, planetSize, type AreaBox, type HeadSpec, type Orbit, type ProjectedHead } from './orbit.ts';

const DT = 1 / 60;
/** The bench's six kinds (an Overreaction among them) and the React head: the heads of a busy post. */
const BUSY: readonly HeadSpec[] = [
  { id: 'laugh', count: 14 }, { id: 'fire', count: 6 }, { id: 'clap', count: 3 }, { id: 'roll', count: 2 }, { id: 'skull', count: 1 },
  { id: 'pizza', count: 4, local: true }, { id: 'react', count: 0, react: true },
];
/** Boxes a viewer might read a post in: a phone, a wide one, the smallest the laws hold for, a short wide one, and a tall one. */
const BOXES: readonly AreaBox[] = [{ width: 320, height: 200 }, { width: 900, height: 420 }, { width: 240, height: 120 }, { width: 1100, height: 300 }, { width: 640, height: 900 }];

const half = (h: ProjectedHead) => h.size * h.scale / 2;
const inside = (h: ProjectedHead, box: AreaBox) => h.x - half(h) >= -1e-6 && h.x + half(h) <= box.width + 1e-6 && h.y - half(h) >= -1e-6 && h.y + half(h) <= box.height + 1e-6;

function run(o: Orbit, seconds: number, each: (frame: number) => void = () => {}): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) { o.step(DT); each(i); }
}

/** Steps for `seconds`, holding every head to the box and to `mostGlide` a step, from wherever the heads stand now. */
function watch(o: Orbit, box: AreaBox, seconds: number, label: string): void {
  let before = new Map(o.project().map((h) => [h.id, h]));
  run(o, seconds, () => {
    for (const h of o.project()) {
      assert.ok(inside(h, box), `${label}: ${h.id} left the area at ${h.x.toFixed(1)}, ${h.y.toFixed(1)}`);
      const was = before.get(h.id);
      if (was) assert.ok(Math.hypot(h.x - was.x, h.y - was.y) <= ORBIT.mostGlide + 1e-6, `${label}: ${h.id} jumped ${Math.hypot(h.x - was.x, h.y - was.y).toFixed(1)} px in a step`);
    }
    before = new Map(o.project().map((h) => [h.id, h]));
  });
}

test('a head reports its own speed in widths a second: none before it moves, and at most a moon\'s fastest over the smallest head after', () => {
  const o = createOrbit({ width: 900, height: 420 }, { seed: 6 });
  o.setHeads(BUSY);
  assert.ok(o.project().every((h) => h.speed === 0), 'before it moves a head has no speed');
  run(o, 5);
  assert.ok(o.project().every((h) => h.speed > 0 && h.speed < ORBIT.mostSpeed / ORBIT.least), 'a head that moves reports a speed, at most a moon\'s fastest over the smallest head');
});

for (const box of BOXES) {
  test(`${box.width} x ${box.height}: a busy post for a minute stays inside, never jumps, and the roll never outruns its cap`, () => {
    const o = createOrbit(box, { seed: 7 });
    o.setHeads(BUSY);
    const cap = ORBIT.defaults.mostTurns * 2 * Math.PI;
    let before = new Map(o.project().map((h) => [h.id, h]));
    let worstTurn = 0;
    run(o, 60, () => {
      for (const h of o.project()) {
        assert.ok(inside(h, box), `${h.id} left the area`);
        worstTurn = Math.max(worstTurn, Math.abs(h.angle - before.get(h.id)!.angle) / DT);
      }
      before = new Map(o.project().map((h) => [h.id, h]));
    });
    assert.ok(worstTurn <= cap * 1.0001, `a head turned ${worstTurn.toFixed(2)} rad/s against a cap of ${cap.toFixed(2)}`);
  });
}

test('a degenerate box (none, a line, a speck) draws every head at a finite place, and a box that appears later places them at once', () => {
  for (const box of [{ width: 0, height: 0 }, { width: 300, height: 0 }, { width: 0, height: 300 }, { width: 5, height: 5 }]) {
    const o = createOrbit(box, { seed: 2 });
    o.setHeads(BUSY);
    run(o, 3);
    for (const h of o.project()) for (const v of [h.x, h.y, h.scale, h.angle, h.speed, h.depth]) assert.ok(Number.isFinite(v), `${box.width}x${box.height}: ${h.id} has a non-finite number`);
  }
  const o = createOrbit({ width: 0, height: 0 }, { seed: 2 });
  o.setHeads(BUSY);
  run(o, 1);
  o.setBox({ width: 640, height: 250 });
  assert.ok(o.project().every((h) => inside(h, { width: 640, height: 250 })), 'inside the box the moment it is measured');
});

test('heads that change every third of a second chain from where they are: nobody jumps, nobody leaves the box (a glide never restarts from a path not reached)', () => {
  for (const box of BOXES) {
    const o = createOrbit(box, { seed: 12 });
    o.setHeads([{ id: 'a', count: 9 }, { id: 'b', count: 6 }, { id: 'c', count: 2 }, { id: 'react', count: 0, react: true }]);
    run(o, 2);
    for (let round = 0; round < 24; round++) {
      const heads: HeadSpec[] = [{ id: 'a', count: round % 3 === 0 ? 3 : 9 }, { id: 'b', count: round % 2 === 0 ? 9 : 2 }, { id: 'c', count: 1 + (round % 5) }, { id: 'react', count: 0, react: true }];
      if (round % 4 === 1) heads.push({ id: 'd', count: 8 });
      o.setHeads(heads);
      o.setSettings({ suns: 1 + (round % 4) });
      watch(o, box, 0.3, `${box.width}x${box.height} round ${round}`);
    }
  }
});

test('a glide lasts about settleSeconds and ends on the path (what is drawn is the path, to the pixel, after it)', () => {
  const box = { width: 640, height: 250 };
  const o = createOrbit(box, { seed: 3 });
  o.setHeads([{ id: 'a', count: 9 }, { id: 'b', count: 2 }, { id: 'react', count: 0, react: true }]);
  run(o, 3);
  o.setHeads([{ id: 'b', count: 9 }, { id: 'a', count: 2 }, { id: 'react', count: 0, react: true }]);
  const start = new Map(o.project().map((h) => [h.id, { x: h.x, y: h.y }]));
  run(o, 0.4);
  assert.ok(o.project().some((h) => Math.hypot(h.x - start.get(h.id)!.x, h.y - start.get(h.id)!.y) > 1), 'the heads are on their way');
  run(o, ORBIT.settleSeconds + 0.2);
  // Past the glide, a second run that had the same heads from the start is at the same places.
  const fresh = createOrbit(box, { seed: 3 });
  fresh.setHeads([{ id: 'b', count: 9 }, { id: 'a', count: 2 }, { id: 'react', count: 0, react: true }]);
  run(fresh, 3);
  run(fresh, 0.4 + ORBIT.settleSeconds + 0.2);
  for (const h of o.project()) {
    const g = fresh.project().find((x) => x.id === h.id)!;
    assert.ok(Math.hypot(h.x - g.x, h.y - g.y) < 1e-6, `${h.id} is ${Math.hypot(h.x - g.x, h.y - g.y).toFixed(3)} px off its path after the glide`);
  }
});

test('a change that changes nothing (the same heads again, a setting that is not the orbit\'s) moves nobody and starts no glide', () => {
  const a = createOrbit({ width: 640, height: 250 }, { seed: 8 }), b = createOrbit({ width: 640, height: 250 }, { seed: 8 });
  a.setHeads(BUSY); b.setHeads(BUSY);
  run(a, 2); run(b, 2);
  for (let i = 0; i < 20; i++) { a.setHeads(BUSY.map((h) => ({ ...h }))); a.setSettings({ mostTurns: ORBIT.defaults.mostTurns }); run(a, 0.1); run(b, 0.1); }
  assert.deepEqual(a.bodies(), b.bodies());
  assert.deepEqual(a.project().map((h) => [h.x, h.y]), b.project().map((h) => [h.x, h.y]));
});

test('in the widest, shortest box a glide across the whole width is held to mostGlide a step, and still ends (a chase, not a jump)', () => {
  const box = { width: 1100, height: 300 };
  let worst = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const o = createOrbit(box, { seed });
    o.setHeads(BUSY);
    run(o, 2);
    let before = new Map(o.project().map((h) => [h.id, h]));
    o.setHeads([{ id: 'skull', count: 20 }, { id: 'fire', count: 15 }, { id: 'laugh', count: 1 }, { id: 'react', count: 0, react: true }]);
    run(o, 3, () => {
      for (const h of o.project()) { worst = Math.max(worst, Math.hypot(h.x - before.get(h.id)!.x, h.y - before.get(h.id)!.y)); assert.ok(inside(h, box)); }
      before = new Map(o.project().map((h) => [h.id, h]));
    });
  }
  assert.ok(worst <= ORBIT.mostGlide + 1e-6, `a head moved ${worst.toFixed(2)} px in a step`);
  assert.ok(worst > 3, 'and the glide did move heads');
});

test('a resize places every head at once, inside the new box, and the next step is held from there', () => {
  const o = createOrbit({ width: 320, height: 200 }, { seed: 4 });
  o.setHeads(BUSY);
  run(o, 2);
  for (const box of [{ width: 1100, height: 300 }, { width: 240, height: 120 }, { width: 640, height: 900 }]) {
    o.setBox(box);
    assert.ok(o.project().every((h) => inside(h, box)), `at once inside ${box.width}x${box.height}`);
    watch(o, box, 1, `after resizing to ${box.width}x${box.height}`);
  }
});

test('a head that leaves the post is gone at once and a head that joins starts on its path, not out of nowhere', () => {
  const box = { width: 640, height: 250 };
  const o = createOrbit(box, { seed: 6 });
  o.setHeads(BUSY);
  run(o, 2);
  o.setHeads(BUSY.slice(1));
  assert.equal(o.project().some((h) => h.id === 'laugh'), false);
  o.setHeads([...BUSY, { id: 'new', count: 5 }]);
  const fresh = o.project().find((h) => h.id === 'new')!;
  assert.ok(inside(fresh, box));
  const body = o.bodies().find((b) => b.id === 'new')!;
  assert.ok(body.near > 0 && body.far >= body.near);
});

test('a set-down survives a change of heads (the same n, the new heads) and leaving it glides rather than jumps', () => {
  const box = { width: 640, height: 250 };
  const o = createOrbit(box, { seed: 9 });
  o.setHeads(BUSY);
  o.setDown(5);
  const heads = [...BUSY.slice(0, 5), { id: 'react', count: 0, react: true }];
  o.setHeads(heads);
  const direct = createOrbit(box, { seed: 9 });
  direct.setHeads(heads);
  direct.setDown(5);
  assert.deepEqual(o.project().map((h) => [h.id, h.x, h.y, h.rank]), direct.project().map((h) => [h.id, h.x, h.y, h.rank]), 'the new heads are set down in their place 5');
  // Heads that are not stepped do not move in a set-down, and the first step after it moves nobody more than mostGlide.
  const before = o.project();
  assert.deepEqual(o.project(), before);
  watch(o, box, 3, 'leaving a set-down');
});

test('successive set-downs differ, and the bodies show the set-down\'s places, not the clock\'s', () => {
  const box = { width: 640, height: 250 };
  const o = createOrbit(box, { seed: 2 });
  o.setHeads(BUSY);
  run(o, 11);
  o.setDown(0);
  const first = o.project().map((h) => [h.x, h.y]);
  o.setDown(1);
  const second = o.project().map((h) => [h.x, h.y]);
  assert.notDeepEqual(first, second);
  const body = o.bodies().find((b) => b.id === 'laugh')!;
  const shown = o.project().find((h) => h.id === 'laugh')!;
  assert.ok(Math.abs(shown.x - (box.width / 2 + body.X * shown.scale)) < 1e-6, 'the screen and the space agree about where the planet stands');
});

test('the planet is the same size at any count so long as it is the heaviest, and a lone moon is never in the middle while a kind is on the post', () => {
  const o = createOrbit({ width: 640, height: 250 }, { seed: 1 });
  for (const count of [1, 4, 40]) {
    o.setHeads([{ id: 'a', count }, { id: 'react', count: 0, react: true }]);
    const bodies = o.bodies();
    assert.equal(bodies.find((b) => b.id === 'a')!.size, planetSize({ width: 640, height: 250 }));
    assert.equal(bodies.find((b) => b.id === 'react')!.middle, false);
  }
});

test('setting the box it already has changes nothing: a glide under way is not cut and nobody snaps (an equal box is not a resize)', () => {
  const box = { width: 640, height: 250 };
  const first = [{ id: 'a', count: 9 }, { id: 'b', count: 2 }, { id: 'react', count: 0, react: true }];
  const second = [{ id: 'b', count: 9 }, { id: 'a', count: 2 }, { id: 'react', count: 0, react: true }];
  const make = (): Orbit => { const o = createOrbit(box, { seed: 3 }); o.setHeads(first); run(o, 3); o.setHeads(second); run(o, 0.3); return o; };
  const touched = make(), twin = make();
  const before = touched.project();
  touched.setBox({ ...box });
  assert.deepEqual(touched.project().map((h) => [h.x, h.y]), before.map((h) => [h.x, h.y]), 'nobody moved at the call');
  touched.step(DT); twin.step(DT);
  for (const h of touched.project()) {
    const was = before.find((x) => x.id === h.id)!;
    assert.ok(Math.hypot(h.x - was.x, h.y - was.y) <= ORBIT.mostGlide + 1e-6, `${h.id} jumped in the step after`);
  }
  run(touched, ORBIT.settleSeconds); run(twin, ORBIT.settleSeconds);
  assert.deepEqual(touched.project().map((h) => [h.x, h.y]), twin.project().map((h) => [h.x, h.y]), 'and the glide ends where it would have');
});

test('a box that differs by a fraction of a px is the same box (a resize drag does not make new cameras)', () => {
  const a = createOrbit({ width: 640, height: 250 }, { seed: 5 }), b = createOrbit({ width: 640.2, height: 249.7 }, { seed: 5 });
  a.setHeads(BUSY); b.setHeads(BUSY);
  run(a, 1); run(b, 1);
  assert.deepEqual(a.project(), b.project());
  const c = createOrbit({ width: 640, height: 250 }, { seed: 5 });
  c.setHeads(BUSY);
  c.setBox({ width: 640.4, height: 250.4 });
  run(c, 1);
  assert.deepEqual(a.project().map((h) => [h.x, h.y]), c.project().map((h) => [h.x, h.y]), 'at once or by setBox alike');
});

test('a box that is not a number, is infinite, negative or absurdly large draws every head at a finite place and throws nothing', () => {
  const sizes = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -50, 1e9];
  for (const v of sizes) for (const box of [{ width: v, height: 250 }, { width: 640, height: v }, { width: v, height: v }]) {
    const label = `${box.width} x ${box.height}`;
    const check = (o: Orbit): void => {
      for (const h of o.project()) for (const n of [h.x, h.y, h.scale, h.angle, h.speed, h.depth, h.size]) assert.ok(Number.isFinite(n), `${label}: ${h.id} has a non-finite number`);
    };
    const made = createOrbit(box, { seed: 2 });
    made.setHeads(BUSY);
    run(made, 1);
    check(made);
    made.setDown(0); check(made);
    const resized = createOrbit({ width: 640, height: 250 }, { seed: 2 });
    resized.setHeads(BUSY);
    resized.setBox(box);
    check(resized);
    run(resized, 1); check(resized);
    resized.setDown(3); check(resized);
  }
});

test('a set-down whose search runs to its bound does a few times the work of one whose search is over at once, one on very many kinds about what one on a few does, each is deterministic, and every head is drawn at a finite place', () => {
  /* The work is counted, not timed, so a loaded or instrumented machine cannot move it: every distance the set-down measures between two heads' places
     (the search's unit of work: each option it checks against another) goes through Math.hypot, so the calls to it during four set-downs, per set-down,
     are the work. (A clock was tried and flaked: on a loaded machine a trial under a millisecond slips between the preemptions a longer one takes, and
     the ratio of two trials drifted from 6 to 16.) The planet is alone (suns 1), so the moons are all the search has to place.

     The reference is 8 kinds in a phone's box (320 x 200), where the search finds a set at once whatever its bound: about 9180 a set-down with the bound,
     without it (WORK_MOST Infinity), at ten times it, or with commit 3f4cc7404's search (12000 nodes, every moon searched) alike. The same 8 kinds in the
     smallest box (240 x 120) search until the bound stops them: bounded, about 75760, about 8 times the reference; at ten times the bound about 67 times;
     unbounded, or with 3f4cc7404's search, about 167. The bound, 20 times, sits between. 40 kinds there do about 239570, about 3 times 8; without the bound a
     set-down on them did not finish in five minutes, so they are counted only once the 8 have shown the bound holds. */
  const make = (kinds: number, box: AreaBox): Orbit => {
    const o = createOrbit(box, { seed: 1, settings: { suns: 1 } });
    o.setHeads(Array.from({ length: kinds }, (_, i) => ({ id: `k${i}`, count: 40 - i })));
    o.setDown(0);
    return o;
  };
  const tight = { width: 240, height: 120 }, phone = { width: 320, height: 200 };
  const workOf = (o: Orbit): number => {
    const hypot = Math.hypot;
    let calls = 0;
    Math.hypot = (...v: number[]): number => { calls += 1; return hypot(...v); };
    try { for (const n of [1, 2, 3, 4]) o.setDown(n); } finally { Math.hypot = hypot; }
    return calls / 4;
  };
  const quick = workOf(make(8, phone)), bounded = workOf(make(8, tight));
  /* The search's own distances are most of the count: about 9180 in the quick set-down, where the rest of a set-down calls Math.hypot a few times. A
     search that stopped using Math.hypot would leave a handful, and this says so rather than blaming the bound. */
  assert.ok(quick > 1000, `the count measures the search: 8 kinds at 320 x 200 did only ${quick} Math.hypot calls, so the search no longer measures its distances with it, and this test must count its work another way`);
  assert.ok(bounded > 2 * quick, `the count measures the search: 8 kinds at 240 x 120 did ${bounded} against ${quick} at 320 x 200 (a count that no longer sees the search's distances proves nothing)`);
  assert.ok(bounded < 20 * quick, `a set-down on 8 kinds at 240 x 120 did ${bounded} against ${quick} at 320 x 200, whose search is over at once`);
  const many = workOf(make(40, tight));
  assert.ok(many < 8 * bounded, `a set-down on 40 kinds did ${many} against ${bounded} on 8`);
  const o = make(40, tight);
  workOf(o);
  assert.ok(o.project().every((h) => Number.isFinite(h.x) && Number.isFinite(h.y)));
  const again = make(40, tight);
  again.setDown(4);
  assert.deepEqual(again.project(), o.project());
});

// --- The look of the system: spread, opening and middle -----------------------------------------------------------------------------------------

/** The boxes of the look tests: the test boxes of the laws, and 640 x 360, where a 192 px planet leaves the least room for its moons. */
const LOOK_BOXES: readonly AreaBox[] = [...BOXES, { width: 640, height: 360 }];

test('moons spread: far points differ from one moon to the next (by at least 3 px), and the outermost reaches 45% of the half width, in every box (a squeezed system is one far point)', () => {
  for (const box of LOOK_BOXES) for (const seed of [1, 2, 3, 4]) {
    const o = createOrbit(box, { seed });
    o.setHeads(BUSY);
    run(o, 2);
    const fars = o.bodies().filter((b) => !b.middle).map((b) => b.far);
    for (let i = 0; i + 1 < fars.length; i++) assert.ok(fars[i + 1]! - fars[i]! >= 3, `${box.width}x${box.height} seed ${seed}: far ${fars[i + 1]!.toFixed(1)} follows ${fars[i]!.toFixed(1)}`);
    assert.ok(Math.max(...fars) >= 0.45 * (box.width / 2), `${box.width}x${box.height} seed ${seed}: the outermost far ${Math.max(...fars).toFixed(1)} is under 45% of ${box.width / 2}`);
  }
});

/** What a busy post draws for three trips of the middle: the mean of every head's drawn center, and how far down the box the outermost moon (the React head) goes, as a share of what it could. */
function lookOf(box: AreaBox, seed: number, heads: readonly HeadSpec[] = BUSY, suns?: number): { meanX: number; meanY: number; opened: number } {
  const o = createOrbit(box, suns === undefined ? { seed } : { seed, settings: { suns } });
  o.setHeads(heads);
  let sx = 0, sy = 0, n = 0, lo = Infinity, hi = -Infinity, size = 0;
  run(o, 3 * ORBIT.sweepSeconds, () => {
    for (const h of o.project()) {
      sx += h.x; sy += h.y; n++;
      if (h.react) { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); size = half(h) * 2; }
    }
  });
  return { meanX: sx / n - box.width / 2, meanY: sy / n - box.height / 2, opened: (hi - lo) / (box.height - size) };
}

test('the disc is opened: the outermost moon\'s drawn path uses a share of the height the box leaves it, as much as the planet\'s room above and below allows', () => {
  // What the tilt takes while the planet-sized fit holds (law 8): a share of (height less the moon), by box. Each is the least measured over the seeds, less a margin
  // (not derived), and each is above what a flat disc drew (the old 0.17 to 0.24 in the short boxes; 1100x300 reached 0.24 at most).
  const least = new Map([['320x200', 0.35], ['640x250', 0.27], ['640x360', 0.3], ['900x420', 0.27], ['1100x300', 0.25], ['640x900', 0.29], ['240x120', 0.3]]);
  for (const box of LOOK_BOXES) for (const seed of [1, 2, 3, 4]) {
    const { opened } = lookOf(box, seed);
    assert.ok(opened >= least.get(`${box.width}x${box.height}`)!, `${box.width}x${box.height} seed ${seed}: the outermost moon's path uses ${(opened * 100).toFixed(0)}% of its room`);
  }
});

test('the system is centered: what is drawn averages to the box\'s middle, within 8 px across and 6 px down, whatever the seed (not in a blob to one side)', () => {
  for (const box of LOOK_BOXES) for (const seed of [1, 2, 3, 4]) {
    const { meanX, meanY } = lookOf(box, seed);
    assert.ok(Math.abs(meanX) <= 8, `${box.width}x${box.height} seed ${seed}: the mean center is ${meanX.toFixed(1)} px off across`);
    assert.ok(Math.abs(meanY) <= 6, `${box.width}x${box.height} seed ${seed}: the mean center is ${meanY.toFixed(1)} px off down`);
  }
});

test('the system is centered with 2 suns on rival kinds too (centering is exact only for fewer than 3 middle heads: a row of 3 or more on one ellipse has a mean offset the moons cannot all cancel), within the same 8 px and 6 px', () => {
  const rivals: readonly HeadSpec[] = [
    { id: 'laugh', count: 9 }, { id: 'fire', count: 8 }, { id: 'clap', count: 8 }, { id: 'roll', count: 7 }, { id: 'skull', count: 6 }, { id: 'react', count: 0, react: true },
  ];
  for (const suns of [2]) for (const box of LOOK_BOXES) for (const seed of [1, 2, 3, 4]) {
    const { meanX, meanY } = lookOf(box, seed, rivals, suns);
    assert.ok(Math.abs(meanX) <= 8, `${suns} suns ${box.width}x${box.height} seed ${seed}: the mean center is ${meanX.toFixed(1)} px off across`);
    assert.ok(Math.abs(meanY) <= 6, `${suns} suns ${box.width}x${box.height} seed ${seed}: the mean center is ${meanY.toFixed(1)} px off down`);
  }
});

test('a taller box opens the disc further: the same system draws a path more than twice as tall in 640 x 900 as in 640 x 360', () => {
  const tallest = (box: AreaBox): number => {
    const o = createOrbit(box, { seed: 5 });
    o.setHeads(BUSY);
    let lo = Infinity, hi = -Infinity;
    run(o, 60, () => { for (const h of o.project()) { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); } });
    return hi - lo;
  };
  assert.ok(tallest({ width: 640, height: 900 }) > 2 * tallest({ width: 640, height: 360 }));
});

// --- A pair of close rivals clears every word --------------------------------------------------------------------------------------------------

/** The acceptance pack's measure: an 8 px grid, and a point is covered when it is strictly inside a middle head's drawn disc. */
const GRID = 8;
const gridOf = (box: AreaBox) => ({ cols: Math.floor(box.width / GRID) + 1, rows: Math.floor(box.height / GRID) + 1 });

function coverOf(o: Orbit, box: AreaBox, covered: Uint8Array): void {
  const { cols, rows } = gridOf(box);
  const mids = new Set(o.bodies().filter((b) => b.middle).map((b) => b.id));
  covered.fill(0);
  for (const p of o.project()) {
    if (!mids.has(p.id)) continue;
    const r = p.size * p.scale / 2;
    const i0 = Math.max(0, Math.ceil((p.x - r) / GRID)), i1 = Math.min(cols - 1, Math.floor((p.x + r) / GRID));
    const j0 = Math.max(0, Math.ceil((p.y - r) / GRID)), j1 = Math.min(rows - 1, Math.floor((p.y + r) / GRID));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * GRID - p.x, dy = j * GRID - p.y;
      if (dx * dx + dy * dy < r * r) covered[j * cols + i] = 1;
    }
  }
}

/** Boxes and pairs of the sweep: a planet of 9 and a rival from 0.6 of its mass to an equal one, with the moons of a busy post. */
const PAIR_BOXES: readonly AreaBox[] = [{ width: 320, height: 200 }, { width: 640, height: 250 }, { width: 640, height: 360 }, { width: 1100, height: 300 }, { width: 640, height: 900 }];
const pairOf = (rival: number): HeadSpec[] => [
  { id: 'a', count: 9 }, { id: 'b', count: rival }, { id: 'c', count: 3 }, { id: 'd', count: 2 }, { id: 'e', count: 1 }, { id: 'react', count: 0, react: true },
];

/** The points that stay covered by a middle head for longer than `sweepSeconds` over 48 s of the clock, from a settled orbit (the acceptance pack's measure). */
function stuckOnTheClock(o: Orbit, box: AreaBox): string[] {
  const { cols, rows } = gridOf(box);
  run(o, ORBIT.settleSeconds + DT);
  const covered = new Uint8Array(cols * rows), last = new Float64Array(cols * rows), worst = new Float64Array(cols * rows);
  const spans = 48;
  for (let s = 1; s <= spans * 30; s++) {
    o.step(DT); o.step(DT);
    coverOf(o, box, covered);
    for (let p = 0; p < covered.length; p++) if (covered[p] === 0) { worst[p] = Math.max(worst[p]!, s / 30 - last[p]!); last[p] = s / 30; }
  }
  const stuck: string[] = [];
  for (let p = 0; p < covered.length; p++) if (Math.max(worst[p]!, spans - last[p]!) > ORBIT.sweepSeconds + 1e-6) stuck.push(`${(p % cols) * GRID},${Math.floor(p / cols) * GRID}`);
  return stuck;
}

/** How many point-windows stay covered by a middle head through four set-downs in a row, from each of `ns`, and the first of them. */
function stuckThroughSetDowns(o: Orbit, box: AreaBox, ns: readonly number[]): { stuck: number; first: string } {
  const { cols, rows } = gridOf(box);
  const clear = new Map<number, Uint8Array>();
  const covered = new Uint8Array(cols * rows);
  const clearOf = (n: number): Uint8Array => {
    let c = clear.get(n);
    if (!c) { o.setDown(n); coverOf(o, box, covered); c = covered.map((v) => 1 - v); clear.set(n, c); }
    return c;
  };
  let stuck = 0, first = '';
  for (const n of ns) {
    const four = [0, 1, 2, 3].map((k) => clearOf(n + k));
    for (let p = 0; p < cols * rows; p++) if (!four.some((c) => c[p] === 1)) { stuck++; first ||= `${(p % cols) * GRID},${Math.floor(p / cols) * GRID} in ${n} to ${n + 3}`; }
  }
  return { stuck, first };
}

test('a pair of close rivals (a rival of 6, 7, 8 or 9 to a planet of 9) clears every point within sweepSeconds, in every box (the pair\'s spacing reasoned in the flat, not as drawn, left a strip between them covered for good)', () => {
  for (const box of PAIR_BOXES) for (const rival of [6, 7, 8, 9]) for (const seed of [1, 3]) {
    const o = createOrbit(box, { seed, settings: { suns: 2 } });
    o.setHeads(pairOf(rival));
    const stuck = stuckOnTheClock(o, box);
    assert.equal(stuck.length, 0, `${box.width}x${box.height} 9 and ${rival} seed ${seed}: ${stuck.length} points stay covered, e.g. ${stuck.slice(0, 3).join(' ')}`);
  }
});

test('a pair of close rivals (6, 7, 8 or 9 to 9) leaves no point covered through four set-downs in a row, in every box', () => {
  for (const box of PAIR_BOXES) for (const rival of [6, 7, 8, 9]) for (const seed of [1, 3]) {
    const o = createOrbit(box, { seed, settings: { suns: 2 } });
    o.setHeads(pairOf(rival));
    const { stuck, first } = stuckThroughSetDowns(o, box, [0, 1, 2, 3, 4, 5, 6, 7, 40, 97]);
    assert.equal(stuck, 0, `${box.width}x${box.height} 9 and ${rival} seed ${seed}: ${stuck} point-windows covered through four set-downs, e.g. ${first}`);
  }
});

/** Posts of three and four rivals (each at least 0.6 of the heaviest), with the moons of a busy post: #1706. */
const RIVAL_POSTS: readonly (readonly [string, readonly HeadSpec[]])[] = [[9, 9, 8, 8], [10, 9, 8, 7]].map((counts) => [
  counts.join(', '),
  [...counts.map((count, i) => ({ id: 'abcd'[i]!, count })), { id: 'e', count: 2 }, { id: 'f', count: 1 }, { id: 'react', count: 0, react: true }],
] as const);
/** The pair's boxes, the laws' 640 x 900, and a wide one. */
const RIVAL_BOXES: readonly AreaBox[] = [...PAIR_BOXES, { width: 900, height: 420 }];

test('three or four rivals with suns 3 or 4 clear every point within sweepSeconds, in every box: the middle holds only as many as the box can clear (#1706: three or four heads on one ellipse left large regions covered for good)', () => {
  for (const box of RIVAL_BOXES) for (const [name, heads] of RIVAL_POSTS) for (const suns of [3, 4]) for (const seed of [1, 3]) {
    const o = createOrbit(box, { seed, settings: { suns } });
    o.setHeads(heads);
    const stuck = stuckOnTheClock(o, box);
    assert.equal(stuck.length, 0, `${box.width}x${box.height} ${name} suns ${suns} seed ${seed}: ${stuck.length} points stay covered, e.g. ${stuck.slice(0, 3).join(' ')}`);
  }
});

test('three or four rivals with suns 3 or 4 leave no point covered through four set-downs in a row, in every box (#1706)', () => {
  for (const box of RIVAL_BOXES) for (const [name, heads] of RIVAL_POSTS) for (const suns of [3, 4]) for (const seed of [1, 3]) {
    const o = createOrbit(box, { seed, settings: { suns } });
    o.setHeads(heads);
    const { stuck, first } = stuckThroughSetDowns(o, box, [0, 1, 2, 3, 4, 5, 6, 7, 40, 97]);
    assert.equal(stuck, 0, `${box.width}x${box.height} ${name} suns ${suns} seed ${seed}: ${stuck} point-windows covered through four set-downs, e.g. ${first}`);
  }
});

test('the middle a box caps is still the heaviest first in byMass order, never more than suns, and at least the planet (#1706)', () => {
  for (const box of RIVAL_BOXES) for (const [name, heads] of RIVAL_POSTS) for (const suns of [1, 2, 3, 4]) {
    const o = createOrbit(box, { seed: 1, settings: { suns } });
    o.setHeads(heads);
    const mids = o.bodies().filter((b) => b.middle).map((b) => b.id);
    assert.ok(mids.length >= 1 && mids.length <= suns, `${box.width}x${box.height} ${name} suns ${suns}: ${mids.length} in the middle`);
    assert.deepEqual(mids, ['a', 'b', 'c', 'd'].slice(0, mids.length), `${box.width}x${box.height} ${name} suns ${suns}: the heaviest first`);
  }
});

/** A post of a planet of 9, the given rivals, and the moons of a busy post. */
const rivalsOf = (counts: readonly number[]): HeadSpec[] => [
  ...counts.map((count, i) => ({ id: 'abcd'[i]!, count })), { id: 'e', count: 2 }, { id: 'f', count: 1 }, { id: 'react', count: 0, react: true },
];
const farOf = (o: Orbit, middle: boolean): number[] => o.bodies().filter((b) => b.middle === middle).map((b) => b.far);

test('a pair that has to be spaced wider is spaced only as wide as clears: its far points stay inside the first moon\'s (a search that gave up and took the space\'s bound put the pair past its own moons: 251 against 204 at 640 x 250)', () => {
  for (const box of [{ width: 640, height: 250 }, { width: 900, height: 420 }, { width: 640, height: 360 }, { width: 1100, height: 300 }]) for (const counts of [[9, 8], [9, 9]]) for (const seed of [1, 3]) {
    const o = createOrbit(box, { seed, settings: { suns: 2 } });
    o.setHeads(rivalsOf(counts));
    const mid = Math.max(...farOf(o, true)), moon = farOf(o, false)[0]!;
    assert.ok(mid < moon, `${box.width}x${box.height} ${counts.join(' and ')} seed ${seed}: the pair reaches ${mid.toFixed(0)}, past the first moon's far ${moon.toFixed(0)}`);
  }
});

test('a row of three or four that has to be spaced wider is spaced only as wide as clears, well inside the space (the outermost moon of a pair reaches the space\'s edge, and a row that took it left its moons squeezed)', () => {
  // A pair's hub stays at the origin, so its outermost moon's far point is the space's own reach in that box.
  const reachOf = (box: AreaBox): number => { const o = createOrbit(box, { seed: 1, settings: { suns: 2 } }); o.setHeads(rivalsOf([9, 8])); return Math.max(...farOf(o, false)); };
  for (const box of [{ width: 640, height: 900 }, { width: 320, height: 200 }]) for (const counts of [[9, 9, 8, 8], [10, 9, 8, 7]]) for (const suns of [3, 4]) for (const seed of [1, 3]) {
    const o = createOrbit(box, { seed, settings: { suns } });
    o.setHeads(rivalsOf(counts));
    const mids = farOf(o, true);
    assert.ok(mids.length >= 3, `${box.width}x${box.height} ${counts.join(', ')} suns ${suns} seed ${seed}: the box holds a row (${mids.length} in the middle)`);
    const reach = reachOf(box), mid = Math.max(...mids);
    assert.ok(mid <= 0.95 * reach, `${box.width}x${box.height} ${counts.join(', ')} suns ${suns} seed ${seed}: the row reaches ${mid.toFixed(0)}, at the space's reach ${reach.toFixed(0)}`);
  }
});

test('a middle searched once and remembered is the middle searched afresh: an orbit taken through other boxes and moon counts sets down where a new one does', () => {
  const heads = rivalsOf([9, 9, 8, 8]);
  const moonChanged = heads.map((h) => (h.id === 'e' ? { ...h, count: 3 } : h));
  const box = { width: 640, height: 360 };
  for (const seed of [1, 3]) {
    const worn = createOrbit(box, { seed, settings: { suns: 4 } });
    worn.setHeads(heads);
    run(worn, 0.5);
    worn.setBox({ width: 900, height: 420 });
    worn.setHeads(moonChanged);
    run(worn, 0.5);
    worn.setBox(box);
    worn.setHeads(heads);
    worn.setSettings({ suns: 2 });
    worn.setSettings({ suns: 4 });
    for (const [at, now] of [[heads, heads], [moonChanged, moonChanged]] as const) {
      worn.setHeads(now);
      const fresh = createOrbit(box, { seed, settings: { suns: 4 } });
      fresh.setHeads(at);
      for (const n of [0, 1, 2, 3]) {
        worn.setDown(n); fresh.setDown(n);
        assert.deepEqual(worn.bodies(), fresh.bodies(), `seed ${seed} n ${n}`);
        assert.deepEqual(worn.project().map((h) => [h.id, h.x, h.y, h.size, h.scale]), fresh.project().map((h) => [h.id, h.x, h.y, h.size, h.scale]), `seed ${seed} n ${n}`);
      }
    }
  }
});

/** Whether `worn` sets down as an orbit made afresh with its box and heads does, at set-downs 0 to 3. */
function setsDownAsFresh(worn: Orbit, box: AreaBox, heads: readonly HeadSpec[], seed: number, suns: number, label: string): void {
  const fresh = createOrbit(box, { seed, settings: { suns } });
  fresh.setHeads(heads);
  for (const n of [0, 1, 2, 3]) {
    worn.setDown(n); fresh.setDown(n);
    assert.deepEqual(worn.bodies(), fresh.bodies(), `${label} n ${n}: the bodies (${worn.bodies().filter((b) => b.middle).length} in the middle, fresh ${fresh.bodies().filter((b) => b.middle).length})`);
    assert.deepEqual(worn.project().map((h) => [h.id, h.x, h.y, h.size, h.scale]), fresh.project().map((h) => [h.id, h.x, h.y, h.size, h.scale]), `${label} n ${n}: the places`);
  }
}

test('a middle remembered in one box is not the middle of another box whose planet is the same size: resized in height or in width, the middle holds what the new box can clear (a memo that left the box out of its key kept 4 in the middle where 1100 x 450 clears 2, covering 583 points through four set-downs)', () => {
  const heads = rivalsOf([10, 10, 9, 9]);
  /* Each pair keeps the planet's size, so only the box tells the middles apart: two pairs differ in height alone, two in width alone (a memo that kept
     the height and left out the width set a 1800 x 900 orbit down as its 1100 x 900 middle). */
  const pairs = [
    [{ width: 1100, height: 900 }, { width: 1100, height: 450 }], [{ width: 640, height: 900 }, { width: 640, height: 330 }],
    [{ width: 1100, height: 900 }, { width: 1800, height: 900 }], [{ width: 1100, height: 450 }, { width: 1400, height: 450 }],
  ] as const;
  for (const [tall, short] of pairs) {
    assert.equal(planetSize(tall), planetSize(short), `${tall.width}x${tall.height} and ${short.width}x${short.height}: the two boxes' planets are the same size, so only the box tells their middles apart`);
    for (const [from, to] of [[tall, short], [short, tall]] as const) for (const seed of [7, 9]) for (const suns of [2, 3, 4]) {
      const worn = createOrbit(from, { seed, settings: { suns } });
      worn.setHeads(heads);
      worn.setBox(to);
      setsDownAsFresh(worn, to, heads, seed, suns, `${from.width}x${from.height} to ${to.width}x${to.height} seed ${seed} suns ${suns}`);
    }
  }
});

test('a middle remembered at one count is not the middle at another where every head is the least size: in a one-line post a rival\'s count changes the middle by its mass alone (a memo that left the masses out of its key set a 640 x 32 post\'s planet down 2 px from a fresh one, and a 60 x 250 post\'s 6 px)', () => {
  const heads = (r: number): HeadSpec[] => [{ id: 'p', count: 10 }, { id: 'r', count: r }, { id: 'q', count: 1 }];
  for (const box of [{ width: 640, height: 32 }, { width: 60, height: 250 }]) {
    assert.equal(planetSize(box), ORBIT.least, `${box.width}x${box.height}: the planet is the least size, so the sizes cannot tell the counts apart`);
    for (const seed of [1, 2]) {
      const worn = createOrbit(box, { seed, settings: { suns: 2 } });
      worn.setHeads(heads(10));
      worn.setDown(0);
      worn.setHeads(heads(6));
      setsDownAsFresh(worn, box, heads(6), seed, 2, `${box.width}x${box.height} seed ${seed}: r from 10 to 6`);
    }
  }
});

test('a middle remembered for one planet is not the middle of another planet at the same counts: the planet renamed turns the middle anew (a memo that left the turn out of its key set the renamed planet\'s middle down as the old one\'s)', () => {
  const named = (ids: string, counts: readonly number[]): HeadSpec[] => [
    ...counts.map((count, i) => ({ id: ids[i]!, count })), { id: 'e', count: 2 }, { id: 'f', count: 1 }, { id: 'react', count: 0, react: true },
  ];
  const box = { width: 640, height: 250 };
  for (const seed of [7, 8, 9]) for (const suns of [3, 4]) {
    const worn = createOrbit(box, { seed, settings: { suns } });
    worn.setHeads(named('abcd', [10, 9, 8, 7]));
    worn.setHeads(named('wxyz', [10, 9, 8, 7]));
    setsDownAsFresh(worn, box, named('wxyz', [10, 9, 8, 7]), seed, suns, `renamed seed ${seed} suns ${suns}`);
  }
});

test('rivals that cannot be apart inside the space do not share the middle: in a box a few px wide, four equal rivals at suns 4 leave the planet alone in the middle and every head drawn in front of the camera with its center within 2 px of the box (a row spaced past the space\'s bound drew heads behind the camera, at negative sizes, 29 px outside a 10 px box)', () => {
  for (const box of [{ width: 1, height: 40 }, { width: 10, height: 40 }, { width: 1, height: 120 }]) for (const seed of [1, 2]) {
    const o = createOrbit(box, { seed, settings: { suns: 4 } });
    o.setHeads(rivalsOf([9, 9, 9, 9]));
    const label = `${box.width}x${box.height} seed ${seed}`;
    assert.deepEqual(o.bodies().filter((b) => b.middle).map((b) => b.id), ['a'], `${label}: the middle`);
    for (const n of [0, 1, 2, 3]) {
      o.setDown(n);
      for (const h of o.project()) {
        assert.ok(h.scale > 0, `${label} n ${n}: ${h.id} is drawn at scale ${h.scale.toFixed(2)}`);
        assert.ok(h.x >= -2 && h.x <= box.width + 2 && h.y >= -2 && h.y <= box.height + 2, `${label} n ${n}: ${h.id}'s center is at ${h.x.toFixed(1)}, ${h.y.toFixed(1)}, more than 2 px outside the box`);
      }
    }
  }
});
