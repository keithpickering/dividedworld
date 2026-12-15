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
  const cases: { box: { w: number; h: number }; source: From; sy: number }[] = [
    { box: { w: 900, h: 900 }, source: CORNERS, sy: 900 },
    { box: { w: 900, h: 900 }, source: { kind: 'mouth', x: 450, y: 900 }, sy: 900 },
    { box: { w: 40, h: 900 }, source: CORNERS, sy: 900 },
    { box: { w: 40, h: 300 }, source: { kind: 'mouth', x: 0, y: 300 }, sy: 300 },
  ];
  for (const { box, source, sy } of cases) {
    const top = Math.max(0, sy - 900) - 160;
    let highest = Infinity;
    let leftmost = Infinity;
    let rightmost = -Infinity;
    for (let seed = 1; seed <= 6; seed++) {
      const th = confettiThrow(seed, box, colors(), source);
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

// The motion as the owner approved it by eye, pinned. Where a law in the plan's Spec notices a tuning constant (how hard the air brakes, how fast
// a sheet tumbles, where a cannon aims) the acceptance pack holds it; this holds the rest to the numbers the bench's feel was recorded at: seed 7, a
// 500 by 260 box, two colors, a few named pieces at a few times. It pins the motion and no law, so when the motion is retuned on purpose it is
// re-recorded (run a throw of these arguments, print the same fields to four places, and paste them here); it is never loosened to a looser tolerance.
const PIN_BOX = { w: 500, h: 260 } as const;
const PIN_TIMES = [0.25, 0.75, 1.5, 3] as const;
/** Per time, sheets 0 to 7 as [x, y, tilt, spin]. */
const PIN_SHEETS = {
  corners: [
    [[38.5705, 165.2012, 3.8921, 2.524], [399.1812, 87.2124, 4.7127, 3.163], [48.8801, 200.0639, -3.3251, 5.5627], [383.4484, 130.7741, 3.4587, 2.6314], [91.7481, 117.54, 5.8741, 4.7453], [441.4313, 198.8506, 5.6807, 6.262], [51.1329, 126.4866, -2.7254, 3.2979], [462.6429, 170.8012, 2.6267, 3.4411]],
    [[90.3529, 46.7783, -1.8268, 3.4292], [324.662, -39.0776, 13.5717, 4.3319], [67.9233, 161.1561, -11.1795, 5.5987], [200.299, -56.7867, -3.9072, 2.6329], [172.4488, -23.533, 13.1307, 3.9038], [399.6307, 183.9788, 12.3336, 6.2589], [76.2216, -2.7425, -14.119, 2.092], [438.5122, 88.954, 6.2231, 2.133]],
    [[107.911, 82.6944, -7.0291, 4.908], [302.1853, -4.8035, 21.5347, 6.0676], [74.1818, 222.2196, -22.1559, 5.783], [143.8712, -41.6588, -10.8438, 2.611], [196.8861, 6.1559, 19.4902, 2.6426], [386.9469, 252.3209, 21.9157, 6.2911], [83.7647, 30.3887, -24.0953, 0.3422], [426.999, 137.3546, 9.9952, 0.3496]],
    [[107.9909, 257.2283, -20.1723, 7.703], [299.4179, 169.6481, 41.1467, 9.5907], [74.0077, 256.7703, 1.5746, 5.8114], [137.4922, 130.3013, -25.5695, 2.7183], [198.6872, 179.9328, 35.1156, 0.1248], [386.2747, 256.2978, 1.6459, 6.3135], [84.4778, 204.7461, -50.2309, -3.1431], [431.5953, 257.3722, 1.5589, -2.1885]],
  ],
  mouth: [
    [[263.035, 120.2667, 3.8921, 2.524], [186.1507, 54.8121, 4.7127, 3.163], [276.2479, 149.9779, -3.3008, 5.5629], [152.0607, 91.0838, 3.4587, 2.6314], [310.2903, 80.159, 5.8741, 4.7453], [199.4722, 149.4148, 5.5491, 6.2646], [277.7864, 87.7204, -2.7254, 3.2979], [232.7557, 125.1727, 2.6267, 3.4411]],
    [[305.7439, 26.0937, -1.4778, 3.4143], [124.5819, -45.5952, 13.0775, 4.3025], [292.1635, 123.1736, -10.4739, 5.6247], [2.9456, -61.8093, -3.7857, 2.6367], [376.9993, -33.1637, 12.7638, 3.8807], [166.3347, 143.398, 11.6686, 6.2968], [298.7252, -15.4487, -13.4073, 2.1149], [212.3741, 61.9914, 5.9236, 2.1358]],
    [[319.4888, 69.8442, -6.7333, 4.9335], [106.496, -3.3446, 21.059, 6.0986], [296.0817, 187.9011, -21.6711, 5.7818], [-42.1771, -35.9268, -10.3909, 2.636], [398.4499, 5.366, 19.1322, 2.6304], [156.5501, 214.5002, 21.3628, 6.3105], [305.1727, 25.7064, -23.5362, 0.3392], [203.3915, 115.1266, 9.7737, 0.294]],
    [[318.7428, 245.4166, -19.9138, 7.7207], [103.8561, 172.4082, 40.7372, 9.5918], [296.254, 256.7703, 1.5746, 5.8807], [-45.2065, 137.6036, -25.1672, 2.7262], [400.5201, 180.4246, 34.8139, 0.1182], [155.7638, 256.2978, 1.6459, 6.3564], [305.6013, 201.248, -49.7539, -3.1499], [205.0766, 257.3722, 1.5589, -2.6213]],
  ],
} as const;
/** Per time, every ribbon as [points out, first x, first y, last x, last y]. */
const PIN_RIBBONS = {
  corners: [
    [[24, 441.5986, 161.6951, 469.9954, 232.0894], [24, 68.5015, 136.2023, 31.402, 229.298], [15, 452.0143, 174.3999, 481.7811, 242.0906], [15, 79.8892, 165.6017, 51.7565, 215.3622], [22, 435.9326, 99.5376, 459.0641, 211.4004]],
    [[30, 430.5166, 153.7912, 469.9559, 251.4225], [30, 83.0876, 121.1304, 38.2561, 235.8349], [30, 409.527, 101.4677, 464.5589, 238.3352], [30, 119.7891, 115.2012, 85.3808, 178.6445], [30, 422.9103, 59.7387, 449.8745, 199.4167]],
    [[30, 434.2795, 221.1227, 470.5513, 259.5], [30, 91.8138, 185.0088, 45.014, 259.5], [30, 397.9131, 158.4273, 451.4448, 240.8458], [30, 127.4424, 178.7692, 104.1257, 228.1914], [30, 412.8102, 120.8138, 434.8919, 249.7397]],
    [[30, 428.7075, 259.5, 470.5203, 259.5], [30, 89.9873, 258.9912, 45.0564, 259.5], [30, 405.9505, 258.1966, 417.5534, 259.5], [30, 125.5593, 258.6743, 132.0934, 259.5], [30, 421.5146, 258.6295, 434.8081, 259.5]],
  ],
  mouth: [
    [[21, 213.0911, 118.6186, 236.5172, 174.8834], [22, 291.4446, 96.9523, 262.8302, 166.0403], [14, 207.2426, 128.1548, 233.6348, 186.1612], [15, 306.689, 116.5117, 275.4754, 168.7064], [22, 234.0369, 54.8799, 256.8683, 176.8128]],
    [[30, 195.1592, 100.6799, 235.9075, 193.1103], [30, 313.1533, 69.7338, 267.2095, 178.2939], [30, 165.7881, 62.1564, 216.4329, 174.774], [30, 349.7427, 65.8184, 300.0855, 151.5304], [30, 219.7992, 3.2037, 243.4343, 167.983]],
    [[30, 198.5354, 166.3233, 213.2894, 224.8204], [30, 321.8856, 131.8253, 268.652, 219.5235], [30, 155.4748, 120.8676, 197.5738, 227.8685], [30, 358.2874, 128.1328, 317.1877, 205.1503], [30, 209.0095, 60.6701, 248.3323, 171.8891]],
    [[30, 190.7734, 258.6311, 192.8289, 259.5], [30, 313.3182, 258.235, 307.7559, 259.5], [30, 164.5903, 258.7002, 189.8275, 259.5], [30, 350.869, 259.5, 357.5567, 258.0687], [30, 216.9201, 203.6035, 214.8831, 259.5]],
  ],
} as const;

for (const [name, from] of [['corners', CORNERS], ['mouth', MOUTH]] as const) {
  test(`the ${name} throw of seed 7 moves as it was recorded (sheets 0 to 7, every ribbon)`, () => {
    const th = confettiThrow(7, PIN_BOX, colors(), from);
    let now = 0;
    PIN_TIMES.forEach((at, k) => {
      th.advance(at - now);
      now = at;
      th.sheets().slice(0, 8).forEach((s, i) => {
        [s.x, s.y, s.tilt, s.spin].forEach((v, f) => assert.ok(Math.abs(v - PIN_SHEETS[name][k]![i]![f]!) < 1e-3, `${name} sheet ${i} at ${at} s, field ${f}: ${v}`));
      });
      assert.equal(th.ribbons().length, PIN_RIBBONS[name][k]!.length);
      th.ribbons().forEach((r, i) => {
        const p = r.points, ends = [p.length, p[0]!.x, p[0]!.y, p[p.length - 1]!.x, p[p.length - 1]!.y];
        ends.forEach((v, f) => assert.ok(Math.abs(v - PIN_RIBBONS[name][k]![i]![f]!) < 1e-3, `${name} ribbon ${i} at ${at} s, field ${f}: ${v}`));
      });
    });
  });
}

test('a mouth with no place (not a number) is taken at the middle of the box\'s width', () => {
  const th = confettiThrow(7, BOX, colors(), { kind: 'mouth', x: Number.NaN, y: 200 });
  for (const s of th.sheets()) assert.ok(Math.abs(s.x - BOX.w / 2) <= 15, `a sheet starts within the mouth's spread of the middle: ${s.x}`);
  for (const r of th.ribbons()) assert.ok(Math.abs(r.points[0]!.x - BOX.w / 2) <= 15);
});
