import { afterEach, describe, expect, test, vi } from 'vitest';
import { CURL, creaseAt, curlAt, edgesAt, foldEnd, foldMatrix, KEEP, pickTake } from './fold.ts';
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
    return { tagName: tag, width: 0, height: 0, getContext: (kind: string) => (noContext || kind !== '2d' ? null : ctx) } as unknown as HTMLCanvasElement;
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

/** Every canvas made records its calls and its property sets, and both in order (`ops`; a set is named `=property`); the n-th canvas is the n-th made. */
interface Rec { calls: [string, unknown[]][]; sets: [string, unknown][]; points: [number, number][]; ops: [string, unknown[]][] }
const rec: Rec[] = [];
const newRec = (): Rec => ({ calls: [], sets: [], points: [], ops: [] });
/** A 2D context that records everything done to it into `r`. */
function ctxFor(r: Rec) {
  return new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, k) => {
      if (typeof k === 'symbol') return t[k];
      if (k === 'createLinearGradient') return (...a: unknown[]) => { r.calls.push([k, a]); r.ops.push([k, a]); return { addColorStop: (...s: unknown[]) => { r.calls.push(['addColorStop', s]); r.ops.push(['addColorStop', s]); } }; };
      if (k in t) return t[k];
      return (...a: unknown[]) => { r.calls.push([k, a]); r.ops.push([k, a]); if (k === 'moveTo' || k === 'lineTo') r.points.push([a[0] as number, a[1] as number]); };
    },
    set: (t, k, v) => { t[k as string] = v; r.sets.push([String(k), v]); r.ops.push([`=${String(k)}`, [v]]); return true; },
  });
}
function record() {
  rec.length = 0;
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    const r = newRec();
    rec.push(r);
    const ctx = ctxFor(r);
    return { tagName: tag, width: 0, height: 0, getContext: (kind: string) => (kind === '2d' ? ctx : null) } as unknown as HTMLCanvasElement;
  }) as never);
}
/** The names of what was done, in order, a run of path points as one `pts`. */
const seq = (r: Rec) => r.ops.map(([k]) => (k === 'moveTo' || k === 'lineTo' ? 'pts' : k)).filter((k, i, all) => !(k === 'pts' && all[i - 1] === 'pts'));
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

/** The rects the fold is clipped to as it is laid on the canvas: those after the last paper blit and before the fold's own drawImage (a tail has one drawImage, so those before it). */
const layClip = (r: Rec) => {
  const draws = r.calls.map(([k], i) => (k === 'drawImage' ? i : -1)).filter((i) => i >= 0);
  const last = draws.at(-1)!, prev = draws.length > 1 ? draws.at(-2)! : -1;
  return r.calls.slice(prev + 1, last).filter(([k]) => k === 'rect').map(([, a]) => a);
};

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
    return { fold, foldUnder, tail: seen(tailRec), tailUnder: faces.underKey, take, scratch, tailRec, pickRec, clips: { fold: layClip(pickRec), tail: layClip(tailRec) } };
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
      /* The clip too: the fold and the tail are cut to the same stretch, to its far edge, so the two are one picture where the fold overhangs. */
      expect(r.clips.tail).toEqual(r.clips.fold);
      expect(r.clips.fold).toEqual(side === 'a' ? [[-FOLD_PAD, -FOLD_PAD, 20 + FOLD_PAD, H + 2 * FOLD_PAD]] : [[W - 20, -FOLD_PAD, 20 + FOLD_PAD, H + 2 * FOLD_PAD]]);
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

describe('paintFold: the fold lies over the stuck stretch it is picked from, never over the post\'s words', () => {
  const P = FOLD_PAD;
  const foldAt = (side: 'a' | 'b', at: number, stuck: number[][], t = 1) => {
    record();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    const cvRec = rec.at(-1)!;
    expect(paintFold(cv, faces, { w: W, h: H, side, at, t, stuck, dpr: 1 })).toBe(true);
    return { rects: layClip(cvRec), cvRec };
  };

  test.each([
    ['a', 0, [[0, 20, 0]], 20],
    ['b', W, [[W - 20, W, 0]], W - 20],
  ] as const)('side %s on a short stretch: the clip stops at the stretch\'s far edge, %s', (side, at, stuck, far) => {
    const r = foldAt(side, at, stuck.map((s) => [...s]));
    expect(r.rects).toHaveLength(1);
    const [x, , w] = r.rects[0]!;
    if (side === 'a') { expect(x).toBe(-P); expect((x as number) + (w as number)).toBe(far); }
    else { expect(x).toBe(far); expect((x as number) + (w as number)).toBe(W + P); }
    /* In the piece's pixels: the piece's frame is set before the clip is cut. */
    const i = r.cvRec.calls.map(([k]) => k).lastIndexOf('rect');
    expect(r.cvRec.calls.slice(0, i).filter(([k]) => k === 'translate').at(-1)).toEqual(['translate', [P, P]]);
  });

  test('on a long stretch the clip does not bite: it reaches the far edge, beyond the fold', () => {
    expect(foldAt('a', 0, [[0, W, 0]]).rects[0]).toEqual([-P, -P, W + P, H + 2 * P]);
    expect(foldAt('b', W, [[0, W, 0]]).rects[0]).toEqual([0, -P, W + P, H + 2 * P]);
  });

  test('no stretch at the picked edge: no clip is cut', () => {
    expect(foldAt('a', 40, [[0, 30, 0]]).rects).toEqual([]);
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

/* ---- what a frame draws, call by call ---- */
const P = FOLD_PAD;
const L = W + H + 4 * P;
const spec2 = { ...spec, dpr: 2 };
/** The four corners of the half plane `halfPlane` lays on one side of the crease through `A`, with `s` +1 on the corner's side. */
const halfOf = (n: readonly number[], A: readonly number[], s: number) => {
  const tx = -n[1]!, ty = n[0]!;
  return [[A[0]! + tx * L, A[1]! + ty * L], [A[0]! - tx * L, A[1]! - ty * L], [A[0]! - tx * L + s * n[0]! * L, A[1]! - ty * L + s * n[1]! * L], [A[0]! + tx * L + s * n[0]! * L, A[1]! + ty * L + s * n[1]! * L]];
};
const closeTo = (got: unknown[][], want: number[][]) => {
  expect(got).toHaveLength(want.length);
  got.forEach((row, i) => row.forEach((v, j) => expect(v as number).toBeCloseTo(want[i]![j]!, 9)));
};

describe('paintFold: the frame, call by call', () => {
  const T = 0.6;
  const run = (side: 'a' | 'b', at: number, stuck: number[][]) => {
    record();
    const faces = makeFaces(spec2)!;
    const cv = document.createElement('canvas');
    const n = rec.length - 1;
    expect(paintFold(cv, faces, { w: W, h: H, side, at, t: T, stuck, dpr: 2 })).toBe(true);
    const end = foldEnd(side, at, edgesAt(stuck, side, at), W, H, SEED);
    const len = stuck.find((x) => Math.abs((side === 'a' ? x[0]! : x[1]!) - at) < 0.5);
    const crease = creaseAt(T, W, H, end[0]![0], Math.max(0, (len ? len[1]! - len[0]! : Infinity) - KEEP));
    return { faces, cv, cvRec: rec[n]!, scratch: rec[1]!, under: rec[2]!, crease, end };
  };
  const flip = (side: 'a' | 'b') => (side === 'b' ? ['scale'] : []);

  test.each([['a', 40, [[0, 30, 0], [40, W, 0]]], ['b', W - 40, [[0, W - 40, 0], [W - 20, W, 0]]]] as const)('side %s at %s: what is done to the canvas, in order, and with what', (side, at, st) => {
    const stuck = st.map((x) => [...x]);
    const r = run(side, at, stuck);
    const frame = ['setTransform', 'translate', ...flip(side)];
    expect(seq(r.cvRec)).toEqual([
      'setTransform', 'clearRect', 'save', ...frame, 'beginPath', 'pts', 'closePath', 'setTransform', 'translate', 'clip', 'beginPath', 'rect', 'rect', 'clip', 'drawImage', 'restore',
      'save', 'setTransform', 'translate', 'beginPath', 'rect', 'clip',
      'setTransform', 'save', '=shadowColor', '=shadowBlur', '=shadowOffsetX', '=shadowOffsetY', 'drawImage', 'restore', 'restore',
      'save', 'setTransform', 'translate', 'beginPath', 'pts', 'closePath', 'clip', 'beginPath', 'rect', 'rect', 'clip', ...frame, '=strokeStyle', '=lineWidth', 'beginPath', 'pts', 'stroke', 'restore',
    ]);
    expect(seq(r.scratch)).toEqual([
      'setTransform', '=globalCompositeOperation', 'clearRect', ...frame, 'transform', 'save', 'beginPath', 'pts', 'closePath', 'clip', 'drawImage', 'restore',
      '=globalCompositeOperation', ...frame, 'createLinearGradient', 'addColorStop', 'addColorStop', 'addColorStop', '=fillStyle', 'fillRect',
    ]);
    const cw = r.cvRec.calls, one = [1, 0, 0, 1, 0, 0], dpr2 = [2, 0, 0, 2, 0, 0];
    /* The canvas is cleared whole, in device pixels; then the piece's pixels, the picked end's frame, and the piece's again. */
    expect(callsOf(r.cvRec, 'setTransform')).toEqual([one, dpr2, dpr2, dpr2, one, dpr2, dpr2]);
    expect(callsOf(r.cvRec, 'clearRect')).toEqual([[0, 0, r.cv.width, r.cv.height]]);
    expect(callsOf(r.cvRec, 'translate')).toEqual([[P + at, P], [P, P], [P, P], [P, P], [P + at, P]]);
    expect(callsOf(r.cvRec, 'scale')).toEqual(side === 'b' ? [[-1, 1], [-1, 1]] : []);
    /* The tape still down is clipped to what is stuck; the fold, to the stretch it is picked from, out to its far edge; and nothing else is drawn through them. */
    const far = side === 'a' ? [-P, -P, W + P, H + 2 * P] : [0, -P, W + P, H + 2 * P];
    expect(callsOf(r.cvRec, 'rect')).toEqual([...stuck.map(([lo, hi]) => [lo, -P, hi! - lo!, H + 2 * P]), far, ...stuck.map(([lo, hi]) => [lo, -P, hi! - lo!, H + 2 * P])]);
    /* The paper, blitted at its own size in CSS pixels from the padding; then the fold from the scratch, in device pixels. */
    expect(callsOf(r.cvRec, 'drawImage')).toEqual([[r.faces.top, -P, -P, W + 2 * P, H + 2 * P], [r.faces.scratch, 0, 0]]);
    expect(r.faces.top.width).toBe(Math.ceil((W + 2 * P) * 2));
    /* The far half is clipped before the stuck stretches, the corner's half is the fold's. */
    closeTo(r.cvRec.points.slice(0, 4), halfOf(r.crease.n, r.crease.A, -1));
    closeTo(r.scratch.points.slice(0, 4), halfOf(r.crease.n, r.crease.A, 1));
    /* The shadow grows with the pull and is drawn in device pixels, thrown away from the crease's side. */
    expect(setOf(r.cvRec, 'shadowColor')).toEqual(['rgb(0 0 0 / .38)']);
    expect(setOf(r.cvRec, 'shadowBlur')[0]).toBeCloseTo((1.5 + 3 * T) * 2, 9);
    expect(setOf(r.cvRec, 'shadowOffsetX')[0]).toBeCloseTo((0.6 + 1.2 * T) * 2 * (side === 'b' ? -1 : 1), 9);
    expect(setOf(r.cvRec, 'shadowOffsetY')[0]).toBeCloseTo((1 + 2 * T) * 2, 9);
    /* The scratch: cleared whole, the fold laid in the frame, the sticky side drawn at its size, and shaded from the lit side to the crease. */
    expect(setOf(r.scratch, 'globalCompositeOperation')).toEqual(['source-over', 'source-atop']);
    expect(callsOf(r.scratch, 'clearRect')).toEqual([[0, 0, r.faces.scratch.width, r.faces.scratch.height]]);
    expect(callsOf(r.scratch, 'drawImage')).toEqual([[r.faces.under, -P, -P, W + 2 * P, H + 2 * P]]);
    expect(callsOf(r.scratch, 'transform')).toEqual([foldMatrix(r.crease)]);
    const { n, A } = r.crease;
    const g = callsOf(r.scratch, 'createLinearGradient')[0]!;
    closeTo([g], [[A[0]! + n[0] * H * 0.9, A[1]! + n[1] * H * 0.9, A[0]!, A[1]!]]);
    expect(callsOf(r.scratch, 'addColorStop')).toEqual([[0, 'rgb(255 255 255 / .1)'], [0.75, 'rgb(80 60 25 / .04)'], [1, 'rgb(80 60 25 / .2)']]);
    expect(callsOf(r.scratch, 'fillRect')).toEqual([[-2 * P, -2 * P, W + 4 * P, H + 4 * P]]);
    /* The lit line: across the tape at the crease, in the frame. */
    expect(setOf(r.cvRec, 'strokeStyle')).toEqual(['rgb(255 250 235 / .7)']);
    expect(setOf(r.cvRec, 'lineWidth')).toEqual([0.6]);
    closeTo(r.cvRec.points.slice(-2), [[A[0]! + n[1] * (H + P), A[1]! - n[0] * (H + P)], [A[0]! - n[1] * (H + P), A[1]! + n[0] * (H + P)]]);
    expect(cw.filter(([k]) => k === 'save').length).toBe(cw.filter(([k]) => k === 'restore').length);
  });

  test('the stretch the crease is held inside is the one whose picked edge is `at`, within half a pixel and not at it', () => {
    /* A short stretch first, then the picked one: the crease is held KEEP short of the picked stretch's far end, and a stretch half a pixel off is not it. */
    const pick = (stuck: number[][], at: number) => {
      const r = run('a', at, stuck);
      return { got: callsOf(r.scratch, 'transform')[0], want: foldMatrix(r.crease), natural: foldMatrix(creaseAt(T, W, H, r.end[0]![0])), r };
    };
    const a = pick([[0, 10, 0], [40, 90, 0]], 40);
    expect(a.got).toEqual(a.want);
    expect(a.got).toEqual(a.natural);
    const short = pick([[0, 50, 0], [50, 54, 0]], 50);
    expect(short.got).toEqual(short.want);
    expect(short.got).not.toEqual(short.natural);
    /* Exactly half a pixel off is not the picked edge: no stretch is held, as when none matches. */
    const off = pick([[40.5, 48, 0]], 40);
    expect(off.got).toEqual(off.natural);
    const near = pick([[40.25, 44, 0]], 40);
    expect(near.got).toEqual(near.want);
    expect(near.got).not.toEqual(near.natural);
  });

  test('the sticky side is kept under its end\'s key: the side, the edge, and each point of the end to two decimals', () => {
    const a = run('a', 0, [[0, W, 0]]);
    expect(a.faces.underKey).toBe(`a:0.0:${foldEnd('a', 0, 0, W, H, SEED).map(([u]) => u.toFixed(2)).join(',')}`);
    expect(a.end.length).toBeGreaterThan(4);
    expect(a.faces.underKey).toContain(',');
    const b = run('b', W, [[0, W, 0]]);
    expect(b.faces.underKey).toBe(`b:90.0:${foldEnd('b', W, 0, W, H, SEED).map(([u]) => u.toFixed(2)).join(',')}`);
    expect(a.faces.unders.get(a.faces.underKey)).toBe(a.faces.under);
  });

  test('a piece keeps the sticky sides of its last eight ends, and the oldest goes', () => {
    record();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    const keys: string[] = [];
    for (let i = 0; i < 9; i++) {
      const at = i * 5;
      expect(paintFold(cv, faces, { w: W, h: H, side: 'a', at, t: 0.5, stuck: [[at, W, 0]], dpr: 1 })).toBe(true);
      keys.push(faces.underKey);
      expect(faces.unders.size).toBe(Math.min(i + 1, 8));
    }
    expect([...faces.unders.keys()]).toEqual(keys.slice(1));
  });

  test('a sticky side that cannot be had is not kept, and the paint says so', () => {
    stub();
    const faces = makeFaces(spec)!;
    const cv = document.createElement('canvas');
    stub(true);
    expect(paintFold(cv, faces, { w: W, h: H, side: 'a', at: 0, t: 0.5, stuck: [[0, W, 0]], dpr: 1 })).toBe(false);
    expect(faces.unders.size).toBe(0);
    expect(faces.under).toBeNull();
    expect(paintTail(cv, faces, { w: W, h: H, side: 'a', at: 0, rolled: 5, curl: curlAt(5, 19), edges: 0, stuck: [[0, W, 0]], dpr: 1 })).toBe(false);
    expect(faces.unders.size).toBe(0);
  });

  test('the faces start with no sticky side and no key', () => {
    stub();
    const faces = makeFaces(spec)!;
    expect(faces.underKey).toBe('');
    expect(faces.under).toBeNull();
    expect(faces.unders.size).toBe(0);
    releaseFaces(faces);
    expect(faces.underKey).toBe('');
  });

  test('a face is asked for a 2D context, and for nothing else', () => {
    const asked: string[] = [];
    vi.spyOn(document, 'createElement').mockImplementation((() => ({ width: 0, height: 0, getContext: (k: string) => { asked.push(k); return null; } })) as never);
    expect(makeFaces(spec)).toBeNull();
    expect(asked).toEqual(['2d']);
  });
});

describe('paintTail: the frame, call by call', () => {
  const rolledOf = (take: number) => take + 3;
  const run = (side: 'a' | 'b', at: number, stuck: number[][], over: Partial<{ rolled: number; diameter: number }> = {}) => {
    record();
    const faces = makeFaces(spec2)!;
    const cv = document.createElement('canvas');
    const n = rec.length - 1;
    const take = pickTake(foldEnd(side, at, 0, W, H, SEED), H, Infinity);
    const rolled = over.rolled ?? rolledOf(take);
    const curl = { ...curlAt(rolled, take), ...(over.diameter === undefined ? {} : { diameter: over.diameter }) };
    expect(paintTail(cv, faces, { w: W, h: H, side, at, rolled, curl, edges: 0, stuck, dpr: 2 })).toBe(true);
    return { faces, cv, cvRec: rec[n]!, scratch: rec[1]!, take, rolled, curl };
  };

  test.each([['a', 0, [[16, 60, 0]]], ['b', W, [[30, W - 16, 0]]]] as const)('side %s: what is done to the canvas, in order, and with what', (side, at, st) => {
    const r = run(side, at, st.map((x) => [...x]), { diameter: 0.3 });
    const frame = ['setTransform', 'translate', ...(side === 'b' ? ['scale'] : [])];
    expect(seq(r.scratch)).toEqual([
      'setTransform', '=globalCompositeOperation', 'clearRect', ...frame, 'transform', 'save', 'beginPath', 'pts', 'closePath', 'clip', 'beginPath', 'rect', 'clip', 'translate', 'drawImage', 'restore',
      '=globalCompositeOperation', ...frame, 'createLinearGradient', 'addColorStop', 'addColorStop', '=fillStyle', 'fillRect',
    ]);
    expect(seq(r.cvRec)).toEqual([
      'setTransform', 'clearRect', 'save', 'setTransform', 'translate', 'beginPath', 'rect', 'clip',
      'setTransform', 'save', '=shadowColor', '=shadowBlur', '=shadowOffsetX', '=shadowOffsetY', 'drawImage', 'restore', 'restore',
      'save', 'setTransform', 'translate', 'beginPath', 'pts', 'closePath', 'clip', 'beginPath', 'rect', 'clip', ...frame, '=strokeStyle', '=lineWidth', 'beginPath', 'pts', 'stroke', 'restore',
    ]);
    const shift = r.rolled - r.curl.tail;
    const crease = { ...creaseAt(1, W, H, r.rolled, r.rolled), angle: (r.curl.angle * Math.PI) / 180 };
    expect(callsOf(r.scratch, 'setTransform')).toEqual([[1, 0, 0, 1, 0, 0], [2, 0, 0, 2, 0, 0], [2, 0, 0, 2, 0, 0]]);
    expect(callsOf(r.scratch, 'clearRect')).toEqual([[0, 0, r.faces.scratch.width, r.faces.scratch.height]]);
    expect(callsOf(r.scratch, 'translate')).toEqual([[P + at, P], [shift, 0], [P + at, P]]);
    expect(callsOf(r.scratch, 'rect')).toEqual([[shift, -P, r.curl.tail, H + 2 * P]]);
    expect(callsOf(r.scratch, 'drawImage')).toEqual([[r.faces.under, -P, -P, W + 2 * P, H + 2 * P]]);
    expect(callsOf(r.scratch, 'transform')).toEqual([foldMatrix(crease)]);
    closeTo(r.scratch.points.slice(0, 4), halfOf(crease.n, crease.A, 1));
    expect(setOf(r.scratch, 'globalCompositeOperation')).toEqual(['source-over', 'source-atop']);
    /* The gradient runs from the hinge along the tail, back over the tape, and is darkest at the hinge. */
    closeTo(callsOf(r.scratch, 'createLinearGradient'), [[crease.A[0], 0, crease.A[0] - Math.cos(crease.angle) * r.curl.tail, 0]]);
    expect(callsOf(r.scratch, 'addColorStop')).toEqual([[0, 'rgb(80 60 25 / .2)'], [1, `rgb(80 60 25 / ${0.2 * r.curl.fold})`]]);
    expect(callsOf(r.scratch, 'fillRect')).toEqual([[-2 * P, -2 * P, W + 4 * P, H + 4 * P]]);
    /* The shadow, in device pixels, from the fold the tail has left. */
    const f = r.curl.fold;
    expect(setOf(r.cvRec, 'shadowBlur')[0]).toBeCloseTo((1.5 + 3 * f) * 2, 9);
    expect(setOf(r.cvRec, 'shadowOffsetX')[0]).toBeCloseTo((0.6 + 1.2 * f) * 2 * (side === 'b' ? -1 : 1), 9);
    expect(setOf(r.cvRec, 'shadowOffsetY')[0]).toBeCloseTo((1 + 2 * f) * 2, 9);
    expect(callsOf(r.cvRec, 'drawImage')).toEqual([[r.faces.scratch, 0, 0]]);
    expect(setOf(r.cvRec, 'strokeStyle')).toEqual(['rgb(255 250 235 / .7)']);
    expect(r.cvRec.calls.filter(([k]) => k === 'save').length).toBe(r.cvRec.calls.filter(([k]) => k === 'restore').length);
  });

  test('the lit line is drawn while the cylinder is thinner than 0.6, and not at 0.6', () => {
    expect(callsOf(run('a', 0, [[16, 60, 0]], { diameter: 0.59 }).cvRec, 'stroke')).toHaveLength(1);
    expect(callsOf(run('a', 0, [[16, 60, 0]], { diameter: 0.6 }).cvRec, 'stroke')).toHaveLength(0);
  });

  /** The clip a tail on `side` is cut to, read off the canvas before the fold is laid on it: null where no stretch holds the peel line. */
  const clipOf = (side: 'a' | 'b', stuck: number[][]) => {
    const r = run(side, side === 'a' ? 0 : W, stuck, { rolled: 16 });
    const before = r.cvRec.calls.slice(0, r.cvRec.calls.findIndex(([k]) => k === 'drawImage'));
    expect(before.some(([k]) => k === 'clip')).toBe(before.some(([k]) => k === 'rect'));
    return before.filter(([k]) => k === 'rect').map(([, a]) => a);
  };
  const rectA = (far: number) => [[-P, -P, far + P, H + 2 * P]];
  const rectB = (far: number) => [[far, -P, W + P - far, H + 2 * P]];

  test('on side a the stretch holding the peel line is the one whose near edge is within half a pixel of it, and whose far edge is past it', () => {
    /* The peel line is 16 px in. */
    expect(clipOf('a', [[16.5, 60, 0]])).toEqual(rectA(60));
    expect(clipOf('a', [[16.75, 60, 0]])).toEqual([]);
    expect(clipOf('a', [[0, 16, 0]])).toEqual([]);
    expect(clipOf('a', [[0, 16.25, 0]])).toEqual(rectA(16.25));
    /* A stretch that does not hold it, first, is passed over. */
    expect(clipOf('a', [[0, 5, 0], [10, 60, 0]])).toEqual(rectA(60));
    expect(clipOf('a', [[30, 40, 0], [10, 60, 0]])).toEqual(rectA(60));
  });

  test('on side b the stretch holding the peel line is the one whose far edge is within half a pixel of it, and whose near edge is before it', () => {
    /* The peel line is 74 px in (16 from the right). */
    expect(clipOf('b', [[30, 73.5, 0]])).toEqual(rectB(30));
    expect(clipOf('b', [[30, 73.25, 0]])).toEqual([]);
    expect(clipOf('b', [[74, 90, 0]])).toEqual([]);
    expect(clipOf('b', [[73.75, 90, 0]])).toEqual(rectB(73.75));
    expect(clipOf('b', [[85, 90, 0], [30, 80, 0]])).toEqual(rectB(30));
    expect(clipOf('b', [[10, 20, 0], [30, 80, 0]])).toEqual(rectB(30));
  });

  test('where the canvas, or the scratch, has no 2D context the tail gives false and draws nothing', () => {
    for (const which of ['canvas', 'scratch'] as const) {
      record();
      const faces = makeFaces(spec)!;
      const o = { w: W, h: H, side: 'a' as const, at: 0, rolled: 5, curl: curlAt(5, 19), edges: 0, stuck: [[0, W, 0]], dpr: 1 };
      expect(paintTail(document.createElement('canvas'), faces, o)).toBe(true);
      const cv = document.createElement('canvas');
      (which === 'canvas' ? cv : faces.scratch).getContext = (() => null) as never;
      const before = rec.map((r) => r.ops.length);
      expect(paintTail(cv, faces, o)).toBe(false);
      expect(rec.map((r) => r.ops.length)).toEqual(before);
    }
  });

  test('where the canvas, or the scratch, has no 2D context the pick gives false and draws nothing', () => {
    for (const which of ['canvas', 'scratch'] as const) {
      record();
      const faces = makeFaces(spec)!;
      const o = { w: W, h: H, side: 'a' as const, at: 0, t: 0.5, stuck: [[0, W, 0]], dpr: 1 };
      expect(paintFold(document.createElement('canvas'), faces, o)).toBe(true);
      const cv = document.createElement('canvas');
      (which === 'canvas' ? cv : faces.scratch).getContext = (() => null) as never;
      const before = rec.map((r) => r.ops.length);
      expect(paintFold(cv, faces, o)).toBe(false);
      expect(rec.map((r) => r.ops.length)).toEqual(before);
    }
  });
});

describe('paintFlap: the canvases', () => {
  /** A canvas of the given size that counts how often its size is set and records what is drawn on it, or has no context. */
  const fake = (width = 0, height = 0, context = true) => {
    const r = newRec();
    const ctx = ctxFor(r);
    const writes: string[] = [];
    const cv = { getContext: (k: string) => (context && k === '2d' ? ctx : null) } as Record<string, unknown>;
    let w = width, h = height;
    Object.defineProperty(cv, 'width', { get: () => w, set: (v: number) => { writes.push('width'); w = v; } });
    Object.defineProperty(cv, 'height', { get: () => h, set: (v: number) => { writes.push('height'); h = v; } });
    return { cv: cv as unknown as HTMLCanvasElement, r, writes };
  };
  const o = (side: 'a' | 'b', at: number, stuck: number[][], dpr = 1.5) => ({ w: W, h: 25, side, at, stuck, seed: SEED, dpr });

  test('each is sized to the piece in device pixels, rounded up, and one already that size is not set again', () => {
    const f = fake(), s = fake();
    expect(paintFlap(f.cv, s.cv, o('a', 0, [[0, W, 0]]))).toBe(true);
    for (const c of [f, s]) { expect(c.cv.width).toBe(135); expect(c.cv.height).toBe(38); expect(c.writes).toEqual(['width', 'height']); }
    const g = fake(135, 38), t = fake(135, 38);
    paintFlap(g.cv, t.cv, o('a', 0, [[0, W, 0]]));
    expect(g.writes).toEqual([]);
    expect(t.writes).toEqual([]);
    const w = fake(100, 38);
    paintFlap(w.cv, fake().cv, o('a', 0, [[0, W, 0]]));
    expect(w.writes).toEqual(['width']);
    const hh = fake(135, 40);
    paintFlap(fake().cv, hh.cv, o('a', 0, [[0, W, 0]]));
    expect(hh.writes).toEqual(['height']);
  });

  test('the face is cleared, set to the piece\'s pixels, mirrored for side b, and clipped to the stuck stretches before the underside is drawn', () => {
    const a = fake(), b = fake();
    paintFlap(a.cv, fake().cv, o('a', 0, [[0, W, 0]]));
    expect(seq(a.r).slice(0, 6)).toEqual(['setTransform', 'clearRect', 'setTransform', 'beginPath', 'rect', 'clip']);
    expect(callsOf(a.r, 'setTransform').slice(0, 2)).toEqual([[1, 0, 0, 1, 0, 0], [1.5, 0, 0, 1.5, 0, 0]]);
    expect(callsOf(a.r, 'clearRect')[0]).toEqual([0, 0, 135, 38]);
    paintFlap(b.cv, fake().cv, o('b', W, [[0, W, 0]]));
    expect(seq(b.r).slice(0, 8)).toEqual(['setTransform', 'clearRect', 'setTransform', 'translate', 'scale', 'beginPath', 'rect', 'clip']);
  });

  test('only a stretch with tape in front of the lifted end is a clip: one behind it, or with no width, is not', () => {
    const a = fake();
    paintFlap(a.cv, fake().cv, o('a', 10, [[0, 5, 0], [0, 10, 0], [12, 12, 0], [10, 30, 0]]));
    expect(callsOf(a.r, 'rect')).toEqual([[0, 0, 20, 25]]);
    const b = fake();
    paintFlap(b.cv, fake().cv, o('b', 80, [[85, 90, 0], [80, 80, 0], [60, 80, 0]]));
    expect(callsOf(b.r, 'rect')).toEqual([[0, 0, 20, 25]]);
  });

  test('the shape is the tape\'s outline filled with the shade\'s color', () => {
    const s = fake();
    paintFlap(fake().cv, s.cv, o('a', 0, [[0, W, 0]]));
    expect(seq(s.r).slice(-6)).toEqual(['clip', 'beginPath', 'pts', 'closePath', '=fillStyle', 'fill']);
    expect(setOf(s.r, 'fillStyle')).toEqual(['rgb(70 55 25)']);
    expect(callsOf(s.r, 'fill')).toHaveLength(1);
  });

  test('it gives false when either canvas has no 2D context', () => {
    expect(paintFlap(fake(0, 0, false).cv, fake().cv, o('a', 0, [[0, W, 0]]))).toBe(false);
    expect(paintFlap(fake().cv, fake(0, 0, false).cv, o('a', 0, [[0, W, 0]]))).toBe(false);
  });
});
