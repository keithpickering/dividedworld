/**
 * Acceptance (the Paper confetti plan, Task 1): the throw. A pure module that holds 170 pieces of paper, foil and
 * ribbon flying from two corners or from a mouth, and the colors they are filled with. Read only through
 * `sheets()`, `ribbons()`, `seconds` and `over`; stepped by whole ticks or exact binary fractions of a second.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/confetti/paper.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFETTI, colorsOf, confettiThrow, seedOf, shade, type Colors, type From, type Ribbon, type Sheet, type Throw } from './paper.ts';

const TICK = 1 / 120;
const EPS = 1e-9;
let mainColors: Colors | undefined;
/** Built on first use, so a throw of the module (a stub) is a failed case, not a file that never loaded. */
const main = (): Colors => (mainColors ??= colorsOf(['#6a2fd0', '#ffd23f']));
const BOX = { w: 500, h: 260 } as const;
const CORNERS: From = { kind: 'corners' };
const MOUTH: From = { kind: 'mouth', x: 250, y: 200 };
const SEEDS = [1, 2, 7, 41, 1000003, 4294967295] as const;

/** A copy of a throw as the tests read it at one moment, so a throw that reuses its objects cannot change a past snapshot. */
interface Snap { readonly tick: number; readonly seconds: number; readonly over: boolean; readonly sheets: readonly Sheet[]; readonly ribbons: readonly Ribbon[] }
const snap = (th: Throw, tick: number): Snap => ({
  tick,
  seconds: th.seconds,
  over: th.over,
  sheets: th.sheets().map((s) => ({ ...s })),
  ribbons: th.ribbons().map((r) => ({ ...r, points: r.points.map((p) => ({ x: p.x, y: p.y })) })),
});
const ticks = (th: Throw, n: number): void => {
  for (let i = 0; i < n; i++) th.advance(TICK);
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const between = (v: number, lo: number, hi: number, what: string): void => {
  assert.ok(v >= lo - EPS && v <= hi + EPS, `${what}: ${v} is not within ${lo} to ${hi}`);
};

interface Cfg { readonly name: string; readonly seed: number; readonly box: { readonly w: number; readonly h: number }; readonly from: From }
/** The floor's y and the source's y (a mouth outside the box is taken at the nearest place inside it). */
const sourceY = (c: Cfg): number => (c.from.kind === 'corners' ? c.box.h : clamp(c.from.y, 0, c.box.h));

const CFGS: readonly Cfg[] = [
  ...[1, 7, 4294967295].flatMap((seed): Cfg[] => [
    { name: `500x260 corners seed ${seed}`, seed, box: BOX, from: CORNERS },
    { name: `500x260 mouth seed ${seed}`, seed, box: BOX, from: MOUTH },
  ]),
  { name: '700x1500 corners', seed: 41, box: { w: 700, h: 1500 }, from: CORNERS },
  { name: '700x1500 mouth', seed: 2, box: { w: 700, h: 1500 }, from: { kind: 'mouth', x: 350, y: 1400 } },
  { name: '300x200 mouth outside the box', seed: 1000003, box: { w: 300, h: 200 }, from: { kind: 'mouth', x: -50, y: -30 } },
];
/** So tall that nothing falling at most 240 px a second can land by 9 s from this mouth. */
const TALL: readonly Cfg[] = [
  { name: '400x3000 mouth seed 1', seed: 1, box: { w: 400, h: 3000 }, from: { kind: 'mouth', x: 200, y: 100 } },
  { name: '400x3000 mouth seed 7', seed: 7, box: { w: 400, h: 3000 }, from: { kind: 'mouth', x: 100, y: 50 } },
];
const TRACE_TICKS = 1200; // 10 s

const traces = new Map<string, Snap[]>();
/** The throw stepped one tick at a time for 10 s, snapshot at every tick including the first. */
function traceOf(c: Cfg): readonly Snap[] {
  const hit = traces.get(c.name);
  if (hit) return hit;
  const th = confettiThrow(c.seed, c.box, main(), c.from);
  const out: Snap[] = [snap(th, 0)];
  for (let i = 1; i <= TRACE_TICKS; i++) {
    th.advance(TICK);
    out.push(snap(th, i));
  }
  traces.set(c.name, out);
  return out;
}
const timeOf = (s: Snap): number => s.tick / 120;
/** The tick a piece first reports landed, or Infinity. */
const landTick = (trace: readonly Snap[], pick: (s: Snap) => boolean): number => trace.findIndex(pick) < 0 ? Infinity : trace.findIndex(pick);
const pieces = (s: Snap): readonly (Sheet | Ribbon)[] => [...s.sheets, ...s.ribbons];

// ------------------------------------------------------------------ seedOf and colorsOf

test('seedOf is FNV-1a of the id as an unsigned 32-bit number, and the same id gives the same number', () => {
  assert.equal(seedOf(''), 2166136261);
  assert.equal(seedOf('a'), 0xe40c292c);
  assert.equal(seedOf('foobar'), 0xbf9cf968);
  assert.equal(seedOf('post-1234'), seedOf('post-1234'));
  assert.notEqual(seedOf('post-1234'), seedOf('post-1235'));
  for (const id of ['x', 'a longer id with spaces', 'ünï', '0'.repeat(100)]) {
    const n = seedOf(id);
    assert.ok(Number.isInteger(n) && n >= 0 && n <= 4294967295, `${id} gave ${n}`);
  }
});

test('colorsOf: the three rows of the spec table', () => {
  assert.deepEqual(colorsOf(['#f73434']), {
    paper: ['#f73434', '#f73434', '#ffffff', '#f4e9c8', '#e2ba00'],
    foil: ['#e2ba00', '#f3d24a', '#d9dde6'],
  });
  assert.deepEqual(colorsOf(['#6a2fd0', '#ffd23f']), {
    paper: ['#6a2fd0', '#6a2fd0', '#ffd23f', '#ffd23f', '#ffffff', '#f4e9c8', '#e2ba00'],
    foil: ['#e2ba00', '#f3d24a', '#d9dde6'],
  });
  for (const main of [[], ['red']]) {
    assert.deepEqual(colorsOf(main), { paper: ['#ffffff', '#f4e9c8', '#e2ba00'], foil: ['#e2ba00', '#f3d24a', '#d9dde6'] });
  }
  // the constants the table is made of
  assert.equal(CONFETTI.white, '#ffffff');
  assert.equal(CONFETTI.cream, '#f4e9c8');
  assert.equal(CONFETTI.gold, '#e2ba00');
  assert.equal(CONFETTI.paleGold, '#f3d24a');
  assert.equal(CONFETTI.silver, '#d9dde6');
});

test('colorsOf keeps a color only if it is # and six hex digits, in order, each twice', () => {
  assert.deepEqual(colorsOf(['#fff', '#12345g', 'f73434', '#1234567', ' #aabbcc', '#aabbcc', '', '#0a0b0c']).paper, [
    '#aabbcc', '#aabbcc', '#0a0b0c', '#0a0b0c', '#ffffff', '#f4e9c8', '#e2ba00',
  ]);
  assert.deepEqual(colorsOf(['#111111', '#222222', '#333333']).paper.slice(0, 6), ['#111111', '#111111', '#222222', '#222222', '#333333', '#333333']);
});

// ------------------------------------------------------------------ what a throw holds

test('law 1: the same arguments give the same throw after the same advances; another seed gives another throw', () => {
  for (const from of [CORNERS, MOUTH]) {
    for (const seed of SEEDS) {
      const a = confettiThrow(seed, BOX, main(), from);
      const b = confettiThrow(seed, BOX, main(), from);
      assert.deepEqual(a.sheets(), b.sheets());
      assert.deepEqual(a.ribbons(), b.ribbons());
      for (const s of [0.5, 0.25, 1, 2]) {
        a.advance(s);
        b.advance(s);
        assert.deepEqual(a.sheets(), b.sheets(), `seed ${seed} after ${s}`);
        assert.deepEqual(a.ribbons(), b.ribbons(), `seed ${seed} after ${s}`);
        assert.equal(a.seconds, b.seconds);
      }
    }
    for (const [x, y] of [[1, 2], [7, 41], [1000003, 4294967295]] as const) {
      const a = confettiThrow(x, BOX, main(), from);
      const b = confettiThrow(y, BOX, main(), from);
      assert.notDeepEqual(a.sheets(), b.sheets(), `seeds ${x} and ${y} start the same`);
      a.advance(1);
      b.advance(1);
      assert.notDeepEqual(a.sheets(), b.sheets(), `seeds ${x} and ${y} are the same at 1 s`);
    }
  }
});

test('law 2: 170 pieces, 3 to 6 ribbons, and neither number changes', () => {
  assert.equal(CONFETTI.count, 170);
  assert.deepEqual([...CONFETTI.streamers], [3, 6]);
  const boxes = [BOX, { w: 120, h: 80 }, { w: 900, h: 600 }, { w: 2000, h: 1500 }, { w: 1, h: 1 }];
  let seen = 0;
  for (const box of boxes) {
    for (const from of [CORNERS, MOUTH]) {
      for (const seed of [...SEEDS, 5, 6, 8, 9, 10, 11]) {
        const th = confettiThrow(seed, box, main(), from);
        const r0 = th.ribbons().length;
        assert.ok(r0 >= 3 && r0 <= 6, `${r0} ribbons`);
        for (let i = 0; i < 5; i++) {
          assert.equal(th.sheets().length + th.ribbons().length, 170);
          assert.equal(th.ribbons().length, r0);
          th.advance(0.5);
        }
        seen++;
      }
    }
  }
  assert.equal(seen, 5 * 2 * 12);
  for (const c of CFGS) {
    const t = traceOf(c);
    const r0 = t[0]!.ribbons.length;
    for (const s of t) {
      assert.equal(s.sheets.length + s.ribbons.length, 170, c.name);
      assert.equal(s.ribbons.length, r0, c.name);
    }
  }
});

test('law 3: faces come from the right list, 18% to 42% of the sheets are foil and 10% to 36% are discs; no foil list, no foil', () => {
  const boxes = [BOX, { w: 120, h: 80 }, { w: 900, h: 600 }];
  for (const box of boxes) {
    for (const from of [CORNERS, MOUTH]) {
      for (let seed = 1; seed <= 30; seed++) {
        const th = confettiThrow(seed, box, main(), from);
        for (const phase of [0, 1]) {
          if (phase) th.advance(2);
          const sheets = th.sheets();
          for (const s of sheets) {
            assert.ok((s.foil ? main().foil : main().paper).includes(s.face), `sheet face ${s.face} foil=${s.foil}`);
          }
          for (const r of th.ribbons()) assert.ok(main().paper.includes(r.face), `ribbon face ${r.face}`);
          const foil = sheets.filter((s) => s.foil).length / sheets.length;
          const disc = sheets.filter((s) => s.kind === 'disc').length / sheets.length;
          between(foil, 0.18, 0.42, `foil share, seed ${seed}`);
          between(disc, 0.1, 0.36, `disc share, seed ${seed}`);
        }
      }
    }
  }
  const noFoil: Colors = { paper: main().paper, foil: [] };
  for (const seed of SEEDS) {
    const th = confettiThrow(seed, BOX, noFoil, CORNERS);
    assert.equal(th.sheets().length + th.ribbons().length, 170);
    assert.ok(th.sheets().every((s) => !s.foil && main().paper.includes(s.face)));
    assert.ok(th.ribbons().every((r) => main().paper.includes(r.face)));
  }
  const one: Colors = { paper: ['#123456'], foil: ['#654321'] };
  const th = confettiThrow(3, BOX, one, MOUTH);
  assert.ok(th.sheets().every((s) => s.face === (s.foil ? '#654321' : '#123456')));
  assert.ok(th.ribbons().every((r) => r.face === '#123456'));
});

test('law 4: a slip is 4 to 9 by 9 to 18; a disc is round, 6 to 10', () => {
  for (const seed of SEEDS) {
    for (const from of [CORNERS, MOUTH]) {
      const th = confettiThrow(seed, BOX, main(), from);
      for (const phase of [0, 1]) {
        if (phase) th.advance(3);
        let slips = 0;
        let discs = 0;
        for (const s of th.sheets()) {
          if (s.kind === 'slip') {
            slips++;
            between(s.w, 4, 9, 'slip w');
            between(s.h, 9, 18, 'slip h');
          } else {
            discs++;
            assert.equal(s.w, s.h, 'a disc is as wide as it is tall');
            between(s.w, 6, 10, 'disc size');
          }
        }
        assert.ok(slips > 0 && discs > 0, `slips ${slips}, discs ${discs}`);
      }
    }
  }
});

test('law 5: at 0 s everything is at its source, whole and in the air; from the corners, from a mouth, and from a mouth outside the box', () => {
  const boxes = [BOX, { w: 900, h: 600 }, { w: 120, h: 80 }, { w: 2000, h: 1500 }];
  for (const box of boxes) {
    for (const seed of SEEDS) {
      const th = confettiThrow(seed, box, main(), CORNERS);
      assert.equal(th.seconds, 0);
      assert.equal(th.over, false);
      const band = 0.08 * box.w;
      const all = [...th.sheets().map((s) => ({ x: s.x, y: s.y, alpha: s.alpha, landed: s.landed })), ...th.ribbons().map((r) => {
        assert.equal(r.points.length, 1, 'a ribbon has one point at 0 s');
        return { x: r.points[0]!.x, y: r.points[0]!.y, alpha: r.alpha, landed: r.landed };
      })];
      for (const p of all) {
        assert.equal(p.y, box.h);
        assert.ok(p.x <= band + EPS || p.x >= box.w - band - EPS, `x ${p.x} is not within ${band} of a border of ${box.w}`);
        assert.equal(p.alpha, 1);
        assert.equal(p.landed, false);
      }
      const sheets = th.sheets();
      const left = sheets.filter((s) => s.x <= band + EPS).length;
      const right = sheets.filter((s) => s.x >= box.w - band - EPS).length;
      assert.ok(left >= 0.35 * sheets.length, `${left} of ${sheets.length} at the left`);
      assert.ok(right >= 0.35 * sheets.length, `${right} of ${sheets.length} at the right`);
    }
  }
  const mouths: readonly [number, number, number, number][] = [
    // mouth x, mouth y, expected x, expected y
    [250, 200, 250, 200],
    [60, 30, 60, 30],
    [-100, 500, 0, 260],
    [9999, -50, 500, 0],
    [250, 5000, 250, 260],
  ];
  for (const [mx, my, ex, ey] of mouths) {
    for (const seed of SEEDS) {
      const th = confettiThrow(seed, BOX, main(), { kind: 'mouth', x: mx, y: my });
      assert.equal(th.seconds, 0);
      assert.equal(th.over, false);
      const all = [...th.sheets().map((s) => ({ x: s.x, y: s.y, alpha: s.alpha, landed: s.landed })), ...th.ribbons().map((r) => {
        assert.equal(r.points.length, 1);
        return { x: r.points[0]!.x, y: r.points[0]!.y, alpha: r.alpha, landed: r.landed };
      })];
      assert.equal(all.length, 170);
      for (const p of all) {
        assert.equal(p.y, ey, `mouth (${mx}, ${my})`);
        between(p.x, ex - 16, ex + 16, `mouth (${mx}, ${my}) x`);
        assert.equal(p.alpha, 1);
        assert.equal(p.landed, false);
      }
    }
  }
});

// ------------------------------------------------------------------ time

test('Time: advance adds its seconds, runs the whole ticks due, and two half advances are one whole', () => {
  assert.equal(CONFETTI.tick, 1 / 120);
  for (const from of [CORNERS, MOUTH]) {
    for (const seed of SEEDS) {
      const once = confettiThrow(seed, BOX, main(), from);
      const twice = confettiThrow(seed, BOX, main(), from);
      once.advance(1);
      twice.advance(0.5);
      twice.advance(0.5);
      assert.equal(once.seconds, 1);
      assert.equal(twice.seconds, 1);
      assert.deepEqual(twice.sheets(), once.sheets());
      assert.deepEqual(twice.ribbons(), once.ribbons());
      const quarters = confettiThrow(seed, BOX, main(), from);
      for (let i = 0; i < 4; i++) quarters.advance(0.25);
      assert.deepEqual(quarters.sheets(), once.sheets());
      assert.deepEqual(quarters.ribbons(), once.ribbons());
      // and the fall changed something in that second
      assert.notDeepEqual(once.sheets(), confettiThrow(seed, BOX, main(), from).sheets());
    }
  }
});

test('Time: a step that is not finite or not above 0 does nothing', () => {
  const a = confettiThrow(7, BOX, main(), CORNERS);
  const b = confettiThrow(7, BOX, main(), CORNERS);
  a.advance(0.5);
  b.advance(0.5);
  for (const bad of [0, -1, -0.5, NaN, Infinity, -Infinity]) a.advance(bad);
  assert.equal(a.seconds, 0.5);
  assert.deepEqual(a.sheets(), b.sheets());
  assert.deepEqual(a.ribbons(), b.ribbons());
  a.advance(0.5);
  b.advance(0.5);
  assert.deepEqual(a.sheets(), b.sheets());
  assert.equal(a.seconds, 1);
});

test('Time: less than a tick adds seconds but moves nothing until a whole tick has come due', () => {
  const th = confettiThrow(41, BOX, main(), MOUTH);
  const start = confettiThrow(41, BOX, main(), MOUTH);
  th.advance(0.004);
  th.advance(0.002);
  assert.ok(Math.abs(th.seconds - 0.006) < 1e-12);
  assert.deepEqual(th.sheets(), start.sheets());
  assert.deepEqual(th.ribbons(), start.ribbons());
  th.advance(0.006); // 0.012 s in all: one tick, with a remainder
  start.advance(TICK);
  assert.ok(Math.abs(th.seconds - 0.012) < 1e-12);
  assert.deepEqual(th.sheets(), start.sheets());
  assert.deepEqual(th.ribbons(), start.ribbons());
  assert.notDeepEqual(th.sheets(), confettiThrow(41, BOX, main(), MOUTH).sheets(), 'a tick moved something');
});

test('Time: stepping tick by tick keeps seconds at the ticks taken', () => {
  const th = confettiThrow(2, BOX, main(), CORNERS);
  for (let i = 1; i <= 240; i++) {
    th.advance(TICK);
    assert.ok(Math.abs(th.seconds - i * TICK) < 1e-9, `after ${i} ticks seconds is ${th.seconds}`);
  }
});

// ------------------------------------------------------------------ always, at every tick

test('law 6: nothing is past the floor, above the throw\'s ceiling, or off the sides', () => {
  assert.equal(CONFETTI.boxMaxPx, 900);
  assert.equal(CONFETTI.bleedPx, 160);
  assert.equal(CONFETTI.sidePx, 120);
  for (const c of CFGS) {
    const sy = sourceY(c);
    const top = Math.max(0, sy - 900) - 160;
    const t = traceOf(c);
    assert.equal(t.length, TRACE_TICKS + 1);
    for (const s of t) {
      for (const p of s.sheets) {
        assert.ok(p.y <= c.box.h + EPS && p.y >= top - EPS, `${c.name} t=${timeOf(s)}: sheet y ${p.y} outside ${top}..${c.box.h}`);
        assert.ok(p.x >= -120 - EPS && p.x <= c.box.w + 120 + EPS, `${c.name} t=${timeOf(s)}: sheet x ${p.x}`);
      }
      for (const r of s.ribbons) {
        for (const p of r.points) {
          assert.ok(p.y <= c.box.h + EPS && p.y >= top - EPS, `${c.name} t=${timeOf(s)}: ribbon y ${p.y} outside ${top}..${c.box.h}`);
          assert.ok(p.x >= -120 - EPS && p.x <= c.box.w + 120 + EPS, `${c.name} t=${timeOf(s)}: ribbon x ${p.x}`);
        }
      }
    }
  }
});

test('law 7: a sheet falls at most 240 px a second, tick after tick', () => {
  assert.equal(CONFETTI.mostFall, 240);
  for (const c of [...CFGS, ...TALL]) {
    const t = traceOf(c);
    for (let k = 1; k < t.length; k++) {
      const prev = t[k - 1]!;
      const now = t[k]!;
      assert.equal(now.sheets.length, prev.sheets.length);
      for (let i = 0; i < now.sheets.length; i++) {
        const grew = now.sheets[i]!.y - prev.sheets[i]!.y;
        assert.ok(grew <= 240 * TICK + EPS, `${c.name} tick ${k}: sheet ${i} fell ${grew}`);
      }
    }
  }
});

test('law 8: ribbon neighbors stay within a segment, the ribbon only grows, and it has 30 points by 2.7 s', () => {
  assert.equal(CONFETTI.nodes, 30);
  assert.deepEqual([...CONFETTI.ribbonPx], [110, 220]);
  for (const c of CFGS) {
    const t = traceOf(c);
    for (const r of t[0]!.ribbons) between(r.seg * 30, 110, 220, `${c.name} seg*30`);
    for (let k = 0; k < t.length; k++) {
      const now = t[k]!;
      for (let i = 0; i < now.ribbons.length; i++) {
        const r = now.ribbons[i]!;
        between(r.seg * 30, 110, 220, `${c.name} seg*30`);
        assert.ok(r.points.length >= 1 && r.points.length <= 30, `${c.name}: ${r.points.length} points`);
        if (k > 0) assert.ok(r.points.length >= t[k - 1]!.ribbons[i]!.points.length, `${c.name}: ribbon ${i} lost points at tick ${k}`);
        if (now.seconds >= 2.7 + TICK) assert.equal(r.points.length, 30, `${c.name}: ribbon ${i} has ${r.points.length} points at ${now.seconds}`);
        for (let j = 1; j < r.points.length; j++) {
          const a = r.points[j - 1]!;
          const b = r.points[j]!;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          assert.ok(d <= r.seg * 1.02 + 0.5, `${c.name} t=${timeOf(now)}: ribbon ${i} points ${j - 1},${j} are ${d} apart (seg ${r.seg})`);
        }
      }
    }
    assert.ok(t[0]!.ribbons.every((r) => r.points.length === 1));
  }
});

test('law 9: alpha is 0 to 1 and never grows, for sheets and ribbons', () => {
  for (const c of CFGS) {
    const t = traceOf(c);
    for (let k = 0; k < t.length; k++) {
      const now = pieces(t[k]!);
      for (let i = 0; i < now.length; i++) {
        const a = now[i]!.alpha;
        assert.ok(a >= 0 && a <= 1, `${c.name}: alpha ${a}`);
        if (k > 0) assert.ok(a <= pieces(t[k - 1]!)[i]!.alpha + EPS, `${c.name}: piece ${i} alpha grew at tick ${k}`);
      }
    }
  }
});

// ------------------------------------------------------------------ the throw's shape

test('law 10: from the corners, a quarter of the sheets are above the middle at 0.5 s and span 300 px at 1 s', () => {
  for (const seed of [...SEEDS, 5, 6, 8, 9, 10, 11, 12, 13]) {
    const th = confettiThrow(seed, BOX, main(), CORNERS);
    th.advance(0.5);
    const sheets = th.sheets();
    const high = sheets.filter((s) => s.y < 130).length;
    assert.ok(high >= 0.25 * sheets.length, `seed ${seed}: ${high} of ${sheets.length} above the middle at 0.5 s`);
    th.advance(0.5);
    const xs = th.sheets().map((s) => s.x);
    const span = Math.max(...xs) - Math.min(...xs);
    assert.ok(span >= 300, `seed ${seed}: the sheets span ${span} px at 1 s`);
  }
});

test('law 11: from a mouth at (250, 200), half are above it at 0.6 s and a quarter are each side of it at 1 s', () => {
  for (const seed of [...SEEDS, 5, 6, 8, 9, 10, 11, 12, 13]) {
    const th = confettiThrow(seed, BOX, main(), MOUTH);
    th.advance(0.5);
    ticks(th, 12);
    assert.ok(Math.abs(th.seconds - 0.6) < 1e-9);
    const sheets = th.sheets();
    const above = sheets.filter((s) => s.y < 200).length;
    assert.ok(above >= 0.5 * sheets.length, `seed ${seed}: ${above} of ${sheets.length} above the mouth at 0.6 s`);
    const one = confettiThrow(seed, BOX, main(), MOUTH);
    one.advance(1);
    const now = one.sheets();
    const left = now.filter((s) => s.x < 250).length;
    const right = now.filter((s) => s.x > 250).length;
    assert.ok(left >= 0.25 * now.length, `seed ${seed}: ${left} of ${now.length} left of the mouth at 1 s`);
    assert.ok(right >= 0.25 * now.length, `seed ${seed}: ${right} of ${now.length} right of the mouth at 1 s`);
  }
});

test('law 12: between 0.25 s and 0.5 s every sheet\'s tilt changes', () => {
  for (const from of [CORNERS, MOUTH]) {
    for (const seed of [...SEEDS, 5, 6, 8]) {
      const th = confettiThrow(seed, BOX, main(), from);
      th.advance(0.25);
      const early = th.sheets().map((s) => s.tilt);
      th.advance(0.25);
      const late = th.sheets().map((s) => s.tilt);
      assert.equal(early.length, late.length);
      assert.ok(early.length > 0);
      for (let i = 0; i < early.length; i++) assert.notEqual(late[i], early[i], `seed ${seed}: sheet ${i} did not turn`);
    }
  }
});

test('law 13: every ribbon has landed by 6 s and at least 90% of the sheets by 7 s', () => {
  for (const from of [CORNERS, MOUTH]) {
    for (const seed of [...SEEDS, 5, 6, 8, 9, 10, 11]) {
      const th = confettiThrow(seed, BOX, main(), from);
      th.advance(6);
      assert.ok(th.ribbons().length >= 3);
      assert.ok(th.ribbons().every((r) => r.landed), `seed ${seed}: a ribbon is still flying at 6 s`);
      th.advance(1);
      const sheets = th.sheets();
      const landed = sheets.filter((s) => s.landed).length;
      assert.ok(landed >= 0.9 * sheets.length, `seed ${seed}: ${landed} of ${sheets.length} landed by 7 s`);
    }
  }
});

// ------------------------------------------------------------------ landing and ending

test('law 14: a sheet lands once, within 6 px of the floor, and then never moves', () => {
  for (const c of CFGS) {
    const t = traceOf(c);
    const n = t[0]!.sheets.length;
    let landedSome = 0;
    for (let i = 0; i < n; i++) {
      const at = landTick(t, (s) => s.sheets[i]!.landed);
      if (at === Infinity) continue;
      landedSome++;
      const first = t[at]!.sheets[i]!;
      assert.ok(Math.abs(first.y - c.box.h) <= 6 + EPS, `${c.name}: sheet ${i} landed ${first.y} from the floor ${c.box.h}`);
      for (let k = at; k < t.length; k++) {
        const s = t[k]!.sheets[i]!;
        assert.equal(s.landed, true, `${c.name}: sheet ${i} took off again`);
        assert.equal(s.x, first.x);
        assert.equal(s.y, first.y);
        assert.equal(s.spin, first.spin);
        assert.equal(s.tilt, first.tilt);
      }
    }
    if (c.box.h <= 300) assert.ok(landedSome > 100, `${c.name}: only ${landedSome} sheets landed in 10 s`);
  }
});

test('law 14: a ribbon is landed exactly when it has 30 points each within 2 px of the floor, and then never changes', () => {
  for (const c of CFGS) {
    const t = traceOf(c);
    const rn = t[0]!.ribbons.length;
    for (let i = 0; i < rn; i++) {
      for (const s of t) {
        const r = s.ribbons[i]!;
        const lying = r.points.length === 30 && r.points.every((p) => Math.abs(p.y - c.box.h) <= 2);
        if (lying) assert.equal(r.landed, true, `${c.name} t=${timeOf(s)}: ribbon ${i} lies on the floor and is not landed`);
        if (r.landed) assert.ok(lying, `${c.name} t=${timeOf(s)}: ribbon ${i} is landed but is not 30 points on the floor`);
      }
      const at = landTick(t, (s) => s.ribbons[i]!.landed);
      if (c.box.h > 300 && at === Infinity) continue; // a tall box may take longer than the trace
      assert.ok(at < Infinity, `${c.name}: ribbon ${i} never landed in 10 s`);
      const first = t[at]!.ribbons[i]!;
      for (let k = at; k < t.length; k++) {
        const r = t[k]!.ribbons[i]!;
        assert.equal(r.landed, true);
        assert.deepEqual(r.points, first.points, `${c.name}: ribbon ${i} moved after landing`);
      }
    }
  }
});

test('law 15: a landed piece lies at full alpha for 1.6 s, then falls in a straight line to 0 over 0.5 s', () => {
  assert.equal(CONFETTI.lieSeconds, 1.6);
  assert.equal(CONFETTI.fadeSeconds, 0.5);
  const slack = TICK / 0.5 + EPS;
  let tested = 0;
  for (const c of CFGS) {
    const t = traceOf(c);
    const picks: ((s: Snap) => boolean)[] = [];
    const getters: ((s: Snap) => number)[] = [];
    for (let i = 0; i < t[0]!.sheets.length; i++) {
      picks.push((s) => s.sheets[i]!.landed);
      getters.push((s) => s.sheets[i]!.alpha);
    }
    for (let i = 0; i < t[0]!.ribbons.length; i++) {
      picks.push((s) => s.ribbons[i]!.landed);
      getters.push((s) => s.ribbons[i]!.alpha);
    }
    for (let p = 0; p < picks.length; p++) {
      const at = landTick(t, picks[p]!);
      const landT = at / 120;
      if (landT > 7.0) continue;
      tested++;
      const alphaOf = getters[p]!;
      for (const s of t) {
        if (timeOf(s) < landT) continue;
        const want = clamp(1 - (timeOf(s) - landT - 1.6) / 0.5, 0, 1);
        assert.ok(Math.abs(alphaOf(s) - want) <= slack, `${c.name} piece ${p} landed at ${landT}: alpha at ${timeOf(s)} is ${alphaOf(s)}, wanted ${want}`);
      }
      // a straight line: the middle of the fall loses the same amount every tick
      let lastA = NaN;
      for (const s of t) {
        const a = alphaOf(s);
        if (a > 0.04 && a < 0.96 && lastA > 0.04 && lastA < 0.96) {
          assert.ok(Math.abs(lastA - a - TICK / 0.5) < 1e-6, `${c.name} piece ${p}: alpha fell ${lastA - a} in one tick`);
        }
        lastA = a;
      }
      // before it lands (and before 9 s) it is whole
      for (const s of t) {
        if (s.tick >= at) break;
        assert.equal(alphaOf(s), 1, `${c.name} piece ${p}: alpha ${alphaOf(s)} before landing at ${timeOf(s)}`);
      }
    }
  }
  assert.ok(tested > 800, `${tested} pieces checked`);
});

test('law 16: at 9 s every piece not yet fading begins to, landed or not, over 0.5 s', () => {
  assert.equal(CONFETTI.mostSeconds, 9);
  const slack = TICK / 0.5 + EPS;
  let tested = 0;
  let unlanded = 0;
  for (const c of [...TALL, ...CFGS]) {
    const t = traceOf(c);
    const before = t[1070]!; // 8.9 s: nothing fades before 9 s unless it landed 1.6 s ago
    const at = (s: Snap): readonly (Sheet | Ribbon)[] => pieces(s);
    const lands = (i: number): number => {
      const k = landTick(t, (s) => at(s)[i]!.landed);
      return k / 120;
    };
    for (let i = 0; i < at(before).length; i++) {
      const landT = lands(i);
      if (!(landT > 7.0)) continue; // landed early enough that law 15 alone says when it fades
      if (landT + 1.6 >= timeOf(before)) assert.equal(at(before)[i]!.alpha, 1, `${c.name}: piece ${i} fades before 9 s`);
      tested++;
      if (!at(t[1080]!)[i]!.landed) unlanded++;
      const start = Math.min(landT + 1.6, 9);
      for (const s of t) {
        if (timeOf(s) < start - TICK) continue;
        const want = clamp(1 - (timeOf(s) - start) / 0.5, 0, 1);
        assert.ok(Math.abs(at(s)[i]!.alpha - want) <= slack, `${c.name} piece ${i} (landed ${landT}): alpha at ${timeOf(s)} is ${at(s)[i]!.alpha}, wanted ${want}`);
      }
    }
  }
  assert.ok(tested >= 170, `${tested} pieces checked`);
  assert.ok(unlanded >= 150, `only ${unlanded} checked pieces were still in the air at 9 s`);
  for (const c of TALL) {
    const t = traceOf(c);
    assert.ok(t[1080]!.sheets.every((s) => !s.landed), `${c.name}: a sheet fell 2900 px in 9 s`);
  }
});

test('law 17: over is false while any alpha is above 0 and true after, and it is true by 9.5 s and a tick', () => {
  for (const c of [...CFGS, ...TALL]) {
    const t = traceOf(c);
    assert.equal(t[0]!.over, false, c.name);
    for (const s of t) {
      const allGone = pieces(s).every((p) => p.alpha === 0);
      assert.equal(s.over, allGone, `${c.name} t=${timeOf(s)}: over is ${s.over} with alphas ${allGone ? 'all 0' : 'above 0'}`);
    }
    const end = t[1141]!;
    assert.ok(pieces(end).every((p) => p.alpha === 0), `${c.name}: something is still showing at 9.5 s and a tick`);
    assert.equal(end.over, true, c.name);
    assert.equal(t[TRACE_TICKS]!.over, true, c.name);
  }
  // for any box
  const boxes = [{ w: 1, h: 1 }, { w: 40, h: 40 }, { w: 5000, h: 5000 }, { w: 400, h: 3000 }, { w: 3000, h: 20 }];
  for (const box of boxes) {
    for (const from of [CORNERS, { kind: 'mouth', x: box.w / 2, y: box.h / 2 } as const]) {
      const th = confettiThrow(11, box, main(), from);
      assert.equal(th.over, false);
      th.advance(9.5);
      th.advance(TICK);
      assert.equal(th.over, true, `${box.w}x${box.h} ${from.kind}`);
      assert.ok(th.sheets().every((s) => s.alpha === 0));
      assert.ok(th.ribbons().every((r) => r.alpha === 0));
    }
  }
});

// ------------------------------------------------------------------ nothing to throw

test('Nothing to throw: a box with no area, or no paper, gives an empty throw that is over from the start', () => {
  const bad = [
    { w: 0, h: 100 }, { w: 100, h: 0 }, { w: -5, h: 100 }, { w: 100, h: -5 }, { w: NaN, h: 100 }, { w: 100, h: NaN },
    { w: Infinity, h: 100 }, { w: 100, h: Infinity }, { w: 0, h: 0 }, { w: NaN, h: NaN },
  ];
  for (const box of bad) {
    for (const from of [CORNERS, MOUTH]) {
      const th = confettiThrow(1, box, main(), from);
      assert.equal(th.sheets().length, 0, `${box.w}x${box.h}`);
      assert.equal(th.ribbons().length, 0, `${box.w}x${box.h}`);
      assert.equal(th.over, true, `${box.w}x${box.h}`);
      th.advance(1);
      th.advance(9.5);
      assert.equal(th.sheets().length, 0);
      assert.equal(th.ribbons().length, 0);
      assert.equal(th.over, true);
    }
  }
  for (const from of [CORNERS, MOUTH]) {
    const th = confettiThrow(1, BOX, { paper: [], foil: ['#e2ba00'] }, from);
    assert.equal(th.sheets().length, 0);
    assert.equal(th.ribbons().length, 0);
    assert.equal(th.over, true);
    th.advance(2);
    assert.equal(th.over, true);
  }
});

// ------------------------------------------------------------------ shade

const GRID: number[] = [];
for (let i = 0; i * 0.05 <= 2 * Math.PI; i++) GRID.push(i * 0.05);
const hex = (face: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(face.slice(i, i + 2), 16)) as [number, number, number];

/** The faces (and whether each is foil) that throws report, as the spec limits what shade must handle. */
function reportedFaces(): { paper: string[]; foil: string[] } {
  const paper = new Set<string>();
  const foil = new Set<string>();
  const colors = colorsOf(['#f73434', '#6a2fd0', '#ffd23f']);
  for (const seed of SEEDS) {
    const th = confettiThrow(seed, BOX, colors, CORNERS);
    for (const s of th.sheets()) (s.foil ? foil : paper).add(s.face);
    for (const r of th.ribbons()) paper.add(r.face);
  }
  return { paper: [...paper], foil: [...foil] };
}

test('shade: three whole numbers 0 to 255, the same for the same arguments, over the whole grid', () => {
  const { paper, foil } = reportedFaces();
  assert.ok(paper.length >= 6 && foil.length >= 3, `faces: ${paper.length} paper, ${foil.length} foil`);
  for (const [faces, isFoil] of [[paper, false], [foil, true]] as const) {
    for (const face of faces) {
      for (const tilt of GRID) {
        for (const spin of GRID.filter((_, i) => i % 7 === 0)) {
          const a = shade(face, isFoil, tilt, spin);
          assert.equal(a.length, 3);
          for (const c of a) assert.ok(Number.isInteger(c) && c >= 0 && c <= 255, `${face} ${tilt} ${spin}: ${a}`);
          assert.deepEqual(shade(face, isFoil, tilt, spin), a);
        }
      }
    }
  }
});

test('law 18: paper is never darker than 78% of its face, nor lighter than the face moved 55% to white', () => {
  const { paper } = reportedFaces();
  assert.ok(paper.includes('#f73434') && paper.includes('#ffffff') && paper.includes('#f4e9c8'));
  for (const face of paper) {
    const base = hex(face);
    for (const tilt of GRID) {
      for (const spin of GRID) {
        const out = shade(face, false, tilt, spin);
        for (let c = 0; c < 3; c++) {
          const lo = 0.78 * base[c]! - 1;
          const hi = base[c]! + 0.55 * (255 - base[c]!) + 1;
          assert.ok(out[c]! >= lo && out[c]! <= hi, `${face} tilt ${tilt} spin ${spin}: channel ${c} is ${out[c]}, wanted ${lo} to ${hi}`);
        }
      }
    }
  }
});

test('law 19: paper\'s back is paler than its face', () => {
  const { paper } = reportedFaces();
  for (const face of paper) {
    for (const tilt of GRID) {
      if (Math.cos(tilt) <= 0.05) continue;
      for (const spin of GRID) {
        const front = shade(face, false, tilt, spin);
        const back = shade(face, false, tilt + Math.PI, spin);
        for (let c = 0; c < 3; c++) assert.ok(back[c]! >= front[c]!, `${face} tilt ${tilt} spin ${spin}: channel ${c} back ${back[c]} < face ${front[c]}`);
        if (face === '#f73434') assert.ok(back[1]! > front[1]!, `#f73434 tilt ${tilt} spin ${spin}: green ${back[1]} is not above ${front[1]}`);
      }
    }
  }
});

test('law 20: foil flashes bright somewhere and is mostly dark', () => {
  const { foil } = reportedFaces();
  assert.ok(foil.includes('#e2ba00') && foil.includes('#f3d24a') && foil.includes('#d9dde6'), foil.join());
  for (const face of foil) {
    const sum = hex(face).reduce((a, b) => a + b, 0);
    let flash = false;
    let dark = 0;
    let all = 0;
    for (const tilt of GRID) {
      for (const spin of GRID) {
        const out = shade(face, true, tilt, spin);
        if (out.every((c) => c >= 235)) flash = true;
        if (out[0] + out[1] + out[2] < sum) dark++;
        all++;
      }
    }
    assert.ok(flash, `${face}: foil never flashes`);
    assert.ok(dark >= all / 2, `${face}: dark on ${dark} of ${all} grid points`);
  }
});
