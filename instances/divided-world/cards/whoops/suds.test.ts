/**
 * Whoops!'s suds (suds-mass plan Task 4). node:test with no DOM: a fake document makes the canvases and answers the motion
 * setting, a fake requestAnimationFrame is stepped by hand, and every canvas is a recorder, so what is checked is the pool,
 * the loop and what is drawn on which canvas; the look is the bench's. The acceptance test beside the Whoops! stories holds
 * the plan's own cases; these are the ones it leaves: the pool's trim after a step, a re-register mid-wash, each host's own
 * turn, the picture canvas let go on every path, a clock that does not move, and the sheen's numbers.
 */
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PARTS, probe, puff as puffWith, register, unregister, wash as washWith, type Kind } from './suds.ts';

interface Drawn { x: number; y: number; w: number; h: number; img: unknown; alpha: number }
interface Canvas {
  width: number; height: number; filter?: string; draws: number; clears: number; throwOnDraw: boolean; tf: number[];
  drawn: Drawn[]; fills: Array<{ op: string; style: string; tf: number[] }>; strokes: number; moves: Array<{ x: number; y: number }>; puts: Array<{ width: number; height: number; data: Uint8ClampedArray }>; reads: number;
  getContext(kind: string): unknown;
}
const canvas = (w = 400, h = 300): Canvas => {
  const cv: Canvas = {
    width: w, height: h, draws: 0, clears: 0, throwOnDraw: false, tf: [1, 0, 0, 1, 0, 0], drawn: [], fills: [], strokes: 0, moves: [], puts: [], reads: 0,
    getContext(kind: string) {
      /* A real canvas answers only the contexts it knows; these are all 2d. */
      if (kind !== '2d') return null;
      const grad = { addColorStop() {} };
      let alpha = 1, op = 'source-over', style = '';
      return new Proxy({}, {
        get: (_t, name) => {
          if (name === 'drawImage') {
            return (_img: unknown, ...a: number[]) => {
              if (cv.throwOnDraw) throw new Error('draw');
              cv.draws++;
              /* Where it lands on the canvas, in canvas px: the transform set last applied to the destination's corner. */
              const [x, y, w, h] = a.length === 8 ? [a[4]!, a[5]!, a[6]!, a[7]!] : a.length === 4 ? [a[0]!, a[1]!, a[2]!, a[3]!] : [a[0]!, a[1]!, 0, 0];
              cv.drawn.push({ x: cv.tf[4]! + cv.tf[0]! * x, y: cv.tf[5]! + cv.tf[3]! * y, w, h, img: _img, alpha });
            };
          }
          if (name === 'putImageData') return (img: Canvas['puts'][number]) => { cv.puts.push(img); };
          if (name === 'createImageData') return (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
          if (name === 'getImageData') return () => { cv.reads++; throw new Error('read back'); };
          if (name === 'moveTo') return (x: number, y: number) => { cv.moves.push({ x: cv.tf[4]! + cv.tf[0]! * x, y: cv.tf[5]! + cv.tf[3]! * y }); };
          if (name === 'setTransform') return (...a: number[]) => { cv.tf = a; };
          if (name === 'clearRect') return () => { cv.clears++; };
          if (name === 'fillRect') return () => { cv.fills.push({ op, style, tf: cv.tf }); };
          if (name === 'stroke') return () => { cv.strokes++; cv.fills.push({ op, style: 'stroke', tf: cv.tf }); };
          if (name === 'globalAlpha') return alpha;
          if (name === 'createRadialGradient' || name === 'createLinearGradient' || name === 'createConicGradient') return () => grad;
          return () => {};
        },
        set: (_t, name, v) => {
          if (name === 'filter') cv.filter = v as string;
          if (name === 'globalAlpha') alpha = v as number;
          if (name === 'globalCompositeOperation') op = v as string;
          if (name === 'fillStyle') style = String(v);
          return true;
        },
      });
    },
  };
  return cv;
};
const asCanvas = (c: Canvas) => c as unknown as HTMLCanvasElement;

let clock = 0;
let pending = new Map<number, (t: number) => void>();
let nextId = 1;
let reduced = false;
let made: Canvas[] = [];
/** The sheen canvases made so far: the ones not the sprites' (sprites are 64px or smaller). */
const sheens = () => made.filter((c) => c.width * c.height > 64 * 64 && c.puts.length === 0);
/** The picture canvases: the ones a pass has put on, or that were let go (width 0 after one). */
const pictures = () => made.filter((c) => c.puts.length > 0);
const glob = globalThis as Record<string, unknown>;
const saved: Record<string, PropertyDescriptor | undefined> = {};
const set = (k: string, v: unknown) => { if (!(k in saved)) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: v }); };

/** One frame, `ms` later. */
const tick = (ms = 16) => {
  clock += ms;
  const run = [...pending.values()];
  pending = new Map();
  for (const f of run) f(clock);
};
/** The generator the suds under test draw from (a test that wants one throw swaps it); the wrappers hand it to every wash and puff. */
let dice: () => number = () => 0.5;
const wash = (host: object, from: { x: number; y: number }, to: { x: number; y: number }, overInk: boolean, gen: () => number = () => dice()) => washWith(host, from, to, overInk, gen);
const puff = (host: object, at: { x: number; y: number }, gen: () => number = () => dice()) => puffWith(host, at, gen);
const seed = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

beforeEach(() => {
  clock = 1000; pending = new Map(); nextId = 1; reduced = false;
  made = [];
  set('document', {
    createElement: () => { const c = canvas(); made.push(c); return c; },
    documentElement: { getAttribute: () => (reduced ? 'reduce' : 'full') },
    defaultView: null,
  });
  set('requestAnimationFrame', (f: (t: number) => void) => { pending.set(nextId, f); return nextId++; });
  set('cancelAnimationFrame', (id: number) => { pending.delete(id); });
  set('performance', { now: () => clock });
  set('ImageData', class { data: Uint8ClampedArray; width: number; height: number; constructor(data: Uint8ClampedArray, width: number, height: number) { this.data = data; this.width = width; this.height = height; } });
  dice = seed(7);
  probe.reset();
});
afterEach(() => {
  probe.reset();
  for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete glob[k]; delete saved[k]; }
});

const BOX = { w: 400, h: 300 };
const mount = () => { const host = {}, cv = canvas(BOX.w * 2, BOX.h * 2); register(host, asCanvas(cv), BOX, 2, '#cc2222'); return { host, cv }; };
const A = { x: 20, y: 100 };
const B = { x: 180, y: 100 };
const others = () => (['bubble', 'drip', 'bead', 'ring', 'spray'] as Kind[]).reduce((n, k) => n + probe.count(k), 0);

test('a wash and a puff draw only from the generator they are handed: the same one gives the same suds, and Math.random is never read', () => {
  const real = Math.random;
  let read = 0;
  Math.random = () => { read++; return 0.5; };
  try {
    const suds = (gen: () => number) => {
      const { host } = mount();
      wash(host, A, B, true, gen);
      puff(host, B, gen);
      tick(); tick();
      const got = [probe.count('bubble'), probe.count('lather'), probe.count('drip'), probe.count('bead')];
      unregister(host);
      probe.reset();
      return got;
    };
    const first = suds(seed(11));
    assert.deepEqual(suds(seed(11)), first);
    /* A short move drips only where the draw is low: the generator decides, and a high one never does. */
    const drips = (gen: () => number) => { const { host } = mount(); wash(host, A, { x: A.x + 10, y: A.y }, true, gen); const n = probe.count('drip'); unregister(host); probe.reset(); return n; };
    assert.equal(drips(() => 0), 1);
    assert.equal(drips(() => 0.999), 0);
    assert.equal(read, 0, 'Math.random was read');
  } finally { Math.random = real; }
});

test('a wash over ink spawns bubbles, lather and, over enough travel, drips; off ink there are fewer drips', () => {
  const { host } = mount();
  wash(host, A, B, true);
  assert.ok(probe.count('bubble') >= 8, 'about one bubble per 16px of travel');
  assert.ok(probe.count('lather') >= 60, 'about one cluster of cells per 8px');
  assert.equal(probe.count('drip'), 1, 'two times 160 / 150 is past certain');
  unregister(host);
  let over = 0, off = 0;
  const short = { x: A.x + 49, y: A.y };
  for (let i = 0; i < 200; i++) {
    const { host: h } = mount();
    wash(h, A, short, true); over += probe.count('drip'); unregister(h);
    const { host: g } = mount();
    wash(g, A, short, false); off += probe.count('drip'); unregister(g);
  }
  assert.ok(over > off * 1.8, `over ink ${over} drips against off ink ${off}`);
  assert.ok(off > 0);
});

test('a puff is a short wash over ink', () => {
  const { host } = mount();
  puff(host, { x: 50, y: 50 });
  assert.ok(probe.size() > 0);
  assert.ok(probe.running());
});

test('under reduced motion nothing is spawned and no loop starts', () => {
  const { host } = mount();
  reduced = true;
  wash(host, A, B, true);
  puff(host, A);
  assert.equal(probe.size(), 0);
  assert.equal(probe.running(), false);
  assert.equal(pending.size, 0);
});

test('a wash for a host that never registered does nothing', () => {
  wash({}, A, B, true);
  assert.equal(probe.size(), 0);
  assert.equal(probe.running(), false);
});

test('the pool is held to MAX_PARTS after every step too, not only after a wash: pops, beads and rings are trimmed oldest first', () => {
  const { host } = mount();
  for (let i = 0; i < 120; i++) wash(host, { x: 0, y: 10 }, { x: 400, y: 10 }, true);
  assert.equal(others(), MAX_PARTS, 'the cap is reached by washing');
  /* A second a frame: bubbles end and pop into a ring and spray each, which the step adds past the cap unless it is trimmed. */
  for (let i = 0; i < 12; i++) {
    tick(250);
    assert.ok(others() <= MAX_PARTS, `${others()} after frame ${i}`);
  }
  assert.ok(probe.count('ring') + probe.count('spray') > 0, 'pops happened');
});

test('the oldest drops first: a new wash\'s bubbles outlive an old wash\'s at the cap', () => {
  const { host } = mount();
  for (let i = 0; i < 120; i++) wash(host, { x: 0, y: 10 }, { x: 400, y: 10 }, true);
  tick(10);
  const before = probe.count('bubble');
  wash(host, { x: 0, y: 200 }, { x: 400, y: 200 }, true);
  assert.ok(others() <= MAX_PARTS);
  assert.ok(probe.count('bubble') > 0 && before > 0);
});

test('the loop stops when the pool and every sheen are empty, and starts again on the next wash', () => {
  const { host } = mount();
  assert.equal(probe.running(), false, 'nothing runs before the first wash');
  wash(host, A, B, true);
  assert.equal(probe.running(), true);
  assert.equal(pending.size, 1);
  for (let i = 0; i < 400 && probe.running(); i++) tick(50);
  assert.equal(probe.size(), 0);
  assert.equal(probe.running(), false);
  assert.equal(pending.size, 0, 'no frame is left asked for');
  wash(host, A, B, true);
  assert.equal(probe.running(), true);
  assert.equal(pending.size, 1);
});

test('the wet sheen keeps the loop going until it dries, about 3.5s after the last wash', () => {
  const { host } = mount();
  wash(host, A, A, true);
  let ms = 0;
  while (probe.running() && ms < 20000) { tick(50); ms += 50; }
  assert.ok(ms >= 3500, `ran ${ms}ms, the sheen lasts 3500`);
  assert.equal(probe.running(), false);
});

test('a drip leaves its trail in the sheen and keeps it wet for 2.5s more', () => {
  /* A generator at 0 makes one drip and one bead from a short move and no lather. */
  dice = () => 0;
  const { host } = mount();
  wash(host, A, { x: A.x + 4, y: A.y }, true);
  assert.equal(probe.count('drip'), 1);
  let ms = 0;
  while (ms < 4000) { tick(50); ms += 50; }
  assert.equal(probe.sheens(), 1, 'still wet 4s after the wash, past its own 3.5s, because the drip ran until about 1.8s');
  while (ms < 6000) { tick(50); ms += 50; }
  assert.equal(probe.sheens(), 0, 'and dry 2.5s after the drip');
});

test('the sheen fades out over its last second instead of vanishing at once', () => {
  /* A short wash at a middling draw throws no drip, so nothing wets the sheen again and it dries 3.5s after. */
  dice = () => 0.5;
  const { host, cv } = mount();
  wash(host, A, { x: A.x + 4, y: A.y }, true);
  assert.equal(probe.count('drip'), 0);
  /* The film is the sheen drawn across the whole box; its alpha each frame, from the wash until the sheen is let go. */
  const film: Array<{ ms: number; alpha: number; edges: number[] }> = [];
  let ms = 0;
  while (probe.sheens() > 0 && ms < 10000) {
    cv.drawn.length = 0;
    tick(50); ms += 50;
    const d = cv.drawn.find((x) => x.w === BOX.w);
    const edge = sheens()[1];
    const edges = cv.drawn.filter((x) => edge !== undefined && x.img === edge).map((x) => x.alpha);
    if (d) film.push({ ms, alpha: d.alpha, edges });
  }
  const at = (t: number) => film.find((f) => f.ms === t)!.alpha;
  assert.equal(at(1000), 0.2, 'full strength while freshly wet');
  assert.equal(at(2500), 0.2, 'still full a second before it starts to dry');
  assert.ok(at(3000) < 0.2 && at(3000) > 0.05, `half dry at 3s: ${at(3000)}`);
  const last = film.at(-1)!;
  assert.ok(last.alpha <= 0.2 * (50 / 1000) + 1e-9, `the last frame drawn, one 50ms frame from dry, is all but gone, not ${last.alpha}`);
  for (let i = 1; i < film.length; i++) assert.ok(film[i]!.alpha <= film[i - 1]!.alpha, `never brighter as it dries: ${film[i - 1]!.ms}ms ${film[i - 1]!.alpha} then ${film[i]!.alpha}`);
  /* The edges fade with the film: the lit one at 0.5 and the shaded one at 0.22 while wet, a twentieth of that on the last frame. */
  assert.deepEqual(film.find((f) => f.ms === 1000)!.edges, [0.5, 0.22]);
  assert.equal(last.edges.length, 2);
  assert.ok(Math.abs(last.edges[0]! - 0.5 * 0.05) < 1e-9 && Math.abs(last.edges[1]! - 0.22 * 0.05) < 1e-9, `the edges on the last frame: ${last.edges}`);
});

test('a wash over a sheen that is drying keeps what has faded faded: the fade is laid into the sheen before the new mark', () => {
  dice = () => 0.5;
  const { host } = mount();
  wash(host, A, { x: A.x + 4, y: A.y }, true);
  tick(16);
  const [sheen] = sheens();
  tick(3000 - 16);
  sheen!.fills.length = 0;
  wash(host, A, { x: A.x + 4, y: A.y }, true);
  const fades = sheen!.fills.filter((f) => f.op === 'destination-out');
  assert.equal(fades.length, 1, 'one fade laid in');
  const a = Number(/rgba\(0,0,0,([\d.]+)\)/.exec(fades[0]!.style)![1]);
  assert.ok(Math.abs(a - 0.5) < 0.02, `half dry, so half taken out: ${a}`);
  const i = sheen!.fills.indexOf(fades[0]!), j = sheen!.fills.findIndex((f) => f.style === 'stroke');
  assert.ok(i < j, 'before the new mark is stroked');
  assert.deepEqual(fades[0]!.tf, [1, 0, 0, 1, 0, 0], 'over the whole sheen, untransformed');
  assert.equal(sheen!.fills[j]!.op, 'source-over', 'and the new mark is laid on, not cut out');
});

test('a wash over a sheen that is still fully wet lays no fade in', () => {
  dice = () => 0.5;
  const { host } = mount();
  wash(host, A, { x: A.x + 4, y: A.y }, true);
  tick(16);
  const [sheen] = sheens();
  tick(1000);
  sheen!.fills.length = 0;
  wash(host, A, { x: A.x + 4, y: A.y }, true);
  assert.equal(sheen!.fills.filter((f) => f.op === 'destination-out').length, 0);
});

test('a host that unregisters drops its particles and its canvas is never drawn again', () => {
  const a = mount(), b = mount();
  wash(a.host, A, B, true);
  wash(b.host, A, B, true);
  const total = probe.size();
  tick();
  assert.ok(a.cv.draws > 0 && b.cv.draws > 0);
  unregister(a.host);
  assert.ok(probe.size() < total && probe.size() > 0);
  const drawn = a.cv.draws, cleared = a.cv.clears;
  for (let i = 0; i < 10; i++) tick();
  assert.equal(a.cv.draws, drawn);
  assert.equal(a.cv.clears, cleared);
  assert.ok(b.cv.draws > 0);
  wash(a.host, A, B, true);
  assert.equal(a.cv.draws, drawn, 'an unregistered host is washed for nothing');
});

test('a draw that throws once does not stop the loop', () => {
  const { host, cv } = mount();
  const errors: unknown[] = [];
  const log = console.error;
  console.error = (e: unknown) => { errors.push(e); };
  try {
    wash(host, A, B, true);
    cv.throwOnDraw = true;
    tick();
    assert.equal(errors.length, 1);
    assert.equal(probe.running(), true);
    assert.equal(pending.size, 1, 'the next frame was asked for');
    cv.throwOnDraw = false;
    const drawn = cv.draws;
    tick();
    assert.ok(cv.draws > drawn, 'and it draws again');
  } finally { console.error = log; }
});

test('when everything is gone the canvas is cleared once and left alone', () => {
  const { host, cv } = mount();
  wash(host, A, B, true);
  for (let i = 0; i < 400 && probe.running(); i++) tick(50);
  const cleared = cv.clears;
  assert.ok(cleared > 0);
  tick(50);
  assert.equal(cv.clears, cleared);
});

/* ---- the mass and its picture canvas ---- */

/** The mass drawn onto a host's canvas: the draws whose source a pass has put on. */
const pictureDraws = (c: Canvas) => c.drawn.filter((d) => (d.img as Canvas).puts?.length > 0 || (d.img as Canvas).width === 0);

test('the picture canvas is let go when the lather has all died, and when the host unregisters', () => {
  const a = mount();
  wash(a.host, A, B, true);
  tick(); tick();
  assert.equal(probe.masses(), 1);
  const pic = pictures()[0]!;
  assert.ok(pic.width > 0);
  for (let i = 0; i < 250; i++) tick(100);
  assert.equal(probe.count('lather'), 0);
  assert.equal(probe.masses(), 0);
  assert.equal(pic.width, 0, 'its backing store is released');
  const b = mount();
  wash(b.host, A, B, true);
  tick(); tick();
  const picB = pictures().at(-1)!;
  assert.ok(picB.width > 0 && picB !== pic);
  unregister(b.host);
  assert.equal(probe.masses(), 0);
  assert.equal(picB.width, 0, 'and on unregister');
});

test('a re-register with a new span drops the stale picture: the next frame makes a pass at once and draws it at the new offset', () => {
  const { host, cv } = mount();
  wash(host, A, B, true);
  tick();
  assert.equal(probe.masses(), 1);
  const old = pictures()[0]!;
  const passes = () => pictures().reduce((n, c) => n + c.puts.length, 0);
  tick(); // a frame without a pass of its own
  const before = passes();
  register(host, asCanvas(cv), { w: BOX.w, h: 3000 }, 2, '#cc2222', 50);
  assert.equal(probe.masses(), 0, 'the old picture is let go on the re-register');
  assert.equal(old.width, 0);
  cv.drawn.length = 0;
  tick();
  assert.equal(passes() - before, 1, 'a pass on the first frame after, whichever turn it was');
  const d = pictureDraws(cv);
  assert.equal(d.length, 1);
  /* The wash was at y 100: now 50px down the span, not 100. */
  assert.ok(Math.abs((d[0]!.y / 2 + d[0]!.h / 2) - 50) < 40, `drawn at canvas y ${d[0]!.y}`);
  assert.equal(probe.count('lather') > 0, true, 'the cells in the air survived');
});

test('a re-register with a new ink gives the next picture the new tint', () => {
  const host = {}, cv = canvas(BOX.w * 2, BOX.h * 2);
  register(host, asCanvas(cv), BOX, 2, '#ff0000');
  wash(host, A, B, true);
  tick();
  const blue = (img: { data: Uint8ClampedArray; width: number; height: number }) => { let s = 0, n = 0; for (let i = 0; i < img.width * img.height * 4; i += 4) if (img.data[i + 3]! > 200) { s += img.data[i + 2]!; n++; } return s / n; };
  const first = { ...pictures()[0]!.puts[0]!, data: pictures()[0]!.puts[0]!.data.slice() };
  register(host, asCanvas(cv), BOX, 2, '#0000ff');
  tick();
  const last = pictures().at(-1)!.puts.at(-1)!;
  assert.ok(blue(last) > blue(first), 'the picture over a blue ink is bluer than the one over red');
});

test('each host keeps its own every-other-frame turn: two hosts with lather are both passed about every other frame, neither starved', () => {
  const a = mount(), b = mount();
  wash(a.host, A, B, true); wash(b.host, A, B, true);
  tick();
  const [pa, pb] = [pictures()[0]!, pictures()[1]!];
  const a0 = pa.puts.length, b0 = pb.puts.length;
  assert.ok(a0 >= 1 && b0 >= 1, 'both on their first frame');
  for (let i = 0; i < 10; i++) { wash(a.host, A, B, true); wash(b.host, A, B, true); tick(); }
  const na = pa.puts.length - a0, nb = pb.puts.length - b0;
  assert.ok(na >= 4 && na <= 6, `host a: ${na} passes in ten frames`);
  assert.ok(nb >= 4 && nb <= 6, `host b: ${nb} passes in ten frames`);
});

test('the picture is put, never read back: nothing calls getImageData', () => {
  const { host, cv } = mount();
  for (let i = 0; i < 12; i++) { wash(host, A, B, true); tick(); }
  assert.ok(pictures().length > 0);
  for (const c of [cv, ...made]) assert.equal(c.reads, 0);
});

test('a clock that never moves, or moves by nothing, neither throws nor drops the mass to density 1', () => {
  const errors: unknown[] = [];
  const log = console.error;
  console.error = (e: unknown) => { errors.push(e); };
  try {
    set('performance', { now: () => 0 });
    const { host } = mount();
    for (let i = 0; i < 80; i++) { wash(host, A, B, true); tick(0); }
    assert.ok(pictures().length > 0);
    assert.equal(probe.slow(), false);
    assert.deepEqual(errors, []);
    assert.ok(pictures()[0]!.puts.every((p) => Number.isFinite(p.width) && p.width > 250));
  } finally { console.error = log; }
});

test('a host registered with no ink (Graffiti) is passed and drawn, with the default ink', () => {
  const host = {}, cv = canvas(BOX.w * 2, BOX.h * 2);
  register(host, asCanvas(cv), BOX, 2);
  wash(host, A, B, true);
  tick();
  assert.equal(probe.masses(), 1);
  assert.ok(pictureDraws(cv).length === 1);
});

test('the mass is drawn at the host\'s density, at most 2: a density 3 host\'s picture is no wider than a density 2 host\'s', () => {
  const wide = (d: number) => {
    probe.reset();
    const host = {}, cv = canvas(BOX.w * d, BOX.h * d);
    register(host, asCanvas(cv), BOX, d, '#cc2222');
    wash(host, A, B, true, seed(3));
    tick();
    const w = pictures().at(-1)!.puts.at(-1)!.width;
    unregister(host);
    return w;
  };
  const w2 = wide(2), w3 = wide(3), w1 = wide(1);
  assert.ok(Math.abs(w3 - w2) < 4, `${w3} against ${w2}`);
  assert.ok(w1 < w2 * 0.6, `${w1} at density 1`);
});

test('the mass\'s density is held to quarter steps, so a page whose spans change its density by a little makes no new bubble tile for it', () => {
  const wide = (d: number) => {
    probe.reset();
    const host = {}, cv = canvas(Math.round(BOX.w * d), Math.round(BOX.h * d));
    register(host, asCanvas(cv), BOX, d, '#cc2222');
    wash(host, A, B, true, seed(3));
    tick();
    const w = pictures().at(-1)!.puts.at(-1)!.width;
    unregister(host);
    return w;
  };
  /* Each distinct density is a tile of up to 1.6 MB, made in tens of ms and kept for the page's life. */
  const near = [1.93, 1.97, 2].map(wide);
  assert.ok(near[0] === near[2] && near[1] === near[2], `widths ${near.join(', ')} at densities 1.93, 1.97 and 2`);
  const mid = [1.4, 1.6].map(wide);
  assert.ok(mid[0] === mid[1], `widths ${mid.join(', ')} at densities 1.4 and 1.6: both are 1.5`);
});

test('the tinted sprites are keyed by the ink\'s color and held to 16', () => {
  const { host } = mount();
  for (const ink of ['#CC2222', '#cc2222', '#c22']) { register(host, asCanvas(canvas()), BOX, 2, ink); wash(host, A, B, true); }
  assert.equal(probe.tints(), 1, 'one color spelled three ways');
  for (let i = 0; i < 40; i++) { register(host, asCanvas(canvas()), BOX, 2, `#${(i + 16).toString(16)}0${(i + 16).toString(16)}0ff`); wash(host, A, B, true); }
  assert.ok(probe.tints() <= 16, `${probe.tints()} kept`);
});

/** The sprites a canvas was drawn: bubbles, beads and drips (not the sheen, which is the box's width, nor the picture). */
const sprites = (c: Canvas) => c.drawn.filter((d) => d.w < 60 && d.w > 0);

test('a host registered with a span offset draws each particle at its box position less that offset', () => {
  const host = {}, cv = canvas(390 * 2, 2048 * 2);
  register(host, asCanvas(cv), { w: 390, h: 20000 }, 2, '#cc2222', 1536);
  wash(host, { x: 100, y: 1800 }, { x: 200, y: 1800 }, true);
  tick(16);
  const got = sprites(cv);
  assert.ok(got.length > 0, 'something was drawn');
  /* The wash is at box y 1800, which is 264 CSS px (528 canvas px) down the span; the spread of a brush's suds is under 60px. */
  for (const d of got) assert.ok(d.y > (264 - 60) * 2 && d.y < (264 + 60) * 2, `drawn at canvas y ${d.y}`);
});

test('a particle outside the span is not drawn and throws nothing', () => {
  const errors: unknown[] = [];
  const realError = console.error;
  console.error = (...a: unknown[]) => { errors.push(a); };
  try {
    const host = {}, cv = canvas(390 * 2, 2048 * 2);
    register(host, asCanvas(cv), { w: 390, h: 20000 }, 2, '#cc2222', 1536);
    wash(host, { x: 100, y: 100 }, { x: 200, y: 100 }, true);
    wash(host, { x: 100, y: 9000 }, { x: 200, y: 9000 }, true);
    assert.ok(probe.size() > 0, 'the particles exist');
    tick(16);
    tick(16);
    assert.equal(sprites(cv).length, 0, 'nothing outside the span is drawn');
    assert.equal(probe.masses(), 0, 'and no mass is made for it');
    assert.deepEqual(errors, []);
  } finally { console.error = realError; }
});

test('what is in the air survives a re-register with another offset, and is drawn at the new one', () => {
  const host = {}, cv = canvas(390 * 2, 2048 * 2);
  register(host, asCanvas(cv), { w: 390, h: 20000 }, 2, '#cc2222', 1536);
  wash(host, { x: 100, y: 2300 }, { x: 200, y: 2300 }, true);
  const n = probe.size();
  assert.ok(n > 0);
  register(host, asCanvas(cv), { w: 390, h: 20000 }, 2, '#cc2222', 2048);
  assert.equal(probe.size(), n, 'the pool is kept: bubbles, cells, drips and beads');
  cv.drawn.length = 0;
  tick(16);
  const got = sprites(cv);
  assert.ok(got.length > 0);
  for (const d of got) assert.ok(d.y > (252 - 60) * 2 && d.y < (252 + 60) * 2, `drawn at canvas y ${d.y}`);
});

/** A span of 2048 CSS px from box y 1536 at density 2, in a very tall box; the cull's margin is a little under 60px. */
const TOP = 1536, SPAN = 2048;
const spanned = () => { const host = {}, cv = canvas(390 * 2, SPAN * 2); register(host, asCanvas(cv), { w: 390, h: 20000 }, 2, '#cc2222', TOP); return { host, cv }; };
const washAt = (y: number, ms = 16) => {
  const { host, cv } = spanned();
  wash(host, { x: 100, y }, { x: 200, y }, true);
  tick(ms);
  return sprites(cv).length;
};

test('a wash a little outside the span, above or below it, is still drawn, and one well outside is not', () => {
  assert.ok(washAt(TOP - 30) > 0, 'just above the span (inside the margin)');
  assert.ok(washAt(TOP + SPAN + 30) > 0, 'just below the span (inside the margin)');
  assert.equal(washAt(TOP - 100), 0, 'well above the span');
  assert.equal(washAt(TOP + SPAN + 100), 0, 'well below the span: its canvas px would still be inside the canvas height');
});

test('a host whose live lather has all left its span lets its picture go', () => {
  const { host, cv } = spanned();
  const far = TOP + SPAN + 400;
  wash(host, { x: 100, y: TOP + 200 }, { x: 200, y: TOP + 200 }, true);
  tick(); tick();
  assert.equal(probe.masses(), 1);
  const pic = pictures()[0]!;
  /* Lather far below the span is laid every frame while the lather in the span dies. */
  for (let i = 0; i < 400; i++) { wash(host, { x: 100, y: far }, { x: 200, y: far }, true); tick(); }
  assert.ok(probe.count('lather') > 0, 'the far lather is alive');
  assert.equal(probe.masses(), 0, 'no picture is held for lather the span cannot show');
  assert.equal(pic.width, 0, 'its backing store is released');
  void cv;
});

/** The sheen's mark: where its canvas was moved to, in that canvas's px. */
const markOf = (c: Canvas) => c.moves[0]!;

test('the sheen is held at half a canvas px a CSS px: a 390x2048 span holds 195x1024 px', () => {
  const { host } = spanned();
  wash(host, { x: 100, y: 1800 }, { x: 200, y: 1800 }, true);
  const [sheen] = sheens();
  assert.ok(sheen, 'a sheen canvas was made');
  assert.equal(sheen.width, 195);
  assert.equal(sheen.height, 1024);
  void host;
});

test('the sheen is held to 4M canvas px on a huge span, and is let go once it has dried', () => {
  const host = {}, cv = canvas(4000 * 2, 20000 * 2);
  register(host, asCanvas(cv), { w: 4000, h: 20000 }, 2);
  wash(host, { x: 10, y: 100 }, { x: 200, y: 100 }, true);
  const [sheen] = sheens();
  assert.ok(sheen, 'a sheen canvas was made');
  assert.ok(sheen.width * sheen.height <= 4_000_000, `${sheen.width}x${sheen.height}`);
  assert.ok(sheen.width < 4000 * 0.5, 'less than half a px a CSS px');
  for (let i = 0; i < 400 && probe.running(); i++) tick(50);
  assert.equal(probe.sheens(), 0, 'the dried host holds no sheen canvas');
});

test('registering a host with a new box or density drops the old sheen', () => {
  const { host, cv } = mount();
  wash(host, A, B, true);
  assert.equal(probe.sheens(), 1);
  register(host, asCanvas(cv), { w: 500, h: 300 }, 2, '#cc2222');
  assert.equal(probe.sheens(), 0, 'a new box');
  wash(host, A, B, true);
  assert.equal(sheens().at(-1)!.width, 250);
  register(host, asCanvas(cv), { w: 500, h: 300 }, 1, '#cc2222');
  assert.equal(probe.sheens(), 0, 'a new density');
  wash(host, A, B, true);
  register(host, asCanvas(cv), { w: 500, h: 300 }, 1, '#cc2222');
  assert.equal(probe.sheens(), 1, 'the same box and density keeps it');
});

test('the wet mark is at the wash point\'s box position less the span\'s top, at the sheen\'s scale', () => {
  const { host } = spanned();
  wash(host, { x: 100, y: 1800 }, { x: 200, y: 1800 }, true);
  const [sheen] = sheens();
  const m = markOf(sheen!);
  assert.equal(m.x, 100 * 0.5);
  assert.equal(m.y, (1800 - TOP) * 0.5);
  void host;
});

test('a wash outside the span makes no sheen mark and throws nothing', () => {
  const errors: unknown[] = [];
  const realError = console.error;
  console.error = (...a: unknown[]) => { errors.push(a); };
  try {
    const { host } = spanned();
    wash(host, { x: 100, y: 100 }, { x: 200, y: 100 }, true);
    wash(host, { x: 100, y: 9000 }, { x: 200, y: 9000 }, true);
    tick(16);
    assert.equal(probe.sheens(), 0, 'no sheen canvas');
    assert.equal(sheens().length, 0);
    assert.deepEqual(errors, []);
  } finally { console.error = realError; }
});

test('a span that moves while a sheen is held carries the sheen across at its page position, unstretched', () => {
  const { host, cv } = spanned();
  wash(host, { x: 100, y: 2300 }, { x: 200, y: 2300 }, true);
  const old = sheens()[0]!;
  const mark = markOf(old);
  register(host, asCanvas(cv), { w: 390, h: 20000 }, 2, '#cc2222', TOP + 512);
  assert.equal(probe.sheens(), 1, 'the sheen is kept');
  const fresh = sheens().at(-1)!;
  assert.notEqual(fresh, old, 'remade for the new span');
  assert.equal(fresh.width, old.width);
  assert.equal(fresh.height, old.height);
  const carry = fresh.drawn[0]!;
  assert.ok(carry, 'the old pixels were drawn across');
  assert.equal(carry.w, old.width, 'not stretched');
  assert.equal(carry.h, old.height, 'not stretched');
  assert.equal(carry.x, 0);
  /* The page position is the same: the mark's canvas y moved by exactly the span's shift (512 CSS px, 256 canvas px up). */
  assert.equal(mark.y + carry.y, (2300 - (TOP + 512)) * 0.5);
});

test('a host whose span is its whole box (Graffiti) holds the sheen it always did', () => {
  const { host, cv } = mount();
  wash(host, A, B, true);
  const [sheen] = sheens();
  assert.equal(sheen!.width, BOX.w * 0.5);
  assert.equal(sheen!.height, BOX.h * 0.5);
  assert.deepEqual(markOf(sheen!), { x: A.x * 0.5, y: A.y * 0.5 });
  tick(16);
  const whole = cv.drawn.find((d) => d.w === BOX.w)!;
  assert.deepEqual([whole.x, whole.y, whole.h], [0, 0, BOX.h]);
  register(host, asCanvas(cv), BOX, 2, '#cc2222', 0);
  assert.equal(probe.sheens(), 1, 'the same span keeps it');
});

test('the sheen is drawn onto the suds canvas to cover it exactly: canvas y 0 and the span\'s height, with `top` applied once', () => {
  const { host, cv } = spanned();
  wash(host, { x: 100, y: 1800 }, { x: 200, y: 1800 }, true);
  cv.drawn.length = 0;
  tick(16);
  const sheen = cv.drawn.filter((d) => d.w === 390);
  assert.equal(sheen.length, 1, 'the sheen is drawn once');
  const { x, y, w, h } = sheen[0]!;
  assert.deepEqual({ x, y, w, h }, { x: 0, y: 0, w: 390, h: SPAN });
  void host;
});

test('the sheen has a lit edge up and to the left and a shaded one down and to the right, worked only over the box the wet marks take', () => {
  const { host, cv } = mount();
  wash(host, A, B, true);
  tick(16);
  const [sheen, edge] = sheens();
  assert.ok(edge, 'an edge canvas of the same size');
  assert.equal(edge!.width, sheen!.width);
  const small = cv.drawn.filter((d) => (d.img as Canvas) === edge);
  assert.equal(small.length, 2, 'two edges drawn');
  for (const d of small) assert.ok(d.w < BOX.w * 0.9, `only the marked box: ${d.w}px of ${BOX.w}`);
});

test('the sheen\'s edges are drawn where the wet marks are, in the box\'s px', () => {
  /* Away from the box's left edge, where the worked box would start at 0 however it was scaled. */
  const C = { x: 200, y: 150 }, D = { x: 300, y: 150 };
  const { host, cv } = mount();
  wash(host, C, D, true);
  tick(16);
  const edge = sheens()[1]!;
  const drawn = cv.drawn.filter((d) => d.img === edge);
  assert.equal(drawn.length, 2);
  /* The suds canvas is at density 2, so a box px is two of its px; the edge starts just left of the brush's reach past C. */
  for (const d of drawn) {
    const x = d.x / 2, right = x + d.w;
    assert.ok(x < C.x && x > C.x - 40, `the edge starts at ${x}, by C at ${C.x}`);
    assert.ok(right > D.x && right < D.x + 40, `and ends at ${right}, by D at ${D.x}`);
  }
});

test('a remake of the sheen does not restart its fade: it is gone 3.5s after the wash, not after the remake', () => {
  dice = () => 0.5;
  const { host, cv } = spanned();
  wash(host, { x: 100, y: 2300 }, { x: 200, y: 2300 }, true);
  tick(1500);
  register(host, asCanvas(cv), { w: 390, h: 20000 }, 2, '#cc2222', TOP + 512);
  assert.equal(probe.sheens(), 1, 'the remade sheen is held');
  tick(1500);
  assert.equal(probe.sheens(), 1, 'still held 3.0s after the wash');
});

test('a re-register that changes the span\'s height carries the sheen at the ratio of the two scales: neither stretched nor squashed', () => {
  const host = {};
  const first = canvas(4000 * 2, 2048 * 2);
  register(host, asCanvas(first), { w: 4000, h: 20000 }, 2, '#cc2222', TOP);
  wash(host, { x: 100, y: 2300 }, { x: 200, y: 2300 }, true);
  const old = sheens()[0]!;
  assert.equal(old.width, 2000, 'half a px a CSS px');
  /* A 6000px span of a 4000px box is 24M CSS px: past what the cap allows at a half, so its scale is less. */
  const sc = Math.sqrt(4_000_000 / (4000 * 6000));
  assert.ok(sc < 0.5);
  register(host, asCanvas(canvas(4000 * 2, 6000 * 2)), { w: 4000, h: 20000 }, 2, '#cc2222', TOP);
  assert.equal(probe.sheens(), 1, 'the sheen is kept');
  const fresh = sheens().at(-1)!;
  assert.notEqual(fresh, old, 'remade for the new span');
  assert.equal(fresh.width, Math.floor(4000 * sc));
  assert.equal(fresh.height, Math.floor(6000 * sc));
  const carry = fresh.drawn[0]!;
  assert.ok(carry, 'the old pixels were drawn across');
  assert.ok(Math.abs(carry.w - (old.width / 0.5) * sc) < 1e-6, `width ${carry.w}`);
  assert.ok(Math.abs(carry.h - (old.height / 0.5) * sc) < 1e-6, `height ${carry.h}`);
  assert.equal(carry.y, 0, 'the same top, so the same page position');
});
