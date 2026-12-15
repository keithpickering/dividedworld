/**
 * The confetti's one canvas places itself over the window (canvas.ts, `throwConfetti`), with no stylesheet's help: Present For You throws confetti on a page where no curtain has
 * loaded curtains.css, and a canvas placed only by that sheet sat at the foot of the page, off the screen, with every piece drawn on it.
 *
 * It is also the window's size from the moment it is on the page (issue #1187). A canvas is 300 by 150 until it is told otherwise, and the first frame may come
 * after a reader (a player's frame, the e2e check in e2e/its-curtains.spec.ts) has measured it; so the size is read straight after the throw, before any frame has run.
 */
import { afterEach, expect, test, vi } from 'vitest';
import { __stopConfetti, throwConfetti } from './canvas.ts';
import { CONFETTI, colorsOf, confettiThrow, shade, type Ribbon, type Sheet, type Throw } from './paper.ts';

afterEach(() => { __stopConfetti(); vi.restoreAllMocks(); });

/** A 2d context that notes what is drawn. */
interface Drawn { fills: string[]; strokes: { style: string; width: number; alpha: number }[]; discs: number[]; arcEnds: number[]; rects: number; scales: number[]; alphas: number[]; moves: number[][] }
const drawn: Drawn = { fills: [], strokes: [], discs: [], arcEnds: [], rects: 0, scales: [], alphas: [], moves: [] };
const drawable = () => {
  drawn.fills = []; drawn.strokes = []; drawn.discs = []; drawn.arcEnds = []; drawn.rects = 0; drawn.scales = []; drawn.alphas = []; drawn.moves = [];
  const ctx = {
    setTransform() {}, clearRect() {}, save() {}, restore() {}, translate(x: number, y: number) { drawn.moves.push([x, y]); }, rotate() {}, beginPath() {}, moveTo() {}, lineTo() {},
    scale(_x: number, y: number) { drawn.scales.push(y); },
    fillRect() { drawn.rects++; drawn.fills.push(ctx.fillStyle); drawn.alphas.push(ctx.globalAlpha); },
    arc(_x: number, _y: number, r: number, _from: number, to: number) { drawn.discs.push(r); drawn.arcEnds.push(to); },
    fill() { drawn.fills.push(ctx.fillStyle); drawn.alphas.push(ctx.globalAlpha); },
    stroke() { drawn.strokes.push({ style: ctx.strokeStyle, width: ctx.lineWidth, alpha: ctx.globalAlpha }); },
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, lineCap: '', lineJoin: '',
  };
  return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
};

/** The page's frames, run by hand: `frame(ms)` runs the one waiting frame at the clock `ms`. */
function frames() {
  let waiting: FrameRequestCallback | null = null;
  let asked = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { waiting = cb; asked++; return asked; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => { waiting = null; });
  vi.spyOn(performance, 'now').mockReturnValue(0);
  return { frame: (ms: number) => { const cb = waiting; waiting = null; cb?.(ms); }, get waiting() { return waiting !== null; }, get asked() { return asked; } };
}

/** A throw of the test's own, to see what the canvas does with it: it keeps what it was advanced by. */
function fake(over: { sheets?: Sheet[]; ribbons?: Ribbon[]; endsAfter?: number } = {}): Throw & { advances: number[] } {
  const advances: number[] = [];
  let seconds = 0;
  return {
    advances,
    advance(s: number) { advances.push(s); seconds += s; },
    get seconds() { return seconds; },
    sheets: () => over.sheets ?? [],
    ribbons: () => over.ribbons ?? [],
    get over() { return seconds >= (over.endsAfter ?? Infinity); },
  };
}
const sheet = (o: Partial<Sheet> = {}): Sheet => ({ kind: 'slip', foil: false, face: '#cc2222', x: 10, y: 20, w: 8, h: 12, spin: 0.3, tilt: 0.4, alpha: 1, landed: false, ...o });

test('the canvas is fixed over the window, above the page and pressing nothing, from its own inline style', () => {
  drawable();
  const box = document.createElement('div');
  document.body.appendChild(box);
  throwConfetti(box, confettiThrow(1, { w: 300, h: 200 }, colorsOf(['#cc2222']), { kind: 'corners' }));
  const canvas = document.querySelector<HTMLCanvasElement>('.dw-confetti');
  expect(canvas).not.toBeNull();
  expect(canvas!.style.position).toBe('fixed');
  expect(canvas!.style.top).toBe('0px');
  expect(canvas!.style.left).toBe('0px');
  expect(Number(canvas!.style.zIndex)).toBeGreaterThan(0);
  expect(canvas!.style.pointerEvents).toBe('none');
});

test('the canvas is the window\'s size as soon as it is attached, before its first frame', () => {
  drawable();
  /* No frame runs during the test: anything the throw does before its first frame is all a reader can see. */
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  throwConfetti(null, confettiThrow(1, { w: 600, h: 300 }, colorsOf(['#cc2222']), { kind: 'corners' }));
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.dw-confetti');
  expect(canvas, 'the throw attached its canvas').not.toBeNull();
  expect(window.requestAnimationFrame).toHaveBeenCalled();
  const dpr = window.devicePixelRatio || 1;
  expect({ w: canvas!.style.width, h: canvas!.style.height }).toEqual({ w: `${window.innerWidth}px`, h: `${window.innerHeight}px` });
  expect({ w: canvas!.width, h: canvas!.height }).toEqual({ w: Math.round(window.innerWidth * dpr), h: Math.round(window.innerHeight * dpr) });
});

test('two throws at once share one canvas and one frame loop, and each is advanced by the frame once', () => {
  drawable();
  const loop = frames();
  const a = fake(), b = fake();
  throwConfetti(null, a);
  throwConfetti(null, b);
  expect(document.querySelectorAll('canvas.dw-confetti')).toHaveLength(1);
  expect(loop.asked, 'one frame asked for, not one for each throw').toBe(1);
  loop.frame(16);
  expect(a.advances).toHaveLength(1);
  expect(b.advances).toHaveLength(1);
  expect(loop.asked, 'and one for the next').toBe(2);
});

test('the loop goes on while any throw is live, and stops and removes the canvas when the last is over', () => {
  drawable();
  const loop = frames();
  const short = fake({ endsAfter: 0.01 }), long = fake({ endsAfter: 0.03 });
  throwConfetti(null, short);
  throwConfetti(null, long);
  loop.frame(20);
  expect(short.over).toBe(true);
  expect(long.over).toBe(false);
  expect(document.querySelector('canvas.dw-confetti'), 'the long throw keeps the canvas').not.toBeNull();
  expect(loop.waiting).toBe(true);
  const advanced = short.advances.length;
  loop.frame(40);
  expect(short.advances.length, 'a throw that is over is not advanced again').toBe(advanced);
  expect(long.over).toBe(true);
  expect(document.querySelector('canvas.dw-confetti'), 'the last one is over: the canvas is gone').toBeNull();
  expect(loop.waiting, 'and no frame is waiting').toBe(false);
});

test('a throw that is over already is thrown nowhere: no canvas stays and no loop runs', () => {
  drawable();
  const loop = frames();
  throwConfetti(null, fake({ endsAfter: 0 }));
  loop.frame(16);
  expect(document.querySelector('canvas.dw-confetti')).toBeNull();
  expect(loop.waiting).toBe(false);
});

test('a frame advances a throw by the time it took, never more than 0.05 s: a tab hidden for a minute does not replay it', () => {
  drawable();
  const loop = frames();
  const t = fake();
  throwConfetti(null, t);
  loop.frame(16);
  loop.frame(16 + 60_000);
  loop.frame(16 + 60_000 + 20);
  expect(t.advances[0]).toBeCloseTo(0.016, 6);
  expect(t.advances[1]).toBe(0.05);
  expect(t.advances[2]).toBeCloseTo(0.02, 6);
  expect(Math.max(...t.advances)).toBeLessThanOrEqual(0.05);
});

test('a throw thrown while another is falling is advanced from its own start, and does not move the first', () => {
  drawable();
  const loop = frames();
  const first = fake();
  throwConfetti(null, first);
  loop.frame(16);
  const second = fake();
  throwConfetti(null, second);
  loop.frame(32);
  expect(first.advances).toHaveLength(2);
  expect(second.advances).toEqual([expect.closeTo(0.016, 6)]);
});

test('a sheet is drawn turned and squashed by max(0.07, |cos(tilt)|), filled with its shade, at its alpha', () => {
  drawable();
  const loop = frames();
  throwConfetti(null, fake({ sheets: [sheet({ tilt: 0.4, alpha: 0.5 }), sheet({ tilt: Math.PI / 2, alpha: 1 }), sheet({ kind: 'disc', alpha: 1 })] }));
  loop.frame(16);
  expect(drawn.scales[0]).toBeCloseTo(Math.cos(0.4), 9);
  expect(drawn.scales[1]).toBe(0.07);
  expect(drawn.rects).toBe(2);
  expect(drawn.discs, 'a disc is an arc of half its width').toEqual([4]);
  expect(drawn.alphas.slice(0, 2)).toEqual([0.5, 1]);
  expect(drawn.fills[0]).toBe(`rgb(${shade('#cc2222', false, 0.4, 0.3).join(',')})`);
});

test('a sheet that has faded out is not drawn', () => {
  drawable();
  const loop = frames();
  throwConfetti(null, fake({ sheets: [sheet({ alpha: 0 })] }));
  loop.frame(16);
  expect(drawn.rects).toBe(0);
});

test('a ribbon is drawn a stretch at a time, each wider face on and thin edge on, and its roll is a disc that shrinks as it pays out', () => {
  drawable();
  const loop = frames();
  const points = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i * 4, y: 50 + i }));
  const ribbon = (n: number): Ribbon => ({ face: '#2266cc', points: points(n), seg: 5, alpha: 0.75, landed: false });
  throwConfetti(null, fake({ ribbons: [ribbon(10), ribbon(CONFETTI.nodes - 1), ribbon(CONFETTI.nodes)] }));
  loop.frame(16);
  expect(drawn.strokes).toHaveLength(9 + 28 + 29);
  const widths = drawn.strokes.map((s) => s.width);
  expect(Math.max(...widths)).toBeGreaterThan(3);
  expect(Math.min(...widths)).toBeLessThan(3);
  expect(new Set(drawn.strokes.map((s) => s.style)).size, 'the face and its paler back are both there').toBeGreaterThan(1);
  expect(drawn.strokes.every((s) => s.alpha === 0.75)).toBe(true);
  expect(drawn.discs, 'a roll while fewer than all the points are out, none after').toHaveLength(2);
  expect(drawn.discs[0]!).toBeGreaterThan(drawn.discs[1]!);
});

test('a ribbon\'s twist is by the order each point was paid out (n - k), turns from face to back along it, and a second ribbon is wound with its own phase', () => {
  drawable();
  const loop = frames();
  const n = 12;
  const points = Array.from({ length: n }, (_, i) => ({ x: i * 4, y: 50 + i }));
  const ribbon: Ribbon = { face: '#2266cc', points, seg: 5, alpha: 1, landed: false };
  throwConfetti(null, fake({ ribbons: [ribbon, ribbon] }));
  loop.frame(16);
  const per = n - 1;
  const first = drawn.strokes.slice(0, per), second = drawn.strokes.slice(per);
  const want = (index: number) => Array.from({ length: per }, (_, i) => {
    const k = i + 1, tw = Math.sin((n - k) * 0.62 + index * 1.7), shine = 0.72 + 0.28 * Math.abs(tw), back = tw < 0 ? 0.38 : 0;
    const c = (v: number) => ((v + (255 - v) * back) * shine) | 0;
    return { width: 1.3 + 3.4 * Math.abs(tw), style: `rgb(${c(0x22)},${c(0x66)},${c(0xcc)})`, tw };
  });
  want(0).forEach((w, i) => { expect(first[i]!.width).toBeCloseTo(w.width, 9); expect(first[i]!.style).toBe(w.style); });
  want(1).forEach((w, i) => { expect(second[i]!.width).toBeCloseTo(w.width, 9); expect(second[i]!.style).toBe(w.style); });
  const signs = want(0).map((w) => w.tw < 0);
  expect(signs.includes(true) && signs.includes(false), 'the twist turns from face to back along the ribbon').toBe(true);
  expect(second.map((s) => s.width), 'the second ribbon\'s phase differs').not.toEqual(first.map((s) => s.width));
});

test('a ribbon that has faded out is not drawn', () => {
  drawable();
  const loop = frames();
  const points = Array.from({ length: CONFETTI.nodes }, (_, i) => ({ x: i * 4, y: 50 }));
  throwConfetti(null, fake({ ribbons: [{ face: '#2266cc', points, seg: 5, alpha: 0, landed: true }] }));
  loop.frame(16);
  expect(drawn.strokes).toHaveLength(0);
  expect(drawn.discs).toHaveLength(0);
});

test('a throw is kept against its box\'s corner as the page scrolls', () => {
  drawable();
  const loop = frames();
  const box = document.createElement('div');
  document.body.appendChild(box);
  let top = 100;
  vi.spyOn(box, 'getBoundingClientRect').mockImplementation(() => ({ left: 30, top, width: 0, height: 0, right: 30, bottom: top, x: 30, y: top, toJSON() {} }));
  throwConfetti(box, fake({ sheets: [sheet({ x: 10, y: 20 })] }));
  loop.frame(16);
  top = 60;
  loop.frame(32);
  /* Each frame puts the origin at the box's corner (the first move), then each sheet at its place in the box (the second). */
  expect(drawn.moves).toEqual([[30, 100], [10, 20], [30, 60], [10, 20]]);
});

/** A box whose corner is `at`, with a border of `border` px that `clientLeft`/`clientTop` report. */
const boxAt = (at: { left: number; top: number }, border = 0) => {
  const box = document.createElement('div');
  document.body.appendChild(box);
  Object.defineProperty(box, 'clientLeft', { value: border });
  Object.defineProperty(box, 'clientTop', { value: border });
  const rect = { ...at };
  vi.spyOn(box, 'getBoundingClientRect').mockImplementation(() => ({ left: rect.left, top: rect.top, width: 0, height: 0, right: rect.left, bottom: rect.top, x: rect.left, y: rect.top, toJSON() {} }));
  return { box, rect };
};

test('a throw is anchored at the box\'s padding box, inside its border: (0, 0) is the content area\'s own top-left', () => {
  drawable();
  const loop = frames();
  const { box } = boxAt({ left: 30, top: 100 }, 2);
  throwConfetti(box, fake({ sheets: [sheet({ x: 10, y: 20 })] }));
  loop.frame(16);
  expect(drawn.moves).toEqual([[32, 102], [10, 20]]);
});

test('a box with no place (null) anchors at the window\'s corner', () => {
  drawable();
  const loop = frames();
  throwConfetti(null, fake({ sheets: [sheet({ x: 10, y: 20 })] }));
  loop.frame(16);
  expect(drawn.moves).toEqual([[0, 0], [10, 20]]);
});

test('a box taken off the page mid-throw leaves the throw drawing where it last was, and nothing throws', () => {
  drawable();
  const loop = frames();
  const { box, rect } = boxAt({ left: 30, top: 100 }, 1);
  throwConfetti(box, fake({ sheets: [sheet({ x: 10, y: 20 })] }));
  loop.frame(16);
  box.remove();
  rect.left = 999; rect.top = 999;
  expect(() => loop.frame(32)).not.toThrow();
  expect(drawn.moves).toEqual([[31, 101], [10, 20], [31, 101], [10, 20]]);
  expect(loop.waiting, 'still falling').toBe(true);
});

test('a throw after the canvas went (its last throw over) makes a fresh canvas and a running loop', () => {
  drawable();
  const loop = frames();
  throwConfetti(null, fake({ endsAfter: 0 }));
  loop.frame(16);
  expect(document.querySelector('canvas.dw-confetti')).toBeNull();
  const again = fake();
  throwConfetti(null, again);
  expect(document.querySelectorAll('canvas.dw-confetti')).toHaveLength(1);
  expect(loop.waiting).toBe(true);
  loop.frame(32);
  expect(again.advances).toHaveLength(1);
});

test('a throw after the canvas was let go while a frame waited still gets its own frame', () => {
  drawable();
  const loop = frames();
  throwConfetti(null, fake());
  __stopConfetti();
  expect(loop.waiting, 'the waiting frame was cancelled').toBe(false);
  const again = fake();
  throwConfetti(null, again);
  expect(loop.waiting).toBe(true);
  loop.frame(16);
  expect(again.advances).toHaveLength(1);
});

test('a frame time that went backwards advances a throw by nothing, not by less than nothing', () => {
  drawable();
  const loop = frames();
  const t = fake();
  throwConfetti(null, t);
  loop.frame(-50);
  expect(t.advances).toEqual([0]);
});

test('a sheet\'s fill is not rebuilt while its shade is the same as the one before', () => {
  drawable();
  const loop = frames();
  const same = { face: '#cc2222', tilt: 0.4, spin: 0.3 };
  throwConfetti(null, fake({ sheets: [sheet(same), sheet({ ...same, x: 50 }), sheet({ ...same, face: '#22cc22', x: 90 })] }));
  loop.frame(16);
  expect(drawn.fills[0]).toBe(drawn.fills[1]);
  expect(drawn.fills[2]).toBe(`rgb(${shade('#22cc22', false, 0.4, 0.3).join(',')})`);
});

test('a throw whose drawing throws is dropped and the others go on; the last one gone takes the canvas and the loop with it', () => {
  drawable();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const loop = frames();
  const bad = fake();
  bad.ribbons = () => { throw new Error('bad ribbon'); };
  const good = fake();
  throwConfetti(null, good);
  throwConfetti(null, bad);
  expect(() => loop.frame(16)).not.toThrow();
  expect(error).toHaveBeenCalled();
  expect(document.querySelector('canvas.dw-confetti'), 'the good one keeps the canvas').not.toBeNull();
  loop.frame(32);
  expect(good.advances).toHaveLength(2);
  expect(bad.advances, 'the bad one is not drawn again').toHaveLength(1);
  const alone = fake();
  alone.sheets = () => { throw new Error('bad sheet'); };
  __stopConfetti();
  throwConfetti(null, alone);
  expect(() => loop.frame(16)).not.toThrow();
  expect(document.querySelector('canvas.dw-confetti')).toBeNull();
  expect(loop.waiting).toBe(false);
});

test('a disc and a ribbon\'s roll are whole circles: each arc runs a full turn', () => {
  drawable();
  const loop = frames();
  const points = Array.from({ length: 5 }, (_, i) => ({ x: i * 4, y: 50 + i }));
  throwConfetti(null, fake({ sheets: [sheet({ kind: 'disc' })], ribbons: [{ face: '#2266cc', points, seg: 5, alpha: 1, landed: false }] }));
  loop.frame(16);
  expect(drawn.arcEnds).toHaveLength(2);
  for (const end of drawn.arcEnds) expect(end).toBeCloseTo(Math.PI * 2, 9);
});

test('a throw after the canvas was let go is drawn clean: nothing of the old list is left to fail', () => {
  drawable();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const loop = frames();
  throwConfetti(null, fake({ sheets: [sheet()] }));
  __stopConfetti();
  const again = fake({ sheets: [sheet()] });
  throwConfetti(null, again);
  loop.frame(16);
  expect(error, 'no throw was dropped as undrawable').not.toHaveBeenCalled();
  expect(drawn.rects, 'only the new throw\'s one sheet is drawn').toBe(1);
  expect(again.advances).toHaveLength(1);
});

test('a sheet whose shade differs from the one before only in blue is filled with its own shade', () => {
  drawable();
  const loop = frames();
  const a = { tilt: 0.4, spin: 0.3 };
  const [r1, g1, b1] = shade('#cc2222', false, a.tilt, a.spin), [r2, g2, b2] = shade('#cc22ee', false, a.tilt, a.spin);
  expect([r1, g1], 'the two shades share red and green').toEqual([r2, g2]);
  expect(b1).not.toBe(b2);
  throwConfetti(null, fake({ sheets: [sheet({ ...a, face: '#cc2222' }), sheet({ ...a, face: '#cc22ee', x: 50 })] }));
  loop.frame(16);
  expect(drawn.fills).toEqual([`rgb(${r1},${g1},${b1})`, `rgb(${r2},${g2},${b2})`]);
});
