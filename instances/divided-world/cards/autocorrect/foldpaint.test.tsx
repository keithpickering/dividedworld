import { afterEach, describe, expect, test, vi } from 'vitest';
import { CURL, creaseAt, curlAt, foldEnd, foldMatrix, KEEP, pickTake } from './fold.ts';
import { endJags, tearJag } from './paper.ts';
import { facesKey, FOLD_PAD, makeFaces, paintFlap, paintFold, paintTail, releaseFaces } from './foldpaint.ts';

/** Every canvas made records its path points; the n-th canvas is the n-th made. */
const made: { points: [number, number][]; rects: number[][]; calls: [string, number[]][] }[] = [];
function stub(noContext = false) {
  made.length = 0;
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    const rec = { points: [] as [number, number][], rects: [] as number[][], calls: [] as [string, number[]][] };
    made.push(rec);
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (t, k) => (k === 'moveTo' || k === 'lineTo' ? (x: number, y: number) => { rec.points.push([x, y]); } : k === 'rect' ? (...a: number[]) => { rec.rects.push(a); } : k === 'translate' || k === 'scale' || k === 'setTransform' ? (...a: number[]) => { rec.calls.push([String(k), a]); } : k === 'createLinearGradient' ? () => ({ addColorStop: () => {} }) : k in t ? t[k] : () => {}),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    return { tagName: tag, width: 0, height: 0, getContext: () => (noContext ? null : ctx) } as unknown as HTMLCanvasElement;
  }) as never);
}
afterEach(() => { vi.restoreAllMocks(); });

const W = 90, H = 24, SEED = 'play:1:0';
const spec = { w: W, h: H, seed: SEED, words: 'Luigi', fontPx: 20, pad: 8, dpr: 1, font: true };
const paint = (side: 'a' | 'b', at: number, stuck: number[][], t = 0.6) => {
  stub();
  const faces = makeFaces(spec)!;
  const cv = document.createElement('canvas');
  made.length = 0;
  expect(paintFold(cv, faces, { w: W, h: H, side, at, t, stuck, dpr: 1 })).toBe(true);
  /* The scratch is made with the faces; a paint makes the sticky side, the first canvas it makes. */
  return made[0]!.points;
};

describe('the fold comes from the end that was picked', () => {
  test('the right end folds with its own jag, not the left end\'s', () => {
    const points = paint('b', W, [[0, W, 0]]);
    const end = foldEnd('b', W, 0, W, H, SEED);
    expect(points.slice(0, end.length).map(([u]) => u)).toEqual(end.map(([u]) => u));
    expect(end.map(([u]) => u)).toEqual(endJags(SEED, W, H).right.map(([x]) => W - x));
    expect(end.map(([u]) => u)).not.toEqual(foldEnd('a', 0, 0, W, H, SEED).map(([u]) => u));
  });

  test('a pick at a torn edge inside the piece folds with the torn outline, and at a peel line with a straight cut', () => {
    const torn = paint('a', 40, [[40, W, 2 * 3 + 0]]);
    const tear = foldEnd('a', 40, 6, W, H, SEED);
    expect(tear.length).toBeGreaterThan(4);
    expect(torn.slice(0, tear.length).map(([u]) => u)).toEqual(tear.map(([u]) => u));
    expect(tear).toEqual(tearJag(SEED, 40, H).map(([x, y]) => [x - 40, y]));
    const cut = paint('a', 40, [[40, W, 1 * 3 + 0]]);
    expect(cut.slice(0, 2)).toEqual([[0, 0], [0, H]]);
  });
});

const frame = (faces: NonNullable<ReturnType<typeof makeFaces>>, cv: HTMLCanvasElement, t: number, side: 'a' | 'b' = 'a') =>
  paintFold(cv, faces, { w: W, h: H, side, at: side === 'a' ? 0 : W, t, stuck: [[0, W, 0]], dpr: 1 });

describe('a frame of the pick makes no canvas', () => {

  test('across frames of one pick the number of canvases made stays what the first frame left it at', () => {
    stub();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    expect(frame(faces, cv, 0.1)).toBe(true);
    const after = made.length;
    for (const t of [0.2, 0.35, 0.5, 0.7, 0.9, 1]) expect(frame(faces, cv, t)).toBe(true);
    expect(made.length).toBe(after);
  });

  test('the sticky side is made again when the picked end changes, and kept while it does not', () => {
    stub();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    frame(faces, cv, 0.3, 'a');
    const left = faces.under;
    const keyA = faces.underKey;
    frame(faces, cv, 0.5, 'a');
    expect(faces.under).toBe(left);
    frame(faces, cv, 0.5, 'b');
    expect(faces.under).not.toBe(left);
    expect(faces.underKey).not.toBe(keyA);
    expect(faces.underKey.startsWith('b:')).toBe(true);
    const right = faces.under;
    frame(faces, cv, 0.6, 'b');
    expect(faces.under).toBe(right);
    frame(faces, cv, 0.6, 'a');
    expect(faces.under).not.toBe(right);
    expect(faces.underKey).toBe(keyA);
  });
});

describe('a frame of pull on a piece with a tail at each end, or a tail and a pick', () => {
  const tailOf = (faces: NonNullable<ReturnType<typeof makeFaces>>, cv: HTMLCanvasElement, side: 'a' | 'b') =>
    paintTail(cv, faces, { w: W, h: H, side, at: side === 'a' ? 0 : W, rolled: 12, curl: curlAt(12, 20), edges: 0, stuck: [[0, W, 0]], dpr: 1 });

  test('the sticky sides are kept for both ends: painting them in turn makes no canvas after the first round', () => {
    stub();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    expect(tailOf(faces, cv, 'a')).toBe(true);
    expect(tailOf(faces, cv, 'b')).toBe(true);
    const after = made.length;
    tailOf(faces, cv, 'a');
    const left = faces.under;
    tailOf(faces, cv, 'b');
    const right = faces.under;
    expect(left).not.toBe(right);
    for (let i = 0; i < 5; i++) {
      tailOf(faces, cv, 'a');
      expect(faces.under).toBe(left);
      tailOf(faces, cv, 'b');
      expect(faces.under).toBe(right);
    }
    expect(made.length).toBe(after);
  });

  test('a waiting tail on one end and a pick on the other do not evict each other either', () => {
    stub();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    tailOf(faces, cv, 'a');
    frame(faces, cv, 0.3, 'b');
    const after = made.length;
    for (const t of [0.4, 0.5, 0.6]) { tailOf(faces, cv, 'a'); frame(faces, cv, t, 'b'); }
    expect(made.length).toBe(after);
  });
});

describe('where a canvas cannot be had', () => {
  test('makeFaces gives null with no 2D context', () => {
    stub(true);
    expect(makeFaces(spec)).toBeNull();
  });

  test('paintFold gives false with no 2D context on the canvas it is given', () => {
    stub();
    const faces = makeFaces(spec)!;
    stub(true);
    expect(paintFold(document.createElement('canvas'), faces, { w: W, h: H, side: 'a', at: 0, t: 0.5, stuck: [[0, W, 0]], dpr: 1 })).toBe(false);
  });

  test('faces made before the marker\'s font arrived are not the faces made after', () => {
    expect(facesKey({ ...spec, font: false })).not.toBe(facesKey(spec));
  });
});

/** Every canvas made records its calls and its property sets; the n-th canvas is the n-th made. */
interface Rec { calls: [string, unknown[]][]; sets: [string, unknown][]; points: [number, number][] }
const rec: Rec[] = [];
function record() {
  rec.length = 0;
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    const r: Rec = { calls: [], sets: [], points: [] };
    rec.push(r);
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (t, k) => {
        if (typeof k === 'symbol') return t[k];
        if (k === 'createLinearGradient') return (...a: unknown[]) => { r.calls.push([k, a]); return { addColorStop: (...s: unknown[]) => { r.calls.push(['addColorStop', s]); } }; };
        if (k in t) return t[k];
        return (...a: unknown[]) => { r.calls.push([k, a]); if (k === 'moveTo' || k === 'lineTo') r.points.push([a[0] as number, a[1] as number]); };
      },
      set: (t, k, v) => { t[k as string] = v; r.sets.push([String(k), v]); return true; },
    });
    return { tagName: tag, width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  }) as never);
}
const callsOf = (r: Rec, name: string) => r.calls.filter(([k]) => k === name).map(([, a]) => a);
const setOf = (r: Rec, name: string) => r.sets.filter(([k]) => k === name).map(([, v]) => v);

describe('paintTail: the roll\'s loose tail', () => {
  const tailOf = (side: 'a' | 'b', at: number, rolled: (t: number) => number, cut: 0 | 1 | 2, stuck: number[][] = [[0, W, 0]]) => {
    const end = foldEnd(side, at, side === 'a' ? cut * 3 : cut, W, H, SEED);
    const take = pickTake(end, H, Infinity);
    return { curl: curlAt(rolled(take), take), rolled: rolled(take), take, edges: side === 'a' ? cut * 3 : cut, stuck };
  };
  const setup = () => { record(); const faces = makeFaces(spec)!; const cv = document.createElement('canvas'); const n = rec.length; return { faces, cv, cvRec: rec[n - 1]!, scratch: rec[1]!, n }; };
  const lay = (side: 'a' | 'b', at: number, rolled: (t: number) => number, cut: 0 | 1 | 2 = 0) => {
    const s = setup();
    const t = tailOf(side, at, rolled, cut);
    expect(paintTail(s.cv, s.faces, { w: W, h: H, side, at, rolled: t.rolled, curl: t.curl, edges: t.edges, stuck: t.stuck, dpr: 1 })).toBe(true);
    return { ...s, ...t };
  };

  test('at the take it turns about the peel line by 150 degrees, clipped to the tail\'s columns, with the fold\'s own shadow', () => {
    const { scratch, cvRec, take, rolled } = lay('a', 0, (t) => t);
    expect(rolled).toBe(take);
    const m = callsOf(scratch, 'transform').at(-1)!;
    expect(m).toEqual(foldMatrix({ ...creaseAt(1, W, H, take, take) }));
    /* The columns of the tail: from the free end to the peel line. */
    expect(callsOf(scratch, 'rect').some(([x, , w]) => x === 0 && w === take)).toBe(true);
    expect(callsOf(scratch, 'clip').length).toBeGreaterThanOrEqual(2);
    expect(setOf(cvRec, 'shadowBlur').at(-1)).toBe(1.5 + 3);
    expect(setOf(cvRec, 'shadowOffsetX').at(-1)).toBe(0.6 + 1.2);
    expect(setOf(cvRec, 'shadowOffsetY').at(-1)).toBe(1 + 2);
    expect(callsOf(cvRec, 'drawImage')).toHaveLength(1);
  });

  test('past the take the tail is shorter, stands up, and has less of the fold\'s shadow; the tape taken in is not drawn', () => {
    const { scratch, cvRec, curl, take, rolled } = lay('a', 0, (t) => t + CURL / 2);
    expect(curl.tail).toBeLessThan(take);
    expect(curl.fold).toBeLessThan(1);
    const [x, , w] = callsOf(scratch, 'rect').find(([, , ww]) => (ww as number) < rolled && (ww as number) > 0)!;
    expect(w).toBeCloseTo(curl.tail, 9);
    expect(x).toBeCloseTo(rolled - curl.tail, 9);
    expect(setOf(cvRec, 'shadowBlur').at(-1)).toBeCloseTo(1.5 + 3 * curl.fold, 9);
    const m = callsOf(scratch, 'transform').at(-1)! as number[];
    expect(m).toEqual(foldMatrix({ ...creaseAt(1, W, H, rolled, rolled), angle: (curl.angle * Math.PI) / 180 }));
  });

  test('the shade is the fold\'s darkest at the hinge and that times the fold at the free end', () => {
    const { scratch, curl } = lay('a', 0, (t) => t + 6);
    const stops = scratch.calls.filter(([k]) => k === 'addColorStop').map(([, a]) => a as [number, string]);
    expect(stops[0]).toEqual([0, 'rgb(80 60 25 / .2)']);
    expect(stops.at(-1)![0]).toBe(1);
    expect(stops.at(-1)![1]).toBe(`rgb(80 60 25 / ${0.2 * curl.fold})`);
  });

  test('side b is side a mirrored, and a, not b, is drawn unflipped', () => {
    const a = lay('a', 0, (t) => t);
    const b = lay('b', W, (t) => t);
    expect(callsOf(b.scratch, 'scale')).toContainEqual([-1, 1]);
    expect(callsOf(a.scratch, 'scale')).not.toContainEqual([-1, 1]);
    expect(callsOf(b.cvRec, 'setTransform').length).toBe(callsOf(a.cvRec, 'setTransform').length);
    expect(setOf(b.cvRec, 'shadowOffsetX').at(-1)).toBe(-(setOf(a.cvRec, 'shadowOffsetX').at(-1) as number));
  });

  test('a root with cut 2 turns a tear\'s ragged cut, and cut 1 a straight one', () => {
    const torn = lay('a', 40, (t) => t, 2);
    const tear = foldEnd('a', 40, 6, W, H, SEED);
    expect(tear.length).toBeGreaterThan(4);
    const under = rec[torn.n]!.points;
    expect(under.slice(0, tear.length).map(([u]) => u)).toEqual(tear.map(([u]) => u));
    const cut = lay('a', 40, (t) => t, 1);
    expect(rec[cut.n]!.points.slice(0, 2)).toEqual([[0, 0], [0, H]]);
  });

  test('the thin lit line runs along the peel line while no cylinder is drawn, and not once there is one', () => {
    const bare = lay('a', 0, (t) => t);
    expect(bare.curl.diameter).toBeLessThan(0.6);
    expect(callsOf(bare.cvRec, 'stroke')).toHaveLength(1);
    const wound = lay('a', 0, (t) => t + CURL + 4);
    expect(wound.curl.diameter).toBeGreaterThan(0.6);
    expect(callsOf(wound.cvRec, 'stroke')).toHaveLength(0);
  });

  test('a frame of tail makes no canvas, and the sticky side the pick made is the one the tail uses', () => {
    record();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    expect(paintFold(cv, faces, { w: W, h: H, side: 'a', at: 0, t: 1, stuck: [[0, W, 0]], dpr: 1 })).toBe(true);
    const under = faces.under;
    const made = rec.length;
    for (const extra of [0, 3, 9, CURL, CURL + 5]) {
      const end = foldEnd('a', 0, 0, W, H, SEED);
      const take = pickTake(end, H, Infinity);
      expect(paintTail(cv, faces, { w: W, h: H, side: 'a', at: 0, rolled: take + extra, curl: curlAt(take + extra, take), edges: 0, stuck: [[0, W, 0]], dpr: 1 })).toBe(true);
    }
    expect(rec.length).toBe(made);
    expect(faces.under).toBe(under);
  });

  test('where the canvas has no 2D context it gives false', () => {
    stub();
    const faces = makeFaces(spec)!;
    stub(true);
    expect(paintTail(document.createElement('canvas'), faces, { w: W, h: H, side: 'a', at: 0, rolled: 5, curl: curlAt(5, 19), edges: 0, stuck: [[0, W, 0]], dpr: 1 })).toBe(false);
  });
});

describe('the handoff: the last frame of a pick and the first of the tail are the same picture', () => {
  /** A stretch on `side` whose picked edge is `at`, `room` px long, as the pick sees it, with the edge code `edges` (start kind * 3 + end kind). */
  const stretch = (side: 'a' | 'b', at: number, room: number, edges: number) => (side === 'a' ? [[at, at + room, edges]] : [[at - room, at, edges]]);
  const alphaOf = (c: unknown) => Number(/\/\s*([\d.]+)\)/u.exec(String(c))?.[1]);
  const both = (side: 'a' | 'b', at: number, kind: 0 | 1 | 2, room: number) => {
    const edges = side === 'a' ? kind * 3 : kind;
    const stuck = stretch(side, at, room, edges);
    record();
    const faces = makeFaces(spec)!;
    const scratch = rec[1]!;
    const pick = document.createElement('canvas');
    const pickRec = rec.at(-1)!;
    expect(paintFold(pick, faces, { w: W, h: H, side, at, t: 1, stuck, dpr: 1 })).toBe(true);
    const take = pickTake(foldEnd(side, at, edges, W, H, SEED), H, room);
    const shadowOf = (r: Rec) => setOf(r, 'shadowBlur').concat(setOf(r, 'shadowOffsetX'), setOf(r, 'shadowOffsetY'));
    const seen = (r: Rec) => ({
      matrix: callsOf(scratch, 'transform').at(-1)!.map(Number),
      polygon: scratch.points.map(([x, y]) => [x, y]),
      flipped: callsOf(scratch, 'scale').some(([x]) => x === -1),
      stops: scratch.calls.filter(([k]) => k === 'addColorStop').map(([, a]) => a as [number, string]),
      fill: callsOf(scratch, 'fillRect').at(-1),
      shadow: shadowOf(r),
    });
    const fold = seen(pickRec);
    const foldUnder = faces.underKey;
    const mark = scratch.calls.length, points = scratch.points.length;
    scratch.calls.splice(0, mark);
    scratch.points.splice(0, points);
    const tail = document.createElement('canvas');
    const tailRec = rec.at(-1)!;
    /* The stretch the tail lies on starts at the peel line, `take` from the root. */
    const tailStuck = side === 'a' ? [[at + take, at + room, edges]] : [[at - room, at - take, edges]];
    expect(paintTail(tail, faces, { w: W, h: H, side, at, rolled: take, curl: curlAt(take, take), edges, stuck: tailStuck, dpr: 1 })).toBe(true);
    return { fold, foldUnder, tail: seen(tailRec), tailUnder: faces.underKey, take, scratch, tailRec };
  };
  const cases = [
    ...(['a', 'b'] as const).flatMap((side) => [0, 1, 2].map((kind) => [side, side === 'a' ? 0 : W, kind] as const)),
    ...(['a', 'b'] as const).flatMap((side) => [1, 2].map((kind) => [side, side === 'a' ? 40 : W - 40, kind] as const)),
  ];

  test.each(cases)('side %s, root at %s, kind %s: the same crease, outline, sticky side, shade, shadow and columns', (side, at, kind) => {
    const r = both(side, at, kind as 0 | 1 | 2, 50);
    expect(r.tail.matrix).toEqual(r.fold.matrix);
    expect(r.tail.polygon).toEqual(r.fold.polygon);
    expect(r.tail.flipped).toBe(r.fold.flipped);
    expect(r.fold.flipped).toBe(side === 'b');
    expect(r.tail.shadow).toEqual(r.fold.shadow);
    expect(r.tailUnder).toBe(r.foldUnder);
    /* The shade: the pick's gradient runs to the crease's color and holds it over the fold; the tail's, at the full fold, is that one color the whole way. */
    const crease = alphaOf(r.fold.stops.at(-1)![1]);
    expect(r.tail.stops.map(([, c]) => alphaOf(c))).toEqual([crease, crease]);
    expect(r.tail.fill).toEqual(r.fold.fill);
    /* The tail's columns run from the root's end to the peel line, take px. */
    expect(callsOf(r.scratch, 'rect').some(([x, , w]) => x === 0 && w === r.take)).toBe(true);
  });

  test('a stretch shorter than the fold hands over the same way: the pick\'s crease stops KEEP short of its far end', () => {
    for (const [side, at] of [['a', 0], ['b', W]] as const) {
      const r = both(side, at, 0, 20);
      expect(r.take).toBe(20 - KEEP);
      expect(r.tail.matrix).toEqual(r.fold.matrix);
      expect(r.tail.shadow).toEqual(r.fold.shadow);
    }
  });
});

describe('paintTail: the tail lies over the stuck tape, never over the post\'s words', () => {
  const tailAt = (side: 'a' | 'b', at: number, stuck: number[][], rolled: number) => {
    record();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    const cvRec = rec.at(-1)!;
    const edges = 0;
    const take = pickTake(foldEnd(side, at, edges, W, H, SEED), H, Infinity);
    expect(paintTail(cv, faces, { w: W, h: H, side, at, rolled, curl: curlAt(rolled, take), edges, stuck, dpr: 1 })).toBe(true);
    /* What was clipped to before the fold was laid on the canvas (its drawImage); the lit line's own clip comes after. */
    const before = cvRec.calls.slice(0, cvRec.calls.findIndex(([k]) => k === 'drawImage'));
    return { rects: before.filter(([k]) => k === 'rect').map(([, a]) => a), clipped: before.some(([k]) => k === 'clip') };
  };
  const P = FOLD_PAD;

  test.each([
    ['a', 0, [[16, 24, 3]], 16, 24],
    ['b', W, [[W - 24, W - 16, 0]], 16, W - 24],
  ] as const)('side %s on a short stretch: the clip on the canvas stops at the stretch\'s far edge, %s', (side, at, stuck, rolled, far) => {
    const r = tailAt(side, at, stuck.map((s) => [...s]), rolled);
    const [x, , w] = r.rects[0] ?? [];
    /* In the piece's pixels, from the roll's side out to the far edge and no farther. */
    if (side === 'a') expect((x as number) + (w as number)).toBe(far);
    else expect(x).toBe(far);
    expect(r.clipped).toBe(true);
  });

  test('on a long stretch the clip does not bite: it reaches past the folded-back tail', () => {
    const r = tailAt('a', 0, [[16, W, 3]], 16);
    const [x, , w] = r.rects[0] ?? [];
    expect((x as number) + (w as number)).toBe(W);
    expect(x).toBe(-P);
  });
});

describe('releaseFaces', () => {
  test('empties every canvas the faces hold, the sticky sides too, and a paint after it needs new faces', () => {
    stub();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    frame(faces, cv, 0.5, 'a');
    frame(faces, cv, 0.5, 'b');
    const held = [faces.top, faces.scratch, ...faces.unders.values()];
    expect(faces.unders.size).toBe(2);
    expect(held.every((c) => c.width > 0)).toBe(true);
    releaseFaces(faces);
    expect(held.every((c) => c.width === 0 && c.height === 0)).toBe(true);
    expect(faces.unders.size).toBe(0);
    expect(faces.under).toBeNull();
  });
});

describe('paintFlap: the peek\'s flap is the tape\'s sticky side', () => {
  const flap = (side: 'a' | 'b', at: number, stuck: number[][], noContext = false) => {
    stub(noContext);
    const face = document.createElement('canvas');
    const shape = document.createElement('canvas');
    const ok = paintFlap(face, shape, { w: W, h: H, side, at, stuck, seed: SEED, dpr: 1 });
    return { ok, face: made[0]!.points, shape: made[1]!.points, rects: made[0]!.rects, calls: made[0]!.calls };
  };

  test('the free end is the lifted end\'s outline, a strip\'s jag or a tear\'s cut, on both canvases, and side b takes the right end\'s', () => {
    const jag = foldEnd('a', 0, 0, W, H, SEED);
    const a = flap('a', 0, [[0, W, 0]]);
    expect(a.ok).toBe(true);
    for (const pts of [a.face, a.shape]) for (const p of jag) expect(pts).toContainEqual(p);
    const tear = foldEnd('a', 30, 6, W, H, SEED);
    const t = flap('a', 30, [[30, W, 6]]);
    for (const pts of [t.face, t.shape]) for (const p of tear) expect(pts).toContainEqual(p);
    for (const p of jag) expect(t.shape).not.toContainEqual(p);
    const b = flap('b', W, [[0, W, 0]]);
    for (const p of foldEnd('b', W, 0, W, H, SEED)) expect(b.face).toContainEqual(p);
  });

  test('a gap peeled inside the lift is open in the flap: the clip is the stuck stretches only, on either side', () => {
    /* Stuck 10-30 and 60-80, peeled between: in the frame from the lifted end, side a at 10 reads 0-20 and 50-70. */
    const a = flap('a', 10, [[10, 30, 0], [60, 80, 0]]);
    expect(a.rects.map(([x, , w]) => [x, x! + w!])).toEqual([[0, 20], [50, 70]]);
    const b = flap('b', 80, [[10, 30, 0], [60, 80, 0]]);
    expect(b.rects.map(([x, , w]) => [x, x! + w!])).toEqual([[50, 70], [0, 20]]);
    for (const r of [...a.rects, ...b.rects]) expect(r[3]).toBe(H);
  });

  test('side b is drawn mirrored, translated by the width and scaled by -1 across, and side a is not', () => {
    const mirror = (calls: [string, number[]][]) => calls.filter(([k]) => k === 'translate' || k === 'scale');
    expect(mirror(flap('b', W, [[0, W, 0]]).calls)).toEqual([['translate', [W, 0]], ['scale', [-1, 1]]]);
    expect(mirror(flap('a', 0, [[0, W, 0]]).calls)).toEqual([]);
  });

  test('it gives false with no 2D context', () => {
    expect(flap('a', 0, [[0, W, 0]], true).ok).toBe(false);
  });
});
