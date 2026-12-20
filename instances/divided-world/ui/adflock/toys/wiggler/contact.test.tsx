/**
 * The Wiggler's legs always touch his body (the owner's "legs should always contact body"). The toy's parts are laid out by `partsOf` and composited here from the decoded sheet exactly as they are drawn: each part's box, left and bottom,
 * the flip by its facing, at 2x. Contact is judged by pixels: for each leg (a run of the feet's columns whose art starts in the box's first two rows) that has any of the body's opaque pixels over it, one of the leg's columns must
 * have the body's lowest opaque pixel no higher than the row directly above the leg's top row. A box's bottom edge is not what is judged: a segment is a circle, narrower at its bottom.
 */
import { describe, expect, test } from 'vitest';
import { CALM_HEADS, FEET_BOXES, type Box } from './sprites.ts';
import { SEGMENTS, bodyAt, look, wiggler } from './model.ts';
import { partsOf } from './Toy.tsx';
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

const poseAt = (s: number, reduced = false): readonly Placed[] => partsOf(bodyAt(s, FLOOR), l0, CALM_HEADS[0]!, s, reduced);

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
    /* The delay is the segment's, not the legs': at a pose where the parts' contact bottoms alone are equal, a segment can still be lower than the head. */
    let lower = false;
    for (let s = 80; s < 380 && !lower; s++) { const b = bottoms(s); lower = b.slice(1).some((v) => v < b[0]!); }
    expect(lower).toBe(true);
  });

  test('the wave: the head stands up on the hop at s = 84, and the segments follow it down the body, half a foot-frame of walk each', () => {
    /* The head, then segments 1 to 4, on a floor of 400 px. At s = 84 the head and the two segments nearest it stand on the hop (34); segments 3 and 4 still stand where the feet were 9 and 12 px of walk ago (32); three px of walk on, segment 3 is up too. */
    expect(bottoms(84)).toEqual([34, 34, 34, 32, 32]);
    expect(bottoms(87)).toEqual([34, 34, 34, 34, 32]);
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
    const body = bodyAt(FLOOR / 2, FLOOR);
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

describe('legs with no body over them are not drawn', () => {
  const feet = (s: number) => poseAt(s).find((p) => p.key === 'feet')!;

  test('walking straight mid-floor no leg is clipped, and at the right wall, folded to the head\'s width, the legs past the body are', () => {
    for (const s of [100, 250, 500, 700]) expect(feet(s).clip, `s=${s}`).toBeUndefined();
    /* Walking left from the right wall at s = 426, in the art's own columns (unflipped): the first three legs (columns 8 to 29) are drawn and the fourth (34 to 37) is not. */
    expect(feet(426).clip).toEqual([0, 30]);
  });

  test('the clip keeps the legs that are drawn, whichever way the feet are flipped', () => {
    const visible = (s: number): number => { const p = feet(s); return cells(p).size; };
    /* Clipped feet draw fewer columns than the same frame whole. */
    const whole = cells({ ...feet(426), clip: undefined }).size;
    expect(visible(426)).toBeLessThan(whole);
    expect(visible(426)).toBe(whole - 10 * Z);
  });
});
