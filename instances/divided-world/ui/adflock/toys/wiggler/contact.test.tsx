/**
 * The Wiggler's legs always touch his body (the owner's "legs should always contact body"). The toy's parts are laid out by `partsOf` and composited here from the decoded sheet exactly as they are drawn: each part's box, left and bottom,
 * the flip by its facing, at 2x. Contact is judged by pixels: for each leg (a run of the feet's columns whose art starts in the box's first two rows) that has any of the body's opaque pixels over it, one of the leg's columns must
 * have the body's lowest opaque pixel no higher than the row directly above the leg's top row. A box's bottom edge is not what is judged: a segment is a circle, narrower at its bottom.
 *
 * Rounding. The browser's compositor rounds a part's `left` to whole px when it draws it, while the DOM keeps the unrounded value; `partsOf` judges a part at `Math.round(left)`, and `OVERLAP`'s 2 px (the leg's top reaches 2 px
 * into the part standing on it) absorbs the half pixel by which the drawn column can differ from the judged one. Here the parts are placed at the rounded `left`, as the compositor does.
 */
import { describe, expect, test, vi } from 'vitest';
import { ANNOYED_HEAD, CALM_HEADS, FEET_BOXES, LIT_HEAD, MAD_HEAD, type Box } from './sprites.ts';
import { SEGMENTS, look, wiggler, type Color } from './model.ts';
import { partsOf, placesOf } from './Toy.tsx';
import { decode, px, sheet } from './sheet.fixtures.ts';

const Z = 2;
const png = decode(sheet());
const l0 = look(wiggler(), 0);
/** A floor wide enough that all five parts walk the same way at once. */
const FLOOR = 400;

interface Placed { readonly clip?: readonly [number, number] | undefined; readonly box: Box; readonly left: number; readonly bottom: number; readonly facing: 1 | -1; readonly key: string }

/** The drawn opaque pixels of a part: for each drawn column (stage px, 2 px to a sheet column) the lowest and highest opaque y (px up from the stage's bottom), and a set of its opaque cells. */
function cells(p: Placed): Map<number, { y: number; h: number }[]> {
  const [bx, by, bw, bh] = p.box;
  const out = new Map<number, { y: number; h: number }[]>();
  const left = Math.round(p.left);
  for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
    if (px(png, bx + i, by + j)[3] !== 255) continue;
    /* Columns the toy clips away are not drawn. */
    if (p.clip && (i < p.clip[0] || i >= p.clip[1])) continue;
    const dx = left + (p.facing === 1 ? bw - 1 - i : i) * Z;
    const y = p.bottom + (bh - 1 - j) * Z;
    for (let d = 0; d < Z; d++) { const col = out.get(dx + d) ?? []; col.push({ y, h: Z }); out.set(dx + d, col); }
  }
  return out;
}

interface Verdict { readonly legs: number; readonly covered: number; readonly touching: number; readonly misses: string[] }

/** Judges every leg of the feet against the body, for one laid-out pose. */
function judge(parts: readonly Placed[], label: string): Verdict {
  const feet = parts.find((p) => p.key === 'feet')!;
  const body = parts.filter((p) => p.key !== 'feet').map(cells);
  const lowest = new Map<number, number>();
  for (const c of body) for (const [x, ys] of c) for (const { y } of ys) lowest.set(x, Math.min(lowest.get(x) ?? Infinity, y));
  const feetCols = cells(feet);
  const bh = feet.box[3];
  /* A leg: consecutive drawn columns whose feet art starts in the box's first two sheet rows, with the same top. */
  const tops = [...feetCols].map(([x, ys]) => ({ x, top: Math.max(...ys.map((c) => c.y)) + Z })).sort((a, b) => a.x - b.x)
    .filter((c) => c.top >= feet.bottom + (bh - 2) * Z);
  const legs: { cols: number[]; top: number }[] = [];
  for (const c of tops) { const last = legs.at(-1); if (last && last.top === c.top && last.cols.at(-1)! + 1 === c.x) last.cols.push(c.x); else legs.push({ cols: [c.x], top: c.top }); }
  let covered = 0, touching = 0;
  const misses: string[] = [];
  for (const leg of legs) {
    const over = leg.cols.filter((x) => lowest.has(x));
    if (over.length === 0) { misses.push(`${label}: leg at columns ${leg.cols[0]}-${leg.cols.at(-1)} stands bare, with no body over it`); continue; }
    covered++;
    /* The body's lowest pixel in the column is at or below the row directly above the leg's top row (the leg's top row is [top - 2, top)): `y < top + 2`. */
    if (over.some((x) => lowest.get(x)! < leg.top + Z)) touching++;
    else misses.push(`${label}: leg at columns ${leg.cols[0]}-${leg.cols.at(-1)} tops at ${leg.top}, the body's lowest pixel over it is at ${Math.min(...over.map((x) => lowest.get(x)!))}`);
  }
  return { legs: legs.length, covered, touching, misses };
}

const poseAt = (s: number, reduced = false): readonly Placed[] => partsOf(placesOf(s, FLOOR), l0, CALM_HEADS[0]!, s, reduced);

describe('the legs touch the body', () => {
  /* Right-walking: s from the point the tail has left the wall to the point the head reaches the other; left-walking the same after the fold. */
  const right = Array.from({ length: 300 }, (_, i) => 80 + i);
  const left = Array.from({ length: 300 }, (_, i) => FLOOR + 80 + i);

  test('walking straight mid-floor, both ways, every leg of every frame touches', () => {
    const frames = new Set<number>();
    for (const s of [...right, ...left]) {
      const feet = poseAt(s).find((p) => p.key === 'feet')!;
      frames.add(FEET_BOXES.findIndex((b) => b[1] === feet.box[1]));
      const v = judge(poseAt(s), `s=${s}`);
      expect(v.legs, `s=${s}`).toBe(4);
      expect(v.covered, `s=${s}`).toBe(4);
      expect(v.misses, `s=${s}`).toEqual([]);
    }
    expect([...frames].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  test('each frame of the feet, drawn on its own at the middle, both ways, touches at every leg', () => {
    for (let f = 0; f < 7; f++) for (const base of [right[0]!, left[0]!]) {
      /* The first s at which the feet show frame f, 3 px on: the delay's phases follow it. */
      for (let s = base; s < base + 7 * 6 + 6; s++) {
        const feet = poseAt(s).find((p) => p.key === 'feet')!;
        if (feet.box[1] !== FEET_BOXES[f]![1]) continue;
        expect(judge(poseAt(s), `frame ${f} s=${s}`).misses).toEqual([]);
      }
    }
  });

  test('bunched at a wall, either wall, every leg touches the body', () => {
    const walls = [...Array.from({ length: 70 }, (_, i) => i), ...Array.from({ length: 70 }, (_, i) => FLOOR + i), ...Array.from({ length: 70 }, (_, i) => 2 * FLOOR - 70 + i), ...Array.from({ length: 70 }, (_, i) => 2 * FLOOR + i)];
    let seen = 0;
    for (const s of walls) {
      const v = judge(poseAt(s), `s=${s}`);
      seen += v.covered;
      expect(v.misses, `s=${s}`).toEqual([]);
    }
    expect(seen).toBeGreaterThan(0);
  });

  test('reduced motion stands on frame 0 with every leg touching, at any s', () => {
    for (const s of [0, 37, 200]) {
      const parts = poseAt(s, true);
      expect(parts.find((p) => p.key === 'feet')!.box).toEqual(FEET_BOXES[0]);
      expect(judge(parts, `s=${s}`).misses).toEqual([]);
    }
  });
});

describe('every floor, head and segment color', () => {
  /* The stage's floor is the stage's width less the head's, so it varies with the page: a narrow one (a phone), the middles and a wide one. The walk is sampled every 11 px, out and back along the folds, so the feet's frame and the delay's phases both vary. */
  const floors = [60, 137, 260, 400, 555];
  const heads: readonly Box[] = [...CALM_HEADS, ANNOYED_HEAD, MAD_HEAD, LIT_HEAD];
  /* Every color of segment appears in every place down the body, and the mixed rows put each beside each. */
  const colors: readonly (readonly Color[])[] = [
    ['yellow', 'yellow', 'yellow', 'yellow'], ['pink', 'pink', 'pink', 'pink'], ['red', 'red', 'red', 'red'],
    ['yellow', 'pink', 'red', 'yellow'], ['red', 'yellow', 'pink', 'red'], ['pink', 'red', 'yellow', 'pink'],
  ];

  test.each(floors)('on a floor of %i px, every leg that has a body over it touches, for every head box and every segment color, in both directions', (floor) => {
    let judged = 0, covered = 0;
    for (const head of heads) for (const segments of colors) {
      const l = { ...l0, segments };
      for (let s = 0; s < 2 * floor + 40; s += 11) {
        const v = judge(partsOf(placesOf(s, floor), l, head, s, false), `floor ${floor}, head ${head[0]},${head[1]}, ${segments.join('/')}, s=${s}`);
        judged++;
        covered += v.covered;
        expect(v.misses).toEqual([]);
      }
    }
    expect(judged).toBeGreaterThan(0);
    expect(covered).toBeGreaterThan(judged);
  });
});

describe('the body moves with the legs', () => {
  const bottoms = (s: number, reduced = false): number[] => poseAt(s, reduced).filter((p) => p.key !== 'feet').sort((a, b) => (a.key === 'head' ? -1 : b.key === 'head' ? 1 : a.key < b.key ? -1 : 1)).map((p) => p.bottom);

  test('the parts do not all stand at one level on some frame, so the body follows the legs under it', () => {
    const levels = new Set<string>();
    for (let s = 80; s < 380; s++) levels.add(bottoms(s).join(','));
    expect([...levels].some((b) => new Set(b.split(',')).size > 1)).toBe(true);
    /* The head and four segments are all lifted at some moment (the hop): the whole body is higher than it stood before. */
    expect(Math.max(...[...levels].map((b) => Math.max(...b.split(',').map(Number))))).toBeGreaterThan(32);
  });

  test('a lagging segment stands at a different level from the head at some s: a rise travels down the body', () => {
    let differs = false;
    for (let s = 80; s < 380 && !differs; s++) { const b = bottoms(s); differs = b.slice(1).some((v) => v !== b[0]); }
    expect(differs).toBe(true);
    /* Some segment stands lower than the head at some s: the delay lets a part down while the head is already up (the next test pins the poses). */
    let lower = false;
    for (let s = 80; s < 380 && !lower; s++) { const b = bottoms(s); lower = b.slice(1).some((v) => v < b[0]!); }
    expect(lower).toBe(true);
  });

  test('the wave: the head stands up on the hop at s = 84, and the segments follow it down the body, half a foot-frame of walk each', () => {
    /* The pin depends on the model's `SPACING` (16 px between parts, so which legs are under each part) and on the floor of 400 px (`FLOOR`, wide enough that s = 84 is straight walking, no fold or wall within reach of the body); a change to either moves it. */
    /* The head, then segments 1 to 4, on a floor of 400 px. At s = 84 the head and the two segments nearest it stand on the hop (34); segments 3 and 4 still stand where the feet were 9 and 12 px of walk ago (32); three px of walk on, segment 3 is up too. */
    expect(bottoms(84)).toEqual([34, 34, 34, 32, 32]);
    expect(bottoms(87)).toEqual([34, 34, 34, 34, 32]);
  });

  test('walking out from the wall, a segment\'s delay reaches back before the start: the feet\'s frame wraps to the end of the walk, the hop', () => {
    /* At s = 0 to 11 a part's lagged distance (s less 3 px for each place down the body, the segment's `LAG_PX`) is negative for the last segments: -3, -6, -9 and -12 px. A distance of -6 to -1 px is frame 6, the hop, wrapped from the end, so a
     * segment whose delay is that far back stands on the hop's level (34); an absolute value instead of the wrap would show frame 0..2 there and a different level. The head, then segments 1 to 4. */
    for (let s = 0; s < 3; s++) expect(bottoms(s), `s=${s}`).toEqual([34, 34, 34, 32, 32]);
    for (let s = 3; s < 6; s++) expect(bottoms(s), `s=${s}`).toEqual([34, 34, 34, 34, 32]);
    /* From s = 6 the head and segments 1 and 3 are on frame 1 (32); segment 2, its delay at 1 to 5 px of walk from s = 7, is on the hop of frame 0 and stands over its lifted leg (34). */
    expect(bottoms(6)).toEqual([32, 32, 32, 32, 32]);
    for (let s = 7; s < 12; s++) expect(bottoms(s), `s=${s}`).toEqual([32, 32, 34, 32, 32]);
  });

  test('the head has no delay: it stands at one level for each frame of the feet, whatever the walk before it', () => {
    const byFrame = new Map<number, Set<number>>();
    for (let s = 80; s < 380; s++) {
      const f = Math.floor(s / 6) % 7;
      byFrame.set(f, (byFrame.get(f) ?? new Set<number>()).add(bottoms(s)[0]!));
    }
    expect([...byFrame.keys()].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const [f, set] of byFrame) expect(set.size, `frame ${f}`).toBe(1);
  });

  test('a rise travels down the body: after the head comes up, the tail segment comes up a few px of walk later and never before', () => {
    let rises = 0;
    for (let s = 81; s < 380; s++) {
      if (bottoms(s)[0]! <= bottoms(s - 1)[0]!) continue;
      rises++;
      /* At the step the head rises the tail has not yet followed the head up (it is as low as it was, or lower than the head). */
      expect(bottoms(s)[4]!, `s=${s}`).toBeLessThanOrEqual(bottoms(s)[0]!);
    }
    expect(rises).toBeGreaterThan(0);
  });

  test('reduced motion stands at the same bottoms at any s: no frame, no delay', () => {
    const body = placesOf(FLOOR / 2, FLOOR);
    const at = (s: number) => partsOf(body, l0, CALM_HEADS[0]!, s, true).map((p) => [p.key, p.bottom, p.box[1]]);
    expect(at(0).length).toBe(SEGMENTS + 2);
    for (const s of [1, 5, 6, 13, 99, 250, -40]) expect(at(s)).toEqual(at(0));
  });
});

describe('which legs are under a part', () => {
  /* Walking left (unflipped) on frame 1: the feet's left is 42, so the lifted leg (columns 17 to 20, the only one with its top at row 0) stands at 76 to 84 and the next leg at 94. */
  const fold = (x: number) => ({ x, facing: -1 as const });
  const body = [fold(100), fold(70), fold(60), fold(40), fold(20)];

  test('a leg that only touches the edge of a part\'s box is not under it', () => {
    /* Segment 1 spans 70 to 94: the lifted leg is under it and the next leg starts at its right edge, so the segment stands on the lifted leg alone: its top (36) less the overlap (2). */
    const s1 = partsOf(body, l0, CALM_HEADS[0]!, 6, false).find((p) => p.key === 's1')!;
    expect(s1.bottom).toBe(34);
  });
});

describe('a part with no leg under it', () => {
  /* A body spread wide, as only a synthetic one is: segments 1 and 3 stand over the feet's middle, segment 2 stands away from the feet with no leg under it and segment 1 on one level, segment 3 on another; the head and the tail stand at the two ends. */
  const spread = [0, 120, 0, 150, 300].map((x) => ({ x, facing: -1 as const }));
  const at = (s: number) => Object.fromEntries(partsOf(spread, l0, CALM_HEADS[0]!, s, false).map((p) => [p.key, p.bottom]));

  test('takes the level of the nearer part that has a leg, and of the one nearer the head if two are as near', () => {
    /* At s = 78 segment 1 stands at 32 and segment 3 at 30 (it is lowered to reach its leg); segment 2 is as near the one as the other and takes segment 1's 32, the one nearer the head. */
    const p = at(78);
    expect(p.s1).toBe(32);
    expect(p.s3).toBe(30);
    expect(p.s2).toBe(32);
  });
});

describe('where the parts stand', () => {
  test('read fresh from the file: walking right a segment stands `k * SPACING` px behind the head, walking left 22 px further behind than that, the mirror for the widest head', async () => {
    /* `GAP` is worked out as the file loads, so the file is imported again here for a change to it to be seen. On a floor of 400: at s = 100 the head's left edge is at 100; at s = 500 it is at 300, walking left. */
    vi.resetModules();
    const { placesOf: fresh } = await import('./Toy.tsx');
    expect(fresh(100, 400).map((p) => [p.x, p.facing])).toEqual([[100, 1], [84, 1], [68, 1], [52, 1], [36, 1]]);
    expect(fresh(500, 400).map((p) => [p.x, p.facing])).toEqual([[300, -1], [338, -1], [354, -1], [370, -1], [386, -1]]);
  });
});

describe('legs with no body over them are not drawn', () => {
  const feet = (s: number, floor = FLOOR) => partsOf(placesOf(s, floor), l0, CALM_HEADS[0]!, s, false).find((p) => p.key === 'feet')!;
  /* A floor narrower than his body (40 px, a stage of 86): folded at a wall, the body is bunched narrower than the feet. On a floor of 60 px or more the segments, which stand within a head's width of the path, cover every leg at both walls. */
  const NARROW = 40;

  test('walking straight mid-floor no leg is clipped, and on a narrow floor, folded at the right wall, the legs past the body are', () => {
    for (const s of [100, 250, 500, 700]) expect(feet(s).clip, `s=${s}`).toBeUndefined();
    for (let s = 0; s < 2 * FLOOR; s += 0.5) expect(feet(s).clip, `s=${s}`).toBeUndefined();
    /* Walking left from the right wall at s = 50, in the art's own columns (unflipped): the first three legs (columns 8 to 29) are drawn and the fourth (34 to 37) is not. */
    expect(feet(50, NARROW).facing).toBe(-1);
    expect(feet(50, NARROW).clip).toEqual([0, 30]);
  });

  test('the clip keeps the legs that are drawn, whichever way the feet are flipped', () => {
    const visible = (s: number): number => cells(feet(s, NARROW)).size;
    /* Clipped feet draw fewer columns than the same frame whole: unflipped at s = 50 walking left, and flipped at s = 11 walking right out from the left wall, the same frame and the same clip. */
    for (const [s, facing] of [[50, -1], [11, 1]] as const) {
      expect(feet(s, NARROW).facing, `s=${s}`).toBe(facing);
      expect(feet(s, NARROW).clip, `s=${s}`).toEqual([0, 30]);
      const whole = cells({ ...feet(s, NARROW), clip: undefined }).size;
      expect(visible(s), `s=${s}`).toBe(whole - 10 * Z);
    }
  });
});
