/**
 * A drawing that arrives on a post's wall is sprayed on (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1). jsdom has no layout, canvas
 * or frames, so those are stood in for: the content area has a size, the post is in view, and each frame is run by hand with its own time.
 */
import { act, screen } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { FRESH_MS, SPRAY_MS } from './arrival.ts';
import { Effect } from './Effect.tsx';

type Props = ComponentProps<typeof Effect>;
type Surface = NonNullable<Props['surface']>;
type SurfaceAct = NonNullable<Surface['acts']>[number];

const BOX = { w: 600, h: 400 };
const FRAME = 16;

let clock = 1000;
let next = 1;
let queued = new Map<number, FrameRequestCallback>();
let reduced = false;
let onScreen = true;
let visible = true;
let observers = new Set<{ readonly report: () => void }>();

/** A 2D context that takes any call and draws nothing. */
function context(canvas: HTMLCanvasElement) {
  const values: Record<string | symbol, unknown> = { canvas };
  const noop = () => ({ addColorStop: () => {}, width: 0 });
  return new Proxy(values, {
    get: (t, k) => (k in t ? t[k] : k === 'createImageData' || k === 'getImageData'
      ? (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) })
      : noop),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}
/* Off the screen is just below it (jsdom's is 768 px tall): within a screen of it, so an observer with that margin still counts the post. */
const rect = () => { const y = onScreen ? 0 : 900; return { x: 0, y, top: y, left: 0, right: BOX.w, bottom: y + BOX.h, width: BOX.w, height: BOX.h, toJSON: () => ({}) } as DOMRect; };

beforeEach(() => {
  clock = 1000; next = 1; queued = new Map(); reduced = false; onScreen = true; visible = true; observers = new Set();
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (visible ? 'visible' : 'hidden'));
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => !visible);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { const id = next++; queued.set(id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queued.delete(id); });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduced-motion'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));
  vi.stubGlobal('IntersectionObserver', class {
    private readonly targets = new Set<Element>();
    private readonly margin: boolean;
    constructor(private readonly tell: IntersectionObserverCallback, options?: IntersectionObserverInit) { this.margin = parseFloat(options?.rootMargin ?? '0') > 0; }
    report = () => {
      const entries = [...this.targets].map((target) => ({ target, isIntersecting: onScreen || this.margin, intersectionRatio: onScreen || this.margin ? 1 : 0, boundingClientRect: rect(), intersectionRect: rect(), rootBounds: rect(), time: clock }));
      if (entries.length > 0) this.tell(entries, this as unknown as IntersectionObserver);
    };
    observe(target: Element) { this.targets.add(target); observers.add(this); this.report(); }
    unobserve(target: Element) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); observers.delete(this); }
    takeRecords() { return []; }
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(rect);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) { return context(this) as never; });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList?.contains('kb-act-main') ? BOX.w : 0; });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList?.contains('kb-act-main') ? BOX.h : 0; });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  try { localStorage.clear(); } catch { /* none here */ }
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
});

/** One frame: the clock moves, the timers that are due run, and each waiting frame callback is given this frame's time. */
function frame() {
  act(() => {
    clock += FRAME;
    vi.advanceTimersByTime(FRAME);
    const run = [...queued.values()];
    queued.clear();
    for (const cb of run) cb(clock);
  });
}
const frames = (n: number) => { for (let i = 0; i < n; i++) frame(); };

/** The post comes onto the screen or leaves it, and every observer of it is told. */
const scrollTo = (on: boolean) => act(() => { onScreen = on; for (const o of [...observers]) o.report(); });
/** The document is shown or hidden, and says so. */
const show = (on: boolean) => act(() => { visible = on; document.dispatchEvent(new Event('visibilitychange')); });

const draw = (id: string, character: string, y: number): SurfaceAct => ({
  id, kind: 'draw', character, createdAt: '2026-10-29T21:06:00.000Z',
  payload: { box: { w: 40, h: 26.7 }, groups: [{ at: [0.5, y], anchor: { kind: 'box' }, unit: 'em', strokes: [{ can: 'red', cap: 'fat', points: [[-10, 0], [10, 0]] }] }] },
} as unknown as SurfaceAct);
const FIRST = [draw('first', 'someone-else', 0.25)];

type Given = { readonly acts: readonly SurfaceAct[] | null; readonly covered: boolean; readonly landing: Props['landing'] };

/**
 * The effect on a post whose wall can be given more drawings, covered, or landed; `reader` signs a player in, with one character. `unread`
 * mounts it before the wall's Acts have arrived, and `phase` with a landing under way.
 */
async function mount(o: { readonly reader?: boolean; readonly unread?: boolean; readonly phase?: 'covered' | 'opened' } = {}) {
  const fake = buildWorld();
  let own = '';
  let boot: Awaited<ReturnType<typeof fake.boot>> | undefined;
  if (o.reader) {
    const account = fake.seed.account('ana');
    own = fake.seed.character(account, 'Ana Face', 'face');
    fake.signInAs(account);
    boot = await fake.boot();
  }
  const surface = { covered: 500, most: 4000, near: () => {}, draw: async () => ({ ok: false, error: 'no' }), wash: async () => ({ ok: false, error: 'no' }) };
  const holdLandings = vi.fn();
  const props = {
    post: { id: 'post-1', character: 'someone', kind: 'post', thread: 't', payload: {}, currentPayload: {}, targetActId: null, seq: 41, createdAt: '2026-10-29T21:14:00.000Z', editedAt: null, shownEditedAt: null },
    plays: [{ id: 'play-g', card: 'graffiti', layer: 1, caster: 'caster-1', message: '', config: {}, playedAt: '2026-10-29T21:05:00.000Z', post: 'post-1' }],
    states: {}, released: new Set(), written: new Map(), tally: null, reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
    show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, holdScreen: () => {}, holdLandings, marks: null, wallet: null,
    nameOf: () => 'A character', ink: { claim: () => () => {}, topAt: () => false }, children: <p>The post&apos;s words.</p>,
  } as unknown as Props;
  const landingOf = (phase: 'covered' | 'opened' | null) => (phase ? { play: 'play-g', phase } : undefined) as Props['landing'];
  let give: (change: Partial<Given>) => void = () => {};
  function Wall() {
    const [given, set] = useState<Given>({ acts: o.unread ? null : FIRST, covered: false, landing: landingOf(o.phase ?? null) });
    give = (change) => set((was) => ({ ...was, ...change }));
    return <div className="kb-act-main" data-kb-content-area><Effect {...props} covered={given.covered} {...(given.landing ? { landing: given.landing } : {})} surface={{ ...surface, acts: given.acts } as unknown as Surface} /></div>;
  }
  const world = renderIn(fake, <Wall />, boot ? { boot } : {});
  const root = () => world.container.querySelector('[data-kb-graffiti]') as HTMLElement;
  const change = (c: Partial<Given>) => { act(() => { give(c); }); };
  frames(3);
  return {
    ...world, own, root, holdLandings,
    add: (...more: SurfaceAct[]) => change({ acts: [...FIRST, ...more] }),
    arrive: () => change({ acts: FIRST }),
    cover: (covered: boolean) => change({ covered }),
    land: (phase: 'covered' | 'opened' | null) => change({ landing: landingOf(phase) }),
    spraying: () => root().getAttribute('data-kb-spraying'),
    can: () => document.querySelector('[data-kb-spray-can]'),
  };
}

/** Runs past the whole spray and says what was ever set. */
function watch(w: Awaited<ReturnType<typeof mount>>) {
  const set: unknown[] = [];
  const look = () => { if (w.spraying() !== null || w.can() !== null) set.push([w.spraying(), w.can()?.tagName]); };
  look();
  for (let i = 0; i < Math.ceil(SPRAY_MS / FRAME) + 4; i++) { frame(); look(); }
  return set;
}

/** Frames enough for one drawing to go on, and a few more. */
const ONE = Math.ceil(SPRAY_MS / FRAME) + 4;

/** A drawing going on as `id`: its id and the can within two frames, the can there while it goes on, and both gone when it is done. */
function sprayedThrough(w: Awaited<ReturnType<typeof mount>>, id: string) {
  frames(2);
  expect(w.spraying()).toBe(id);
  for (let i = 2; i < Math.floor(SPRAY_MS / FRAME) - 2; i++) {
    expect(w.spraying()).toBe(id);
    expect(w.can()).not.toBeNull();
    frame();
  }
  frames(8);
  expect(w.spraying()).toBeNull();
  expect(w.can()).toBeNull();
}

describe('the spray-on, on a post', () => {
  test('[holds] a wall\'s first drawings are up, with no spraying and no can', async () => {
    const w = await mount();
    expect(watch(w)).toEqual([]);
  });

  test('[holds] under reduced motion a drawing that arrives is neither sprayed nor given a can', async () => {
    reduced = true;
    const w = await mount();
    w.add(draw('second', 'someone-else', 0.75));
    expect(watch(w)).toEqual([]);
  });

  test('another character\'s drawing is sprayed on with a can, and both are gone when it is done', async () => {
    const w = await mount();
    w.add(draw('second', 'another', 0.75));
    sprayedThrough(w, 'second');
  });

  test('[holds] the reader\'s own drawing is neither sprayed nor given a can', async () => {
    const w = await mount({ reader: true });
    /* The reader is in, with a character to draw as. */
    expect(w.container.querySelector('button.kb-graffiti-draw')).not.toBeNull();
    w.add(draw('mine', w.own, 0.75));
    expect(watch(w)).toEqual([]);
  });

  test('two drawings added at once go on one after the other, the older first', async () => {
    const w = await mount();
    w.add(draw('second', 'another', 0.5), draw('third', 'another', 0.75));
    frames(2);
    expect(w.spraying()).toBe('second');
    const ids: string[] = [];
    for (let i = 0; i < 2 * Math.ceil(SPRAY_MS / FRAME) + 6; i++) {
      const id = w.spraying();
      if (id !== null && ids.at(-1) !== id) ids.push(id);
      expect(document.querySelectorAll('[data-kb-spray-can]').length).toBeLessThanOrEqual(1);
      frame();
    }
    expect(ids).toEqual(['second', 'third']);
    expect(w.spraying()).toBeNull();
    expect(w.can()).toBeNull();
  });

  /** A drawing half way on. */
  function halfway(w: Awaited<ReturnType<typeof mount>>) {
    w.add(draw('second', 'another', 0.75));
    frames(Math.floor(SPRAY_MS / 2 / FRAME));
    expect(w.spraying()).toBe('second');
    expect(w.can()).not.toBeNull();
  }
  /** Both gone within two frames of what ended it. */
  function ended(w: Awaited<ReturnType<typeof mount>>) {
    frames(2);
    expect(w.spraying()).toBeNull();
    expect(w.can()).toBeNull();
  }

  test('a post covered part way through ends the spray, and uncovering it does not bring it back', async () => {
    const w = await mount();
    halfway(w);
    w.cover(true);
    ended(w);
    w.cover(false);
    expect(watch(w)).toEqual([]);
  });

  test('a post that leaves the screen part way through ends the spray, and coming back does not bring it back', async () => {
    const w = await mount();
    halfway(w);
    scrollTo(false);
    ended(w);
    scrollTo(true);
    expect(watch(w)).toEqual([]);
  });

  test('a document hidden part way through ends the spray, and showing it does not bring it back', async () => {
    const w = await mount();
    halfway(w);
    show(false);
    ended(w);
    show(true);
    expect(watch(w)).toEqual([]);
  });

  test('opening draw mode part way through ends the spray, and leaving it does not bring it back', async () => {
    const w = await mount({ reader: true });
    halfway(w);
    act(() => { (w.container.querySelector('button.kb-graffiti-draw') as HTMLButtonElement).click(); });
    expect(w.root().getAttribute('data-kb-drawing')).toBe('true');
    ended(w);
    act(() => { screen.getByRole('button', { name: 'Cancel' }).click(); });
    expect(w.root().getAttribute('data-kb-drawing')).toBeNull();
    expect(watch(w)).toEqual([]);
  });

  test('a landing card\'s first drawing waits for the landing to open, then is sprayed on', async () => {
    const w = await mount({ phase: 'covered' });
    expect(watch(w)).toEqual([]);
    w.land('opened');
    for (let i = 0; i < 2 && w.spraying() === null; i++) frame();
    expect(w.spraying()).toBe('first');
    /* By the time it goes on, the post's next landing has been held back. */
    expect(w.holdLandings.mock.calls).toContainEqual([true]);
    sprayedThrough(w, 'first');
    expect(w.holdLandings.mock.calls.at(-1)).toEqual([false]);
  });

  test('[holds] a landing that is covered and then absent, never opened, sprays nothing then or after', async () => {
    const w = await mount({ phase: 'covered' });
    expect(watch(w)).toEqual([]);
    w.land(null);
    expect(watch(w)).toEqual([]);
  });

  test('[holds] a wall already read, landed on with no new drawing, sprays nothing', async () => {
    const w = await mount();
    w.land('covered');
    expect(watch(w)).toEqual([]);
    w.land('opened');
    expect(watch(w)).toEqual([]);
  });

  test('a drawing added under a covered landing waits for it to open, and is then sprayed on alone', async () => {
    const w = await mount();
    w.land('covered');
    w.add(draw('second', 'another', 0.75));
    expect(watch(w)).toEqual([]);
    w.land('opened');
    frames(2);
    const ids: string[] = [];
    for (let i = 0; i < 2 * ONE; i++) {
      const id = w.spraying();
      if (id !== null && ids.at(-1) !== id) ids.push(id);
      if (i < Math.floor(SPRAY_MS / FRAME) - 4) expect(w.can()).not.toBeNull();
      frame();
    }
    expect(ids).toEqual(['second']);
    expect(w.spraying()).toBeNull();
    expect(w.can()).toBeNull();
  });

  test('a wall first read while its landing is opened is sprayed on', async () => {
    const w = await mount({ unread: true, phase: 'opened' });
    w.arrive();
    sprayedThrough(w, 'first');
  });

  test('a wall first read within FRESH_MS of when its landing was last opened is sprayed on', async () => {
    const w = await mount({ unread: true, phase: 'opened' });
    /* The count starts when `opened` was last there, not when it came. */
    frames(Math.ceil((FRESH_MS + 500) / FRAME));
    w.land(null);
    frames(Math.floor(FRESH_MS / 2 / FRAME));
    w.arrive();
    sprayedThrough(w, 'first');
  });

  test('[holds] a wall first read longer than FRESH_MS after its landing was last opened is up at once', async () => {
    const w = await mount({ unread: true, phase: 'opened' });
    frames(Math.ceil((FRESH_MS + 500) / FRAME));
    w.land(null);
    frames(Math.ceil((FRESH_MS + 500) / FRAME));
    w.arrive();
    expect(watch(w)).toEqual([]);
  });

  test('[holds] a drawing that arrives while the post is off the screen is up at once', async () => {
    onScreen = false;
    const w = await mount();
    w.add(draw('second', 'another', 0.75));
    expect(watch(w)).toEqual([]);
  });

  test('[holds] a drawing that arrives while the document is hidden is up at once', async () => {
    visible = false;
    const w = await mount();
    w.add(draw('second', 'another', 0.75));
    expect(watch(w)).toEqual([]);
  });

  test('[holds] a drawing that arrives while the reader is in draw mode is up at once', async () => {
    const w = await mount({ reader: true });
    act(() => { (w.container.querySelector('button.kb-graffiti-draw') as HTMLButtonElement).click(); });
    frames(3);
    expect(w.root().getAttribute('data-kb-drawing')).toBe('true');
    w.add(draw('second', 'another', 0.75));
    expect(watch(w)).toEqual([]);
  });
});
