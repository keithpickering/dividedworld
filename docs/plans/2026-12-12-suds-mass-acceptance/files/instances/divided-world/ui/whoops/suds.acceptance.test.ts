/**
 * Acceptance: the suds module draws the mass and the water (suds-mass plan, Task 4). node:test on a fake page: a
 * `document` whose createElement makes recording canvases and answers the motion setting, a requestAnimationFrame
 * stepped by hand, and a `performance.now` the test sets. A pass is one putImageData on a canvas the module made.
 */
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_LATHER, MAX_PARTS, MASS_BUDGET_MS, MASS_DENSITY, MASS_SAMPLES, probe, register, unregister, wash as washWith, type Kind } from '../../cards/whoops/suds.ts';

interface Draw { src: Cv; args: number[]; tf: number[] }
interface Put { img: { width: number; height: number; data: Uint8ClampedArray } }
interface Cv {
  width: number; height: number; filter?: string;
  ops: string[]; draws: Draw[]; puts: Put[]; tf: number[]; made: boolean;
  getContext(kind: string): unknown;
}
/** Canvases the module made (through document.createElement), kept for the whole file so one it holds on to is still counted. */
const allMade: Cv[] = [];
/** Every filter any canvas was given, in the file. */
const filtered: string[] = [];
let imageDataCalls = 0;

const canvas = (w = 800, h = 600): Cv => {
  const cv: Cv = {
    width: w, height: h, ops: [], draws: [], puts: [], tf: [1, 0, 0, 1, 0, 0], made: false,
    getContext() {
      if (ctx) return ctx;
      const stack: number[][] = [];
      const grad = { addColorStop() {} };
      const methods: Record<string, (...a: any[]) => unknown> = {
        setTransform: (...a: number[]) => { cv.tf = a; },
        resetTransform: () => { cv.tf = [1, 0, 0, 1, 0, 0]; },
        translate: (x: number, y: number) => { const t = cv.tf; cv.tf = [t[0]!, t[1]!, t[2]!, t[3]!, t[4]! + t[0]! * x + t[2]! * y, t[5]! + t[1]! * x + t[3]! * y]; },
        scale: (x: number, y: number) => { const t = cv.tf; cv.tf = [t[0]! * x, t[1]! * x, t[2]! * y, t[3]! * y, t[4]!, t[5]!]; },
        transform: (a: number, b: number, c: number, d: number, e: number, f: number) => { const t = cv.tf; cv.tf = [t[0]! * a + t[2]! * b, t[1]! * a + t[3]! * b, t[0]! * c + t[2]! * d, t[1]! * c + t[3]! * d, t[0]! * e + t[2]! * f + t[4]!, t[1]! * e + t[3]! * f + t[5]!]; },
        save: () => { stack.push(cv.tf); },
        restore: () => { cv.tf = stack.pop() ?? cv.tf; },
        drawImage: (src: Cv, ...args: number[]) => { cv.draws.push({ src, args, tf: cv.tf }); },
        putImageData: (img: Put['img']) => { cv.puts.push({ img }); },
        createImageData: (w: number, h: number) => { imageDataCalls++; return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
        getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        createRadialGradient: () => grad, createLinearGradient: () => grad, createConicGradient: () => grad,
        createPattern: () => ({}),
        measureText: () => ({ width: 0 }),
      };
      ctx = new Proxy({}, {
        get: (_t, name) => {
          if (typeof name !== 'string') return undefined;
          return (...a: unknown[]) => { cv.ops.push(name); return (methods[name] ?? (() => undefined))(...a); };
        },
        set: (_t, name, v) => { cv.ops.push(`set ${String(name)}`); if (name === 'filter' && v !== 'none' && v !== '') { cv.filter = v as string; filtered.push(String(v)); } return true; },
      });
      return ctx;
    },
  };
  let ctx: unknown;
  return cv;
};

let clock = 0;
let moving = false;
let pending = new Map<number, (t: number) => void>();
let nextId = 1;
let reduced = false;
const glob = globalThis as Record<string, unknown>;
const saved: Record<string, PropertyDescriptor | undefined> = {};
const set = (k: string, v: unknown) => { if (!(k in saved)) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: v }); };
const unset = (k: string) => { if (!(k in saved)) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); delete glob[k]; };

class FakeImageData {
  data: Uint8ClampedArray; width: number; height: number;
  constructor(data: Uint8ClampedArray, width: number, height: number) { this.data = data; this.width = width; this.height = height; }
}

/** One frame, `ms` later. */
const tick = (ms = 16) => {
  clock += ms;
  const run = [...pending.values()];
  pending = new Map();
  for (const f of run) f(clock);
};
const seed = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let dice: () => number = () => 0.5;
const wash = (host: object, from: { x: number; y: number }, to: { x: number; y: number }, overInk = true, gen: () => number = () => dice()) => washWith(host, from, to, overInk, gen);

beforeEach(() => {
  clock = 1000; moving = false; pending = new Map(); nextId = 1; reduced = false;
  set('document', {
    createElement: () => { const c = canvas(); c.made = true; allMade.push(c); return c; },
    documentElement: { getAttribute: () => (reduced ? 'reduce' : 'full') },
    defaultView: null,
  });
  set('requestAnimationFrame', (f: (t: number) => void) => { pending.set(nextId, f); return nextId++; });
  set('cancelAnimationFrame', (id: number) => { pending.delete(id); });
  set('performance', { now: () => { if (moving) clock += 7; return clock; } });
  set('ImageData', FakeImageData);
  dice = seed(7);
  probe.reset();
});
afterEach(() => {
  probe.reset();
  for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete glob[k]; delete saved[k]; }
});

const BOX = { w: 400, h: 300 };
const A = { x: 20, y: 100 }, B = { x: 180, y: 100 };
/** A host at `density` over a span of the box from `top`: the canvas is the span's size. */
const mount = (density = 2, top = 0, boxH = BOX.h) => {
  const host = {}, cv = canvas(BOX.w * density, BOX.h * density);
  register(host, cv as never, { w: BOX.w, h: boxH }, density, '#cc2222', top);
  return { host, cv };
};
/** The passes made so far (putImageData on a canvas the module made). */
const passes = () => allMade.reduce((n, c) => n + c.puts.length, 0);
const lastPut = () => { const c = allMade.filter((q) => q.puts.length > 0); return c.length === 0 ? null : c.flatMap((q) => q.puts).at(-1)!.img; };
/** Draws of a picture canvas (one that has been put on) onto the host's canvas. */
const pictureDraws = (cv: Cv) => cv.draws.filter((d) => d.src.made && d.src.puts.length > 0);
/** Where a draw lands on the host's canvas, in CSS px, from its transform and its arguments. */
const landing = (d: Draw, density: number) => {
  const a = d.args, n = a.length;
  const [dx, dy, dw, dh] = n === 2 ? [a[0]!, a[1]!, d.src.width, d.src.height] : n === 4 ? [a[0]!, a[1]!, a[2]!, a[3]!] : [a[4]!, a[5]!, a[6]!, a[7]!];
  const t = d.tf;
  return { x: (t[4]! + t[0]! * dx) / density, y: (t[5]! + t[3]! * dy) / density, w: (t[0]! * dw) / density, h: (t[3]! * dh) / density };
};

test('a wash of 160px over ink puts lather cells, bubbles and, over enough washes, drips and beads in the pool', () => {
  const { host } = mount();
  wash(host, A, B);
  assert.ok(probe.count('lather') >= 60, `${probe.count('lather')} lather cells`);
  assert.ok(probe.count('bubble') > 0, 'bubbles');
  for (let i = 0; i < 9; i++) wash(host, A, B);
  assert.ok(probe.count('drip') > 0, 'drips');
  assert.ok(probe.count('bead') > 0, 'beads');
  const kinds: Kind[] = ['bubble', 'lather', 'drip', 'bead', 'ring', 'spray'];
  assert.equal(probe.size(), kinds.reduce((n, k) => n + probe.count(k), 0), 'size() is everything the page holds');
});

test('lather never passes MAX_LATHER, other particles never pass MAX_PARTS, and at the cap a new wash\'s cells replace the oldest', () => {
  assert.equal(MAX_LATHER, 2400);
  assert.equal(MAX_PARTS, 900);
  const { host, cv } = mount();
  const others = () => (['bubble', 'drip', 'bead', 'ring', 'spray'] as Kind[]).reduce((n, k) => n + probe.count(k), 0);
  for (let i = 0; i < 60; i++) {
    wash(host, A, B);
    assert.ok(probe.count('lather') <= MAX_LATHER, `${probe.count('lather')} lather cells`);
    assert.ok(others() <= MAX_PARTS, `${others()} other particles`);
  }
  assert.equal(probe.count('lather'), MAX_LATHER, 'the cap is reached');
  for (let i = 0; i < 90; i++) { wash(host, A, B); assert.ok(others() <= MAX_PARTS); }
  assert.equal(others() > 0, true);
  assert.ok(probe.size() <= MAX_LATHER + MAX_PARTS);
  /* A new wash at the cap is not dropped: the mass drawn next reaches it. */
  const low = { x: 20, y: 250 }, lowEnd = { x: 180, y: 250 };
  wash(host, low, lowEnd);
  assert.equal(probe.count('lather'), MAX_LATHER);
  for (let i = 0; i < 4; i++) tick();
  const d = pictureDraws(cv).at(-1)!;
  assert.ok(d, 'the mass is drawn');
  const at = landing(d, 2);
  assert.ok(at.y <= 250 && at.y + at.h >= 250, `the picture spans y ${at.y} to ${at.y + at.h}, and the new wash is at 250`);
});

test('on the frame after a host\'s first wash there is one pass; over ten more frames, a wash before each, 4 to 6, and the picture is drawn onto the host\'s canvas once on every frame', () => {
  const { host, cv } = mount();
  const before = passes();
  wash(host, A, B);
  tick();
  assert.equal(passes() - before, 1, 'one pass on the first frame');
  const start = passes();
  for (let i = 0; i < 10; i++) {
    wash(host, A, B);
    const drawn = pictureDraws(cv).length;
    tick();
    assert.equal(pictureDraws(cv).length - drawn, 1, `frame ${i}: the picture canvas drawn onto the host's canvas once`);
  }
  const n = passes() - start;
  assert.ok(n >= 4 && n <= 6, `${n} passes over ten frames`);
});

test('a pass puts its picture with new ImageData where the global exists, and with createImageData where it does not', () => {
  for (const withGlobal of [true, false]) {
    probe.reset();
    if (!withGlobal) unset('ImageData');
    else set('ImageData', FakeImageData);
    const { host } = mount();
    const before = passes(), calls = imageDataCalls;
    wash(host, A, B);
    tick();
    assert.equal(passes() - before, 1, `a pass, ImageData global ${withGlobal}`);
    const img = lastPut()!;
    assert.ok(img.width > 100 && img.height > 20 && img.data.length >= img.width * img.height * 4);
    assert.ok(img.data.some((v) => v !== 0), 'the picture holds lather');
    if (withGlobal) assert.ok(img instanceof FakeImageData, 'built with new ImageData');
    else assert.ok(imageDataCalls > calls, 'built with createImageData');
    unregister(host);
  }
});

test('the picture lands where the wash was: for top 1000 and a wash at y 1100, within 60 CSS px of y 100', () => {
  const { host, cv } = mount(2, 1000, 3000);
  wash(host, { x: 20, y: 1100 }, { x: 180, y: 1100 });
  tick(); tick();
  const d = pictureDraws(cv).at(-1)!;
  assert.ok(d, 'the picture is drawn onto the host\'s canvas');
  const at = landing(d, 2);
  assert.ok(Math.abs(at.y + at.h / 2 - 100) <= 60, `drawn at y ${at.y} to ${at.y + at.h}`);
  assert.ok(Math.abs(at.x + at.w / 2 - 100) <= 60, `drawn at x ${at.x} to ${at.x + at.w}`);
});

test('a wash far outside the canvas\'s span makes no pass, and one in it does', () => {
  const { host } = mount(2, 1000, 3000);
  const before = passes();
  wash(host, { x: 20, y: 700 }, { x: 180, y: 700 });
  wash(host, { x: 20, y: 1600 }, { x: 180, y: 1600 });
  for (let i = 0; i < 6; i++) tick();
  assert.equal(passes() - before, 0, 'no pass for a wash 300px past the span');
  wash(host, { x: 20, y: 1100 }, { x: 180, y: 1100 });
  for (let i = 0; i < 6; i++) tick();
  assert.ok(passes() - before >= 1, 'a wash in the span makes one');
});

test('probe.masses() is 1 while a host has lather and 0 once its lather has all died', () => {
  const { host } = mount();
  assert.equal(probe.masses(), 0, 'nothing before a wash');
  wash(host, A, B);
  tick();
  assert.equal(probe.masses(), 1);
  for (let i = 0; i < 4; i++) tick();
  assert.equal(probe.masses(), 1, 'while it lives');
  for (let i = 0; i < 250; i++) tick(100);
  assert.equal(probe.count('lather'), 0, 'the lather has all died');
  assert.equal(probe.masses(), 0);
});

test('probe.masses() is 0 after a host unregisters, and the canvas of an unregistered host is never drawn on again', () => {
  const a = mount(), b = mount();
  wash(a.host, A, B); wash(b.host, A, B);
  tick(); tick();
  assert.equal(probe.masses(), 2);
  assert.ok(pictureDraws(a.cv).length > 0, 'the host was drawn on');
  unregister(a.host);
  assert.equal(probe.masses(), 1);
  const touched = a.cv.ops.length, bTouched = b.cv.ops.length;
  for (let i = 0; i < 20; i++) { wash(b.host, A, B); wash(a.host, A, B); tick(); }
  assert.equal(a.cv.ops.length, touched, 'the unregistered host\'s canvas was touched');
  assert.ok(b.cv.ops.length > bTouched, 'the other host goes on');
  unregister(b.host);
  assert.equal(probe.masses(), 0);
});

test('the mass is drawn at the host\'s density while passes are quick: slow() stays false through 40 passes, and a pass\'s picture for a 160px wash is over 250px wide', () => {
  assert.equal(MASS_DENSITY, 2);
  assert.equal(MASS_BUDGET_MS, 6);
  assert.equal(MASS_SAMPLES, 30);
  const { host } = mount(2);
  const start = passes();
  for (let i = 0; i < 400 && passes() - start < 40; i++) {
    wash(host, A, B);
    tick();
    assert.equal(probe.slow(), false, `slow after ${passes() - start} passes`);
  }
  assert.ok(passes() - start >= 40, 'forty passes were made');
  assert.ok(lastPut()!.width > 250, `a picture ${lastPut()!.width}px wide`);
});

test('when each read of the clock moves it 7ms, slow() is false after 29 passes and true after 30, stays true, and the picture is under 250px wide', () => {
  const { host } = mount(2);
  moving = true;
  const start = passes();
  let first = -1;
  for (let i = 0; i < 600 && passes() - start < 45; i++) {
    wash(host, A, B);
    tick();
    const n = passes() - start;
    if (n <= 29) assert.equal(probe.slow(), false, `slow after ${n} passes`);
    else { assert.equal(probe.slow(), true, `not slow after ${n} passes`); if (first < 0) first = start + n; }
    if (n === 30) assert.equal(probe.slow(), true);
  }
  assert.ok(passes() - start >= 45, 'passes were made');
  const after = allMade.flatMap((c) => c.puts).slice(start + 31);
  assert.ok(after.length > 5);
  for (const p of after) assert.ok(p.img.width < 250, `a picture ${p.img.width}px wide once slow`);
  assert.equal(probe.slow(), true);
});

test('30 fast passes and slow ones after leave slow() false, and the picture at the host\'s density', () => {
  const { host } = mount(2);
  const start = passes();
  for (let i = 0; i < 400 && passes() - start < 30; i++) { wash(host, A, B); tick(); }
  assert.ok(passes() - start >= 30);
  assert.equal(probe.slow(), false);
  moving = true;
  const mark = passes();
  for (let i = 0; i < 400 && passes() - mark < 20; i++) {
    wash(host, A, B);
    tick();
    assert.equal(probe.slow(), false, `slow after ${passes() - mark} slow passes`);
  }
  assert.ok(passes() - mark >= 20);
  assert.ok(lastPut()!.width > 250, `a picture ${lastPut()!.width}px wide`);
});

test('[holds] a wash draws only from the rnd it is handed: the same generator gives the same pool counts, and Math.random is never read', () => {
  const real = Math.random;
  let read = 0;
  Math.random = () => { read++; return 0.5; };
  try {
    const kinds: Kind[] = ['bubble', 'lather', 'drip', 'bead', 'ring', 'spray'];
    const suds = (gen: () => number) => {
      const { host } = mount();
      wash(host, A, B, true, gen);
      wash(host, B, { x: 190, y: 160 }, false, gen);
      const got = [probe.size(), ...kinds.map((k) => probe.count(k))];
      unregister(host);
      probe.reset();
      return got;
    };
    const first = suds(seed(11));
    assert.deepEqual(suds(seed(11)), first);
    assert.ok(first[0]! > 0);
    assert.equal(read, 0, 'Math.random was read');
  } finally { Math.random = real; }
});

test('[holds] under reduced motion nothing is spawned and no loop starts', () => {
  reduced = true;
  const { host } = mount();
  wash(host, A, B);
  assert.equal(probe.size(), 0);
  assert.equal(probe.running(), false);
  assert.equal(pending.size, 0);
});

test('[holds] a wash for a host that never registered does nothing', () => {
  wash({}, A, B);
  assert.equal(probe.size(), 0);
  assert.equal(probe.running(), false);
  assert.equal(pending.size, 0);
});

test('[holds] the loop stops when the pool and every sheen are empty, and starts again on the next wash', () => {
  const { host } = mount();
  wash(host, A, B);
  assert.equal(probe.running(), true);
  for (let i = 0; i < 200; i++) tick(100);
  assert.equal(probe.size(), 0);
  assert.equal(probe.sheens(), 0);
  assert.equal(probe.running(), false);
  assert.equal(pending.size, 0);
  wash(host, A, B);
  assert.equal(probe.running(), true);
  assert.ok(probe.size() > 0);
});

test('[holds] a very long move spawns no more than a 400px one does', () => {
  const sizeOf = (to: number) => {
    const { host } = mount();
    wash(host, { x: 0, y: 100 }, { x: to, y: 100 }, true, seed(5));
    const n = probe.size();
    unregister(host);
    probe.reset();
    return n;
  };
  const edge = sizeOf(400), far = sizeOf(20_000);
  assert.ok(edge > 0);
  assert.ok(far <= edge, `${far} for 20,000px against ${edge} for 400px`);
});

/* Last, so that it holds everything the file's scenarios did: no canvas the module makes is given a filter. */
test('no canvas the module makes is given a filter', () => {
  const { host, cv } = mount();
  for (let i = 0; i < 12; i++) { wash(host, A, B); tick(); }
  for (let i = 0; i < 100; i++) tick(100);
  assert.ok(pictureDraws(cv).length > 0, 'the scenario drew a mass');
  assert.ok(allMade.length > 0, 'and made canvases');
  assert.deepEqual(filtered, []);
  for (const c of allMade) assert.equal(c.filter, undefined);
});
