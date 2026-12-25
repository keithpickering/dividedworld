/**
 * Graffiti's spray painter (plan Task 8). jsdom has no canvas, so a 2D context is faked as a small pixel buffer: it rasterizes what spray.ts
 * uses (round-capped polylines and circles under a scale-and-shift transform, drawImage of a sprite, putImageData) with source-over and
 * destination-out, so a test reads the ink's alpha at a pixel, and it logs every arc.
 * The wall's own fields (coats, takes, placement, the press that goes to the top group) are read from `Wall` (docs/plans/2026-11-27-graffiti-everywhere-plan.md, Task 7).
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { coatsOf, minusCoats, paintedCount, takesOf, GRID } from '../../../../engine/rules/surface.ts';
import { CANS, CAPS, CAPS_EM, COATS, SPONGE, SPONGE_EM, graffiti } from '../graffiti.ts';
import { RASTER, RASTER_AREA, Wall, hitAt, paintWall, wallDensity, type GroupSrc, type Press, type WallAct, type Walker, type Chunk } from './spray.ts';
import { dripsOf } from './drips.ts';
import { MAX_CANVAS_PX } from '../whoops/paint.ts';
import { ROW_PX } from '../whoops/scrub.ts';

const realGetContext = HTMLCanvasElement.prototype.getContext;
afterEach(() => { HTMLCanvasElement.prototype.getContext = realGetContext; vi.restoreAllMocks(); });

interface Arc { readonly x: number; readonly y: number; readonly r: number; readonly alpha: number }
interface Px { a: number; r: number; g: number; b: number }
const rgb = (s: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as [number, number, number];

const seen = new Set<HTMLCanvasElement>();
const buffers = new WeakMap<HTMLCanvasElement, () => Px[]>();
/** One pixel-buffer context per canvas; `arcs` collects every arc a fill drew, in user space and with the alpha it was filled at. */
const arcs: Arc[] = [];
const strokes: { alpha: number; width: number; op: string }[] = [];
function fakeCanvases() {
  /* Module-level, because spray.ts keeps canvases (sprites, the halo layer) between calls and their contexts log to these. */
  arcs.length = 0; strokes.length = 0; seen.clear();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    const cv = this;
    seen.add(cv);
    const px = (): Px[] => {
      const n = cv.width * cv.height;
      const p = ((cv as unknown as { _px?: Px[] })._px ??= []);
      if (p.length !== n) { p.length = 0; for (let i = 0; i < n; i++) p.push({ a: 0, r: 0, g: 0, b: 0 }); }
      return p;
    };
    buffers.set(cv, px);
    const self = cv as unknown as { _ctx?: unknown };
    if (self._ctx) return self._ctx;
    let T = [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number];
    type Shape = { kind: 'line'; pts: [number, number][] } | { kind: 'circle'; x: number; y: number; r: number };
    let path: Shape[] = [];
    const put = (i: number, c: [number, number, number], sa: number, op: string) => {
      const d = px()[i]!;
      if (op === 'destination-out') { d.a *= 1 - sa; return; }
      if (op === 'destination-over') {
        const a = d.a + sa * (1 - d.a);
        if (a <= 0) return;
        d.r = (d.r * d.a + c[0] * sa * (1 - d.a)) / a; d.g = (d.g * d.a + c[1] * sa * (1 - d.a)) / a; d.b = (d.b * d.a + c[2] * sa * (1 - d.a)) / a; d.a = a;
        return;
      }
      const a = sa + d.a * (1 - sa);
      if (a <= 0) return;
      d.r = (c[0] * sa + d.r * d.a * (1 - sa)) / a; d.g = (c[1] * sa + d.g * d.a * (1 - sa)) / a; d.b = (c[2] * sa + d.b * d.a * (1 - sa)) / a; d.a = a;
    };
    const user = (i: number): [number, number] => [((i % cv.width) + 0.5 - T[4]) / T[0], (Math.floor(i / cv.width) + 0.5 - T[5]) / T[3]];
    const segDist = (p: [number, number], a: [number, number], b: [number, number]) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    /** The device pixel indexes a user-space box (grown by `pad`) can touch. */
    const near = (pad: number): number[] => {
      const all = path.flatMap((sh) => (sh.kind === 'line' ? sh.pts : [[sh.x, sh.y]])) as [number, number][];
      const x0 = Math.max(0, Math.floor(Math.min(...all.map((p) => p[0] * T[0] + T[4] - pad * T[0])))), x1 = Math.min(cv.width - 1, Math.ceil(Math.max(...all.map((p) => p[0] * T[0] + T[4] + pad * T[0]))));
      const y0 = Math.max(0, Math.floor(Math.min(...all.map((p) => p[1] * T[3] + T[5] - pad * T[3])))), y1 = Math.min(cv.height - 1, Math.ceil(Math.max(...all.map((p) => p[1] * T[3] + T[5] + pad * T[3]))));
      const out: number[] = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push(y * cv.width + x);
      return out;
    };
    const ctx: Record<string, unknown> = {
      canvas: cv, globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
      setTransform(a: number, b: number, c: number, d: number, e: number, f: number) { T = [a, 0, 0, d, e, f]; },
      clearRect() { for (const p of px()) p.a = 0; },
      beginPath() { path = []; },
      moveTo(x: number, y: number) { path.push({ kind: 'line', pts: [[x, y]] }); },
      lineTo(x: number, y: number) { (path.at(-1) as { pts: [number, number][] }).pts.push([x, y]); },
      arc(x: number, y: number, r: number) { path.push({ kind: 'circle', x, y, r }); arcs.push({ x, y, r, alpha: ctx.globalAlpha as number }); },
      stroke() {
        const c = rgb(ctx.strokeStyle as string), half = (ctx.lineWidth as number) / 2;
        strokes.push({ alpha: ctx.globalAlpha as number, width: ctx.lineWidth as number, op: ctx.globalCompositeOperation as string });
        for (const i of near(half + 1)) {
          const u = user(i);
          for (const s of path) if (s.kind === 'line' && s.pts.some((_, k) => segDist(u, s.pts[k]!, s.pts[Math.min(k + 1, s.pts.length - 1)]!) <= half)) { put(i, c, ctx.globalAlpha as number, ctx.globalCompositeOperation as string); break; }
        }
      },
      fill() {
        const c = rgb(ctx.fillStyle as string);
        for (const i of near(Math.max(...path.map((sh) => (sh.kind === 'circle' ? sh.r : 0))) + 1)) {
          const u = user(i);
          if (path.some((s) => s.kind === 'circle' && Math.hypot(u[0] - s.x, u[1] - s.y) <= s.r)) put(i, c, ctx.globalAlpha as number, ctx.globalCompositeOperation as string);
        }
      },
      createImageData(w: number, h: number) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
      putImageData(img: { width: number; height: number; data: Uint8ClampedArray }, dx = 0, dy = 0) {
        const p = px();
        for (let i = 0; i < img.width * img.height; i++) Object.assign(p[(dy + Math.floor(i / img.width)) * cv.width + dx + (i % img.width)]!, { r: img.data[i * 4]!, g: img.data[i * 4 + 1]!, b: img.data[i * 4 + 2]!, a: img.data[i * 4 + 3]! / 255 });
      },
      drawImage(src: HTMLCanvasElement, dx: number, dy: number, dw: number, dh: number) {
        if (src.width === 0 || src.height === 0) throw new DOMException('the source canvas has no size', 'InvalidStateError');
        const sp = buffers.get(src)!();
        const xs = [dx * T[0] + T[4], (dx + dw) * T[0] + T[4]], ys = [dy * T[3] + T[5], (dy + dh) * T[3] + T[5]];
        const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(cv.width - 1, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(cv.height - 1, Math.ceil(Math.max(...ys)));
        for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
          const i = yy * cv.width + xx;
          const [ux, uy] = user(i);
          const fx = (ux - dx) / dw, fy = (uy - dy) / dh;
          if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1) continue;
          const s = sp[Math.floor(fy * src.height) * src.width + Math.floor(fx * src.width)]!;
          if (s.a > 0) put(i, [s.r, s.g, s.b], s.a * (ctx.globalAlpha as number), ctx.globalCompositeOperation as string);
        }
      },
    };
    self._ctx = ctx;
    return ctx;
  } as unknown as HTMLCanvasElement['getContext'];
  return { arcs, strokes, pixels: (cv: HTMLCanvasElement) => buffers.get(cv)!() };
}

const BOX = { w: 600, h: 400 };
const EM = 15;
const layout = (over: Partial<Parameters<typeof Wall.of>[1]> = {}) => ({ box: BOX, emPx: EM, ...over });
type G = { at: [number, number]; anchor: unknown; unit: 'em' | 'image'; em?: number; strokes: { can: string; cap: string; points: [number, number][] }[] };
/** A group of one stroke, in the group's units (ems), around its origin; at the middle of the box, a box attachment, unless told. */
const group = (points: [number, number][], over: Partial<G> = {}, cap = 'stock', can = 'red'): G => ({ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: [{ can, cap, points }], ...over });
const draw = (id: string, ...groups: G[]): WallAct => ({ kind: 'draw', id, payload: { box: { w: 40, h: 26.7 }, groups } });
const legacy = (id: string, ...strokes: { can: string; cap: keyof typeof CAPS; aspect: number; points: [number, number][] }[]): WallAct => ({ kind: 'draw', id, payload: { strokes } });
const SPAN: [number, number][] = [[-10, 0], [10, 0]];
const wallOf = (acts: readonly WallAct[], over = {}) => Wall.of(acts, layout(over));
const canvasOf = (box = BOX) => { const c = document.createElement('canvas'); c.width = box.w; c.height = box.h; return c; };
/** One straight pass of the sponge along a row, as a drag does: a point every 5 px. Returns the presses it made. */
function pass(wall: Wall, y: number, x0 = 130, x1 = 470, walker: Walker = { last: null, left: 0 }): Press[] {
  const out: Press[] = [];
  for (let x = x0; x <= x1; x += 5) out.push(...wall.walk(walker, [x, y]));
  return out;
}
/** The wall painted on a fresh canvas at density 1: its pixels. */
function paintOn(wall: Wall | readonly WallAct[], box = BOX, draft?: WallAct | null) {
  const f = fakeCanvases();
  const c = canvasOf(box);
  paintWall(c.getContext('2d') as CanvasRenderingContext2D, box, 1, wall, draft);
  const p = f.pixels(c);
  return { alpha: (x: number, y: number) => p[y * box.w + x]!.a, px: p, arcs: [...f.arcs], at: (x: number, y: number) => p[y * box.w + x]! };
}
const coats = (wall: Wall, k: number, x: number, y: number) => wall.groups[k]!.coatsAt(x, y);

describe('the painter lays coats', () => {
  test('a stroke lays COATS.line tenths once on its core, and at most COATS.most where strokes of a drawing cross', () => {
    const one = wallOf([draw('a', group(SPAN))]);
    expect(coats(one, 0, 300, 200)).toBe(COATS.line);
    expect(coats(one, 0, 300, 200 + 8 + 4)).toBe(0);
    /* Two strokes in one group that cross: four coats' worth is 40 tenths, and a third crossing is held there. */
    const g = group(SPAN);
    g.strokes.push({ can: 'red', cap: 'stock', points: [[-10, 0], [10, 0]] }, { can: 'red', cap: 'stock', points: [[0, -5], [0, 5]] }, { can: 'red', cap: 'stock', points: [[-10, 0], [10, 0]] });
    const many = wallOf([draw('a', g)]);
    expect(coats(many, 0, 300, 200)).toBe(COATS.most);
    expect(coats(many, 0, 200, 200)).toBe(COATS.most);
    expect(coats(many, 0, 300, 200 - 40)).toBe(COATS.line);
  });

  test('a stroke is its cap in ems wide, on this screen\'s text size', () => {
    const r = (CAPS_EM.stock * EM) / 2;
    const w = wallOf([draw('a', group(SPAN))]);
    expect(w.hitAt(300, 200 + r - 2.5)).toBe(true);
    expect(w.hitAt(300, 200 + r + 2.5)).toBe(false);
    const big = wallOf([draw('a', group(SPAN))], { emPx: 30 });
    expect(big.hitAt(300, 200 + r * 2 - 2.5)).toBe(true);
  });

  test('only a stroke\'s own bounds are computed: a group\'s field is the size of its paint, not of the box', () => {
    const w = wallOf([draw('a', group(SPAN))], { box: { w: 6000, h: 8000 } });
    const f = w.groups[0]!;
    expect(f.cells).toBeLessThan(20_000);
  });
});

describe('a pass of the sponge', () => {
  test('one pass over a fresh 2-coat stroke leaves it inked at its center and see-through; a second leaves it clean', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    const fresh = paintOn(wall).alpha(300, 200);
    expect(fresh).toBeGreaterThan(0.9);
    const first = pass(wall, 200);
    expect(first.length).toBeGreaterThan(20);
    expect(wall.hitAt(300, 200)).toBe(true);
    expect(coats(wall, 0, 300, 200)).toBeGreaterThan(8);
    expect(coats(wall, 0, 300, 200)).toBeLessThan(12);
    const thin = paintOn(wall).alpha(300, 200);
    expect(thin).toBeGreaterThan(0.3);
    expect(thin).toBeLessThan(0.9);
    pass(wall, 200);
    expect(wall.hitAt(300, 200)).toBe(false);
    expect(paintOn(wall).alpha(300, 200)).toBe(0);
  });

  test('presses go every third of the sponge\'s radius, which is SPONGE_EM / 2 ems of this screen', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    expect(wall.spongePx).toBe((SPONGE_EM / 2) * EM);
    const presses = pass(wall, 200, 150, 450);
    const step = wall.spongePx / 3;
    expect(presses.length).toBe(Math.floor(300 / step) + 1);
    const wide = wallOf([draw('a', group(SPAN))], { emPx: 30 });
    expect(wide.spongePx).toBe(60);
  });

  test('a press where the wall has no paint is no press', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    expect(wall.press(300, 60)).toBeNull();
    expect(coats(wall, 0, 300, 200)).toBe(COATS.line);
  });

  test('presses over two groups where one lies on the other thin only the top one, the later draw', () => {
    const wall = wallOf([draw('under', group(SPAN)), draw('over', group(SPAN))]);
    const made = pass(wall, 200);
    expect(new Set(made.map((p) => `${p.draw}/${p.group}`))).toEqual(new Set(['over/0']));
    expect(coats(wall, 0, 300, 200)).toBe(COATS.line);
    expect(coats(wall, 1, 300, 200)).toBeLessThan(12);
    pass(wall, 200);
    expect(coats(wall, 1, 300, 200)).toBe(0);
    expect(coats(wall, 0, 300, 200)).toBe(COATS.line);
    const third = pass(wall, 200);
    /* The ends of the top group may still hold a scrap, which the pass takes first; the group beneath is reached under its clean middle. */
    expect(third.some((p) => p.draw === 'under')).toBe(true);
    expect(third.filter((p) => p.draw === 'over').every((p) => Math.abs(p.u) > 8)).toBe(true);
    expect(coats(wall, 0, 300, 200)).toBeLessThan(12);
  });

  test('a press keeps its group\'s units: a group scaled to half sends presses as far apart in its own ems as at its full size', () => {
    /* 80 ems wide at 15 px is 1,200 px in a 600 px box: shrunk to a little under half. */
    const wall = wallOf([draw('a', group([[-40, 0], [40, 0]]))]);
    const f = wall.groups[0]!;
    expect(f.sx).toBeLessThan(EM * 0.5);
    expect(f.sx).toBeGreaterThan(EM * 0.4);
    const made = pass(wall, 200, 100, 400);
    const xs = made.map((p) => p.u);
    const spacing = xs[1]! - xs[0]!;
    expect(spacing).toBeCloseTo(SPONGE_EM / 2 / 3, 1);
    expect(spacing * f.sx).toBeLessThan((wall.spongePx / 3) * 0.5);
    expect(made[0]!.v).toBeCloseTo(0, 1);
  });

  test('a press is a take at the group\'s own scale and replays the same from the saved cuts', () => {
    const acts = [draw('a', group(SPAN))];
    const live = wallOf(acts);
    const made = pass(live, 200);
    const cut: WallAct = { kind: 'wash', id: 'w', payload: { cuts: [{ draw: 'a', group: 0, presses: made.map((p) => [p.u, p.v]) }] } };
    const replayed = wallOf([...acts, cut]);
    for (const x of [200, 300, 400]) expect(coats(replayed, 0, x, 200)).toBeCloseTo(coats(live, 0, x, 200), 0);
    expect(coats(replayed, 0, 300, 200)).toBeLessThan(12);
    /* This visit's own presses are replayed after the saved ones. */
    const chunk = { draw: 'a', group: 0, presses: made.map((p): [number, number] => [p.u, p.v]) };
    const twice = Wall.of([...acts, cut], layout(), [chunk]);
    expect(coats(twice, 0, 300, 200)).toBe(0);
  });

  test('a wash of a draw that is not live, or of a group it has not, takes nothing', () => {
    const acts = [draw('a', group(SPAN))];
    const cut: WallAct = { kind: 'wash', id: 'w', payload: { cuts: [{ draw: 'gone', group: 0, presses: [[0, 0]] }, { draw: 'a', group: 7, presses: [[0, 0]] }] } };
    expect(coats(wallOf([...acts, cut]), 0, 300, 200)).toBe(COATS.line);
  });
});

/*
 * A tag is one thing on every screen and by the server's count, whatever size a screen shows it at (issue #2639): a group wider than the box is shrunk into it, and an image's mark is as
 * wide as the image, so the sponge is the size of the tag's own ems and not of the screen's.
 */
describe('the sponge is sized with the tag', () => {
  /** A tag 40 ems across, by a drawer whose box is 60 by 20. */
  const TAG: WallAct = { kind: 'draw', id: 'a', payload: { box: { w: 60, h: 20 }, groups: [group([[-20, 0], [20, 0]], {}, 'fat')] } };
  const WIDE = { box: { w: 900, h: 300 } }, NARROW = { box: { w: 300, h: 500 } };
  const image = { kind: 'image', version: 'v', n: 0, src: 'x.png', nth: 0, x: 0.5, y: 0.5 };
  /** A mark across an image that was 30 ems wide for its drawer, and the image as a screen shows it. */
  const MARK: WallAct = { kind: 'draw', id: 'a', payload: { box: { w: 60, h: 20 }, groups: [group([[-0.4, 0], [0.4, 0]], { anchor: image, unit: 'image', em: 30 }, 'fat')] } };
  const shown = (w: number) => ({ box: { w: 600, h: 300 }, measured: () => ({ kind: 'rect' as const, x: 20, y: 50, w, h: w / 3 }) });

  /** Sweeps the wall's bands, as "Wash" does, `rounds` times or until it is clean: the wash that saves it. */
  const washed = (wall: Wall, rounds = 60): WallAct => {
    const { w, h } = wall.layout.box, presses: [number, number][] = [];
    for (let i = 0; i < rounds && wall.anyPaint(); i++) for (const y of wall.bands(h)) {
      const walker: Walker = { last: null, left: 0 };
      for (let x = 0; x <= w; x += 5) for (const made of wall.walk(walker, [x, y * h])) presses.push([made.u, made.v]);
    }
    return { kind: 'wash', id: 'w', payload: { cuts: [{ draw: 'a', group: 0, presses }] } };
  };
  const painted = (wall: Wall): number => {
    const { w, h } = wall.layout.box;
    let n = 0;
    for (let y = 1; y < h; y += 2) for (let x = 1; x < w; x += 2) if (wall.hitAt(x, y)) n++;
    return n;
  };
  /** The cells the server still counts of a draw after a wash. */
  const counted = (tag: WallAct, wash: WallAct | null): number => {
    const laid = graffiti.surface!.validateDraw(tag.payload);
    if (!laid.ok) throw new Error(laid.why);
    const cells = coatsOf(laid.value.strokes, COATS);
    if (!wash) return paintedCount(cells);
    const cut = graffiti.surface!.validateWash(wash.payload, new Map([['a', tag.payload]]));
    if (!cut.ok) throw new Error(cut.why);
    return paintedCount(cut.value.cuts.reduce((left, c) => minusCoats(left, takesOf(c.presses, c.radius, c.aspect)), cells));
  };

  for (const [what, tag, small, large] of [['a tag shrunk to fit', TAG, NARROW, WIDE], ['a mark on an image shown smaller', MARK, shown(150), shown(450)]] as const) {
    test(`${what}, washed clean on one screen, is clean on every screen and by the server's count`, () => {
      const before = { small: painted(wallOf([tag], small)), large: painted(wallOf([tag], large)), counted: counted(tag, null) };
      expect(Math.min(before.small, before.large, before.counted)).toBeGreaterThan(100);
      for (const [on, off] of [[small, large], [large, small]] as const) {
        const wall = wallOf([tag], on);
        const wash = washed(wall);
        expect(wall.anyPaint(), 'clean where it was washed').toBe(false);
        const there = wallOf([tag, wash], off), had = off === large ? before.large : before.small;
        expect(painted(there) / had, 'left on the other screen').toBeLessThan(0.02);
        expect(counted(tag, wash) / before.counted, 'left by the count').toBeLessThan(0.02);
      }
    });
  }

  test('one pass takes the same share of a tag at every size it is shown at', () => {
    const wash = washed(wallOf([TAG], NARROW), 1);
    const at = (over: typeof WIDE, u: number, v: number) => { const w = wallOf([TAG, wash], over), f = w.groups[0]!; return f.coatsAt(f.ox + u * f.sx, f.oy + v * f.sy); };
    for (const u of [-15, -5, 0, 5, 15]) expect(Math.abs(at(NARROW, u, 0) - at(WIDE, u, 0)), `at ${u} ems`).toBeLessThan(1.5);
  });

  test('an image shown at next to no size has presses a px apart, and one shown at none has no press', () => {
    const at = (w: number) => wallOf([MARK], { box: { w: 600, h: 300 }, measured: () => ({ kind: 'rect' as const, x: 21, y: 51, w, h: w }) });
    const none = at(0);
    expect(none.press(21, 51)).toBeNull();
    expect(none.walk({ last: null, left: 0 }, [21, 51])).toEqual([]);
    const tiny = at(12), f = tiny.groups[0]!;
    expect(tiny.radiusOf(f)).toBeLessThan(1);
    const walker: Walker = { last: null, left: 0 };
    const presses = [...tiny.walk(walker, [f.ox - 3, f.oy]), ...tiny.walk(walker, [f.ox + 3, f.oy])];
    expect(presses.length).toBeGreaterThan(1);
    expect((presses[1]!.u - presses[0]!.u) * f.sx).toBeCloseTo(1, 1);
  });

  test('presses go every third of the tag\'s own sponge, and a tag at its full size has the whole one', () => {
    const wall = wallOf([TAG], NARROW), f = wall.groups[0]!;
    expect(f.scale).toBeLessThan(0.5);
    expect(wall.radiusOf(f)).toBeCloseTo(wall.spongePx * f.scale, 6);
    const full = wallOf([TAG], WIDE);
    expect(full.radiusOf(full.groups[0]!)).toBe(full.spongePx);
  });

  test('a wash saved before the sponge was sized with the tag draws as it did where the tag is at its full size', () => {
    /* One pass of the old sponge at a phone's width: 10 px between presses, 0.93 ems here. The coats are those the wall held then. */
    const presses = Array.from({ length: 20 }, (_, i): [number, number] => [-9 + i * 0.93, 0]);
    const old: WallAct = { kind: 'wash', id: 'w', payload: { cuts: [{ draw: 'a', group: 0, presses }] } };
    const wall = wallOf([TAG, old], WIDE), f = wall.groups[0]!;
    expect([-12, -9, -5, 0, 5, 9, 12].map((u) => Math.round(f.coatsAt(f.ox + u * f.sx, f.oy) * 100) / 100)).toEqual([19.82, 15.51, 12.84, 12.84, 12.84, 16.15, 19.96]);
    /* On a phone it shows the paint every other screen shows and the server counts, which the author can now wash. */
    const phone = wallOf([TAG, old], NARROW), g = phone.groups[0]!;
    expect(Math.abs(g.coatsAt(g.ox, g.oy) - f.coatsAt(f.ox, f.oy))).toBeLessThan(1.5);
  });
});

describe('where a group lands', () => {
  const text = (dx: number, dy: number) => ({ kind: 'text', version: 'v', at: 4, len: 3, dx, dy });
  test('a text group lands at its mark plus its offset, and is drawn there', () => {
    const acts = [draw('a', group([[0, 0], [4, 0]], { anchor: text(2, 1) }))];
    const at = (x: number, y: number) => wallOf(acts, { measured: () => ({ kind: 'point' as const, x, y }) });
    const w = at(100, 60);
    expect([w.groups[0]!.ox, w.groups[0]!.oy]).toEqual([100 + 2 * EM, 60 + EM]);
    expect(w.hitAt(100 + 2 * EM + 20, 60 + EM)).toBe(true);
    expect(w.hitAt(300, 200)).toBe(false);
    /* The same Acts on another screen put it at that screen's mark. */
    const moved = at(40, 160);
    expect([moved.groups[0]!.ox, moved.groups[0]!.oy]).toEqual([40 + 2 * EM, 160 + EM]);
    expect(moved.hitAt(40 + 2 * EM + 20, 160 + EM)).toBe(true);
    expect(moved.hitAt(100 + 2 * EM + 20, 60 + EM)).toBe(false);
  });

  test('a group whose mark is missing lands at its spot in the box', () => {
    const w = wallOf([draw('a', group([[0, 0], [4, 0]], { at: [0.25, 0.75], anchor: text(2, 1) }))], { measured: () => null });
    expect([w.groups[0]!.ox, w.groups[0]!.oy]).toEqual([0.25 * BOX.w, 0.75 * BOX.h]);
  });

  test('an Act\'s places say where a group is attached in the post as it is now: a null place is its box spot', () => {
    const seen: unknown[] = [];
    const act = { ...draw('a', group([[0, 0], [4, 0]], { at: [0.25, 0.75], anchor: text(2, 1) })), places: [{ grp: 0, place: null }] };
    const w = wallOf([act], { measured: (g: GroupSrc) => { seen.push(g.anchor); return { kind: 'point' as const, x: 9, y: 9 }; } });
    expect([w.groups[0]!.ox, w.groups[0]!.oy]).toEqual([0.25 * BOX.w, 0.75 * BOX.h]);
    expect(seen.every((a) => (a as { kind: string }).kind === 'box')).toBe(true);
  });

  test('an image group is at its point in the image and a unit as wide as the image', () => {
    const image = { kind: 'image', version: 'v', n: 0, src: 'x.png', nth: 0, x: 0.5, y: 0.5 };
    const g = group([[-0.25, 0], [0.25, 0]], { anchor: image, unit: 'image', em: 13.33 });
    const w = wallOf([draw('a', g)], { measured: () => ({ kind: 'rect' as const, x: 50, y: 50, w: 200, h: 100 }) });
    expect([w.groups[0]!.ox, w.groups[0]!.oy, w.groups[0]!.sx]).toEqual([150, 100, 200]);
    expect(w.hitAt(150, 100)).toBe(true);
    expect(w.hitAt(150 + 50, 100)).toBe(true);
    /* Narrower on a screen where the image is narrower: the mark scales with it. */
    const narrow = wallOf([draw('a', g)], { measured: () => ({ kind: 'rect' as const, x: 50, y: 50, w: 100, h: 50 }) });
    expect(narrow.hitAt(100 + 40, 75)).toBe(false);
    expect(narrow.hitAt(100 + 20, 75)).toBe(true);
  });

  test('a wash on an image group capped to its counted share (issue #1261) takes from where its paint is drawn, and the server frames the same takes on its coats', () => {
    /* A 30-em image, 450 px here, declared 0.5 em, its stroke out to 3 widths: uncapped it would be shrunk to the box and cover it; capped, a width is at most
       IMAGE_SLACK * 0.5 / 40 of the 600 px box, 37.5 px, so the paint is the stroke's 6 widths and its brush either side of the image's middle, (225, 200). */
    const image = { kind: 'image', version: 'v', n: 0, src: 'x.png', nth: 0, x: 0.5, y: 0.5 };
    const act = draw('a', group([[-3, 0], [3, 0]], { anchor: image, unit: 'image', em: 0.5 }));
    const wall = wallOf([act], { measured: () => ({ kind: 'rect' as const, x: 0, y: 50, w: 450, h: 300 }) });
    const f = wall.groups[0]!;
    expect([f.ox, f.oy, f.sx]).toEqual([225, 200, 37.5]);
    expect(wall.hitAt(225 + 100, 200)).toBe(true);
    /* Where the uncapped group's paint would have been, there is none to take. */
    expect(wall.hitAt(520, 200)).toBe(false);
    /* The mark is drawn 5 times the 7.5 px its declared 0.5 em makes a width, and its sponge with it: 150 px in radius, as the server takes it, so there is none to take only past that. */
    expect(wall.radiusOf(f)).toBe(150);
    expect(wall.press(590, 200)).toBeNull();
    const made = pass(wall, 200, 130, 320);
    expect(made.length).toBeGreaterThan(0);
    expect(coats(wall, 0, 225, 200)).toBeLessThan(COATS.line);
    /* Each take is in the group's own units, on its stroke: across within its 3 widths and brush, and down on its line. */
    const r = CAPS_EM.stock / 2 / 0.5;
    for (const p of made) { expect(Math.abs(p.u)).toBeLessThanOrEqual(3 + r); expect(Math.abs(p.v)).toBeLessThanOrEqual(r); }
    /* The server frames those takes in the drawer's box as it framed the coats: across the stroke's span about its `at`, 0.5 +- 3 * 0.5 / 40 and the brush. */
    const cut = graffiti.surface!.validateWash({ cuts: [{ draw: 'a', group: 0, presses: made.map((p) => [p.u, p.v]) }] }, new Map([['a', act.payload]]));
    expect(cut.ok).toBe(true);
    if (!cut.ok) return;
    const reachX = ((3 + r) * 0.5) / 40;
    for (const [x, y] of cut.value.cuts[0]!.presses) { expect(Math.abs(x - 0.5)).toBeLessThanOrEqual(reachX + 1e-4); expect(Math.abs(y - 0.5)).toBeLessThanOrEqual((r * 0.5) / 26.7 + 1e-4); }
  });

  test('a group 900 px wide in a 360 px box is shrunk to fit and is inside it', () => {
    const w = wallOf([draw('a', group([[-30, 0], [30, 0]]))], { box: { w: 360, h: 400 } });
    const f = w.groups[0]!;
    expect(f.scale).toBeLessThan(0.45);
    expect(w.hitAt(5, 200)).toBe(true);
    expect(w.hitAt(355, 200)).toBe(true);
  });
});

describe('the look', () => {
  const acts = [draw('a', group([[-8, -3], [0, 2], [8, -3]], {}, 'fat'))];
  test('the mist is at most 0.75 and lies outside the core, and is the same on every paint', () => {
    const a = paintOn(wallOf(acts)), b = paintOn(wallOf(acts));
    expect(b.px.map((p) => p.a)).toEqual(a.px.map((p) => p.a));
    const rim = (CAPS_EM.fat * EM) / 2;
    expect(rim).toBeGreaterThan(0);
    expect(a.px.some((p) => p.a > 0 && p.a < 0.4)).toBe(true);
    expect(a.alpha(300, 200 - 3 * EM)).toBeLessThanOrEqual(0.92 + 1e-6);
    /* Outside the core a dot is at most 0.75 (the mist) or 0.5 (the speckle), and the one on top shows: the strongest is 0.75, where the old glow stopped at 0.35. */
    const flat = paintOn(wallOf([draw('', { ...group(SPAN, {}, 'fat'), live: true } as G)]));
    const outside = flat.px.filter((_, i) => Math.abs(Math.floor(i / BOX.w) - 200) > rim + 2).map((p) => p.a);
    const top = outside.reduce((m, v) => Math.max(m, v), 0);
    expect(top).toBeLessThanOrEqual(0.75 + 0.01);
    expect(top).toBeGreaterThan(0.4);
  });

  test('thinned paint takes the halo with it: a pass leaves less overspray, two leave none', () => {
    const wall = wallOf([draw('a', group(SPAN, {}, 'fat'))]);
    const sum = () => paintOn(wall).px.reduce((n, p) => n + p.a, 0);
    const before = sum();
    pass(wall, 200); const mid = sum();
    pass(wall, 200); pass(wall, 200); const after = sum();
    expect(mid).toBeLessThan(before);
    expect(after).toBeLessThan(mid);
  });

  test('a draft is painted after the wall and is no ink of its own', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    const draft = draw('', group([[-10, 0], [10, 0]], { at: [0.5, 0.8] }));
    const p = paintOn(wall, BOX, draft);
    expect(p.alpha(300, 0.8 * BOX.h)).toBeGreaterThan(0.9);
    expect(wall.hitAt(300, 0.8 * BOX.h)).toBe(false);
  });
});

/* ------------------------------------------------------------------- wet paint (plan Task 2) ---- */

const sum = (c: Px) => c.r + c.g + c.b;
const baseOf = (can: keyof typeof CANS) => rgb(CANS[can]).reduce((n, v) => n + v, 0);
const FAT_RIM = (CAPS_EM.fat * EM) / 2;

describe('the paint: a smooth edge', () => {
  test('a line\'s edge is feathered over a pixel or two, so a row at the edge is neither paint nor bare', () => {
    const p = paintOn(wallOf([draw('a', group(SPAN))]));
    const r = (CAPS_EM.stock * EM) / 2;
    expect(r).toBeCloseTo(8.025, 3);
    expect(p.alpha(300, 205)).toBeGreaterThan(0.9);
    /* Row 207's center is half a px inside the edge, row 208's half a px outside it. */
    expect(p.alpha(300, 207)).toBeGreaterThan(0.6);
    expect(p.alpha(300, 207)).toBeLessThan(0.9);
    expect(p.alpha(300, 208)).toBeGreaterThan(0.04);
    expect(p.alpha(300, 208)).toBeLessThan(0.4);
  });

  test('paint the sponge has thinned keeps the soft cell-by-cell look: its alpha is the cell\'s, smoothed between cells', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    pass(wall, 200);
    const p = paintOn(wall);
    const f = wall.groups[0]!;
    const a = [300, 301, 302, 303].map((x) => p.alpha(x, 200));
    const cell = f.coreAlpha(f.cells > 0 ? Math.floor((200 / 2 - f.cy0)) * f.gw + Math.floor(300 / 2 - f.cx0) : 0);
    expect(cell).toBeLessThan(0.9);
    for (const v of a) expect(Math.abs(v - cell)).toBeLessThan(0.12);
  });
});

describe('the paint: the light', () => {
  test('the upper edge of a line catches the light, the lower edge falls into shade, and the color never leaves what the can holds by more than the light\'s bounds', () => {
    const p = paintOn(wallOf([draw('a', group(SPAN))]));
    const base = baseOf('red');
    expect(sum(p.at(300, 193))).toBeGreaterThan(base + 15);
    expect(sum(p.at(300, 207))).toBeLessThan(base - 15);
    /* At most 0.34 toward white above, at most 0.3 away from it below. */
    for (const c of [rgb(CANS.red)]) {
      const up = p.at(300, 193);
      for (const [i, v] of ([up.r, up.g, up.b] as const).entries()) expect(v).toBeLessThanOrEqual(c[i]! + (255 - c[i]!) * (0.34 + 0.07) + 1.5);
      const down = p.at(300, 207);
      for (const [i, v] of ([down.r, down.g, down.b] as const).entries()) expect(v).toBeGreaterThanOrEqual(c[i]! * 0.7 - 1.5);
    }
  });

  test('the light is computed in color and written as pixels: no composite operation and no blend mode is set but the reset to source-over', () => {
    const f = fakeCanvases();
    void f;
    const ops: unknown[] = [];
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      const ctx = (real as unknown as (...a: unknown[]) => object).apply(this, args);
      return new Proxy(ctx, { set(t, k, v) { if (k === 'globalCompositeOperation' || k === 'filter') ops.push(v); (t as Record<string | symbol, unknown>)[k] = v; return true; } });
    } as unknown as HTMLCanvasElement['getContext'];
    const c = canvasOf();
    paintWall(c.getContext('2d') as CanvasRenderingContext2D, BOX, 1, wallOf([draw('a', group(SPAN, {}, 'fat'), group(SPAN, { at: [0.5, 0.2] }))]));
    const lit = (buffers.get(c)!() as Px[]).filter((p) => p.a > 0.9);
    expect(lit.some((p) => sum(p) > baseOf('red') + 10), 'the light brightened something').toBe(true);
    expect(ops.every((o) => o === 'source-over')).toBe(true);
  });
});

describe('the paint: the mist and the speckle', () => {
  test('a pass of the sponge thins the mist beside a line, and two clear it', () => {
    const live = { ...group(SPAN, { at: [0.5, 0.5] }), live: true };
    const wall = wallOf([draw('', live as G)]);
    /* Rows 211 to 214 lie past the core (8 px) and within the mist's reach (1.9 radii, 15 px), and short of the speckle's. */
    const mist = (w: Wall) => { const p = paintOn(w); let n = 0; for (let y = 211; y <= 214; y++) for (let x = 200; x < 400; x++) n += p.alpha(x, y); return n; };
    const before = mist(wall);
    expect(before).toBeGreaterThan(2);
    pass(wall, 200);
    const one = mist(wall);
    expect(one).toBeLessThan(before * 0.85);
    expect(one).toBeGreaterThan(0);
    pass(wall, 200);
    expect(mist(wall)).toBeLessThan(0.01 * before);
  });

  test('the speckle is round: no dot lies in the old two-pixel squares', () => {
    const p = paintOn(wallOf([draw('', { ...group(SPAN, {}, 'fat'), live: true } as G)]));
    let lit = 0, squares = 0;
    /* Past the mist (1.9 radii of a 20 px core, 38 px) only the speckle lies, out to 3.1 / cos 45 radii. */
    for (let y = 200 + 42; y < 200 + 80; y += 2) for (let x = 100; x < 500; x += 2) {
      const q = [p.at(x, y), p.at(x + 1, y), p.at(x, y + 1), p.at(x + 1, y + 1)];
      if (q.some((c) => c.a > 0.02)) lit++;
      if (q.every((c) => c.a > 0.02 && Math.abs(c.a - q[0]!.a) < 1e-9)) squares++;
    }
    expect(lit, 'there is speckle to look at').toBeGreaterThan(3);
    expect(squares).toBe(0);
  });
});

describe('the paint: the bitmap', () => {
  test('a field\'s core pass is rastered at RASTER px to a cell, and its mist at the same', () => {
    expect(RASTER).toBe(2);
    fakeCanvases();
    const wall = wallOf([draw('a', group(SPAN))]);
    const target = canvasOf();
    const made = watchCanvases();
    paintWall(target.getContext('2d') as CanvasRenderingContext2D, BOX, 1, wall);
    const f = wall.groups[0]!;
    expect(f.rs).toBe(2);
    expect(made.map((c) => [c.width, c.height])).toEqual([[f.gw * 2, f.gh * 2], [f.gw * 2, f.gh * 2]]);
  });

  test('a field that would pass RASTER_AREA px falls back to one px a cell, drawn over the same bounds', () => {
    const big = { w: 700, h: 500 };
    const diagonal = group([[-20, -14], [20, 14]]);
    const wall = wallOf([draw('a', diagonal)], { box: big });
    const f = wall.groups[0]!;
    expect(f.gw * f.gh * RASTER * RASTER).toBeGreaterThan(RASTER_AREA);
    expect(f.rs).toBe(1);
    fakeCanvases();
    const target = canvasOf(big);
    const made = watchCanvases();
    paintWall(target.getContext('2d') as CanvasRenderingContext2D, big, 1, wall);
    expect(made.map((c) => [c.width, c.height])).toEqual([[f.gw, f.gh], [f.gw, f.gh]]);
    /* The same bounds: the paint is where the line is. */
    const p = buffers.get(target)!();
    expect(p[250 * big.w + 350]!.a).toBeGreaterThan(0.9);
    const small = wallOf([draw('a', group(SPAN))]).groups[0]!;
    expect(small.gw * small.gh * RASTER * RASTER).toBeLessThanOrEqual(RASTER_AREA);
  });
});

describe('the paint: drips', () => {
  /** A group's drips, for a 20 em line. */
  const dripsOfCap = (cap: string, over: Partial<G> = {}, act = 'a') => wallOf([draw(act, group(SPAN, over, cap))]).groups[0]!.drips;

  test('a stock or fat line runs and a skinny one never does', () => {
    expect(dripsOfCap('fat').length).toBeGreaterThan(0);
    expect(dripsOfCap('stock').length).toBeGreaterThan(0);
    expect(dripsOfCap('skinny')).toHaveLength(0);
    const f = wallOf([draw('a', group(SPAN, {}, 'fat'))]).groups[0]!;
    for (const d of f.drips) expect(d.length).toBeLessThanOrEqual(2.5 * EM + 1e-6);
  });

  test('a drip is drawn: a thin run below the line, a bulb at its foot', () => {
    const wall = wallOf([draw('a', group(SPAN, {}, 'fat'))]);
    const p = paintOn(wall);
    for (const d of wall.groups[0]!.drips) {
      const foot = d.y + d.length - d.bulb;
      expect(foot - FAT_RIM, 'the drip hangs from the line').toBeGreaterThan(0);
      expect(p.alpha(Math.round(d.x), Math.round(foot))).toBeGreaterThan(0.5);
      expect(p.alpha(Math.round(d.x), Math.round(d.y + (d.length - d.bulb) / 2))).toBeGreaterThan(0.2);
    }
  });

  test('a drip lays no coat: what the field holds, hits, spans and counts is the same with and without', () => {
    const acts = (live: boolean) => [draw('', { ...group(SPAN, {}, 'fat'), ...(live ? { live: true } : {}) } as G)];
    const dripping = wallOf(acts(false)), plain = wallOf(acts(true));
    expect(dripping.groups[0]!.drips.length).toBeGreaterThan(0);
    expect(plain.groups[0]!.drips).toHaveLength(0);
    for (let y = 100; y < 320; y += 3) for (let x = 100; x < 500; x += 3) {
      expect(dripping.hitAt(x, y)).toBe(plain.hitAt(x, y));
      expect(dripping.groups[0]!.coatsAt(x, y)).toBe(plain.groups[0]!.coatsAt(x, y));
    }
    for (const [a, b] of [[0, 400], [150, 190], [215, 300]] as const) expect(dripping.spanOf(a, b)).toEqual(plain.spanOf(a, b));
    expect(dripping.anyPaint()).toBe(plain.anyPaint());
  });

  test('a drip is drawn at the alpha of the core at its root cell, and is gone once that cell is clean', () => {
    const wall = wallOf([draw('a', group(SPAN, {}, 'fat'))]);
    const f = wall.groups[0]!;
    expect(f.drips.length).toBeGreaterThan(0);
    const d = f.drips[0]!;
    const at = () => { const p = paintOn(wall); return p.alpha(Math.round(d.x), Math.round(d.y + d.length - d.bulb)); };
    const fresh = at();
    expect(fresh).toBeGreaterThan(0.9);
    /* Six presses at the root take a coat of the two (a press takes 1.8 tenths): the cell is thin, and the drip with it. */
    const press = (n: number) => { for (let i = 0; i < n; i++) wall.press(d.x, d.y); };
    press(6);
    const thin = at();
    expect(f.coreAlpha(d.root)).toBeGreaterThan(0.3);
    expect(f.coreAlpha(d.root)).toBeLessThan(0.9);
    expect(thin).toBeLessThan(fresh - 0.05);
    expect(thin).toBeGreaterThan(f.coreAlpha(d.root) - 0.02);
    press(6);
    expect(f.coreAlpha(d.root)).toBe(0);
    expect(at(), 'a drip with no paint at its root is not left standing').toBeLessThan(0.05);
  });

  test('a live stroke has no drips, and its drips come when it lifts', () => {
    const live = wallOf([]);
    const act = (marked: boolean): WallAct => draw('', { ...group(SPAN, {}, 'fat'), ...(marked ? { live: true } : {}) } as G);
    const drawn = (a: WallAct) => live.fieldsOf([a])[0]!.drips.length;
    expect(drawn(act(true))).toBe(0);
    expect(drawn(act(false))).toBeGreaterThan(0);
    /* A draw that is on the wall is never `live`, whatever its payload says. */
    expect(wallOf([draw('a', { ...group(SPAN, {}, 'fat'), live: true } as G)]).groups[0]!.drips.length).toBeGreaterThan(0);
  });

  test('a group placement shrank is dripped at its scale, and the bounds hold the drips inside the box', () => {
    const wall = wallOf([draw('a', group([[-40, 0], [40, 0]], { at: [0.5, 0.97] }, 'fat'))]);
    const f = wall.groups[0]!;
    expect(f.scale).toBeLessThan(0.5);
    expect(f.drips.length).toBeGreaterThan(0);
    for (const d of f.drips) expect(d.length).toBeLessThanOrEqual(2.5 * f.sy + 1e-6);
    expect((f.cy0 + f.gh) * 2).toBeLessThanOrEqual(BOX.h + 2);
    const roomy = wallOf([draw('a', group(SPAN, {}, 'fat'))]).groups[0]!;
    const lowest = Math.max(...roomy.drips.map((d) => d.y + d.length));
    expect((roomy.cy0 + roomy.gh) * 2, 'the bounds hold the lowest drip').toBeGreaterThanOrEqual(lowest);
  });
});

describe('the paint: drips on shrunk and legacy groups', () => {
  test('a drip on a group placement shrank to a few px is still drawn, from the nearest inked cell to its root', () => {
    const wall = wallOf([draw('a', group([[-200, 0], [200, 0]], { at: [0.5, 0.5025] }, 'fat'))]);
    const f = wall.groups[0]!;
    expect(f.scale).toBeLessThan(0.1);
    expect(f.drips.length).toBeGreaterThan(0);
    for (const d of f.drips) expect(f.inked(d.x, d.y), 'the root point lies in no inked cell').toBe(false);
    const p = paintOn(wall);
    const drawn = f.drips.filter((d) => p.alpha(Math.round(d.x), Math.round(d.y + d.length - d.bulb)) > 0.3);
    expect(drawn.length, 'the drips of a shrunk group show').toBe(f.drips.length);
  });

  test('a legacy draw at another aspect drips as long as its ellipse is tall: the length takes the brush\'s down factor as the drip\'s y does', () => {
    const B = { w: 400, h: 200 };
    const aspect = 1, k = (aspect * B.h) / B.w;
    expect(k).toBe(0.5);
    const pts: [number, number][] = [[0.25, 0.5], [0.75, 0.5]];
    const f = Wall.of([legacy('old', { can: 'red', cap: 'fat', aspect, points: pts })], { box: B, emPx: EM }).groups[0]!;
    const want = dripsOf(pts.map(([x, y]): [number, number] => [x, y / aspect]), 'fat', CAPS.fat / CAPS_EM.fat);
    expect(want.length).toBeGreaterThan(0);
    expect(f.drips).toHaveLength(want.length);
    f.drips.forEach((d, i) => {
      expect(d.length, `drip ${i}`).toBeCloseTo(want[i]!.length * k * B.w, 5);
      expect(d.y, `drip ${i}`).toBeCloseTo(want[i]!.y * k * B.w, 5);
    });
  });
});

describe('the paint: two lines that cross', () => {
  test('the upper line\'s edge shows on the lower: its lit edge brightens and its shaded edge darkens the lower line\'s paint', () => {
    const r = FAT_RIM;
    const wall = wallOf([draw('a', group([[-10, 0], [10, 0]], {}, 'fat', 'red')), draw('b', group([[0, -8], [0, 8]], {}, 'fat', 'blue'))]);
    const p = paintOn(wall), base = baseOf('blue');
    const cx = Math.round(BOX.w / 2), y = Math.round(BOX.h / 2);
    /* The lower line runs along row y; the upper one crosses it at x = cx, r px each way. */
    const ri = Math.round(r), around = (x: number) => [-1, 0, 1, 2, 3].map((d) => sum(p.at(x + d, y)));
    const outside = p.at(cx - ri - 4, y), lit = Math.max(...around(cx - ri - 1)), shade = Math.min(...around(cx + ri - 3));
    expect(outside.a, 'the lower line lies under the crossing').toBeGreaterThan(0.9);
    expect(lit, 'the upper line\'s lit edge, over the lower line').toBeGreaterThan(base + 40);
    expect(shade, 'the upper line\'s shaded edge, over the lower line').toBeLessThan(base - 40);
    expect(lit - sum(outside), 'a step from the lower line\'s flat paint to the upper line\'s lit edge').toBeGreaterThan(60);
  });
});

describe('a draw and a wash from before groups', () => {
  const B = { w: 400, h: 200 };
  const old = legacy('old', { can: 'red', cap: 'fat', aspect: 2, points: [[0.25, 0.5], [0.75, 0.5]] });
  const oldWash = (points: [number, number][]): WallAct => ({ kind: 'wash', payload: { strokes: [{ aspect: 2, points }] } });
  const wallB = (acts: readonly WallAct[]) => Wall.of(acts, { box: B, emPx: EM });

  test('is one group at its shares, its strokes at their old widths, laid as a 2-coat group', () => {
    const w = wallB([old]);
    expect(w.groups).toHaveLength(1);
    expect(coats(w, 0, 200, 100)).toBe(COATS.line);
    const r = (CAPS.fat * B.w) / 2;
    expect(w.hitAt(200, 100 + r - 1)).toBe(true);
    expect(w.hitAt(200, 100 + r + 1.5)).toBe(false);
    expect(w.hitAt(0.25 * B.w - r + 1, 100)).toBe(true);
    const p = paintOn(w, B);
    expect(p.alpha(200, 100)).toBeGreaterThan(0.9);
    /* Beside the line lies the mist (round dots, so no one pixel is promised paint as the old glow promised): some pixel in the band past its edge holds a faint one. */
    const band: number[] = [];
    for (let y = Math.ceil(100 + r + 2); y <= 100 + 1.9 * r; y++) for (let x = 100; x <= 300; x++) band.push(p.alpha(x, y));
    expect(band.some((v) => v > 0.05 && v < 0.8)).toBe(true);
  });

  test('a legacy wash is an instant cut of the draws before it, as stored, and not of one after it', () => {
    const cut = oldWash([[0.5, 0.4], [0.5, 0.6]]);
    expect(wallB([old, cut]).hitAt(200, 100)).toBe(false);
    expect(wallB([old, cut]).hitAt(120, 100)).toBe(true);
    expect(wallB([old, cut, legacy('later', { can: 'red', cap: 'fat', aspect: 2, points: [[0.45, 0.5], [0.55, 0.5]] })]).hitAt(200, 100)).toBe(true);
    expect(paintOn(wallB([old, cut]), B).alpha(200, 100 + 12)).toBe(0);
  });

  test('a press on a legacy group is a share of its box, 0 to 1', () => {
    const w = wallB([old]);
    const made = w.press(200, 100)!;
    expect(made).toMatchObject({ draw: 'old', group: 0, u: 0.5, v: 0.5 });
  });

  test.each([{ w: 340, h: 200 }, { w: 1000, h: 560 }])('a pass over a legacy draw on a $w px box takes what the server takes: its disc is SPONGE / 2 of the box wide', (B2) => {
    const aspect = B2.w / B2.h;
    const draw1 = legacy('old', { can: 'red', cap: 'fat', aspect, points: [[0.2, 0.5], [0.8, 0.5]] });
    const w = Wall.of([draw1], { box: B2, emPx: EM });
    const walker: Walker = { last: null, left: 0 };
    const presses: [number, number][] = [];
    for (const x of [0.3, 0.55]) for (const p of w.walk(walker, [x * B2.w, 0.5 * B2.h])) presses.push([p.u, p.v]);
    expect(presses.length).toBeGreaterThan(3);
    /* The step is a third of the disc's radius, as the server counts it. */
    expect(Math.abs(presses[1]![0] - presses[0]![0]) * B2.w).toBeCloseTo((SPONGE / 2 * B2.w) / 3, 0);
    const server = takesOf(presses, SPONGE / 2, aspect);
    const f = w.groups[0]!;
    let compared = 0, taken = 0;
    for (const gx of [30, 35, 40, 45, 50, 55]) for (const gy of [49, 50]) {
      const x = ((gx + 0.5) / GRID) * B2.w, y = ((gy + 0.5) / GRID) * B2.h;
      const left = f.coatsAt(x, y);
      const expected = Math.max(0, COATS.line - server[gy * GRID + gx]!);
      expect(Math.abs(left - expected), `cell ${gx},${gy}: ${left} against ${expected}`).toBeLessThanOrEqual(1);
      compared++; if (server[gy * GRID + gx]! > 0) taken++;
    }
    expect(compared).toBe(12);
    expect(taken).toBeGreaterThan(6);
  });
});

describe('the wall\'s bands', () => {
  test('spanOf says where a band still has paint, across the box, and none once it is clean', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    const span = wall.spanOf(190, 210)!;
    expect(span[0]).toBeCloseTo(300 - 150 - 8, -1);
    expect(span[1]).toBeCloseTo(300 + 150 + 8, -1);
    expect(wall.spanOf(0, 20)).toBeNull();
    pass(wall, 200); pass(wall, 200); pass(wall, 200);
    expect(wall.spanOf(190, 210)).toBeNull();
    expect(wall.anyPaint()).toBe(false);
  });
});

describe('the painter keeps a bitmap for each field', () => {
  test('a scrub that presses one group of several rasterizes only that group, and the look is the same as a fresh paint', () => {
    const acts = [draw('a', ...[0.15, 0.35, 0.55, 0.75].map((y) => group(SPAN, { at: [0.5, y] })))];
    const wall = wallOf(acts);
    paintOn(wall);
    expect(wall.groups.every((f) => f.rasters > 0), 'the first paint rasterizes every field').toBe(true);
    const base = wall.groups.map((f) => f.rasters);
    /* A frame with nothing pressed rasterizes nothing: it composites from the caches. */
    paintOn(wall);
    expect(wall.groups.map((f) => f.rasters), 'a repaint with no press').toEqual(base);
    const target = wall.groups[2]!;
    wall.walk({ last: null, left: 0 }, [target.ox + 20, target.oy]);
    wall.walk({ last: null, left: 0 }, [target.ox + 40, target.oy]);
    const after = paintOn(wall);
    const grew = wall.groups.map((f, i) => f.rasters - base[i]!);
    expect(grew[0], 'the group above').toBe(0);
    expect(grew[1]).toBe(0);
    expect(grew[3], 'the group below').toBe(0);
    expect(grew[2], 'the pressed group').toBeGreaterThan(0);
    const fresh = wallOf(acts);
    fresh.walk({ last: null, left: 0 }, [target.ox + 20, target.oy]);
    fresh.walk({ last: null, left: 0 }, [target.ox + 40, target.oy]);
    const same = paintOn(fresh);
    const diff: string[] = [];
    after.px.forEach((p, i) => { const q = same.px[i]!; if (p.a !== q.a || p.r !== q.r || p.g !== q.g || p.b !== q.b) diff.push(`${i % BOX.w},${Math.floor(i / BOX.w)}: ${[p.a, p.r, p.g, p.b]} vs ${[q.a, q.r, q.g, q.b]}`); });
    expect(diff.slice(0, 10)).toEqual([]);
  });

  test('a scrub painted press by press, which redraws only the cells each press changed, is the same picture as the same presses painted once (drips, mist and fringe included)', () => {
    const small = { w: 300, h: 200 };
    const acts = [draw('a', group([[-6, -2], [0, 2], [6, -2]], { at: [0.5, 0.35] }, 'fat'), group([[-8, 0], [8, 0]], { at: [0.5, 0.8] }))];
    const walkRows = (wall: Wall, every: () => void) => {
      let n = 0;
      for (const y of [60, 70, 160, 160]) { const walker: Walker = { last: null, left: 0 }; for (let x = 20; x <= 280; x += 8) { wall.walk(walker, [x, y]); if (n++ % 3 === 0) every(); } }
    };
    const wall = Wall.of(acts, { box: small, emPx: EM }), once = Wall.of(acts, { box: small, emPx: EM });
    expect(wall.groups.some((f) => f.drips.length > 0)).toBe(true);
    paintOn(wall, small);
    walkRows(wall, () => { paintOn(wall, small); });
    walkRows(once, () => {});
    const step = paintOn(wall, small), fresh = paintOn(once, small);
    expect(wall.groups.some((f, i) => f.coatsAt(f.ox, f.oy) !== once.groups[i]!.coatsAt(f.ox, f.oy) || f.log.length !== once.groups[i]!.log.length)).toBe(false);
    const diff: string[] = [];
    step.px.forEach((p, i) => { const q = fresh.px[i]!; if (Math.abs(p.a - q.a) > 1e-9 || Math.abs(p.r - q.r) > 1e-6 || Math.abs(p.g - q.g) > 1e-6 || Math.abs(p.b - q.b) > 1e-6) diff.push(`${i % small.w},${Math.floor(i / small.w)}`); });
    expect(diff.slice(0, 10)).toEqual([]);
  });

  test('a press that finds no paint rasterizes nothing', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    paintOn(wall);
    const was = wall.groups[0]!.rasters;
    expect(wall.press(10, 10)).toBeNull();
    paintOn(wall);
    expect(wall.groups[0]!.rasters).toBe(was);
  });
});

describe('a wall built over the one before it', () => {
  test('reuses a field whose inputs and washes are the same, and builds the one whose washes changed', () => {
    const acts = [draw('a', group(SPAN, { at: [0.5, 0.2] }), group(SPAN, { at: [0.5, 0.7] }))];
    const before = Wall.of(acts, layout());
    const same = Wall.of(acts, layout(), [], before);
    expect(same.groups[0]).toBe(before.groups[0]);
    expect(same.groups[1]).toBe(before.groups[1]);
    const washed = Wall.of(acts, layout(), [{ draw: 'a', group: 1, presses: [[0, 0]] }], before);
    expect(washed.groups[0], 'a group no wash touched').toBe(before.groups[0]);
    expect(washed.groups[1], 'a group a wash touched').not.toBe(before.groups[1]);
    expect(washed.groups[1]!.coatsAt(washed.groups[1]!.ox, washed.groups[1]!.oy)).toBeLessThan(COATS.line);
  });

  test('builds a group whose spot, or whose text size, changed', () => {
    const acts = [draw('a', group(SPAN, { at: [0.5, 0.2] }), group(SPAN, { at: [0.5, 0.7] }))];
    const before = Wall.of(acts, layout());
    const moved = Wall.of(acts, layout({ measured: (g) => (g.index === 1 ? { kind: 'point', x: 50, y: 300 } : null) }), [], before);
    expect(moved.groups[0]).toBe(before.groups[0]);
    const bigger = Wall.of(acts, layout({ emPx: 20 }), [], before);
    expect(bigger.groups[0]).not.toBe(before.groups[0]);
  });
});

/** Every canvas made from now on, in order, until the mocks are restored. */
function watchCanvases(): HTMLCanvasElement[] {
  const made: HTMLCanvasElement[] = [];
  const real = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, o?: ElementCreationOptions) => {
    const el = real(tag, o);
    if (tag === 'canvas') made.push(el as HTMLCanvasElement);
    return el;
  }) as typeof document.createElement);
  return made;
}

describe('the painter gives its bitmaps back', () => {
  test('a field dropped on rebuild releases its bitmaps, and the one kept keeps them', () => {
    fakeCanvases();
    const target = canvasOf();
    const two = [draw('a', group(SPAN, { at: [0.5, 0.2] }), group(SPAN, { at: [0.5, 0.7] }))];
    const before = Wall.of(two, layout());
    const made = watchCanvases();
    paintWall(target.getContext('2d') as CanvasRenderingContext2D, BOX, 1, before);
    expect(made).toHaveLength(4);
    expect(made.every((c) => c.width > 0 && c.height > 0)).toBe(true);
    /* Halos of both fields, then their cores: the second field's are the 2nd and the 4th. */
    Wall.of([draw('a', group(SPAN, { at: [0.5, 0.2] }))], layout(), [], before);
    expect([made[1]!.width, made[1]!.height, made[3]!.width, made[3]!.height], 'the dropped field').toEqual([0, 0, 0, 0]);
    expect(made[0]!.width, 'the kept field').toBeGreaterThan(0);
    expect(made[2]!.width, 'the kept field').toBeGreaterThan(0);
  });

  test('a draft\'s fields release their bitmaps when another draft replaces them and when there is none', () => {
    fakeCanvases();
    const target = canvasOf();
    const ctx = target.getContext('2d') as CanvasRenderingContext2D;
    const wall = wallOf([draw('a', group(SPAN))]);
    paintWall(ctx, BOX, 1, wall);
    const made = watchCanvases();
    const one = draw('d1', group(SPAN, { at: [0.5, 0.8] })), two = draw('d2', group(SPAN, { at: [0.5, 0.1] }));
    paintWall(ctx, BOX, 1, wall, one);
    const first = [...made];
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((c) => c.width > 0)).toBe(true);
    paintWall(ctx, BOX, 1, wall, two);
    expect(first.every((c) => c.width === 0 && c.height === 0), 'the replaced draft').toBe(true);
    const second = made.slice(first.length);
    expect(second.every((c) => c.width > 0)).toBe(true);
    paintWall(ctx, BOX, 1, wall, null);
    expect(second.every((c) => c.width === 0 && c.height === 0), 'no draft').toBe(true);
  });

  test('a pass with no paint in it allocates no canvas: neither the clean cores nor the mist that went with them', () => {
    fakeCanvases();
    const target = canvasOf();
    const wall = wallOf([draw('a', group(SPAN))]);
    pass(wall, 200); pass(wall, 200); pass(wall, 200);
    expect(wall.anyPaint()).toBe(false);
    const made = watchCanvases();
    paintWall(target.getContext('2d') as CanvasRenderingContext2D, BOX, 1, wall);
    expect(made).toHaveLength(0);
  });
});

describe('the sweep\'s bands tile the box', () => {
  /** Every y of the box lies within some band's reach (`half` either side of a band's center). */
  const gaps = (centers: readonly number[], half: number, h: number): number[] => {
    const bad: number[] = [];
    for (let y = 0; y <= h; y += 0.25) if (!centers.some((c) => Math.abs(y - c * h) <= half + 1e-9)) bad.push(y);
    return bad;
  };

  test('where a press reaches less than a row, the bands are shallower and still leave no gap', () => {
    const wall = wallOf([draw('a', group(SPAN))], { emPx: 2 });
    expect(wall.bandHalf()).toBeLessThan(ROW_PX / 2);
    expect(gaps(wall.bands(BOX.h), wall.bandHalf(), BOX.h), 'y with no band').toEqual([]);
  });

  test('at the board\'s text size they tile the box, down to its last pixel', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    expect(gaps(wall.bands(BOX.h), wall.bandHalf(), BOX.h), 'y with no band').toEqual([]);
  });
});

describe('a line all washed away', () => {
  /** Presses wherever the line still is, until it is nowhere: what a held sweep does, with as few presses as can be. */
  const washed = () => {
    const wall = wallOf([draw('a', group(SPAN, {}, 'fat'))]);
    for (let n = 0; wall.anyPaint(); n++) {
      expect(n, 'presses to wash one line').toBeLessThan(500);
      const [x0, x1] = wall.spanOf(0, BOX.h)!;
      wall.press((x0 + x1) / 2, 200);
      wall.press(x0 + 1, 200);
    }
    return wall;
  };

  test('takes its mist with it: a finished wash leaves no speck', () => {
    const { pixels } = fakeCanvases();
    const untouched = canvasOf(), after = canvasOf(), wall = washed();
    paintWall(untouched.getContext('2d')!, BOX, 1, [draw('a', group(SPAN, {}, 'fat'))]);
    paintWall(after.getContext('2d')!, BOX, 1, wall);
    expect(pixels(untouched).filter((p) => p.a > 0).length).toBeGreaterThan(1000);
    expect(pixels(after).filter((p) => p.a > 0).length, 'px of paint left').toBe(0);
  });

  test('a line too small to hold a cell of paint still shows its mist, since no one has washed it', () => {
    /* A core 0.6 px across, its center line on the edge between two cells: no cell's center is in it. */
    const wall = wallOf([draw('a', group(SPAN, {}, 'fat'))], { emPx: 0.6 / CAPS_EM.fat });
    expect(wall.anyPaint(), 'no cell of the line').toBe(false);
    expect(paintOn(wall).px.some((p) => p.a > 0), 'its mist').toBe(true);
  });
});

describe('a sweep that turns round within a strip narrower than its travel', () => {
  /* The sponge's radius is 30 px here and a press lands every third of it, so 10 px of travel is a press. */
  const start = () => { const wall = wallOf([draw('a', group(SPAN))]), walker: Walker = { last: null, left: 0 }; expect(wall.walk(walker, [300, 200], 5)).toHaveLength(1); return { wall, walker }; };

  test('presses where it stands, as often as if it had gone the distance', () => {
    const { wall, walker } = start();
    const made = [0, 1, 2, 3].map(() => wall.walk(walker, [300, 200], 5).length);
    expect(made, 'a press each 10 px of travel, 5 px a frame').toEqual([0, 1, 0, 1]);
    expect(wall.walk(walker, [300, 200], 20), 'and two in a frame of 20 px').toHaveLength(2);
  });

  test('a step shorter than the travel is made up where it ends, and one that is all of it is not added to', () => {
    const short = start(), whole = start();
    const at = short.wall.walk(short.walker, [304, 200], 10);
    expect(at, 'the 10th px of travel is made at the end of a 4 px step').toHaveLength(1);
    expect(short.wall.groups[0]!.log.at(-3), 'where that press stands across').toBeCloseTo(304, 0);
    expect(whole.wall.walk(whole.walker, [330, 200], 30), 'a 30 px step that is all of the travel is 3 presses, not 6').toHaveLength(3);
  });

  test('a hand that has not moved presses nothing', () => {
    const { wall, walker } = start();
    expect([0, 1, 2, 3, 4].flatMap(() => wall.walk(walker, [300, 200]))).toEqual([]);
  });
});

describe('a wall built over the one before: unit', () => {
  test('a group that differs only in its unit is laid again, not reused', () => {
    const em = [draw('a', group(SPAN))], image = [draw('a', group(SPAN, { unit: 'image' }))];
    const before = Wall.of(em, layout());
    const after = Wall.of(image, layout(), [], before);
    expect(after.groups[0]).not.toBe(before.groups[0]);
  });
});

describe('wallDensity', () => {
  test('is the density up to MAX_DPR, lowered so the canvas stays within MAX_CANVAS_PX', () => {
    expect(wallDensity({ w: 400, h: 200 }, 1.5)).toBe(1.5);
    expect(wallDensity({ w: 400, h: 200 }, 5)).toBe(2);
    const big = { w: 3000, h: 3000 };
    const q = wallDensity(big, 2);
    expect(Math.ceil(big.w * q) * Math.ceil(big.h * q)).toBeLessThanOrEqual(MAX_CANVAS_PX);
  });
});

describe('hitAt', () => {
  test('is the wall\'s own test, and takes acts too, for a caller with no wall of its own', () => {
    const acts = [draw('a', group(SPAN))];
    const wall = wallOf(acts);
    expect(hitAt(wall, BOX, 300, 200)).toBe(true);
    expect(hitAt(wall, BOX, 300, 100)).toBe(false);
    expect(hitAt(acts, BOX, 300, 200)).toBe(true);
    expect(hitAt([], BOX, 300, 200)).toBe(false);
  });
});

describe('the painter: edges, ends and details of the cells', () => {
  /** The wall of one long line across the box, ends at the px `from` and `to` along its middle row, and two sponge passes (a row apart, so they leave it thin) over the stretches of it `thin` says. */
  const across = (from: number, to: number, thin: readonly (readonly [number, number])[], extra: readonly [number, number][][] = []) => {
    const g = group([[(from - BOX.w / 2) / EM, 0], [(to - BOX.w / 2) / EM, 0]]);
    for (const points of extra) g.strokes.push({ can: 'red', cap: 'stock', points });
    const wall = wallOf([draw('a', g)]);
    expect(wall.groups[0]!.scale, 'the line fits its frame').toBe(1);
    for (const [a, b] of thin) for (const y of [200, 204]) pass(wall, y, a, b);
    return wall;
  };
  const region = (p: ReturnType<typeof paintOn>, x0: number, x1: number) => {
    const out: string[] = [];
    for (let y = 180; y <= 220; y++) for (let x = x0; x <= x1; x++) { const c = p.at(x, y); out.push(`${x},${y}:${c.a.toFixed(5)},${c.r.toFixed(2)},${c.g.toFixed(2)},${c.b.toFixed(2)}`); }
    return out;
  };

  test('a drip hangs from the inked cell that holds its point, and a drip of a shrunk group from the nearest inked cell', () => {
    const cellOf = (f: Wall['groups'][number], root: number): [number, number] => [((root % f.gw) + f.cx0 + 0.5) * 2, (Math.floor(root / f.gw) + f.cy0 + 0.5) * 2];
    const f = wallOf([draw('a', group(SPAN, {}, 'fat'))]).groups[0]!;
    expect(f.drips.length).toBeGreaterThan(0);
    for (const d of f.drips) {
      const [cx, cy] = cellOf(f, d.root);
      expect(Math.abs(cx - d.x), `drip at ${d.x}`).toBeLessThanOrEqual(1);
      expect(Math.abs(cy - d.y), `drip at ${d.x}`).toBeLessThanOrEqual(1);
    }
    /* A group shrunk to a few px has no cell under its drips: each hangs from the inked cell nearest it, at the middle of the box and at its edges, where a cell off the field's grid must not stand for a cell of the next row. */
    for (const at of [[0.5, 0.5025], [0.999, 0.5025], [0.001, 0.5025], [0.5, 0.001], [0.5, 0.999], [0.999, 0.999], [0.001, 0.001], [0.999, 0.001], [0.001, 0.999]] as [number, number][]) {
      const small = wallOf([draw('a', group([[-200, 0], [200, 0]], { at }, 'fat'))]).groups[0]!;
      for (const d of small.drips) {
        const [cx, cy] = cellOf(small, d.root);
        let nearest = Infinity;
        for (let gy = 0; gy < small.gh; gy++) for (let gx = 0; gx < small.gw; gx++) {
          const x = (gx + small.cx0 + 0.5) * 2, y = (gy + small.cy0 + 0.5) * 2;
          if (small.inked(x, y)) nearest = Math.min(nearest, Math.hypot(x - d.x, y - d.y));
        }
        expect(Math.hypot(cx - d.x, cy - d.y), `drip at ${d.x},${d.y} of the group at ${at}`).toBeCloseTo(nearest, 6);
      }
    }
  });

  test('a line that runs to the box\'s edge inks nothing past it: the cells beyond the right edge are not the next row\'s', () => {
    /* A legacy line to 598 px of a 600 px box, its brush 4.8 px: it reaches 602.8, past the last cell. */
    const wall = Wall.of([legacy('old', { can: 'red', cap: 'stock', aspect: 1.5, points: [[0.25, 0.5], [598 / 600, 0.5]] })], layout());
    expect(coats(wall, 0, 560, 200)).toBe(COATS.line);
    expect(coats(wall, 0, 598, 200)).toBe(COATS.line);
    for (const y of [190, 196, 200, 204, 210]) for (let x = 0; x < 140; x += 2) expect(coats(wall, 0, x, y), `${x},${y}`).toBe(0);
  });

  test('a legacy line drawn in a taller ellipse is inked out to the top of the ellipse', () => {
    /* At aspect 3 on a 600 by 400 box the brush is twice as tall as it is wide: its radius down is 9.6 px, and the row of cells 9 px above the line is its top. */
    const wall = Wall.of([legacy('old', { can: 'red', cap: 'stock', aspect: 3, points: [[0.25, 0.5], [0.75, 0.5]] })], layout());
    expect(coats(wall, 0, 300, 191)).toBe(COATS.line);
    expect(coats(wall, 0, 300, 209)).toBe(COATS.line);
    expect(coats(wall, 0, 300, 187)).toBe(0);
  });

  test('a line ends in a round cap: no paint shows in the corner past its end, which a square end would fill', () => {
    const p = paintOn(wallOf([draw('a', group(SPAN))]));
    /* The line ends at x = 450 with its radius 8 px; the corner 6 px past it and 6 px below its middle is 8.5 px from its end. */
    expect(p.alpha(450 + 3, 200 + 6), 'the round cap').toBeGreaterThan(0.5);
    expect(p.alpha(456, 206)).toBeLessThan(0.02);
    expect(p.alpha(457, 207)).toBeLessThan(0.02);
  });

  test('the mist lies along the whole line, whichever way it runs: a line running down has mist beside its upper half as well as its lower', () => {
    const p = paintOn(wallOf([draw('', { ...group([[0, -6], [0, 6]]), live: true } as G)]));
    /* The line runs from y = 110 to y = 290; the columns 11 to 14 px right of it lie in the mist, short of the speckle. */
    const beside = (y0: number, y1: number) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = 311; x <= 314; x++) n += p.alpha(x, y); return n; };
    expect(beside(110, 200), 'the upper half').toBeGreaterThan(2);
    expect(beside(200, 290), 'the lower half').toBeGreaterThan(2);
  });

  test('the mist is as many dots as the line\'s ring holds, at most 1200: a short line has no more than its ring, and a very long one stops at the most', () => {
    const cells = (wall: Wall) => { let n = 0; for (const v of wall.groups[0]!.halo) if (v > 0) n++; return n; };
    /* A 20 em line's ring holds 243 dots at 0.05 a px; the cells they strengthen cannot be more. */
    expect(cells(wallOf([draw('', { ...group(SPAN), live: true } as G)]))).toBeLessThanOrEqual(243);
    const long = (ems: number) => {
      const g = { ...group([[-ems / 2, 0], [ems / 2, 0]]), live: true } as G;
      const act: WallAct = { kind: 'draw', id: '', payload: { box: { w: ems + 10, h: 26.7 }, groups: [g] } };
      return cells(Wall.of([act], layout({ box: { w: (ems + 10) * EM, h: BOX.h } })));
    };
    /* 120 em and 240 em lines: both rings hold more than 1200 dots. */
    expect(long(120)).toBeLessThanOrEqual(1200);
    expect(long(240)).toBeLessThanOrEqual(1200);
    expect(long(240)).toBeGreaterThan(900);
  });

  test('a cell several dots fall in keeps the strongest of their strengths, so adding a line never weakens the mist the line before it made', () => {
    const lone = wallOf([draw('', { ...group(SPAN), live: true } as G)]).groups[0]!;
    const both = group(SPAN);
    both.strokes.push({ can: 'red', cap: 'stock', points: [[-10, 0], [0, 0], [10, 0]] });
    const two = wallOf([draw('', { ...both, live: true } as G)]).groups[0]!;
    const haloAt = (f: typeof lone, x: number, y: number) => { const cx = Math.floor(x / 2) - f.cx0, cy = Math.floor(y / 2) - f.cy0; return cx < 0 || cy < 0 || cx >= f.gw || cy >= f.gh ? 0 : f.halo[cy * f.gw + cx]!; };
    let held = 0;
    for (let y = 160; y < 240; y += 2) for (let x = 130; x < 470; x += 2) {
      expect(haloAt(two, x, y), `the cell at ${x},${y}`).toBeGreaterThanOrEqual(haloAt(lone, x, y) - 1e-6);
      if (haloAt(lone, x, y) > 0) held++;
    }
    expect(held).toBeGreaterThan(50);
  });

  test('a press at a drip\'s root redraws the drip down to its foot, so the picture is the same as one painted once', () => {
    const small = { w: 300, h: 200 };
    const acts = [draw('a', group([[-6, 0], [6, 0.05]], { at: [0.5, 0.4] }))];
    const wall = Wall.of(acts, { box: small, emPx: EM }), once = Wall.of(acts, { box: small, emPx: EM });
    const root = wall.groups[0]!.drips.reduce((a, d) => (d.length > a.length ? d : a));
    expect(root.length, 'a drip that runs well past the mist the press redraws').toBeGreaterThan(30);
    paintOn(wall, small);
    for (let i = 0; i < 12; i++) { wall.press(root.x, root.y); once.press(root.x, root.y); }
    const step = paintOn(wall, small), fresh = paintOn(once, small);
    const diff: string[] = [];
    step.px.forEach((p, i) => { const q = fresh.px[i]!; if (Math.abs(p.a - q.a) > 1e-9 || Math.abs(p.r - q.r) > 1e-6 || Math.abs(p.g - q.g) > 1e-6 || Math.abs(p.b - q.b) > 1e-6) diff.push(`${i % small.w},${Math.floor(i / small.w)}`); });
    expect(diff.slice(0, 10)).toEqual([]);
    expect(step.alpha(Math.round(root.x), Math.round(root.y + root.length - root.bulb)), 'the foot has thinned with its root').toBeLessThan(0.85);
  });

  test('a press in the middle of a tall line redraws its cells down to the last row of the redraw, so the picture is the same as one painted once', () => {
    const acts = [draw('a', group([[0, -8], [0, 8]], {}, 'fat'))];
    const wall = wallOf(acts), once = wallOf(acts);
    paintOn(wall);
    for (const w of [wall, once]) { const walker: Walker = { last: null, left: 0 }; for (let y = 180; y <= 220; y += 4) w.walk(walker, [300, y]); }
    const step = paintOn(wall), fresh = paintOn(once);
    const diff: string[] = [];
    step.px.forEach((p, i) => { const q = fresh.px[i]!; if (Math.abs(p.a - q.a) > 1e-9 || Math.abs(p.r - q.r) > 1e-6 || Math.abs(p.g - q.g) > 1e-6 || Math.abs(p.b - q.b) > 1e-6) diff.push(`${i % BOX.w},${Math.floor(i / BOX.w)}`); });
    expect(diff.slice(0, 10)).toEqual([]);
  });

  test('a fringe cell between two lines of different colors takes the color of the one above it', () => {
    const g = group(SPAN);
    g.strokes.push({ can: 'blue', cap: 'stock', points: [[-10, 1.2], [10, 1.2]] });
    const p = paintOn(wallOf([draw('a', g)]));
    /* The lines run along rows 200 and 218; the cell between them (rows 208 and 209) is in no line's core and in both lines' edges. */
    for (const y of [208, 209]) {
      const c = p.at(300, y);
      expect(c.a, `row ${y} is painted`).toBeGreaterThan(0.05);
      expect(c.r, `row ${y} is the upper line's red`).toBeGreaterThan(c.b);
    }
  });

  test('the paint at one end of a line is the same whatever has been done to its far end: the end of a row of cells takes nothing from the other end', () => {
    /* Left end: the line begins 9.15 px in, so the cell at the box's left edge is fringe, and it ends 8 px short of the right edge, so the cells across the edge are paint. */
    const leftOnly = paintOn(across(9.15, 592, [[0, 60]])), bothThin = paintOn(across(9.15, 592, [[0, 60], [540, 600]]));
    expect(region(leftOnly, 0, 30)).toEqual(region(bothThin, 0, 30));
    /* Right end, the same mirrored. */
    const rightOnly = paintOn(across(8, 590.85, [[540, 600]])), bothThin2 = paintOn(across(8, 590.85, [[0, 60], [540, 600]]));
    expect(region(rightOnly, 570, 599)).toEqual(region(bothThin2, 570, 599));
    /* The sponge did thin each end, so there was something to take. */
    expect(region(leftOnly, 0, 30)).not.toEqual(region(paintOn(across(9.15, 592, [])), 0, 30));
  });

  test('thinned paint is smoothed between its cells, along a row as along a column: its alpha ramps through the cells the sponge stopped in', () => {
    const wall = wallOf([draw('a', group(SPAN))]);
    pass(wall, 200, 130, 300);
    const p = paintOn(wall);
    let within = 0;
    for (let x = 262; x < 282; x++) {
      expect(p.alpha(x, 200)).toBeGreaterThan(0.84);
      expect(p.alpha(x, 200)).toBeLessThan(0.925);
      expect(p.alpha(x + 1, 200)).toBeGreaterThanOrEqual(p.alpha(x, 200) - 1e-9);
      if (x % 2 === 0 && p.alpha(x + 1, 200) !== p.alpha(x, 200)) within++;
    }
    /* The two px of one cell differ where the cell's neighbor does, as they would not if each cell were flat. */
    expect(within).toBeGreaterThan(2);
  });
  test('a text size the group does not use, or one that is no number, is no part of it: the field is the one a group without it has, and paints the same', () => {
    for (const [unit, em] of [['em', 7], ['image', 'x'], ['image', Number.NaN], ['image', Infinity]] as const) {
      const plain = [draw('a', group(SPAN, { unit }))], odd = [draw('a', group(SPAN, { unit, em: em as number }))];
      const before = Wall.of(plain, layout());
      expect(Wall.of(odd, layout(), [], before).groups[0], `${unit} with em ${String(em)}`).toBe(before.groups[0]);
      expect(paintOn(Wall.of(odd, layout())).px.map((p) => p.a)).toEqual(paintOn(before).px.map((p) => p.a));
    }
  });

  test('every px within half a px of a line\'s edge is painted, whichever way the line runs: a fringe cell is found from any px of its own', () => {
    const r = (CAPS_EM.stock * EM) / 2;
    const lines: [number, number][][] = [[[0, -6], [0, 6]], [[-8, -5], [8, 5]], [[-8, 6], [8, -6]], [[-6, 0], [6, 0]], [[0, 0], [0.01, 0.01]]];
    for (const pts of lines) {
      const p = paintOn(wallOf([draw('a', group(pts))]));
      const [a, b] = pts.map(([x, y]) => [300 + x * EM, 200 + y * EM]) as [[number, number], [number, number]];
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const missed: string[] = [];
      for (let y = 100; y < 300; y++) for (let x = 100; x < 500; x++) {
        const px = x + 0.5, py = y + 0.5, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2));
        if (r - Math.hypot(a[0] + t * dx - px, a[1] + t * dy - py) >= -0.45 && p.alpha(x, y) < 0.05) missed.push(`${x},${y}`);
      }
      expect(missed.slice(0, 5), `the line ${JSON.stringify(pts)}`).toEqual([]);
    }
  });
});

/* A drawing still going on (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1): what is on of it is the whole drawing's own paint, so nothing moves as it goes on. */
describe('a drawing part way on', () => {
  const ACTS = [draw('a', group([[-10, -2], [10, -2], [-4, 3]], {}, 'fat'), group(SPAN, { at: [0.5, 0.8] }))];
  const at = (share: number, prev: Wall | null = null) => Wall.of(ACTS, layout(), [], prev, new Map([['a', share]]));
  const dots = (f: Wall['groups'][number]) => {
    const list = (f as unknown as { dots: Float32Array }).dots;
    return new Set(Array.from({ length: list.length / 7 }, (_, i) => list.slice(i * 7, i * 7 + 7).join(',')));
  };
  const grid = (f: Wall['groups'][number]) => [f.cx0, f.cy0, f.gw, f.gh, f.rs];

  test('its group has the whole one\'s grid, and every cell and dot it has is there, unmoved, further on', () => {
    const whole = Wall.of(ACTS, layout());
    let was: Wall | null = null;
    for (const share of [0.05, 0.2, 0.35, 0.5, 0.65, 0.99]) {
      const next = at(share);
      for (const f of next.groups) {
        const full = whole.groups[f.group]!;
        expect(grid(f), `the grid at ${share}`).toEqual(grid(full));
        f.core.forEach((v, i) => { if (v >= 1.2) expect(full.core[i], `a cell at ${share} the whole drawing has not`).toBeGreaterThanOrEqual(v); });
        const whole7 = dots(full);
        for (const d of dots(f)) expect(whole7.has(d), `a dot at ${share} that is not the whole drawing's`).toBe(true);
      }
      for (const f of was?.groups ?? []) {
        const later = next.groups.find((g) => g.group === f.group)!;
        f.core.forEach((v, i) => { if (v >= 1.2) expect(later.core[i], `a cell lost by ${share}`).toBeGreaterThanOrEqual(v); });
        const have = dots(later);
        for (const d of dots(f)) expect(have.has(d), `a dot lost by ${share}`).toBe(true);
      }
      was = next;
    }
    expect(dots(was!.groups[0]!).size).toBeGreaterThan(0);
  });

  test('a group wholly on keeps its field while the next goes on, and drips only once the drawing is whole', () => {
    const early = at(0.8);
    const late = at(0.9, early);
    expect(late.groups[0]).toBe(early.groups[0]);
    expect(late.groups[0]!.drips).toHaveLength(0);
    const done = Wall.of(ACTS, layout(), [], late);
    expect(done.groups[0]!.drips.length).toBeGreaterThan(0);
  });
});

/* A frame of a drawing going on costs what it adds: the field of the wall before is grown, not laid again. */
describe('a field grows as its drawing goes on', () => {
  type F = Wall['groups'][number];
  const inner = (f: F) => f as unknown as { dots: Float32Array; edge: Uint8Array; rim: Uint8Array };
  const dotsOf = (f: F) => { const l = inner(f).dots; return Array.from({ length: l.length / 7 }, (_, i) => l.slice(i * 7, i * 7 + 7).join(',')).sort(); };
  /* A line that crosses itself and the next, a dot, and a second group; a group on an image; a draw of the old shape. */
  const zig: [number, number][] = [[-10, -3], [8, 3], [8, -3], [-6, 3], [-6, -1], [9, 1]];
  const mixed: G = { ...group(zig, {}, 'fat'), strokes: [{ can: 'red', cap: 'fat', points: zig }, { can: 'cyan', cap: 'stock', points: [[-8, -4], [-2, 4], [2, -4]] }, { can: 'lime', cap: 'skinny', points: [[5, 5]] }, { can: 'black', cap: 'fat', points: [[-12, 1], [12, 1]] }] };
  const onImage = group([[-0.2, 0], [0, 0.1], [0.25, -0.05]], { at: [0.25, 0.8], unit: 'image', em: 16 }, 'stock', 'pink');
  const ACTS = [
    draw('a', mixed, group(SPAN, { at: [0.7, 0.8] }, 'fat', 'orange')),
    draw('b', onImage),
    legacy('c', { can: 'purple', cap: 'fat', aspect: 1.5, points: [[0.1, 0.1], [0.5, 0.3], [0.9, 0.12]] }),
  ];
  const shares = (n: number, share: number) => new Map(['a', 'b', 'c'].map((id) => [id, share] as const).slice(0, n));
  const same = (got: Wall, want: Wall, at: string) => {
    expect(got.groups.length, at).toBe(want.groups.length);
    want.groups.forEach((w, i) => {
      const g = got.groups[i]!, here = `${at}, field ${i}`;
      for (const k of ['core', 'coreColor', 'halo', 'dot'] as const) expect(g[k].join() === w[k].join(), `${k} ${here}`).toBe(true);
      expect(inner(g).rim.join() === inner(w).rim.join(), `rim ${here}`).toBe(true);
      expect(dotsOf(g), `dots ${here}`).toEqual(dotsOf(w));
      const off = inner(w).edge.reduce((most, v, j) => Math.max(most, Math.abs(v - inner(g).edge[j]!)), 0);
      expect(off, `edge ${here}`).toBeLessThanOrEqual(1);
      expect(g.drips, `drips ${here}`).toEqual(w.drips);
    });
  };
  /** The most any channel of any pixel differs by. */
  const apart = (a: Px[], b: Px[]) => a.reduce((most, p, i) => { const q = b[i]!; return Math.max(most, Math.abs(p.a - q.a) * 255, p.a > 0 ? Math.max(Math.abs(p.r - q.r), Math.abs(p.g - q.g), Math.abs(p.b - q.b)) : 0); }, 0);

  test.each([3, 20, 50])('grown in %i uneven steps, it is the field laid at once, cell for cell and on the screen, to the last step', (steps) => {
    fakeCanvases();
    const on = layout(), screen = canvasOf();
    const ctx = screen.getContext('2d') as CanvasRenderingContext2D;
    let was: Wall | null = null;
    let first: F[] = [];
    for (let k = 1; k <= steps; k++) {
      const shown = shares(3, (k / steps) ** 1.4);
      const next = Wall.of(ACTS, on, [], was, k === steps ? new Map() : shown);
      paintWall(ctx, BOX, 1, next);
      const fresh = Wall.of(ACTS, layout(), [], null, k === steps ? new Map() : shown);
      same(next, fresh, `step ${k} of ${steps}`);
      /* The screen is compared at some of the steps: painting a wall afresh is slow here. */
      if (k % Math.ceil(steps / 10) === 0 || k === steps) expect(apart(buffers.get(screen)!(), paintOn(fresh).px), `pixels at step ${k}`).toBeLessThanOrEqual(3);
      for (const f of first) expect(next.groups.find((g) => g.draw === f.draw && g.group === f.group), 'the same field, grown').toBe(f);
      first = [...next.groups];
      was = next;
    }
    expect(was!.groups.some((f) => f.drips.length > 0)).toBe(true);
    same(was!, Wall.of(ACTS, layout()), 'whole');
  }, 120_000);

  test('a step draws only what it adds, the last one and its drips too, however much is on', () => {
    fakeCanvases();
    const long = [draw('a', group([[-18, -8], [18, -8], [18, 0], [-18, 0], [-18, 8], [18, 8]], {}, 'fat'))];
    const on = layout(), screen = canvasOf();
    const ctx = screen.getContext('2d') as CanvasRenderingContext2D;
    const made = watchCanvases();
    let was = Wall.of(long, on, [], null, new Map([['a', 0.8]]));
    paintWall(ctx, BOX, 1, was);
    let put = 0;
    for (const c of made) {
      const g = c.getContext('2d') as unknown as { putImageData: (i: ImageData, x: number, y: number) => void };
      const real = g.putImageData.bind(g);
      g.putImageData = (img, x, y) => { put += img.width * img.height; real(img, x, y); };
    }
    const field = was.groups[0]!;
    const area = field.gw * field.gh * field.rs * field.rs;
    was = Wall.of(long, on, [], was, new Map([['a', 0.82]]));
    paintWall(ctx, BOX, 1, was);
    expect(put, 'a step').toBeGreaterThan(0);
    expect(put, 'a step').toBeLessThan(area / 2);
    expect(was.groups[0]).toBe(field);
    was = Wall.of(long, on, [], was, new Map([['a', 0.995]]));
    paintWall(ctx, BOX, 1, was);
    put = 0;
    was = Wall.of(long, on, [], was);
    paintWall(ctx, BOX, 1, was);
    expect(was.groups[0]).toBe(field);
    expect(field.drips.length).toBeGreaterThan(0);
    expect(put, 'the last step').toBeLessThan(area);
  });

  test('the patches of what was added that lie side by side in a row are drawn as one, whichever way the line goes', () => {
    fakeCanvases();
    const left = [draw('a', group([[18, 0], [-18, 0], [-18, 12], [18, 12]], {}, 'fat'))];
    const on = layout(), screen = canvasOf();
    const ctx = screen.getContext('2d') as CanvasRenderingContext2D;
    const made = watchCanvases();
    let was = Wall.of(left, on, [], null, new Map([['a', 0.1]]));
    paintWall(ctx, BOX, 1, was);
    const puts = made.map((c) => {
      const g = c.getContext('2d') as unknown as { putImageData: (i: ImageData, x: number, y: number) => void };
      const real = g.putImageData.bind(g);
      const blocks: { x: number; y: number; w: number }[] = [];
      g.putImageData = (img, x, y) => { blocks.push({ x, y, w: img.width }); real(img, x, y); };
      return blocks;
    });
    /* Two steps laid before one paint, the second to the left of the first. */
    for (const share of [0.2, 0.3]) was = Wall.of(left, on, [], was, new Map([['a', share]]));
    paintWall(ctx, BOX, 1, was);
    const all = puts.flat();
    expect(all.length).toBeGreaterThan(0);
    expect(Math.max(...all.map((b) => b.w))).toBeLessThan(was.groups[0]!.gw * was.groups[0]!.rs);
    expect(puts.flatMap((blocks) => blocks.filter((b) => blocks.some((o) => o.y === b.y && o.x + o.w === b.x)))).toEqual([]);
  });

  test('a press part way has the group laid again, and it ends as the wall built whole with that press', () => {
    const on = layout();
    const half = Wall.of(ACTS, on, [], null, shares(1, 0.3));
    const other = half.groups.find((f) => f.draw === 'b')!;
    const field = half.groups[0]!;
    const press = half.press(field.ox - 80, field.oy - 30)!;
    expect(press).not.toBeNull();
    const chunks = [{ draw: press.draw, group: press.group, presses: [[press.u, press.v] as const] }];
    const more = Wall.of(ACTS, on, chunks, half, shares(1, 0.6));
    expect(more.groups[0]).not.toBe(field);
    expect(more.groups.find((f) => f.draw === 'b'), 'another draw keeps its field').toBe(other);
    same(more, Wall.of(ACTS, layout(), chunks, null, shares(1, 0.6)), 'pressed');
    same(Wall.of(ACTS, on, chunks, more), Wall.of(ACTS, layout(), chunks), 'pressed, whole');
  });

  test('a paint says how long it spent drawing bitmaps, which is part of laying a frame, and none where nothing changed', () => {
    fakeCanvases();
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 5));
    const wall = Wall.of(ACTS, layout(), [], null, shares(1, 0.4));
    paintOn(wall);
    expect(wall.rasterMs).toBeGreaterThan(0);
    paintOn(wall);
    expect(wall.rasterMs).toBe(0);
  });

  test('over the same Acts on the same layout, the groups are not read or placed again', () => {
    const measured = vi.fn(() => null);
    const on = layout({ measured });
    const before = Wall.of(ACTS, on, [], null, shares(1, 0.4));
    const asked = measured.mock.calls.length;
    Wall.of(ACTS, on, [], before, shares(1, 0.6));
    expect(measured.mock.calls.length).toBe(asked);
  });
});

/* A press is kept in the group's units, and replayed from them: the live disc stands on that very point, so the field it pressed is the one the next build would lay, and is kept. */
describe('a field pressed on this screen, on the next build', () => {
  const A = draw('a', group(SPAN, { at: [0.5, 0.3] }, 'fat'));
  const B = draw('b', group(SPAN, { at: [0.5, 0.8] }, 'fat'));
  const OLD = legacy('c', { can: 'purple', cap: 'fat', aspect: 1.5, points: [[0.1, 0.55], [0.9, 0.55]] });
  const shown = (share: number) => new Map([['b', share]]);
  const scrub = (wall: Wall, y: number) => pass(wall, y, 213.3, 388.9).map((p) => [p.u, p.v] as const);
  const kept = (next: Wall, pressed: Wall['groups'][number], acts: readonly WallAct[], chunks: readonly Chunk[], share: number) => {
    const at = next.groups.find((f) => f.draw === pressed.draw && f.group === pressed.group);
    expect(at, 'the same field').toBe(pressed);
    const replay = Wall.of(acts, layout(), chunks, null, shown(share)).groups.find((f) => f.draw === pressed.draw)!;
    for (const k of ['core', 'halo', 'dot'] as const) expect(at![k].join() === replay[k].join(), k).toBe(true);
  };

  test.each([['a group', A, 'a', 121.3], ['a legacy group', OLD, 'c', 219.7]] as const)('%s is not laid again while another drawing goes on, its chunk still growing', (_name, act, id, y) => {
    const acts = [act, B], on = layout();
    const first = Wall.of(acts, on, [], null, shown(0.3));
    const field = first.groups.find((f) => f.draw === id)!;
    const presses = scrub(first, y);
    expect(presses.length).toBeGreaterThan(5);
    const chunks = [{ draw: id, group: 0, presses }];
    const second = Wall.of(acts, on, chunks, first, shown(0.5));
    kept(second, field, acts, chunks, 0.5);
    presses.push(...scrub(second, y + 2.7));
    kept(Wall.of(acts, on, chunks, second, shown(0.7)), field, acts, chunks, 0.7);
  });

  test('nor with a saved wash on it and chunks after', () => {
    const saved = scrub(Wall.of([A, B], layout()), 121.3);
    const acts = [A, B, { kind: 'wash', payload: { cuts: [{ draw: 'a', group: 0, presses: saved }] } } as WallAct], on = layout();
    const first = Wall.of(acts, on, [], null, shown(0.3));
    const field = first.groups[0]!;
    const chunks = [{ draw: 'a', group: 0, presses: scrub(first, 124.1) }];
    kept(Wall.of(acts, on, chunks, first, shown(0.5)), field, acts, chunks, 0.5);
  });
});
