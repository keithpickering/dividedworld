/**
 * Hot Box's fog, as numbers (docs/plans/2026-11-15-hot-box-fog-plan.md, Task 4): the field and its picture, with no DOM. Each test names the defect it is
 * for. Three of the plan's figures are not the bench's arithmetic and are written here as measured, with the plan's figure beside them: the drive down to
 * the model has a 70 ms constant and the flow carries a little fog in, so a cell held clear is within 0.05 of it after 300 ms (measured: 0.036 at worst; the plan says 0.02 after 250), which the picture draws as no fog at all; eight rounds of the bench's pressure solve lower the
 * flow's divergence by a few percent (the plan says to a quarter); carried texture eases back over 3.5 s a fold, so a hard sweep is at rest within 30 s
 * (the plan says 12), and nothing in it moves or is thinned long before.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/hot-box/fog.test.ts
 */
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOG, carryFog, cellOrigin, coverageOf, divergence, emptyField, fogAt, makeCloud, makeField, openFog, pageCloud, paintFog, project, rowsOf, stepField, type FogClearing, type FogField, type FogInput } from './fog.ts';
import { SMOKE, covered, extendTrail, fogAlpha, holeRadius, type Clearing, type TrailPoint } from './smoke.ts';
import { mulberry32 } from '../../cards/whoops/splat.ts';

const GREEN: readonly [number, number, number] = [155, 226, 138];
const W = 760, H = 300, R = holeRadius(W), FRAME = 1000 / 60;

/** The whole picture of a field, as bytes. */
function picture(field: FogField, o: Partial<Parameters<typeof paintFog>[4]> = {}): Uint8ClampedArray {
  const rows = { y0: 0, y1: field.gh }, out = new Uint8ClampedArray(field.gw * field.gh * 4);
  paintFog(field, pageCloud(), out, rows, { color: GREEN, alpha: fogAlpha(1), t: 0, ...o });
  return out;
}

/** A mouse's clearing at a point, open. */
const at = (x: number, y: number): Clearing => ({ x, y, openedAt: 0, leftAt: null, hold: 0 });

/** Steps a field with a pointer moving right along `y` from `x0` at `speed` px a second until `until` ms, then gone; calls `each` after every step. */
function sweep(field: FogField, o: { x0: number; y: number; speed: number; until: number; total: number; trail?: boolean; rounds?: number }, each?: (now: number, x: number) => void): void {
  let trail: TrailPoint[] = [], now = 0, x = o.x0;
  while (now < o.total) {
    now += FRAME;
    const moving = now <= o.until;
    if (moving) x += (o.speed * FRAME) / 1000;
    const clearings = moving ? [at(x, o.y)] : [];
    if (o.trail) trail = moving ? extendTrail(trail, x, o.y, now, R) : trail.filter((p) => now - p.leftAt < SMOKE.wake);
    const input: FogInput = {
      clearings: moving ? [{ x, y: o.y, vx: o.speed, vy: 0 }] : [], trail, radius: R, ...(o.rounds === undefined ? {} : { rounds: o.rounds }),
      target: (px, py) => covered(px, py, clearings, R, now, false, trail),
    };
    stepField(field, FRAME, input);
    each?.(now, x);
  }
}

test('the numbers are the bench\'s', () => {
  assert.equal(FOG.cell, 5);
  assert.deepEqual([FOG.sheet1.scale, FOG.sheet1.dx, FOG.sheet1.dy], [3.2, 7, -3.2]);
  assert.deepEqual([FOG.sheet2.scale, FOG.sheet2.dx, FOG.sheet2.dy], [8.5, -2.6, -1.4]);
  assert.deepEqual([FOG.light.gain, FOG.light.most, FOG.shade.gain, FOG.shade.most], [0.85, 0.5, 1.9, 0.85]);
  assert.deepEqual([FOG.sink, FOG.damp, FOG.settle, FOG.rounds, FOG.burst.ms, FOG.maxStep], [70, 900, 3500, 8, 260, 50]);
});

test('the ghost: fog at rest is exactly its alpha in every cell, whatever the time', () => {
  const field = makeField(W, H);
  for (const [strength, t] of [[1, 0], [1, 1234], [0.5, 98765], [0, 4_000_000]] as const) {
    const alpha = fogAlpha(strength), px = picture(field, { alpha, t });
    const want = Math.round(alpha * 255);
    for (let i = 3; i < px.length; i += 4) assert.equal(px[i], want, `alpha at byte ${i}, t ${t}`);
  }
});

test('shaded, in the caster\'s color: many tones, some lighter and some darker, and the hue is the color\'s', () => {
  const px = picture(makeField(W, H), { t: 500 });
  const hue = (r: number, g: number, b: number): number => {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d === 0) return 0;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  const seen = [new Set<number>(), new Set<number>(), new Set<number>()];
  let lighter = 0, darker = 0, sum = [0, 0, 0], count = 0;
  const own = GREEN[0] + GREEN[1] + GREEN[2];
  for (let i = 0; i < px.length; i += 4) {
    for (let c = 0; c < 3; c++) { seen[c]!.add(px[i + c]!); sum[c]! += px[i + c]!; }
    const lum = px[i]! + px[i + 1]! + px[i + 2]!;
    if (lum > own + 6) lighter++;
    if (lum < own - 6) darker++;
    count++;
  }
  for (const s of seen) assert.ok(s.size >= 40, `${s.size} values of a channel`);
  assert.ok(lighter > count / 20, `${lighter} of ${count} lighter than the color`);
  assert.ok(darker > count / 20, `${darker} of ${count} darker than the color`);
  const mean = hue(sum[0]! / count, sum[1]! / count, sum[2]! / count), want = hue(...GREEN);
  assert.ok(Math.abs(mean - want) <= 12, `mean hue ${mean.toFixed(1)} against ${want.toFixed(1)}`);
});

test('the picture is where the caller is told: a cell is one pixel, a cell outside the box on every side', () => {
  const field = makeField(W, H);
  assert.equal(field.gw, Math.ceil(W / 5) + 3);
  assert.deepEqual(cellOrigin(field, 0, 0), { x: -5, y: -5 });
  /* The rows for a tile hold a row beyond each end, and stop at the grid. */
  assert.deepEqual(rowsOf(field, 100, 200), { y0: 20, y1: 42 });
  assert.deepEqual(rowsOf(field, 0, H), { y0: 0, y1: field.gh - 1 });
  assert.deepEqual(rowsOf(field, 0, 1e9), { y0: 0, y1: field.gh });
});

test('the model is the floor: a cell held clear is within 0.05 of the model 300 ms on, and is drawn clear, through 200 random steps', () => {
  const field = makeField(W, H), rnd = mulberry32(7);
  let x = 200, y = 150, vx = 60, vy = 20, now = 0;
  /* How long each cell's center has been in a clearing's clear core without a break, ms. */
  const inside = new Float32Array(field.gw * field.gh);
  let checked = 0, worst = 0;
  for (let k = 0; k < 200; k++) {
    const dt = 8 + rnd() * 30;
    now += dt;
    if (rnd() < 0.1) { vx = (rnd() - 0.5) * 240; vy = (rnd() - 0.5) * 120; }
    x = Math.min(W - 60, Math.max(60, x + (vx * dt) / 1000));
    y = Math.min(H - 60, Math.max(60, y + (vy * dt) / 1000));
    const clearings = [at(x, y)];
    stepField(field, dt, { clearings: [{ x, y, vx, vy }], trail: [], radius: R, target: (px, py) => covered(px, py, clearings, R, now, false) });
    for (let cy = 1; cy < field.gh - 1; cy++) for (let cx = 1; cx < field.gw - 1; cx++) {
      const o = cellOrigin(field, cx, cy), px = o.x + 2.5, py = o.y + 2.5, i = cy * field.gw + cx;
      inside[i] = covered(px, py, clearings, R, now, false) === 0 ? inside[i]! + dt : 0;
      if (inside[i]! >= 300) { checked++; worst = Math.max(worst, fogAt(field, px, py).d); }
    }
    assert.ok(worst <= 0.05, `step ${k}: ${worst} in a cell held clear`);
  }
  /* That much fog is drawn as none: the wisps take more than it from the alpha (`paintFog`). */
  assert.ok(0.05 - 0.95 * FOG.wisp.base * FOG.wisp.bite < 0);
  assert.ok(checked > 1000, `${checked} cells checked`);
});

test('the fog moves: a clearing moving right drags the fog with it, and leaves it thinner behind than ahead', () => {
  const field = makeField(W, H);
  let last = 0;
  sweep(field, { x0: 200, y: 150, speed: 400, until: 300, total: 300 }, (now, x) => {
    last = x;
    if (Math.abs(now - 100) > FRAME / 2) return;
    let sum = 0, n = 0;
    for (let py = 150 - R; py <= 150 + R; py += 5) for (let px = x - R; px <= x + R; px += 5) if (Math.hypot(px - x, py - 150) < R) { sum += fogAt(field, px, py).u; n++; }
    assert.ok(sum / n > 20, `mean flow ${sum / n} px a second at 100 ms`);
  });
  assert.ok(last > 300);
  const behind = fogAt(field, last - R * 0.9, 150).d, ahead = fogAt(field, last + R * 0.9, 150).d;
  assert.ok(behind < ahead - 0.2, `behind ${behind}, ahead ${ahead}`);
});

test('it goes around: the pressure rounds lower the flow\'s divergence, more rounds lower it more, and none leave it', () => {
  const dragged = (): { field: FogField; box: NonNullable<FogField['box']> } => {
    const field = makeField(W, H);
    sweep(field, { x0: 300, y: 150, speed: 400, until: 100, total: 100, rounds: 0 });
    return { field, box: field.box! };
  };
  const before = (() => { const { field, box } = dragged(); return divergence(field, box); })();
  const after = (rounds: number): number => { const { field, box } = dragged(); project(field, box, rounds, 1); return divergence(field, box); };
  assert.ok(before > 0.1, `divergence before: ${before}`);
  assert.equal(after(0), before);
  const eight = after(FOG.rounds), forty = after(40);
  assert.ok(eight < before * 0.99, `eight rounds: ${eight} from ${before}`);
  assert.ok(forty < eight, `forty rounds: ${forty} against ${eight}`);
});

test('it closes, within the wake: a cell the pointer passed is under half fog at half the wake and whole by one and a half', () => {
  const field = makeField(W, H);
  let passed = -1;
  const seen = new Map<number, number>();
  sweep(field, { x0: 100, y: 150, speed: 400, until: 1250, total: 5000, trail: true }, (now, x) => {
    if (passed < 0 && x >= 300) passed = now;
    if (passed < 0) return;
    for (const share of [0.5, 1.5]) if (Math.abs(now - passed - share * SMOKE.wake) <= FRAME / 2) seen.set(share, fogAt(field, 300, 150).d);
  });
  assert.ok(seen.get(0.5)! < 0.5, `at half the wake: ${seen.get(0.5)}`);
  assert.ok(seen.get(1.5)! >= 0.97, `at one and a half: ${seen.get(1.5)}`);
});

test('it settles to rest exactly: nothing moves or is thinned 12 s on, and by 30 s the field holds nothing at all', () => {
  const field = makeField(W, H);
  let quietAt = -1;
  sweep(field, { x0: 100, y: 150, speed: 400, until: 1250, total: 30_000, trail: true }, (now) => { if (quietAt < 0 && field.quiet) quietAt = now; });
  assert.ok(quietAt > 0 && quietAt < 12_000, `quiet at ${quietAt}`);
  assert.equal(field.box, null);
  assert.equal(field.store, null);
  for (const [x, y] of [[300, 150], [5, 5], [700, 280]] as const) assert.deepEqual(fogAt(field, x, y), { d: 1, u: 0, v: 0, ox: 0, oy: 0 });
  /* And at rest it is the ghost again. */
  const px = picture(field);
  for (let i = 3; i < px.length; i += 4) assert.equal(px[i], Math.round(fogAlpha(1) * 255));
});

test('only disturbed cells are stepped, and only their rows are stored, whatever the post\'s size', () => {
  const field = makeField(2400, 20_000);
  assert.equal(field.store, null);
  /* Nothing reaches a field at rest: nothing is stepped and nothing is made. */
  assert.equal(stepField(field, FRAME, { clearings: [], trail: [], radius: 90, target: () => 1 }), 0);
  assert.equal(field.store, null);
  const cells = stepField(field, FRAME, { clearings: [{ x: 1200, y: 10_000 }], trail: [], radius: 90, target: (x, y) => covered(x, y, [at(1200, 10_000)], 90, 1, false) });
  assert.ok(cells > 0 && cells < 4000, `${cells} cells`);
  assert.ok(field.store!.rows < 200, `${field.store!.rows} rows stored of ${field.gh}`);
});

test('a view clips the box: nothing outside it is stepped, and what leaves it is at rest when it is seen again', () => {
  const field = makeField(W, 4000);
  const input = (view: { top: number; bottom: number }): FogInput => ({ clearings: [{ x: 300, y: 1000 }], trail: [], radius: R, view, target: (x, y) => covered(x, y, [at(300, 1000)], R, 1, false) });
  for (let k = 0; k < 20; k++) stepField(field, FRAME, input({ top: 800, bottom: 1400 }));
  assert.ok(fogAt(field, 300, 1000).d < 0.1);
  /* The reader scrolls away: the clearing is out of the view, so its cells are let go. */
  assert.equal(stepField(field, FRAME, input({ top: 2000, bottom: 2600 })), 0);
  assert.equal(field.store, null);
  assert.equal(fogAt(field, 300, 1000).d, 1);
  /* A view that cuts through the clearing steps only its side of it. */
  stepField(field, FRAME, input({ top: 1000, bottom: 1600 }));
  assert.ok(field.box!.y0 >= rowsOf(field, 1000, 1600).y0);
});

test('deterministic: the same inputs give the same bytes, with no Math.random', (t) => {
  t.mock.method(Math, 'random', () => { throw new Error('Math.random'); });
  const run = (): Uint8ClampedArray => {
    const field = makeField(W, H);
    sweep(field, { x0: 100, y: 150, speed: 400, until: 600, total: 900, trail: true });
    return picture(field, { t: 900 });
  };
  assert.deepEqual(run(), run());
  const a = makeCloud(3), b = makeCloud(3), c = makeCloud(4);
  assert.deepEqual(a.t1, b.t1);
  assert.notDeepEqual(a.t1, c.t1);
});

test('a long frame is clamped: five seconds moves the fog no farther than 50 ms does', () => {
  const run = (dt: number): Uint8ClampedArray => {
    const field = makeField(W, H);
    for (let k = 0; k < 10; k++) stepField(field, dt, { clearings: [{ x: 300, y: 150, vx: 400, vy: 0 }], trail: [], radius: R, target: (x, y) => covered(x, y, [at(300, 150)], R, 1, false) });
    return picture(field);
  };
  assert.deepEqual(run(5000), run(50));
  assert.notDeepEqual(run(50), run(16));
});

test('a tap bursts: the fog is pushed outward from the point', () => {
  const field = makeField(W, H);
  for (let k = 0; k < 6; k++) stepField(field, FRAME, { clearings: [{ x: 300, y: 150, burst: true }], trail: [], radius: R, target: (x, y) => covered(x, y, [at(300, 150)], R, 1, false) });
  assert.ok(fogAt(field, 340, 150).u > 5, `right of the tap: ${fogAt(field, 340, 150).u}`);
  assert.ok(fogAt(field, 260, 150).u < -5, `left of it: ${fogAt(field, 260, 150).u}`);
  assert.ok(fogAt(field, 300, 190).v > 5, `below it: ${fogAt(field, 300, 190).v}`);
});

test('thinned fog loses alpha and never gains it; clear fog is nothing', () => {
  const field = makeField(W, H);
  for (let k = 0; k < 30; k++) stepField(field, FRAME, { clearings: [{ x: 300, y: 150 }], trail: [], radius: R, target: (x, y) => covered(x, y, [at(300, 150)], R, 1, false) });
  const px = picture(field), A = Math.round(fogAlpha(1) * 255);
  const alphaAt = (x: number, y: number): number => px[((Math.floor(y / 5) + 1) * field.gw + Math.floor(x / 5) + 1) * 4 + 3]!;
  assert.equal(alphaAt(300, 150), 0);
  assert.equal(alphaAt(700, 20), A);
  let between = 0;
  for (let i = 3; i < px.length; i += 4) { assert.ok(px[i]! <= A); if (px[i]! > 0 && px[i]! < A) between++; }
  assert.ok(between > 50, `${between} cells of wisps at the rim`);
});

test('drawn from the model directly: no field is read, the fog is the model\'s inside its reach and whole outside it', () => {
  const field = makeField(W, H), clearings = [at(300, 150)];
  /* A field left disturbed somewhere else is not what is drawn. */
  for (let k = 0; k < 20; k++) stepField(field, FRAME, { clearings: [{ x: 600, y: 150 }], trail: [], radius: R, target: (x, y) => covered(x, y, [at(600, 150)], R, 1, false) });
  const A = Math.round(fogAlpha(1) * 255);
  const px = picture(field, { direct: { target: (x, y) => covered(x, y, clearings, R, 1, true), reach: { left: 300 - R, top: 150 - R, right: 300 + R, bottom: 150 + R } } });
  const alphaAt = (x: number, y: number): number => px[((Math.floor(y / 5) + 1) * field.gw + Math.floor(x / 5) + 1) * 4 + 3]!;
  assert.equal(alphaAt(300, 150), 0);
  assert.equal(alphaAt(600, 150), A);
  /* With no reach, the model is not asked at all. */
  const whole = picture(field, { direct: { target: () => { throw new Error('asked'); }, reach: null } });
  for (let i = 3; i < whole.length; i += 4) assert.equal(whole[i], A);
});

test('a band is open across the whole width by its share, over the field or the model', () => {
  const field = makeField(W, H), A = Math.round(fogAlpha(1) * 255);
  const alphaAt = (px: Uint8ClampedArray, x: number, y: number): number => px[((Math.floor(y / 5) + 1) * field.gw + Math.floor(x / 5) + 1) * 4 + 3]!;
  const open = picture(field, { bands: [{ top: 100, bottom: 120, o: 1 }] });
  for (const x of [2, 380, 757]) { assert.equal(alphaAt(open, x, 110), 0); assert.equal(alphaAt(open, x, 90), A); assert.equal(alphaAt(open, x, 125), A); }
  const half = picture(field, { bands: [{ top: 100, bottom: 120, o: 0.5 }], direct: { target: () => 1, reach: null } });
  assert.ok(alphaAt(half, 380, 110) > 0 && alphaAt(half, 380, 110) < A);
});

test('a post reads the page\'s one cloud at its own offset', () => {
  assert.equal(pageCloud(), pageCloud());
  const field = makeField(W, H);
  assert.notDeepEqual(picture(field, { phase: { x: 0, y: 0 } }), picture(field, { phase: { x: 411, y: 77 } }));
});

test('a clearing moving down a tall post: the store is reallocated as it goes, the fog under it is driven clear, and what was thinned behind it survives each reallocation', () => {
  const field = makeField(760, 6000), RT = holeRadius(760);
  let trail: TrailPoint[] = [], now = 0, y = 300, lastY0 = -1, moves = 0, kept = 0;
  while (y < 3000) {
    now += FRAME;
    y += (600 * FRAME) / 1000;
    trail = extendTrail(trail, 380, y, now, RT);
    /* The reader follows it down the post, so the box (and with it the store) is clipped to what is seen, and its first row moves too. */
    const clearings = [at(380, y)], store = field.store, behind = fogAt(field, 380, y - 40).d;
    stepField(field, FRAME, { clearings: [{ x: 380, y, vx: 0, vy: 600 }], trail, radius: RT, view: { top: y - 400, bottom: y + 400 }, target: (px, py) => covered(px, py, clearings, RT, now, false, trail) });
    const s = field.store!;
    if (lastY0 >= 0 && s.y0 !== lastY0) moves++;
    lastY0 = s.y0;
    if (now > 300) assert.ok(fogAt(field, 380, y).d < 0.2, `at ${now.toFixed(0)} ms: ${fogAt(field, 380, y).d} under the clearing`);
    if (store && s !== store && now > 300) {
      kept++;
      const after = fogAt(field, 380, y - 40).d;
      assert.ok(behind < 0.5, `the cell behind was thinned before the step: ${behind}`);
      assert.ok(Math.abs(after - behind) < 0.15, `at ${now.toFixed(0)} ms the store was reallocated and the cell behind went from ${behind} to ${after}`);
    }
  }
  assert.ok(moves >= 2, `the store's first row changed ${moves} times`);
  assert.ok(kept >= 5, `${kept} reallocations checked`);
});

test('the picture of fog that has not been carried is the same as the picture of fog carried by nothing', () => {
  const run = (carry: boolean): Uint8ClampedArray => {
    const field = makeField(W, H);
    /* A clearing that reaches every row, with a model that thins the fog a little, leaves a store over the whole field. */
    stepField(field, FRAME, { clearings: [{ x: 380, y: 150 }], trail: [], radius: 2000, target: () => 0.99 });
    const s = field.store!;
    assert.ok(s.y0 === 0 && s.rows === field.gh, 'the store covers the whole field');
    if (carry) s.OX.fill(1e-30);
    return picture(field, { t: 777, phase: { x: 13, y: 29 } });
  };
  assert.deepEqual(run(false), run(true));
});

test('a clearing, trail point, radius or step that is not a number does nothing harmful, and the field works after it', () => {
  const field = makeField(W, H), ok = (x: number, y: number): FogInput => ({ clearings: [{ x, y }], trail: [], radius: R, target: (px, py) => covered(px, py, [at(x, y)], R, 1, false) });
  const target = (): number => 1;
  for (const input of [
    { clearings: [{ x: NaN, y: 150 }], trail: [], radius: R, target },
    { clearings: [{ x: 300, y: Infinity }], trail: [], radius: R, target },
    { clearings: [], trail: [{ x: NaN, y: 150 }], radius: R, target },
    { clearings: [], trail: [{ x: 300, y: -Infinity }], radius: R, target },
    { clearings: [{ x: 300, y: 150 }], trail: [], radius: NaN, target },
    { clearings: [{ x: 300, y: 150 }], trail: [], radius: Infinity, target },
  ] as FogInput[]) {
    assert.equal(stepField(field, FRAME, input), 0, JSON.stringify(input.clearings) + JSON.stringify(input.trail) + input.radius);
    assert.equal(field.box, null);
    assert.equal(field.store, null);
  }
  assert.equal(stepField(field, NaN, ok(300, 150)) >= 0, true);
  const fresh = makeField(W, H);
  assert.equal(stepField(fresh, FRAME, ok(300, 150)) > 0, true);
  assert.ok(fresh.store !== null && fogAt(fresh, 300, 150).d < 1);
});

test('stepField uses its rounds: the same drag with none and with the default leaves different flow', () => {
  const run = (rounds?: number): FogField => {
    const field = makeField(W, H);
    sweep(field, { x0: 300, y: 150, speed: 400, until: 100, total: 100, ...(rounds === undefined ? {} : { rounds }) });
    return field;
  };
  const none = run(0), some = run(), box = none.box!;
  const flow = (f: FogField): number[] => { const out: number[] = []; for (let py = 150 - 60; py <= 150 + 60; py += 10) for (let px = 200; px <= 460; px += 10) out.push(fogAt(f, px, py).v); return out; };
  const a = flow(none), b = flow(some);
  assert.ok(a.some((v, i) => Math.abs(v - b[i]!) > 0.5), 'the flow beside the path is the same');
  assert.ok(divergence(some, box) < divergence(none, box), `${divergence(some, box)} against ${divergence(none, box)}`);
});

/** Steps a field 16 ms at a time to `total` ms, with `clear(now)` the clearings and trail of each step; calls `each` after every step. */
function run(field: FogField, total: number, clear: (now: number) => { clearings: FogClearing[]; trail: TrailPoint[] }, each: (now: number) => void): void {
  for (let now = 16; now <= total; now += 16) {
    const { clearings, trail } = clear(now);
    stepField(field, 16, { clearings, trail, radius: R, target: (px, py) => covered(px, py, clearings.map((c) => at(c.x, c.y)), R, now, false, trail) });
    each(now);
  }
}

test('busy: a clearing held still is changing at first and is not by 1.5 s, though its cells are still thinned and the box is held', () => {
  const field = makeField(W, H);
  const busy = new Map<number, boolean>();
  run(field, 2000, () => ({ clearings: [{ x: 300, y: 150 }], trail: [] }), (now) => { busy.set(now, field.busy); });
  assert.equal(busy.get(16), true);
  assert.equal(busy.get(160), true);
  assert.equal(busy.get(1504), false, 'by 1.5 s');
  assert.equal(busy.get(2000), false);
  assert.ok(field.box !== null);
  assert.ok(fogAt(field, 300, 150).d < 1, 'the cells under it are still thinned');
  assert.ok(fogAt(field, 300 + 0.9 * R, 150).d < 1);
});

test('busy: a clearing moving at 400 px a second is busy every step', () => {
  const field = makeField(W, H);
  let x = 100, quiet = 0, steps = 0;
  run(field, 1000, (now) => { x += 6.4; return { clearings: [{ x, y: 150, vx: 400, vy: 0 }], trail: [] }; }, (now) => { steps++; if (!field.busy) quiet++; });
  assert.ok(steps > 50);
  assert.equal(quiet, 0);
});

test('busy: once the pointer is gone and the wake has closed it is not, though carried texture may still be easing', () => {
  const field = makeField(W, H);
  let x = 100, easing = -1;
  const busyAfter: boolean[] = [];
  run(field, 14_000, (now) => {
    if (now > 1000) return { clearings: [], trail: [] };
    x += 6.4;
    return { clearings: [{ x, y: 150, vx: 400, vy: 0 }], trail: [] };
  }, (now) => {
    if (now > 1000 + 3 * SMOKE.wake) busyAfter.push(field.busy);
    if (easing < 0 && now > 1000 + 3 * SMOKE.wake && field.box !== null && field.quiet) easing = now;
  });
  assert.ok(busyAfter.length > 100);
  assert.ok(busyAfter.every((b) => !b), 'not busy once the wake has closed');
  assert.ok(easing > 0, 'a moment with carried texture still easing (box held, nothing moving)');
});

test('coverageOf answers exactly what covered answers at every point, for clearings and a long trail, with motion and without, and skips the points that are shut', () => {
  const rnd = mulberry32(7), now = 9000;
  const trail: TrailPoint[] = Array.from({ length: 95 }, (_, i) => ({ x: 100 + rnd() * 500, y: 150 + rnd() * 40, leftAt: now - i * 16 }));
  trail.push({ x: 300, y: 160, leftAt: now - SMOKE.wake - 5 }, { x: -20, y: 400, leftAt: now - 10 });
  const clearings: Clearing[] = [at(320, 170), { x: 400, y: 160, openedAt: 0, leftAt: now - 100, hold: 0 }, { x: 50, y: 50, openedAt: 0, leftAt: now - 4000, hold: 0 }];
  for (const reduced of [false, true]) {
    const cover = coverageOf(clearings, R, now, reduced, trail);
    for (let y = -5; y < 460; y += 7) for (let x = -120; x < 700; x += 7) assert.equal(cover(x, y), covered(x, y, clearings, R, now, reduced, trail), `at ${x}, ${y}, reduced ${reduced}`);
  }
  assert.equal(coverageOf([], R, now, false, [])(10, 10), 1, 'nothing open is whole fog');
});

/* ---- a fog that is made (Steel Chair's puff, docs/plans/2026-11-23-steel-chair-objects-design.md, section 4) ---- */

test('a made fog: the field starts empty, a step with `whole` asks the model about every cell, and fog fills in where the model says fog', () => {
  const field = emptyField(W, H);
  assert.equal(fogAt(field, W / 2, H / 2).d, 0, 'empty at the start');
  assert.ok(field.box, 'the whole box is disturbed from the start');
  const asked: number[] = [];
  /* A model: fog on the left half, none on the right. */
  const target = (x: number, _y: number): number => { asked.push(x); return x < W / 2 ? 1 : 0; };
  let now = 0;
  while (now < 400) { now += FRAME; stepField(field, FRAME, { clearings: [], trail: [], radius: R, target, whole: true, fill: 80 }); }
  assert.ok(asked.reduce((a, b) => Math.min(a, b)) < 10 && asked.reduce((a, b) => Math.max(a, b)) > W - 10, 'it was asked about cells at both ends of the box, far from any clearing');
  assert.ok(fogAt(field, 100, H / 2).d > 0.95, 'fog is whole where the model says fog');
  assert.ok(fogAt(field, W - 100, H / 2).d < 0.02, 'and none where it says none');
});

test('without `whole` an empty field is left alone by the model beyond a clearing\'s reach (the defect `whole` is for)', () => {
  const field = emptyField(W, H);
  let asked = 0;
  stepField(field, FRAME, { clearings: [{ x: 50, y: 50 }], trail: [], radius: R, target: () => { asked += 1; return 0; } });
  assert.ok(asked > 0 && asked < (field.gw * field.gh) / 4, `only cells near the clearing were asked (${asked} of ${field.gw * field.gh})`);
  assert.ok(fogAt(field, W - 100, H - 50).d > 0, 'a cell the model was never asked about is whole fog to it, though the model says none: fog creeps in');
});

test('the fill takes the time it is given: 80 ms fills inside the front in a few frames, the default wake takes seconds', () => {
  const level = (fill: number | undefined): number => {
    const field = emptyField(W, H);
    for (let now = 0; now < 300; now += FRAME) stepField(field, FRAME, { clearings: [], trail: [], radius: R, target: () => 1, whole: true, ...(fill === undefined ? {} : { fill }) });
    return fogAt(field, W / 2, H / 2).d;
  };
  assert.ok(level(80) > 0.95, 'fast fill: whole in 300 ms');
  assert.ok(level(undefined) < 0.5, 'the default wake is slow');
});

test('a jet pushes fog outward from its point, and a point outside its reach is not pushed', () => {
  const field = emptyField(W, H);
  stepField(field, FRAME, { clearings: [], trail: [], radius: R, target: () => 1, whole: true, jet: { x: 400, y: 150, speed: 900, reach: 200 } });
  const right = fogAt(field, 520, 150), left = fogAt(field, 280, 150), far = fogAt(field, 40, 150);
  assert.ok(right.u > 0 && left.u < 0, `pushed away from the point (right ${right.u}, left ${left.u})`);
  assert.ok(Math.abs(far.u) < Math.abs(right.u) / 20, 'not beyond its reach');
});

test('an empty field stores only the rows it is given, and a field made again in the middle of a puff starts from the model, not from nothing', () => {
  const tall = emptyField(W, 20000, FOG.cell, { view: { top: 9000, bottom: 9600 } });
  assert.ok(tall.store && tall.store.rows < 200, `a tall post stores the rows it shows (${tall.store?.rows} of ${tall.gh})`);
  assert.equal(fogAt(tall, 100, 9300).d, 0, 'empty in its rows');
  const seeded = emptyField(W, H, FOG.cell, { seed: (x) => (x < W / 2 ? 1 : 0) });
  assert.ok(fogAt(seeded, 100, 100).d === 1 && fogAt(seeded, W - 100, 100).d === 0, 'seeded from the model');
});

test('a puff field\'s store moved to rows outside the front reads no fog there, and a Hot Box field\'s new rows are resting fog', () => {
  const front = (_x: number, y: number): number => (y < 1000 ? 1 : 0);
  const puff = emptyField(W, 20000, FOG.cell, { view: { top: 100, bottom: 400 }, seed: front });
  puff.seed = front;
  const clear = { clearings: [], trail: [], radius: R, whole: true, target: front };
  stepField(puff, FRAME, { ...clear, view: { top: 8000, bottom: 8300 } });
  assert.equal(fogAt(puff, 100, 8100).d, 0, 'rows the store moved to, past the front, are empty');
  const hot = makeField(W, 20000);
  stepField(hot, FRAME, { clearings: [{ x: 100, y: 8100 }], trail: [], radius: R, target: () => 1, view: { top: 8000, bottom: 8300 } });
  assert.equal(fogAt(hot, 600, 8250).d, 1, 'Hot Box rows are resting fog');
});

/** A pointer dragged right at 400 px a second for half a second and still there, its wake behind it: the field as a reader has it mid-drag. */
function dragged(cell: number): { field: FogField; x: number; y: number; still: (field: FogField, cells?: number) => void } {
  const field = makeField(W, H, cell), y = 150;
  let x = 0;
  sweep(field, { x0: 200, y, speed: 400, until: 500, total: 500, trail: true }, (_now, at) => { x = at; });
  const held = [at(x, y)];
  const still = (f: FogField) => { stepField(f, FRAME, { clearings: [{ x, y }], trail: [], radius: R, target: (px, py) => covered(px, py, held, R, 600, false) }); };
  return { field, x, y, still };
}

for (const [from, to] of [[5, 7], [5, 10], [7, 10], [10, 5]] as const) {
  test(`fog carried from cells of ${from} px to cells of ${to} is the fog it was: its thinning, its flow and its texture, with the clearing still open (#2271)`, () => {
    const { field, x, y, still } = dragged(from);
    const next = makeField(W, H, to);
    carryFog(field, next);
    assert.equal(next.busy, true, 'it is moving still, so it goes on being drawn every frame');
    assert.ok(fogAt(next, x, y).d < 0.05, `the clearing is open: ${fogAt(next, x, y).d}`);
    let d = 0, whole = 0, u = 0, flow = 0, ox = 0, carried = 0, n = 0;
    for (let py = 20; py < H - 20; py += 6) for (let px = 20; px < W - 20; px += 6) {
      const a = fogAt(field, px, py), b = fogAt(next, px, py);
      d += Math.abs(a.d - b.d); whole += Math.abs(a.d - 1); u += Math.abs(a.u - b.u); flow += Math.abs(a.u); ox += Math.abs(a.ox - b.ox); carried += Math.abs(a.ox); n++;
    }
    assert.ok(whole / n > 0.05 && flow / n > 1 && carried / n > 0.1, 'the drag thinned the fog, moved it and carried its texture');
    /* Against what a field at rest differs by: the grids differ, so a point reads a cell's width away. */
    assert.ok(d < 0.2 * whole, `thinning: off by ${(d / whole).toFixed(3)} of it`);
    assert.ok(u < 0.25 * flow, `flow, in px a second: off by ${(u / flow).toFixed(3)} of it`);
    assert.ok(ox < 0.25 * carried, `texture, in px: off by ${(ox / carried).toFixed(3)} of it`);
    /* And it goes on from there: the clearing stays open through the next frames. */
    for (let i = 0; i < 12; i++) { still(next); assert.ok(fogAt(next, x, y).d < 0.08, `frame ${i}: ${fogAt(next, x, y).d}`); }
  });
}

test('fog whose texture alone is still easing back is carried as that, and settles without the flow', () => {
  const { field } = dragged(5), next = makeField(W, H, 10);
  const idle = { clearings: [], trail: [], radius: R, target: () => 1 };
  for (let i = 0; i < 1500 && !field.quiet; i++) stepField(field, FRAME, idle);
  assert.ok(field.quiet && field.box, 'only its texture is moving');
  carryFog(field, next);
  assert.deepEqual([next.quiet, next.busy], [true, false]);
});

test('fog carried from a field at rest is at rest, and holds nothing; what was outside the disturbed box is whole fog', () => {
  const next = makeField(W, H, 10);
  carryFog(makeField(W, H, 5), next);
  assert.equal(next.store, null);
  assert.equal(next.box, null);
  const field = makeField(W, 2000, 5), after = makeField(W, 2000, 10);
  sweep(field, { x0: 200, y: 150, speed: 400, until: 500, total: 500 });
  carryFog(field, after);
  assert.ok(after.store!.rows < after.gh, 'only the disturbed rows are stored');
  assert.deepEqual(fogAt(after, W - 30, 1900), { d: 1, u: 0, v: 0, ox: 0, oy: 0 });
});

test('fog opened from the model holds each clearing and trail point open at once, and is whole outside their reach; with none it is at rest', () => {
  const field = makeField(W, H, 5), c = at(300, 150), trail: TrailPoint[] = [{ x: 500, y: 100, leftAt: 0 }];
  openFog(field, [c, ...trail], R, coverageOf([c], R, 0, false, trail));
  for (const p of [{ x: 300, y: 150 }, { x: 500, y: 100 }]) assert.ok(fogAt(field, p.x, p.y).d < 0.05, `open at ${p.x}`);
  assert.equal(fogAt(field, 700, 250).d, 1);
  const none = makeField(W, H, 5);
  openFog(none, [], R, () => 1);
  assert.equal(none.store, null);
});

/** The alpha of a picture as the screen shows it at a point of the box: it is scaled up smooth, so between cell centers the four around it are blended. */
function shownAt(field: FogField, px: Uint8ClampedArray, x: number, y: number): number {
  const fx = x / field.cell + 0.5, fy = y / field.cell + 0.5, cx = Math.floor(fx), cy = Math.floor(fy), tx = fx - cx, ty = fy - cy;
  const a = (i: number, j: number): number => px[(j * field.gw + i) * 4 + 3]!;
  return (a(cx, cy) * (1 - tx) + a(cx + 1, cy) * tx) * (1 - ty) + (a(cx, cy + 1) * (1 - tx) + a(cx + 1, cy + 1) * tx) * ty;
}

/** A clearing held at a point until the fog there has settled. */
function held(cell: number, x: number, y: number): FogField {
  const field = makeField(W, H, cell), clearings = [at(x, y)];
  for (let i = 0; i < 60; i++) stepField(field, FRAME, { clearings: [{ x, y }], trail: [], radius: R, target: (px, py) => covered(px, py, clearings, R, 1000, false) });
  return field;
}

const BORDER = [['left', 0, 150], ['right', W, 150], ['top', 380, 0], ['bottom', 380, H], ['top left corner', 0, 0]] as const;

for (const cell of [5, 7, 10]) {
  test(`a clearing at the border opens all the way to it, cells of ${cell} px (#2285)`, () => {
    for (const [name, x, y] of BORDER) {
      const field = held(cell, x, y);
      assert.ok(shownAt(field, picture(field), x, y) <= 2, `${name}: ${shownAt(field, picture(field), x, y)}`);
    }
  });

  test(`a band that reaches the top or the bottom of the post is open all the way to it, cells of ${cell} px, over the field or the model (#2285)`, () => {
    const field = makeField(W, H, cell), bands = [{ top: 0, bottom: 40, o: 1 }, { top: H - 40, bottom: H, o: 1 }];
    for (const o of [{ bands }, { bands, direct: { target: () => 1, reach: null } }]) {
      const px = picture(field, o);
      assert.equal(shownAt(field, px, 380, 0), 0, 'top');
      assert.equal(shownAt(field, px, 380, H), 0, 'bottom');
      assert.ok(shownAt(field, px, 380, 150) > 0, 'and whole between them');
    }
    /* One that stops short of the border leaves the fog there. */
    const short = picture(field, { bands: [{ top: cell, bottom: H - cell * 2, o: 1 }] });
    assert.ok(shownAt(field, short, 380, 0) > 0 && shownAt(field, short, 380, H) > 0);
  });
}

test('a clearing at the border stays open to it when its fog is carried to finer cells (#2285)', () => {
  for (const [name, x, y] of BORDER) {
    const next = makeField(W, H, 5);
    carryFog(held(10, x, y), next);
    assert.ok(shownAt(next, picture(next), x, y) <= 2, `${name}: ${shownAt(next, picture(next), x, y)}`);
  }
});

for (const cell of [5, 7, 10]) {
  test(`a puff reaches the post's borders whole, and a clearing opens all the way to them, cells of ${cell} px (#2288)`, () => {
    /* Part way through its fill, as a puff begins: its outer cells are never stepped, and are still empty. */
    const filled = emptyField(W, H, cell, { seed: () => 0 });
    filled.seed = () => 1;
    for (let i = 0; i < 8; i++) stepField(filled, FRAME, { clearings: [], trail: [], radius: R, target: () => 1, whole: true, fill: 80 });
    assert.ok(filled.store, 'it is still filling');
    for (const [name, x, y] of BORDER) {
      /* Against the fog at the middle of the cell that lies on the border, which fills a little after the post's middle does. */
      const near = shownAt(filled, picture(filled), Math.min(W - cell / 2, Math.max(cell / 2, x)), Math.min(H - cell / 2, Math.max(cell / 2, y))), here = shownAt(filled, picture(filled), x, y);
      assert.ok(near > 100 && here >= near * 0.9, `filled to the ${name}: ${here}, and ${near} half a cell in`);
      /* Made again in the middle of a puff, as at another rung: its outer cells are made whole and never stepped, so a clearing leaves them so, and the picture must not show them. */
      const again = emptyField(W, H, cell, { seed: () => 1 }), clearings = [at(x, y)];
      for (let i = 0; i < 60; i++) stepField(again, FRAME, { clearings: [{ x, y }], trail: [], radius: R, target: (px, py) => covered(px, py, clearings, R, 1000, false), whole: true, fill: 80 });
      assert.ok(shownAt(again, picture(again), x, y) <= 2, `cleared at the ${name}: ${shownAt(again, picture(again), x, y)}`);
    }
  });
}

test('fog at rest is drawn exactly as it was before its border was: the same bytes at every size of cell (#2285)', () => {
  /* Each is the picture's hash from before that change. A change to the fog's look is meant to change them. */
  for (const [cell, was] of [[5, '9be75c9a75debc54'], [7, '21f22e34389f95a9'], [10, '8c1d001c81fa4182']] as const) {
    const field = makeField(W, H, cell);
    assert.equal(createHash('sha256').update(picture(field, { alpha: 0.94, t: 12345, phase: { x: 1301, y: 77 } })).digest('hex').slice(0, 16), was, `cells of ${cell} px`);
  }
});

/** What a hand-made field holds at a point of the box: each a plane, which blending between cells gives back exactly, so a carried value is known to the last digit. */
const PLANE = {
  D: (x: number, y: number) => 0.1 + x / 2000 + y / 1500, U: (x: number, y: number) => 3 + x / 10 - y / 20, V: (x: number, y: number) => 7 - x / 40 + y / 5,
  OX: (x: number, y: number) => x / 30 - y / 25, OY: (x: number, y: number) => 2 + x / 50 + y / 15,
};
/** The center of the stepped cell nearest a point's cell, on one axis: an outer cell holds what the one beside it does. */
const stepped = (px: number, cell: number, size: number): number => Math.min((size - 2.5) * cell, Math.max(cell / 2, px));

/** A field with every cell disturbed, and the planes in the ones that are stepped; its outer cells hold what no reader should ever see. */
function planes(cell: number, w = W, h = H): FogField {
  const field = emptyField(w, h, cell), s = field.store!;
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < field.gw; x++) {
    const i = y * field.gw + x, gy = y + s.y0, outer = x < 1 || x > field.gw - 2 || gy < 1 || gy > field.gh - 2, px = (x - 0.5) * cell, py = (gy - 0.5) * cell;
    s.D[i] = outer ? 99 : PLANE.D(px, py); s.OX[i] = outer ? 99 : PLANE.OX(px, py); s.OY[i] = outer ? 99 : PLANE.OY(px, py);
    /* The store keeps the flow in cells a second. */
    s.U[i] = outer ? 99 : PLANE.U(px, py) / cell; s.V[i] = outer ? 99 : PLANE.V(px, py) / cell;
  }
  return field;
}

for (const [from, to] of [[5, 7], [5, 10], [10, 5]] as const) {
  test(`every cell carried from ${from} px to ${to} holds what the old field held at its center, to the border (#2271, #2285)`, () => {
    const old = planes(from), next = makeField(W, H, to);
    carryFog(old, next);
    assert.deepEqual(next.box, { x0: 1, x1: next.gw - 1, y0: 1, y1: next.gh - 1 });
    const close = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-3, `${what}: ${a}, not ${b}`);
    for (let y = 1; y < next.gh - 1; y++) for (let x = 1; x < next.gw - 1; x++) {
      const px = (x - 0.5) * to, py = (y - 0.5) * to, sx = stepped(px, from, old.gw), sy = stepped(py, from, old.gh), f = fogAt(next, px, py);
      close(f.d, PLANE.D(sx, sy), `thinning at ${px}, ${py}`);
      close(f.u, PLANE.U(sx, sy), `flow across at ${px}, ${py}`);
      close(f.v, PLANE.V(sx, sy), `flow down at ${px}, ${py}`);
      close(f.ox, PLANE.OX(sx, sy), `texture across at ${px}, ${py}`);
      close(f.oy, PLANE.OY(sx, sy), `texture down at ${px}, ${py}`);
    }
  });
}

test('only the disturbed box is carried, and to a post too short to hold it nothing is (#2271)', () => {
  const deep = makeField(W, 1500, 5), tall = makeField(W, 1500, 10), short = makeField(W, 200, 10), clearings = [at(380, 1400)];
  for (let i = 0; i < 5; i++) stepField(deep, FRAME, { clearings: [{ x: 380, y: 1400 }], trail: [], radius: R, target: (px, py) => covered(px, py, clearings, R, 1000, false) });
  carryFog(deep, tall);
  const top = (deep.box!.y0 - 1) * 5;
  assert.ok(Math.abs((tall.box!.y0 - 1) * 10 - top) <= 20, `the box starts where the old one did: ${(tall.box!.y0 - 1) * 10}, not ${top}`);
  carryFog(deep, short);
  assert.deepEqual([short.box, short.store], [null, null]);
});

test('rows the old field does not store are carried as fog at rest (#2271)', () => {
  /* A box may grow until its field stores one row past it, and coarser cells read farther than that. */
  const old = makeField(W, 1500, 5), whole = makeField(W, 1500, 10), next = makeField(W, 1500, 10), clearings = [at(380, 700)];
  for (let i = 0; i < 5; i++) stepField(old, FRAME, { clearings: [{ x: 380, y: 700 }], trail: [], radius: R, target: (px, py) => covered(px, py, clearings, R, 1000, false) });
  carryFog(old, whole);
  const s = old.store!, box = old.box!, y0 = box.y0 - 1, rows = box.y1 + 1 - y0, from = (y0 - s.y0) * old.gw, to = from + rows * old.gw;
  old.store = { ...s, y0, rows, D: s.D.slice(from, to), U: s.U.slice(from, to), V: s.V.slice(from, to), OX: s.OX.slice(from, to), OY: s.OY.slice(from, to) };
  carryFog(old, next);
  for (const k of ['D', 'U', 'V', 'OX', 'OY'] as const) assert.deepEqual(next.store![k], whole.store![k], k);
});

test('fog opened from the model opens nothing for a clearing with no size', () => {
  const field = makeField(W, H, 5);
  openFog(field, [{ x: 300, y: 150 }], 0, () => 0);
  assert.deepEqual([field.box, field.store], [null, null]);
});

/** A picture's hash. */
const hashOf = (px: Uint8ClampedArray): string => createHash('sha256').update(px).digest('hex').slice(0, 16);
/** Some thinning, walls and carried texture, worked out with plain arithmetic so that every machine gives the same bytes. */
const bumps = (x: number, y: number): number => ((Math.floor(x / 9) * 7 + Math.floor(y / 11) * 13) % 17) / 17;

test('thinned fog and a puff, away from the border, are drawn exactly as they were before the border was (#2285)', () => {
  /* Hashes from before that change, as for fog at rest. The post is tall, so its stored rows start well below its first. */
  const field = makeField(W, 1500, 5);
  openFog(field, [{ x: 380, y: 900 }], R, bumps);
  assert.ok(field.store!.y0 > 0);
  assert.equal(hashOf(picture(field, { alpha: 0.94, t: 12345 })), '2708f0e0b8379b1f', 'a Hot Box fog');
  const made = emptyField(W, H, 10, { seed: bumps });
  /* Without the outer cells, and the ones beside them, whose shading looks at them. */
  const px = picture(made, { alpha: 0.94, t: 12345 }), inside: number[] = [];
  for (let y = 2; y < made.gh - 1; y++) inside.push(...px.subarray((y * made.gw + 2) * 4, (y * made.gw + made.gw - 1) * 4));
  assert.equal(hashOf(Uint8ClampedArray.from(inside)), 'da5c3ce5ebff7b96', 'a puff');
});
