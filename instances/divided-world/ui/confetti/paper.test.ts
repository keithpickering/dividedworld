/**
 * The builder's tests for the paper confetti's throw (the Paper confetti plan, Task 1). The plan's acceptance pack
 * (paper.acceptance.test.ts) holds the laws one by one over a few fixed throws; these pin the behavior a build could
 * break while keeping those green: the counts hold for any seed (the shares are drawn, not left to chance), a throw is
 * a pure function of its arguments, time is whole ticks with the remainder kept, a landed piece lies and fades on the
 * tick it should, and the shading keeps paper paper and foil foil.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/confetti/paper.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFETTI, colorsOf, confettiThrow, seedOf, shade, type From } from './paper.ts';

const TICK = 1 / 120;
const BOX = { w: 500, h: 260 } as const;
const CORNERS: From = { kind: 'corners' };
const MOUTH: From = { kind: 'mouth', x: 250, y: 200 };
/** Built on first use and shared by the cases. */
let made: ReturnType<typeof colorsOf> | undefined;
const colors = (): ReturnType<typeof colorsOf> => (made ??= colorsOf(['#6a2fd0', '#ffd23f']));

const hex = (face: string): number[] => [1, 3, 5].map((i) => parseInt(face.slice(i, i + 2), 16));
const tickAll = (th: ReturnType<typeof confettiThrow>, n: number): void => {
  for (let i = 0; i < n; i++) th.advance(TICK);
};

test('seedOf is FNV-1a, and colorsOf makes the spec table', () => {
  assert.equal(seedOf(''), 2166136261);
  assert.equal(seedOf('post-1'), seedOf('post-1'));
  assert.deepEqual(colorsOf(['#f73434']), {
    paper: ['#f73434', '#f73434', '#ffffff', '#f4e9c8', '#e2ba00'],
    foil: ['#e2ba00', '#f3d24a', '#d9dde6'],
  });
  assert.deepEqual(colorsOf(['red', '#abc']).paper, ['#ffffff', '#f4e9c8', '#e2ba00']);
});

test('a throw is a pure function of its arguments, and another seed throws another', () => {
  for (const from of [CORNERS, MOUTH]) {
    const a = confettiThrow(5, BOX, colors(), from);
    const b = confettiThrow(5, BOX, colors(), from);
    a.advance(1.25);
    b.advance(0.25);
    b.advance(1);
    assert.deepEqual(a.sheets(), b.sheets());
    assert.deepEqual(a.ribbons(), b.ribbons());
    const c = confettiThrow(6, BOX, colors(), from);
    c.advance(1.25);
    assert.notDeepEqual(a.sheets(), c.sheets());
  }
});

test('every seed holds 170 pieces, 3 to 6 ribbons, and foil and disc shares inside their bounds', () => {
  const ribbons = new Set<number>();
  for (let seed = 1; seed <= 300; seed++) {
    const th = confettiThrow(seed, BOX, colors(), seed % 2 ? CORNERS : MOUTH);
    const sheets = th.sheets();
    assert.equal(sheets.length + th.ribbons().length, CONFETTI.count);
    ribbons.add(th.ribbons().length);
    const foil = sheets.filter((s) => s.foil).length / sheets.length;
    const disc = sheets.filter((s) => s.kind === 'disc').length / sheets.length;
    assert.ok(foil >= 0.18 && foil <= 0.42, `seed ${seed}: foil ${foil}`);
    assert.ok(disc >= 0.1 && disc <= 0.36, `seed ${seed}: disc ${disc}`);
  }
  assert.deepEqual([...ribbons].sort(), [3, 4, 5, 6], 'all four ribbon counts turn up');
});

test('two half-second advances are one second, a step that is not a time does nothing, and a part of a tick is kept', () => {
  const once = confettiThrow(9, BOX, colors(), CORNERS);
  const twice = confettiThrow(9, BOX, colors(), CORNERS);
  once.advance(1);
  twice.advance(0.5);
  for (const bad of [0, -1, NaN, Infinity]) twice.advance(bad);
  twice.advance(0.5);
  assert.equal(twice.seconds, 1);
  assert.deepEqual(twice.sheets(), once.sheets());
  assert.deepEqual(twice.ribbons(), once.ribbons());
  // 0.004 s and 0.008 s are a tick and a third in all: one tick has run, and the third counts toward the next.
  const parts = confettiThrow(9, BOX, colors(), CORNERS);
  const one = confettiThrow(9, BOX, colors(), CORNERS);
  parts.advance(0.004);
  assert.deepEqual(parts.sheets(), confettiThrow(9, BOX, colors(), CORNERS).sheets());
  parts.advance(0.008);
  one.advance(TICK);
  assert.deepEqual(parts.sheets(), one.sheets());
  parts.advance(0.006); // 0.018 s in all: the left-over 0.44 of a tick and 0.72 more make a tick
  one.advance(TICK);
  assert.deepEqual(parts.sheets(), one.sheets(), 'the left-over part of a tick counts toward the next');
});

test('a sheet lies at full alpha for 192 ticks after it lands, then loses a sixtieth a tick, and the throw is over by 9.5 s', () => {
  const th = confettiThrow(3, BOX, colors(), CORNERS);
  const landedAt: number[] = [];
  const alphas: number[][] = [];
  for (let k = 0; k <= 1141; k++) {
    if (k) th.advance(TICK);
    const sheets = th.sheets();
    sheets.forEach((s, i) => {
      if (s.landed && landedAt[i] === undefined) landedAt[i] = k;
    });
    alphas.push(sheets.map((s) => s.alpha));
  }
  const first = landedAt.findIndex((k) => k !== undefined && k < 400);
  assert.ok(first >= 0, 'something landed in the first 3.3 s');
  const k0 = landedAt[first]!;
  assert.equal(alphas[k0]![first], 1);
  assert.equal(alphas[k0 + 192]![first], 1);
  assert.ok(Math.abs(alphas[k0 + 192 + 30]![first]! - 0.5) < 1e-9);
  assert.equal(alphas[k0 + 192 + 60]![first], 0);
  assert.equal(th.over, true);
  assert.ok(th.sheets().every((s) => s.alpha === 0) && th.ribbons().every((r) => r.alpha === 0));
});

test('a throw that cannot land by 9 s begins to fade at 9 s and ends at 9.5 s', () => {
  const th = confettiThrow(2, { w: 400, h: 3000 }, colors(), { kind: 'mouth', x: 200, y: 100 });
  tickAll(th, 1079);
  assert.ok(th.sheets().every((s) => s.alpha === 1 && !s.landed));
  assert.ok(th.ribbons().every((r) => r.alpha === 1 && !r.landed));
  tickAll(th, 1);
  assert.equal(th.over, false);
  tickAll(th, 30);
  assert.ok(th.sheets().every((s) => Math.abs(s.alpha - 0.5) < 1e-9));
  tickAll(th, 29);
  assert.equal(th.over, false);
  tickAll(th, 1);
  assert.equal(th.over, true);
});

test('every ribbon is a chain that never stretches, has 30 points by 2.7 s and lies down by 6 s; sheets never fall faster than 240 px a second', () => {
  for (const from of [CORNERS, MOUTH]) {
    for (let seed = 1; seed <= 12; seed++) {
      const th = confettiThrow(seed, BOX, colors(), from);
      let prev = th.sheets().map((s) => s.y);
      const counts = th.ribbons().map((r) => r.points.length);
      for (let k = 1; k <= 840; k++) {
        th.advance(TICK);
        th.sheets().forEach((s, i) => {
          assert.ok(s.y - prev[i]! <= 240 * TICK + 1e-9, `seed ${seed} tick ${k}: sheet ${i} fell ${s.y - prev[i]!}`);
          prev[i] = s.y;
        });
        th.ribbons().forEach((r, i) => {
          assert.ok(r.points.length >= counts[i]!);
          counts[i] = r.points.length;
          for (let j = 1; j < r.points.length; j++) {
            const d = Math.hypot(r.points[j]!.x - r.points[j - 1]!.x, r.points[j]!.y - r.points[j - 1]!.y);
            assert.ok(d <= r.seg * 1.02 + 0.5, `seed ${seed} tick ${k}: ribbon ${i} stretched to ${d} of ${r.seg}`);
          }
        });
        if (k === 330) assert.ok(th.ribbons().every((r) => r.points.length === 30));
        if (k === 720) assert.ok(th.ribbons().every((r) => r.landed), `seed ${seed}: a ribbon is still flying at 6 s`);
      }
    }
  }
});

test('nothing to throw is a throw that is over', () => {
  for (const box of [{ w: 0, h: 100 }, { w: 100, h: NaN }, { w: Infinity, h: 5 }]) {
    const th = confettiThrow(1, box, colors(), CORNERS);
    assert.equal(th.sheets().length + th.ribbons().length, 0);
    assert.equal(th.over, true);
  }
  const bare = confettiThrow(1, BOX, { paper: [], foil: [] }, MOUTH);
  assert.equal(bare.sheets().length + bare.ribbons().length, 0);
  assert.equal(bare.over, true);
});

test('shade keeps paper between 78% of its face and the face moved 55% to white, with the back paler', () => {
  for (const face of ['#f73434', '#ffffff', '#6a2fd0', '#f4e9c8']) {
    const base = hex(face);
    for (let t = 0; t < 6.3; t += 0.1) {
      for (let s = 0; s < 6.3; s += 0.1) {
        const out = shade(face, false, t, s);
        for (let c = 0; c < 3; c++) {
          assert.ok(Number.isInteger(out[c]!) && out[c]! >= 0.78 * base[c]! - 1 && out[c]! <= base[c]! + 0.55 * (255 - base[c]!) + 1);
        }
        if (Math.cos(t) > 0.05) {
          const back = shade(face, false, t + Math.PI, s);
          for (let c = 0; c < 3; c++) assert.ok(back[c]! >= out[c]!);
        }
      }
    }
  }
});

test('shade makes foil dark most of the time and white at its flash, for each foil color', () => {
  for (const face of [CONFETTI.gold, CONFETTI.paleGold, CONFETTI.silver]) {
    const sum = hex(face).reduce((a, b) => a + b, 0);
    let flash = 0;
    let dark = 0;
    let all = 0;
    for (let t = 0; t < 6.3; t += 0.05) {
      for (let s = 0; s < 6.3; s += 0.05) {
        const out = shade(face, true, t, s);
        if (out.every((c) => c >= 235)) flash++;
        if (out[0] + out[1] + out[2] < sum) dark++;
        all++;
      }
    }
    assert.ok(flash > 0, `${face} never flashes`);
    assert.ok(dark > 0.6 * all, `${face} is dark on ${dark} of ${all}`);
    assert.ok(flash < 0.05 * all, `${face} flashes on ${flash} of ${all}: a flash is a flash`);
  }
});

test('the walls hold: nothing goes above the top bleed or outside the sides, in a tall box and in a narrow one', () => {
  const cases: { box: { w: number; h: number }; from: From; sy: number }[] = [
    { box: { w: 900, h: 900 }, from: CORNERS, sy: 900 },
    { box: { w: 900, h: 900 }, from: { kind: 'mouth', x: 450, y: 900 }, sy: 900 },
    { box: { w: 40, h: 900 }, from: CORNERS, sy: 900 },
    { box: { w: 40, h: 300 }, from: { kind: 'mouth', x: 0, y: 300 }, sy: 300 },
  ];
  for (const { box, from, sy } of cases) {
    const top = Math.max(0, sy - 900) - 160;
    let highest = Infinity;
    let leftmost = Infinity;
    let rightmost = -Infinity;
    for (let seed = 1; seed <= 6; seed++) {
      const th = confettiThrow(seed, box, colors(), from);
      const see = (p: { x: number; y: number }, what: string, k: number): void => {
        highest = Math.min(highest, p.y);
        leftmost = Math.min(leftmost, p.x);
        rightmost = Math.max(rightmost, p.x);
        assert.ok(p.y >= top - 1e-9, `${what} at tick ${k} is at y ${p.y}, above ${top}`);
        assert.ok(p.x >= -120 - 1e-9 && p.x <= box.w + 120 + 1e-9, `${what} at tick ${k} is at x ${p.x}`);
      };
      for (let k = 1; k <= 600; k++) {
        th.advance(TICK);
        th.sheets().forEach((s) => see(s, 'a sheet', k));
        th.ribbons().forEach((r) => r.points.forEach((p) => see(p, 'a ribbon point', k)));
      }
    }
    // The tall boxes are thrown hard enough to reach the top wall, so there it is the wall that holds the law. The sides are not reached by any seed
    // (a throw is aimed to stay inside them), so for the narrow boxes the law is held by the aim, and the bound is all there is to check.
    if (box.h === 900) assert.ok(highest <= top + 1e-9, `the throw reaches the top wall (highest ${highest})`);
    assert.ok(leftmost >= -120 - 1e-9 && rightmost <= box.w + 120 + 1e-9);
  }
});

test('a landed sheet freezes, and a landed ribbon lies 1.6 s and fades over 0.5 s', () => {
  const th = confettiThrow(4, BOX, colors(), CORNERS);
  const seen: { x: number; y: number; spin: number; tilt: number }[] = [];
  const sheetLanded: number[] = [];
  const ribbonLanded: number[] = [];
  const ribbonPts: string[] = [];
  const ribbonAlpha: number[][] = [];
  for (let k = 0; k <= 900; k++) {
    if (k) th.advance(TICK);
    th.sheets().forEach((s, i) => {
      if (!s.landed) return;
      if (sheetLanded[i] === undefined) {
        sheetLanded[i] = k;
        seen[i] = { x: s.x, y: s.y, spin: s.spin, tilt: s.tilt };
      }
      assert.deepEqual({ x: s.x, y: s.y, spin: s.spin, tilt: s.tilt }, seen[i], `sheet ${i} moved after landing`);
    });
    th.ribbons().forEach((r, i) => {
      (ribbonAlpha[i] ??= []).push(r.alpha);
      if (!r.landed) return;
      const pts = JSON.stringify(r.points);
      if (ribbonLanded[i] === undefined) { ribbonLanded[i] = k; ribbonPts[i] = pts; }
      assert.equal(pts, ribbonPts[i], `ribbon ${i} moved after landing`);
    });
  }
  assert.ok(sheetLanded.filter((k) => k !== undefined).length > 50, 'most sheets landed');
  assert.ok(th.ribbons().length > 0 && ribbonLanded.every((k) => k !== undefined));
  ribbonLanded.forEach((k0, i) => {
    const a = ribbonAlpha[i]!;
    assert.equal(a[k0 + 192], 1, `ribbon ${i} still full 1.6 s after it lands`);
    assert.ok(Math.abs(a[k0 + 192 + 30]! - 0.5) < 1e-9, `ribbon ${i} is half gone 0.25 s later`);
    assert.equal(a[k0 + 192 + 60], 0, `ribbon ${i} is gone 0.5 s after it begins to fade`);
  });
});

test('a mouth outside the box is taken at the nearest place inside it', () => {
  const out = confettiThrow(8, BOX, colors(), { kind: 'mouth', x: -300, y: 9000 });
  const edge = confettiThrow(8, BOX, colors(), { kind: 'mouth', x: 0, y: BOX.h });
  assert.ok(out.sheets().every((s) => s.y === BOX.h && s.x >= -16 && s.x <= 16));
  out.advance(1);
  edge.advance(1);
  assert.deepEqual(out.sheets(), edge.sheets());
  assert.deepEqual(out.ribbons(), edge.ribbons());
  const high = confettiThrow(8, BOX, colors(), { kind: 'mouth', x: 900, y: -50 });
  assert.ok(high.sheets().every((s) => s.y === 0 && s.x >= BOX.w - 16 && s.x <= BOX.w + 16));
});

test('an empty foil list gives no foil sheet', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const th = confettiThrow(seed, BOX, { paper: colors().paper, foil: [] }, seed % 2 ? CORNERS : MOUTH);
    assert.equal(th.sheets().length + th.ribbons().length, CONFETTI.count);
    assert.ok(th.sheets().every((s) => !s.foil && colors().paper.includes(s.face)));
  }
});
