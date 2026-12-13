/**
 * Paints the corner fold on its canvas (docs/plans/2026-11-20-autocorrect-feel-design.md section 5), ported from the feel bench's
 * `drawPicked` (docs/research/2026-11-20-autocorrect-feel-bench/01-bench.html). The geometry is fold.ts's; this is the canvas work.
 *
 * The canvas covers its piece with PAD around it. It shows: the tape still down (the paper and the marker's words, clipped to the
 * far side of the crease and to what is still stuck), then the fold laid over it with its shadow, then a thin lit line along the
 * crease. The fold is the tape's own outline, ragged end included, turned about the crease; it shows the sticky side. The corner's
 * own region is left open so the post's words show through it, as they do under a peek. The fold is clipped to the stuck stretch being picked, out to its far edge, so on a short stretch it never covers the post's words (the tail is clipped the same way, so the pick's last frame and the tail's first are one picture).
 *
 * The two faces (the paper with its words, and the sticky side) are made once for a pick and kept, so a frame of the pick costs two
 * image draws and not a redrawn paper. The roll's loose tail (`paintTail`) is the same fold, turned about the peel line, and uses the same faces. The scratch the fold is laid on is made with them and cleared per frame, so a frame makes no canvas. Everything is seeded: the faces are the strip's own, drawn the same on every screen.
 */
import { creaseAt, edgesAt, foldEnd, foldMatrix, KEEP, type Crease, type Curl } from './fold.ts';
import { drawPaper, drawUnderside, endJags, PAPER, tapePath, type Jag, type PaperContext } from './paper.ts';

/** The canvas's margin around the piece, CSS px, so the fold and its shadow are not cut off where they leave the piece. */
export const FOLD_PAD = 10;

export interface FoldFaces {
  readonly key: string;
  readonly spec: FaceSpec;
  readonly top: HTMLCanvasElement;
  /** The canvas the fold is laid on so its shadow is not clipped: the top's size, made with the faces and cleared for each frame. */
  readonly scratch: HTMLCanvasElement;
  /** The sticky side, drawn with the picked end's own outline (fold.ts `foldEnd`): made on the first paint and again when the picked end changes. */
  under: HTMLCanvasElement | null;
  underKey: string;
  /** Every sticky side made, by key, so tails on both ends (or a tail and a pick) do not evict each other; bounded to the few ends a piece has. */
  readonly unders: Map<string, HTMLCanvasElement>;
  readonly ends: { left: Jag; right: Jag };
}

export interface FaceSpec { readonly w: number; readonly h: number; readonly seed: string; readonly words: string; readonly fontPx: number; readonly pad: number; readonly dpr: number;
  /** Whether the marker's font is loaded: the words are drawn in it, so faces made before it arrived are made again. */
  readonly font: boolean }

export const facesKey = (s: FaceSpec) => `${s.w}x${s.h}|${s.seed}|${s.words}|${s.fontPx}|${s.pad}|${s.dpr}|${s.font ? 'f' : 'n'}`;

/** A face on its own canvas, `w` by `h` with PAD around it, or null where there is no 2D context. */
function faceCanvas(s: FaceSpec, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((s.w + 2 * FOLD_PAD) * s.dpr);
  cv.height = Math.ceil((s.h + 2 * FOLD_PAD) * s.dpr);
  const c = cv.getContext('2d');
  if (!c) return null;
  c.scale(s.dpr, s.dpr);
  c.translate(FOLD_PAD, FOLD_PAD);
  draw(c);
  return cv;
}

/** The paper with the marker's words on it for one piece (the sticky side is drawn by `paintFold`, for the end picked). Null where a canvas cannot be had. */
export function makeFaces(s: FaceSpec): FoldFaces | null {
  const top = faceCanvas(s, (c) => {
    drawPaper(c as unknown as PaperContext, s.w, s.h, s.seed);
    if (!s.words) return;
    c.save();
    tapePath(c as unknown as PaperContext, endJags(s.seed, s.w, s.h));
    c.clip();
    c.fillStyle = PAPER.ink;
    c.font = `${s.fontPx}px "Gochi Hand", cursive`;
    c.textBaseline = 'middle';
    c.shadowColor = 'rgb(23 21 15 / .45)';
    c.shadowBlur = 0.6;
    /* The body's ink: its box is one line high, centered on the middle less 2% of its height, starting at the padding. */
    c.fillText(s.words, s.pad, s.h / 2 - 0.02 * s.fontPx);
    c.restore();
  });
  if (!top) return null;
  const scratch = document.createElement('canvas');
  scratch.width = top.width;
  scratch.height = top.height;
  return { key: facesKey(s), spec: s, top, scratch, under: null, underKey: '', unders: new Map(), ends: endJags(s.seed, s.w, s.h) };
}

export interface FoldPaint {
  readonly w: number;
  readonly h: number;
  readonly side: 'a' | 'b';
  /** The stuck stretch's edge being picked, in the piece's pixels. */
  readonly at: number;
  /** The pick, 0..1. */
  readonly t: number;
  /** The piece's stuck stretches in its pixels: the tape down is only painted over these. */
  readonly stuck: ReadonlyArray<readonly number[]>;
  readonly dpr: number;
}

/** Paints one frame of the pick on `cv`, which is sized (w + 2 PAD) by (h + 2 PAD) times dpr. */
export function paintFold(cv: HTMLCanvasElement, faces: FoldFaces, o: FoldPaint): boolean {
  const c = cv.getContext('2d');
  const f = faces.scratch;
  const fc = f.getContext('2d');
  if (!c || !fc) return false;
  const { w, h, dpr, side } = o;
  const P = FOLD_PAD;
  /* The fold is the picked end's own outline: the strip's end (this side's jag), a tear's ragged cut or a peel line's straight one. */
  const end = foldEnd(side, o.at, edgesAt(o.stuck, side, o.at), w, h, faces.spec.seed);
  if (!undersideOf(faces, side, o.at, end, w, h)) return false;
  /* A pick alone never takes a strip off: on a stretch that is short, the crease stops KEEP short of the stretch's far end (fold.ts `pickTake`). */
  const crease = creaseAt(o.t, w, h, end[0]?.[0] ?? 0, Math.max(0, stretchLength(o.stuck, side, o.at) - KEEP));
  const { n, A } = crease;
  const lens = tools(o, crease);
  const { piece, frame, blit, half, stuck } = lens;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, cv.width, cv.height);
  /* The tape still down: the far side of the crease, over what is stuck. The path is laid in the frame and clipped in the piece's. */
  c.save();
  frame(c);
  half(c, false);
  piece(c);
  c.clip();
  stuck(c);
  blit(c, faces.top);
  c.restore();
  /* The fold, on the scratch so its shadow is not clipped: p' = p - q n (n.p - n.A). */
  fc.setTransform(1, 0, 0, 1, 0, 0);
  fc.globalCompositeOperation = 'source-over';
  fc.clearRect(0, 0, f.width, f.height);
  frame(fc);
  fc.transform(...foldMatrix(crease));
  fc.save();
  half(fc, true);
  fc.clip();
  blit(fc, faces.under!);
  fc.restore();
  /* It darkens toward the crease, where it turns from the light. */
  fc.globalCompositeOperation = 'source-atop';
  frame(fc);
  const g = fc.createLinearGradient(A[0] + n[0] * h * 0.9, A[1] + n[1] * h * 0.9, A[0], A[1]);
  g.addColorStop(0, 'rgb(255 255 255 / .1)');
  g.addColorStop(0.75, 'rgb(80 60 25 / .04)');
  g.addColorStop(1, 'rgb(80 60 25 / .2)');
  fc.fillStyle = g;
  fc.fillRect(-2 * P, -2 * P, w + 4 * P, h + 4 * P);
  /* The fold lies over the stretch it is picked from, never over the post's words: on a stretch shorter than the fold its turned-back end would pass the stretch's far edge, so it is clipped there, as the tail is. */
  layWithin(c, f, lens, stretchOf(o.stuck, side, o.at)?.[side === 'a' ? 1 : 0] ?? null, o.t);
  litLine(c, faces, lens, crease);
  return true;
}

/** The length of the stretch whose picked edge is `at` on `side`: no limit where none matches. */
function stretchLength(stuck: ReadonlyArray<readonly number[]>, side: 'a' | 'b', at: number): number {
  const s = stretchOf(stuck, side, at);
  return s ? s[1]! - s[0]! : Infinity;
}

/** The stretch whose picked edge is `at` on `side`, if one matches. */
function stretchOf(stuck: ReadonlyArray<readonly number[]>, side: 'a' | 'b', at: number): readonly number[] | undefined {
  return stuck.find((x) => Math.abs((side === 'a' ? x[0]! : x[1]!) - at) < 0.5);
}

/** The sticky side for the end `end` at `at`: kept in `faces.unders` by its key, so it is made once per end and not again while the piece keeps its faces. False where a canvas cannot be had. */
function undersideOf(faces: FoldFaces, side: 'a' | 'b', at: number, end: Jag, w: number, h: number): boolean {
  const underKey = `${side}:${at.toFixed(1)}:${end.map(([u]) => u.toFixed(2)).join(',')}`;
  let made = faces.unders.get(underKey) ?? null;
  if (!made) {
    made = faceCanvas(faces.spec, (ctx) => drawUnderside(ctx as unknown as PaperContext, w, h, faces.spec.seed, { left: end, right: faces.ends.right }));
    if (made) {
      /* A piece has two ends and a few cuts: past a handful of keys the oldest goes. */
      if (faces.unders.size >= 8) faces.unders.delete(faces.unders.keys().next().value!);
      faces.unders.set(underKey, made);
    }
  }
  faces.under = made;
  faces.underKey = underKey;
  return faces.under !== null;
}

interface Placed { readonly w: number; readonly h: number; readonly dpr: number; readonly side: 'a' | 'b'; readonly at: number; readonly stuck: ReadonlyArray<readonly number[]> }

/** The frames a fold is drawn in, for one crease: the piece's pixels, the picked end's frame (the right end's runs the other way, so one drawing serves both), and the two sides of the crease. */
function tools(o: Placed, { n, A }: Crease) {
  const { w, h, dpr, side } = o;
  const P = FOLD_PAD;
  const piece = (ctx: CanvasRenderingContext2D) => { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.translate(P, P); };
  const frame = (ctx: CanvasRenderingContext2D) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(P + o.at, P);
    if (side === 'b') ctx.scale(-1, 1);
  };
  const blit = (ctx: CanvasRenderingContext2D, src: HTMLCanvasElement) => ctx.drawImage(src, -P, -P, src.width / dpr, src.height / dpr);
  /** A large polygon of the crease's one side (the corner's, or the far one), in the frame's pixels. */
  const half = (ctx: CanvasRenderingContext2D, corner: boolean) => {
    const L = w + h + 4 * P, tx = -n[1], ty = n[0], s = corner ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(A[0] + tx * L, A[1] + ty * L);
    ctx.lineTo(A[0] - tx * L, A[1] - ty * L);
    ctx.lineTo(A[0] - tx * L + s * n[0] * L, A[1] - ty * L + s * n[1] * L);
    ctx.lineTo(A[0] + tx * L + s * n[0] * L, A[1] + ty * L + s * n[1] * L);
    ctx.closePath();
  };
  /** What is still stuck, as a clip in the piece's pixels. */
  const stuck = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    for (const [lo = 0, hi = 0] of o.stuck) ctx.rect(lo, -P, hi - lo, h + 2 * P);
    ctx.clip();
  };
  return { piece, frame, blit, half, stuck, w, h, dpr, side };
}

/** Lays the fold, drawn on the scratch `f`, over `c` with its shadow, which grows with `t`, the fold's pull: the shadow the fold has at `t` is the tail's at `t = curl.fold`. */
function lay(c: CanvasRenderingContext2D, f: HTMLCanvasElement, dpr: number, side: 'a' | 'b', t: number): void {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.save();
  c.shadowColor = 'rgb(0 0 0 / .38)';
  c.shadowBlur = (1.5 + 3 * t) * dpr;
  c.shadowOffsetX = (0.6 + 1.2 * t) * dpr * (side === 'b' ? -1 : 1);
  c.shadowOffsetY = (1 + 2 * t) * dpr;
  c.drawImage(f, 0, 0);
  c.restore();
}

/** Lays the fold as `lay` does, clipped to the stuck stretch it lies on: from the roll's side (the root's, out to the piece's own edge) to `far`, the stretch's far edge in the piece's pixels. No clip where `far` is null. */
function layWithin(c: CanvasRenderingContext2D, f: HTMLCanvasElement, { piece, w, h, dpr, side }: ReturnType<typeof tools>, far: number | null, t: number): void {
  const P = FOLD_PAD;
  c.save();
  if (far !== null) {
    piece(c);
    c.beginPath();
    if (side === 'a') c.rect(-P, -P, far + P, h + 2 * P);
    else c.rect(far, -P, w + P - far, h + 2 * P);
    c.clip();
  }
  lay(c, f, dpr, side, t);
  c.restore();
}

/** A thin lit line along the crease, on the tape. */
function litLine(c: CanvasRenderingContext2D, faces: FoldFaces, { piece, frame, stuck }: ReturnType<typeof tools>, { n, A }: Crease): void {
  const P = FOLD_PAD, h = faces.spec.h;
  c.save();
  piece(c);
  tapePath(c as unknown as PaperContext, faces.ends);
  c.clip();
  stuck(c);
  frame(c);
  c.strokeStyle = 'rgb(255 250 235 / .7)';
  c.lineWidth = 0.6;
  c.beginPath();
  c.moveTo(A[0] + n[1] * (h + P), A[1] - n[0] * (h + P));
  c.lineTo(A[0] - n[1] * (h + P), A[1] + n[0] * (h + P));
  c.stroke();
  c.restore();
}

/** `at` is the root: the edge the tape was first taken up from, where the tail's free end started. */
export interface TailPaint extends Placed {
  /** How much tape has been taken up from the root, px (the peel line is this far from it). */
  readonly rolled: number;
  /** How the roll and its tail are drawn at `rolled` (fold.ts `curlAt`). */
  readonly curl: Curl;
  /** The root's edge code as `foldEnd` takes it: the cut as the kind of this side's end (0, 1 or 2) times 3 on side a, itself on b. */
  readonly edges: number;
}

/**
 * Paints the roll's loose tail on `cv`, sized as `paintFold`'s: the first `curl.tail` pixels of the tape's sticky side, with the root's
 * own outline for its free end, hinged at the peel line (`rolled` from the root) and turned back over the stuck tape by `curl.angle`
 * as the finished pick's fold turns about its crease, so that at `rolled` equal to the take the two are the same picture. It
 * shortens, stands up and loses shade and shadow as the roll takes it in. Where no cylinder is drawn the fold's thin lit line runs along
 * the peel line, clipped to the stuck stretch it lies on so it never covers the post's words. It uses the faces a pick made, which are kept while a hand is on the piece and let go (`releaseFaces`) once a waiting tail is painted.
 */
export function paintTail(cv: HTMLCanvasElement, faces: FoldFaces, o: TailPaint): boolean {
  const c = cv.getContext('2d');
  const f = faces.scratch;
  const fc = f.getContext('2d');
  if (!c || !fc) return false;
  const { w, h, dpr, side, curl } = o;
  const P = FOLD_PAD;
  const end = foldEnd(side, o.at, o.edges, w, h, faces.spec.seed);
  if (!undersideOf(faces, side, o.at, end, w, h)) return false;
  /* The crease is upright, as the finished fold's is, at the peel line; the tape's own outline is `tail` from it. */
  const crease: Crease = { ...creaseAt(1, w, h, o.rolled, o.rolled), angle: (curl.angle * Math.PI) / 180 };
  const lens = tools(o, crease);
  const { frame, blit, half } = lens;
  const shift = o.rolled - curl.tail;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, cv.width, cv.height);
  fc.setTransform(1, 0, 0, 1, 0, 0);
  fc.globalCompositeOperation = 'source-over';
  fc.clearRect(0, 0, f.width, f.height);
  frame(fc);
  fc.transform(...foldMatrix(crease));
  fc.save();
  half(fc, true);
  fc.clip();
  /* Only the tail's columns, from its free end to the peel line; the rest of the tape taken up is wound in the roll. */
  fc.beginPath();
  fc.rect(shift, -P, curl.tail, h + 2 * P);
  fc.clip();
  fc.translate(shift, 0);
  blit(fc, faces.under!);
  fc.restore();
  /* The fold's darkest at the hinge, that times how much of the fold is left at the free end. */
  fc.globalCompositeOperation = 'source-atop';
  frame(fc);
  const reach = -Math.cos(crease.angle) * curl.tail;
  const g = fc.createLinearGradient(crease.A[0], 0, crease.A[0] + reach, 0);
  g.addColorStop(0, 'rgb(80 60 25 / .2)');
  g.addColorStop(1, `rgb(80 60 25 / ${0.2 * curl.fold})`);
  fc.fillStyle = g;
  fc.fillRect(-2 * P, -2 * P, w + 4 * P, h + 4 * P);
  /* The tail lies over the tape still stuck, never over the post's words: the fold folds back past the peel line, so on a short stretch it would hang over what is uncovered. Clipped to the stuck stretch it lies on, from the roll's side to that stretch's far edge. */
  layWithin(c, f, lens, farEdge(o), curl.fold);
  if (curl.diameter < 0.6) litLine(c, faces, lens, crease);
  return true;
}

/** The far edge, in the piece's pixels, of the stuck stretch the peel line (`rolled` from the root) sits at the near end of; null where no stretch is there. */
function farEdge(o: TailPaint): number | null {
  const peel = o.side === 'a' ? o.at + o.rolled : o.at - o.rolled;
  const s = o.stuck.find((x) => (o.side === 'a' ? x[0]! - 0.5 <= peel && peel < x[1]! : x[0]! < peel && peel <= x[1]! + 0.5));
  return s ? (o.side === 'a' ? s[1]! : s[0]!) : null;
}

/** Lets go of a piece's faces: their canvases are emptied, which frees their pixels, and the sticky sides kept are forgotten. Painted canvases are not touched; the faces are made again when a paint needs them. */
export function releaseFaces(faces: FoldFaces): void {
  for (const cv of [faces.top, faces.scratch, ...faces.unders.values()]) { cv.width = 0; cv.height = 0; }
  faces.unders.clear();
  faces.under = null;
  faces.underKey = '';
}

export interface FlapPaint {
  readonly w: number;
  readonly h: number;
  /** The end the peek lifted from. */
  readonly side: 'a' | 'b';
  /** That end's edge, in the piece's pixels. */
  readonly at: number;
  /** The piece's stuck stretches in its pixels (`[from, to, edges]`): the flap is cut as the body is. */
  readonly stuck: ReadonlyArray<readonly number[]>;
  readonly seed: string;
  readonly dpr: number;
}

/**
 * Sizes a flap's canvas to the piece, which clears it; it is left alone when it is already that size. Cost: a lifted piece holds two
 * piece-sized canvases (`face` and `shape`), made only while a peek lifts it and painted once per key, so a chain of N lifted pieces
 * holds 2N piece-sized canvases.
 */
function flapCanvas(cv: HTMLCanvasElement, o: FlapPaint): CanvasRenderingContext2D | null {
  const [cw, ch] = [Math.ceil(o.w * o.dpr), Math.ceil(o.h * o.dpr)];
  if (cv.width !== cw) cv.width = cw;
  if (cv.height !== ch) cv.height = ch;
  const c = cv.getContext('2d');
  if (!c) return null;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, cv.width, cv.height);
  /* The lifted end is the left of the frame: the right end's runs the other way, so one drawing serves both. */
  c.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
  if (o.side === 'b') { c.translate(o.w, 0); c.scale(-1, 1); }
  /* The stuck stretches in the frame, from the lifted end into the tape: what a gap leaves open stays open. */
  c.beginPath();
  for (const [lo = 0, hi = 0] of o.stuck) {
    const [u0, u1] = o.side === 'a' ? [lo - o.at, hi - o.at] : [o.at - hi, o.at - lo];
    if (u1 > Math.max(0, u0)) c.rect(Math.max(0, u0), 0, u1 - Math.max(0, u0), o.h);
  }
  c.clip();
  return c;
}

/**
 * Paints a peek's flap once: `face` is the sticky side of the stuck tape from the lifted end into the piece, with the lifted end's own
 * outline (`foldEnd`) for its free end, cut by the stuck stretches; `shape` is the same outline filled with the shade's color. Both are
 * the piece's size, with the lifted end at the left (right for side b); the flap's box clips them to the lift, and a gradient masking
 * `shape` (autocorrect.css) darkens it toward the hinge, so the shade follows the tape and not the box. A frame of the peek paints
 * nothing: only the box's width and turn change.
 */
export function paintFlap(face: HTMLCanvasElement, shape: HTMLCanvasElement, o: FlapPaint): boolean {
  const end = foldEnd(o.side, o.at, edgesAt(o.stuck, o.side, o.at), o.w, o.h, o.seed);
  const ends = { left: end, right: endJags(o.seed, o.w, o.h).right };
  const f = flapCanvas(face, o);
  const s = flapCanvas(shape, o);
  if (!f || !s) return false;
  drawUnderside(f as unknown as PaperContext, o.w, o.h, o.seed, ends);
  tapePath(s as unknown as PaperContext, ends);
  s.fillStyle = 'rgb(70 55 25)';
  s.fill();
  return true;
}
