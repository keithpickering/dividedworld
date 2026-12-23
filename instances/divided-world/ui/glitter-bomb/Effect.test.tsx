/**
 * Glitter Bomb's effect on the flakes (docs/plans/2026-11-06-shine-plan.md, Task 10; the design's sections 2, 3, 5, 6 and 8): the
 * character's posts glitter while the card is up. Three canvases go around the words: under them the settled flakes unlit, painted
 * only when what they depend on changes, and over that what the light changes; over the words the burst; none takes the pointer; the burst fires once per mount, once its post has been framed with its burst
 * point in the clear view for 300 ms, and never under reduced motion; the flakes are seeded from public ids and this mount's own
 * draw; a post out of view gives its flakes back and builds them again, the same, landed, when it returns. The flakes themselves are the engine's (their tests are there); here the engine's functions
 * are spies over the real ones, so what the Effect hands them and when is what is read.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render as renderPlain, type RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { seededChance, type Chance } from '../../../../engine/ui/chance.ts';
import { KayfaProvider, type Kayfa } from '../../../../engine/ui/context.tsx';
import { light as pageLight } from '../../../../engine/ui/shine/light.ts';
import { probe, SPAN_MARGIN } from '../../../../engine/ui/shine/loop.ts';
import { boardStoryIds } from '../../../../e2e/board-stories.ts';

const spies = vi.hoisted(() => ({ clingOver: vi.fn(), clingRegister: vi.fn(), clingUnregister: vi.fn() }));
vi.mock('../../../../engine/ui/shine/flakes.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../../engine/ui/shine/flakes.ts')>();
  return {
    ...real,
    makeFlakes: vi.fn(real.makeFlakes),
    burst: vi.fn(real.burst),
    stepBurst: vi.fn(real.stepBurst),
    drawBurst: vi.fn(real.drawBurst),
    release: vi.fn(real.release),
    landAll: vi.fn(real.landAll),
    dropLoose: vi.fn(real.dropLoose),
    cling: {
      ...real.cling,
      register: (host: HTMLElement, options: unknown) => { spies.clingRegister(host, options); return () => spies.clingUnregister(host); },
      over: spies.clingOver,
    },
  };
});
vi.mock('../../../../engine/ui/shine/band.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../../engine/ui/shine/band.ts')>();
  return { ...real, bandFor: vi.fn(() => ({ lo: 0.59, hi: 1, board: 'light', bright: false })) };
});
vi.mock('../../../../engine/ui/cards/framed.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../../engine/ui/cards/framed.ts')>();
  return { ...real, watchFramed: vi.fn(real.watchFramed) };
});
import { bandFor } from '../../../../engine/ui/shine/band.ts';
import { watchFramed } from '../../../../engine/ui/cards/framed.ts';
import * as flakesModule from '../../../../engine/ui/shine/flakes.ts';
import { GLITTER_GLINT, GLITTER_HOLO, GLITTER_INKS, GlitterBombEffect } from './Effect.tsx';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { useGround, type GroundNow } from '../../../../engine/ui/cards/ground.tsx';

const makeFlakes = vi.mocked(flakesModule.makeFlakes);
const burst = vi.mocked(flakesModule.burst);
const drawBurst = vi.mocked(flakesModule.drawBurst);
const release = vi.mocked(flakesModule.release);
const landAll = vi.mocked(flakesModule.landAll);
const dropLoose = vi.mocked(flakesModule.dropLoose);

/* The effect reads its draws from the context's chance: a fresh seeded one for each test, so a test that wants a different seed sets this. */
let chance: Chance = seededChance('glitter-test');
const withChance = ({ children }: { children: ReactNode }) => <KayfaProvider value={{ chance } as unknown as Kayfa}>{children}</KayfaProvider>;
const render = (ui: ReactElement, options?: RenderOptions) => renderPlain(ui, { wrapper: withChance, ...options });

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p: string) => fs.readFileSync(path.resolve(here, p), 'utf8');

const post: Act = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-11-01T12:00:00Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null };
const play: CardPlay = { id: 'g1', card: 'glitter-bomb', layer: 1, caster: 'c2', message: '', config: {}, playedAt: '2026-11-01T12:00:00Z', post: 'p1', reach: 'character', on: 'c1', ends: '2099-01-01T00:00:00Z' };
const props = (kept = false): EffectProps => ({
  covered: false,
  post, plays: [play], states: {}, released: new Set(), written: new Map(), tally: null, reader: { author: false, caster: false }, place: 'thread', reach: 'character', still: false, moment: null, ...(kept ? { kept: true as const } : {}),
  show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, ink: NO_INK, holdScreen: () => {}, holdLandings: () => {}, marks: null, save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
  children: <p data-kb-words>Hello there.</p>,
});
/* A play's moment, as the engine hands it: its own clock, and spies on everything that would save, release or count a view. */
const moment = () => ({ save: vi.fn(async () => ({ ok: false as const, error: 'no' })), release: vi.fn(async () => ({ ok: false as const, error: 'no' })), followed: vi.fn() });
const inMoment = (spy = moment()): EffectProps => ({ ...props(), moment: { at: Date.parse('2026-11-01T12:30:00Z') }, ...spy });
const box = () => document.querySelector('[data-kb-glitter]') as HTMLElement;
/* The settled flakes' surface is portaled into the `ground` band's slot and the burst's canvas into the `air` band's, of the content area (or of the host where there is none): found in the document, not under the host. */
const surfaceEl = () => document.querySelector('.dw-glitter-surface') as HTMLElement;
const under = () => document.querySelector('canvas.dw-glitter-under') as HTMLCanvasElement;
const flash = () => document.querySelector('canvas.dw-glitter-flash') as HTMLCanvasElement;
const over = () => document.querySelector('canvas.dw-glitter-over') as HTMLCanvasElement;

let queue = new Map<number, FrameRequestCallback>();
let nextId = 1;
const flush = (t: number) => { const run = [...queue.values()]; queue.clear(); for (const cb of run) cb(t); };
const frames = (n: number, from = 0, step = 16) => { for (let i = 1; i <= n; i++) flush(from + i * step); };
let observers: { cb: IntersectionObserverCallback; seen: Set<Element>; opts?: IntersectionObserverInit }[] = [];
class FakeObserver {
  readonly entry = { cb: undefined as unknown as IntersectionObserverCallback, seen: new Set<Element>(), opts: undefined as IntersectionObserverInit | undefined };
  constructor(cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) { this.entry.cb = cb; this.entry.opts = opts; observers.push(this.entry); }
  observe(el: Element) { this.entry.seen.add(el); }
  unobserve(el: Element) { this.entry.seen.delete(el); }
  disconnect() { this.entry.seen.clear(); }
  takeRecords() { return []; }
}
/** The loop's observer watches the post's canvas; the burst's is the engine's shared framed watch (no options), which watches the content area. */
const isLoop = (el: Element) => el instanceof HTMLCanvasElement;
const isArea = (el: Element) => !isLoop(el) && !el.classList.contains('dw-glitter-origin');
const burstWatch = () => observers.filter((o) => [...o.seen].some(isArea));
/** The post comes into view with `ratio` of it showing (0 is out of view): the loop's observer hears it, not the burst's. */
const see = (ratio: number) => act(() => {
  for (const o of observers) for (const el of o.seen) if (isLoop(el)) o.cb([{ target: el, isIntersecting: ratio > 0, intersectionRatio: ratio } as unknown as IntersectionObserverEntry], o as unknown as IntersectionObserver);
});
/* Where the content area and the burst point stand in the window, in px from its top: the fake's rects, which the framed watch measures against the clear view. */
let areaTop = 0;
let spotTop = 10;
/** Everything the burst watches, except the loop's canvas, is in the window (`true`) or out of it, as the engine's shared watch hears it; the rects it then measures stand as `areaTop` and `spotTop` say. */
const aim = (on: boolean) => act(() => {
  for (const o of observers) for (const el of o.seen) if (!isLoop(el)) o.cb([{ target: el, isIntersecting: on, intersectionRatio: on ? 1 : 0 } as unknown as IntersectionObserverEntry], o as unknown as IntersectionObserver);
});
/** The page scrolls: the engine's page listener asks for a frame, and the frame measures. */
const scrolled = (at: number) => { act(() => { window.dispatchEvent(new Event('scroll')); flush(at); }); };
/** The post in view, framed with its burst point in the clear view, held long enough: the burst fires on the frames from `from`. */
const fire = (from = 0) => { see(1); aim(true); frames(22, from); };
let resizes: { cb: () => void; watching: Set<Element> }[] = [];
class FakeResize {
  readonly entry = { cb: undefined as unknown as () => void, watching: new Set<Element>() };
  constructor(cb: () => void) { this.entry.cb = cb; resizes.push(this.entry); }
  observe(el: Element) { this.entry.watching.add(el); }
  unobserve(el: Element) { this.entry.watching.delete(el); }
  disconnect() { this.entry.watching.clear(); }
}
let size = { w: 300, h: 120 };

/* A canvas context that takes any call, so the engine's real drawing runs. */
const gradient = { addColorStop: () => {} };
const ctx = new Proxy({} as Record<string, unknown>, {
  get: (t, k: string) => (k in t ? t[k] : typeof k === 'string' && k.startsWith('create') ? () => gradient : () => {}),
  set: (t, k: string, v) => { t[k] = v; return true; },
});

beforeEach(() => {
  queue = new Map(); nextId = 1; observers = []; resizes = []; size = { w: 300, h: 120 }; areaTop = 0; spotTop = 10;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { const id = nextId++; queue.set(id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queue.delete(id); });
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  vi.stubGlobal('ResizeObserver', FakeResize);
  vi.stubGlobal('devicePixelRatio', 1);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('dw-glitter-origin')) return { x: 0, y: spotTop, left: 0, top: spotTop, right: 1, bottom: spotTop + 1, width: 1, height: 1, toJSON: () => ({}) };
    return { x: 0, y: areaTop, left: 0, top: areaTop, right: size.w, bottom: areaTop + size.h, width: size.w, height: size.h, toJSON: () => ({}) };
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as never);
  document.documentElement.setAttribute('data-kb-motion', 'full');
  document.documentElement.removeAttribute('data-kb-mode');
  document.documentElement.removeAttribute('data-kb-effects');
  vi.mocked(bandFor).mockReset();
  vi.mocked(bandFor).mockImplementation(() => ({ lo: 0.59, hi: 1, board: 'light', bright: false }));
  chance = seededChance('glitter-test');
  for (const f of [makeFlakes, burst, drawBurst, release, landAll, dropLoose, flakesModule.stepBurst as ReturnType<typeof vi.fn>]) f.mockClear();
  Object.values(spies).forEach((s) => s.mockClear());
  flakesModule.burstProbe.reset();
});
afterEach(() => {
  cleanup();
  probe.reset(); pageLight.reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-kb-motion');
  document.documentElement.removeAttribute('data-kb-mode');
  document.documentElement.removeAttribute('data-kb-effects');
});

const lastFlakes = () => makeFlakes.mock.results.at(-1)!.value as flakesModule.Flakes;

describe('Glitter Bomb', () => {
  test('the settled flakes are in the ground band of the content area and the falling flakes in its air band, each keyed by the play', () => {
    render(<div className="kb-act-main" data-kb-content-area><GlitterBombEffect {...props()} /></div>);
    const area = document.querySelector('.kb-act-main') as HTMLElement;
    const ground = area.querySelector(':scope > [data-kb-band="ground"]')!;
    const air = area.querySelector(':scope > [data-kb-band="air"]')!;
    expect(ground.contains(under()) && ground.contains(flash()) && ground.contains(surfaceEl().querySelector('.dw-glitter-origin'))).toBe(true);
    expect(air.contains(over())).toBe(true);
    expect(ground.contains(over()), 'the burst is not in the ground').toBe(false);
    expect(area.querySelectorAll('[data-kb-band]')).toHaveLength(2);
    expect(ground.querySelector('[data-kb-band-slot]')).toHaveAttribute('data-kb-play', props().plays[0]!.id);
    expect(box().querySelector('canvas'), 'nothing of it is left in the host').toBeNull();
  });

  test('unmounting gives both slots and both layers back', () => {
    const r = render(<div className="kb-act-main" data-kb-content-area><GlitterBombEffect {...props()} /></div>);
    expect(document.querySelectorAll('[data-kb-band]')).toHaveLength(2);
    r.unmount();
    expect(document.querySelector('[data-kb-band]')).toBeNull();
  });

  test('the layout: the base and the lit canvas below the words and the over canvas above them, hidden from assistive tech, none taking the pointer', () => {
    render(<GlitterBombEffect {...props()} />);
    expect(box().querySelector('[data-kb-words]')).toHaveTextContent('Hello there.');
    for (const c of [under(), flash(), over()]) expect(c).toHaveAttribute('aria-hidden', 'true');
    const css = read('glitter.css').replace(/\/\*[\s\S]*?\*\//gu, '');
    /* Every block whose selector list names the class, together. */
    const rule = (selector: string) => [...css.matchAll(/([^{}]+)\{([^}]*)\}/gu)].filter(([, sel]) => sel!.split(',').some((x) => x.trim() === selector)).map(([, , body]) => body).join(';');
    const z = (selector: string) => Number(/z-index:\s*(-?\d+)/u.exec(rule(selector))?.[1]);
    for (const s of ['.dw-glitter-under', '.dw-glitter-flash', '.dw-glitter-over']) {
      expect(rule(s), s).toMatch(/pointer-events:\s*none/u);
      expect(rule(s), s).toMatch(/position:\s*absolute/u);
      /* Their order against the words and each other is their bands', so no z-index between bands is set on them. */
      expect(rule(s), s).not.toMatch(/z-index/u);
    }
    expect(z('.dw-glitter-words')).toBe(1);
    /* The same order in the document: the settled flakes' layer (the `ground` band, the host's first child where there is no area) before the words, the burst's (`air`) after them; the old layer and its alpha are gone. */
    const order = [...box().children].map((el) => el.getAttribute('data-kb-band') ?? el.className);
    expect(order).toEqual(['ground', 'dw-glitter-words', 'air']);
    expect([...surfaceEl().children].map((el) => el.className)).toEqual(['dw-glitter-under', 'dw-glitter-flash', 'dw-glitter-origin']);
    expect(surfaceEl().closest('[data-kb-band]')).toHaveAttribute('data-kb-band', 'ground');
    expect(over().closest('[data-kb-band]')).toHaveAttribute('data-kb-band', 'air');
    /* The point the burst watches takes no pointer and is hidden from assistive tech. */
    expect(surfaceEl().querySelector('.dw-glitter-origin')).toHaveAttribute('aria-hidden', 'true');
    expect(rule('.dw-glitter-origin')).toMatch(/pointer-events:\s*none/u);
    expect(rule('.dw-glitter-surface')).toMatch(/pointer-events:\s*none/u);
    expect(rule('.dw-glitter-surface')).not.toMatch(/z-index/u);
    expect(box().querySelector('.dw-glint, .dw-glitter-sparkle')).toBeNull();
    expect(css).not.toMatch(/twinkle|opacity/u);
  });

  test('the inks are the seven rainbow inks then silver three times, and the glint is a #rrggbb', () => {
    expect(GLITTER_INKS).toEqual(['#ff3b4a', '#ff9a2e', '#ffd23f', '#3ddc6b', '#2fd6ff', '#4a6bff', '#b65cff', '#dfe4ec', '#dfe4ec', '#dfe4ec']);
    expect(GLITTER_HOLO).toBe(7);
    expect(GLITTER_GLINT).toMatch(/^#[0-9a-f]{6}$/u);
  });

  test('the seed is public ids, the play and the post, then a draw of this mount\'s own, so each load bursts from its own spot', () => {
    render(<GlitterBombEffect {...props()} />);
    see(1);
    frames(2);
    expect(makeFlakes).toHaveBeenCalledTimes(1);
    const opts = makeFlakes.mock.calls[0]![0];
    expect(opts.seed).toMatch(/^g1:p1:[0-9a-z]+$/u);
    const first = lastFlakes().origin;
    cleanup();
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(2, 100);
    expect(makeFlakes.mock.calls[1]![0].seed).not.toBe(opts.seed);
    expect(lastFlakes().origin).not.toEqual(first);
    /* A play's moment draws a seed of its own per mount, like a live post. */
    cleanup();
    render(<GlitterBombEffect {...inMoment()} />);
    expect(makeFlakes.mock.calls.at(-1)![0].seed).toMatch(/^g1:p1:[0-9a-z]+$/u);
    expect(opts.inks).toEqual(GLITTER_INKS);
    expect(opts.holo).toBe(GLITTER_HOLO);
    expect(opts.glint).toBe(GLITTER_GLINT);
    expect(read('Effect.tsx')).not.toMatch(/\.character|\.caster|owner|\.on\b/u);
    /* The seed carries no character id: with the draw pinned, it is the public ids and the draw, and nothing else. The draw itself is
       base 36 and may spell "c1" or "c2" by chance (issue #1460), so it is pinned here, to a value that does, rather than matched against. */
    cleanup();
    const draw = parseInt('c1c2', 36);
    chance = seededChance('glitter-test', [draw]);
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(2);
    expect(makeFlakes.mock.calls.at(-1)![0].seed).toBe('g1:p1:c1c2');
  });

  test('the flakes sit settled until the post has been framed with its burst point in the clear view for 300 ms; then it fires, once per mount', () => {
    render(<GlitterBombEffect {...props()} />);
    see(0.2);
    frames(3);
    const first = lastFlakes();
    expect(burst).not.toHaveBeenCalled();
    /* The post is in view, but not yet framed with its burst point in the clear view. */
    see(1);
    frames(30, 100);
    expect(first.fired).toBe(false);
    /* It is framed and leaves before 300 ms: a scroll that only passes it fires nothing. */
    aim(true); frames(10, 1000); aim(false); frames(30, 1200);
    expect(first.fired).toBe(false);
    /* It stays: the burst goes off 300 ms later by the loop's clock, and not before. */
    aim(true);
    frames(18, 2000);
    expect(first.fired).toBe(false);
    frames(3, 2288);
    expect(burst.mock.calls.filter(([f]) => f === first)).toHaveLength(1);
    expect(first.fired).toBe(true);
    expect(first.flying).toBeGreaterThan(0);
    frames(10, 2400);
    expect(drawBurst).toHaveBeenCalled();
    /* It lands, and leaving and coming back does not fire it a second time. */
    frames(140, 2600);
    expect(first.flying).toBe(0);
    see(0.1); see(0.9); aim(true); frames(30, 6000);
    expect(burst.mock.calls.filter(([f]) => f === first)).toHaveLength(1);
    expect(burst.mock.calls.filter(([f]) => f !== first && f.flying > 0)).toHaveLength(0);
  });

  test('a covered post in view bursts nothing, under reduced motion too; uncovered, it arms and bursts once as if it had just scrolled in', () => {
    const view = render(<GlitterBombEffect {...props()} covered />);
    see(1); aim(true); frames(30);
    expect(burst.mock.calls.length, 'no burst while covered').toBe(0);
    document.documentElement.setAttribute('data-kb-motion', 'reduced');
    frames(30, 600);
    expect(burst.mock.calls.length, 'reduced motion places the flakes at once, but not under a curtain').toBe(0);
    document.documentElement.setAttribute('data-kb-motion', 'full');
    view.rerender(<GlitterBombEffect {...props()} covered={false} />);
    frames(10, 1000);
    expect(burst.mock.calls.length, 'the 300 ms wait starts at the opening, not before').toBe(0);
    frames(30, 1200);
    expect(burst.mock.calls.length).toBe(1);
  });

  test('a curtain shut while the burst is arming and opened again starts the 300 ms wait afresh: no burst on the opening frame', () => {
    const view = render(<GlitterBombEffect {...props()} />);
    see(1); aim(true); frames(10, 1000);
    expect(burst.mock.calls.length, 'arming, not yet 300 ms').toBe(0);
    view.rerender(<GlitterBombEffect {...props()} covered />);
    frames(10, 1200);
    view.rerender(<GlitterBombEffect {...props()} covered={false} />);
    frames(1, 1400);
    expect(burst.mock.calls.length, 'the old arming start is not carried across the curtain').toBe(0);
    frames(10, 1416);
    expect(burst.mock.calls.length, 'still inside the fresh 300 ms').toBe(0);
    frames(30, 1500);
    expect(burst.mock.calls.length).toBe(1);
  });

  test('the point the burst measures stands on the burst point, and the burst watches the content area', () => {
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(2);
    const spot = surfaceEl().querySelector<HTMLElement>('.dw-glitter-origin')!;
    const { origin } = lastFlakes();
    expect(spot.style.left).toBe(`${origin.x}px`);
    expect(spot.style.top).toBe(`${origin.y}px`);
    expect(burstWatch().length, 'the content area is watched').toBe(1);
    expect(observers.some((o) => o.seen.has(spot)), 'the spot is measured, not observed').toBe(false);
  });

  test('under reduced motion there is no burst: every flake is placed at once, and nothing is drawn over the words', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(<GlitterBombEffect {...props()} />);
    see(1);
    frames(3);
    const f = lastFlakes();
    expect(f.flying).toBe(0);
    expect(f.settled.length).toBe(f.total);
    expect(drawBurst).not.toHaveBeenCalled();
    expect(flakesModule.burstProbe.inFlight()).toBe(0);
  });

  test('a kept post (written in the play\'s week, loaded after it) is settled at once: no burst point watched, nothing over the words, while cling and the loop run as for any live post', () => {
    render(<GlitterBombEffect {...props(true)} />);
    see(1);
    frames(3);
    const f = lastFlakes();
    expect(f.flying).toBe(0);
    expect(f.settled.length).toBe(f.total);
    expect(landAll).toHaveBeenCalledWith(f);
    expect(burst).not.toHaveBeenCalled();
    expect(drawBurst).not.toHaveBeenCalled();
    expect(flakesModule.burstProbe.inFlight()).toBe(0);
    /* No burst point is watched (the loop's own observer is the only one). */
    expect(burstWatch()).toHaveLength(0);
    /* It still catches the cursor, and the loop draws the lit flakes. */
    expect(spies.clingRegister).toHaveBeenCalled();
    expect(spies.clingRegister.mock.calls.at(-1)![0]).toBe(surfaceEl());
    expect(probe.draws(box())).toBeGreaterThan(0);
    expect(over().width).toBe(0);
  });

  test('a rerender that sets kept on a mounted post builds nothing again and keeps its seed (the week ended while it was on screen)', () => {
    const r = render(<GlitterBombEffect {...props()} />);
    see(1);
    frames(2);
    const built = makeFlakes.mock.calls.length;
    const seed = makeFlakes.mock.calls[0]![0].seed;
    r.rerender(<GlitterBombEffect {...props(true)} />);
    frames(2, 100);
    expect(makeFlakes).toHaveBeenCalledTimes(built);
    expect(makeFlakes.mock.calls.at(-1)![0].seed).toBe(seed);
    expect(release).not.toHaveBeenCalled();
  });

  test('a stale still flag changes nothing: still true with no moment is the live effect, its burst arms at mid-view, cling registers and the seed is the per-mount one', () => {
    render(<GlitterBombEffect {...{ ...props(), still: true }} />);
    see(1);
    frames(3);
    const f = lastFlakes();
    expect(makeFlakes.mock.calls.at(-1)![0].seed).toMatch(/^g1:p1:[0-9a-z]+$/u);
    expect(burstWatch()).toHaveLength(1);
    expect(burst).not.toHaveBeenCalled();
    aim(true);
    frames(30, 100);
    expect(burst.mock.calls.filter(([x]) => x === f)).toHaveLength(1);
    expect(spies.clingRegister).toHaveBeenCalled();
    expect(probe.draws(box())).toBeGreaterThan(0);
  });

  test('a play\'s moment is the live effect: its burst arms when the origin is mid-view, the pointer picks glitter up, and save, release and met are never called', () => {
    const spy = moment();
    render(<GlitterBombEffect {...inMoment(spy)} />);
    see(1);
    frames(3);
    const f = lastFlakes();
    expect(burstWatch()).toHaveLength(1);
    expect(burst).not.toHaveBeenCalled();
    aim(true);
    frames(30, 100);
    expect(burst.mock.calls.filter(([x]) => x === f)).toHaveLength(1);
    expect(f.fired).toBe(true);
    frames(10, 600);
    expect(drawBurst).toHaveBeenCalled();
    expect(spies.clingRegister).toHaveBeenCalled();
    expect(spies.clingRegister.mock.calls.at(-1)![0]).toBe(surfaceEl());
    fireEvent.pointerMove(box(), { clientX: 10, clientY: 10, pointerType: 'mouse' });
    expect(spies.clingOver).toHaveBeenCalled();
    expect(probe.draws(box())).toBeGreaterThan(0);
    expect(spy.save).not.toHaveBeenCalled();
    expect(spy.release).not.toHaveBeenCalled();
    expect(spy.followed).not.toHaveBeenCalled();
  });

  test('the surface is sticky for cling, the host hands the pointer to it, and unmounting unregisters it, leaves the loop and drops the loose flakes', () => {
    const r = render(<GlitterBombEffect {...props()} />);
    see(1);
    frames(2);
    const el = box();
    /* What cling knows is the surface the glitter paints (the post's whole body in a thread, the host here, where there is none). */
    const face = el.querySelector<HTMLElement>('.dw-glitter-surface')!;
    expect(spies.clingRegister).toHaveBeenCalled();
    const [host, options] = spies.clingRegister.mock.calls.at(-1)! as [HTMLElement, { sticky?: boolean; flakes?: unknown }];
    expect(host).toBe(face);
    expect(options.sticky).toBe(true);
    expect(options.flakes).toBe(lastFlakes());
    /* The surface takes no pointer, so the pointer is over it as the element it covers: here the host (issue #399). */
    expect((options as { hit?: unknown }).hit).toBe(el);
    fireEvent.pointerMove(el, { clientX: 10, clientY: 10, pointerType: 'mouse' });
    expect(spies.clingOver).toHaveBeenCalledTimes(1);
    flakesModule.loose(face).push({ ...lastFlakes().settled[0]! });
    expect(flakesModule.loose(face)).toHaveLength(1);
    r.unmount();
    expect(spies.clingUnregister).toHaveBeenCalledWith(face);
    expect(flakesModule.loose(face)).toHaveLength(0);
    expect(dropLoose).toHaveBeenCalledWith(face);
    expect(release).toHaveBeenCalled();
    expect(observers.every((o) => o.seen.size === 0)).toBe(true);
    const drawsBefore = probe.draws(el);
    frames(5, 500);
    expect(probe.draws(el)).toBe(drawsBefore);
  });

  /* Issue #399: the surface takes no pointer and holds nothing a pointer hits, so cling is told the body it covers, where the pointer is. */
  test('in a thread the pointer is over the surface as the post\'s body, and a takeover that moves the host to another body tells cling', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 300 : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 120 : 0; });
    render(<div><div className="kb-act-main" data-kb-content-area data-n="1"><GlitterBombEffect {...props()} /></div><div className="kb-act-main" data-kb-content-area data-n="2" /></div>);
    see(1);
    frames(2);
    const face = surfaceEl();
    const [host, options] = spies.clingRegister.mock.calls.at(-1)! as [HTMLElement, { hit?: unknown }];
    expect(host).toBe(face);
    expect(options.hit).toBe(document.querySelector('.kb-act-main[data-n="1"]'));
    const second = document.querySelector<HTMLElement>('.kb-act-main[data-n="2"]')!;
    second.append(box());
    act(() => { for (const r of resizes) r.cb(); });
    expect(spies.clingUnregister).toHaveBeenCalledWith(face);
    const [again, moved] = spies.clingRegister.mock.calls.at(-1)! as [HTMLElement, { hit?: unknown; flakes?: unknown }];
    expect(again).toBe(face);
    expect(moved.hit).toBe(second);
    expect(moved.flakes).toBe(lastFlakes());
  });

  test('out of view the flakes are released and dropped, and a return builds them again from the seed, landed, with no second burst', () => {
    render(<GlitterBombEffect {...props()} />);
    fire();
    const first = lastFlakes();
    expect(first.fired).toBe(true);
    expect(first.flying).toBeGreaterThan(0);
    expect(flakesModule.burstProbe.inFlight()).toBeGreaterThan(0);
    see(0);
    expect(release).toHaveBeenCalledWith(first);
    expect(flakesModule.burstProbe.inFlight()).toBe(0);
    expect(spies.clingUnregister).toHaveBeenCalled();
    see(1);
    frames(3, 1000);
    expect(makeFlakes).toHaveBeenCalledTimes(2);
    const again = lastFlakes();
    expect(again).not.toBe(first);
    expect(again.flying).toBe(0);
    expect(again.settled.length).toBe(again.total);
    expect(again.total).toBe(first.total);
    expect(again.settled.map((x) => [x.x, x.y])).toEqual(expect.arrayContaining(first.settled.slice(0, 20).map((x) => [x.x, x.y])));
    expect(makeFlakes.mock.calls[1]![0].seed).toBe(makeFlakes.mock.calls[0]![0].seed);
    expect(landAll).toHaveBeenCalledWith(again);
    expect(burst.mock.calls.filter(([f]) => f === again)).toHaveLength(0);
    expect(flakesModule.burstProbe.inFlight()).toBe(0);
    expect((spies.clingRegister.mock.calls.at(-1)![1] as { flakes: unknown }).flakes).toBe(again);
  });
});

describe('Glitter Bomb holds its band and frees its canvases', () => {
  test('the base is painted when the board, the size or the settled count changes, never for a light that only moved; the lit layer every draw', async () => {
    const real = await vi.importActual<typeof import('../../../../engine/ui/shine/flakes.ts')>('../../../../engine/ui/shine/flakes.ts');
    const based: ReturnType<typeof vi.fn>[] = [], lit: ReturnType<typeof vi.fn>[] = [];
    makeFlakes.mockImplementation((o) => { const f = real.makeFlakes(o); based.push(vi.spyOn(f, 'drawBase')); lit.push(vi.spyOn(f, 'drawLit')); return f; });
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(200);
    expect(lastFlakes().flying, 'the burst has landed').toBe(0);
    const b = based.at(-1)!, l = lit.at(-1)!;
    const bases = b.mock.calls.length, lits = l.mock.calls.length;
    expect(bases).toBeGreaterThanOrEqual(1);
    /* The shimmer moves the light on every second frame. */
    frames(20, 4000);
    expect(l.mock.calls.length).toBeGreaterThanOrEqual(lits + 8);
    expect(b, 'a moving light paints no base').toHaveBeenCalledTimes(bases);
    vi.mocked(bandFor).mockImplementation(() => (document.documentElement.getAttribute('data-kb-mode') === 'dark' ? { lo: 0, hi: 0.048, board: 'dark', bright: false } : { lo: 0.59, hi: 1, board: 'light', bright: false }));
    await act(async () => { document.documentElement.setAttribute('data-kb-mode', 'dark'); await Promise.resolve(); });
    frames(2, 5000);
    expect(b, 'a board change paints the base again').toHaveBeenCalledTimes(bases + 1);
  });

  /* The host's refusal of a pickup, as cling asks it (flakes.ts `onMove`): the layer's own listener asks it of every move, so the host's `refuses` is the one place the check lives. */
  const refuses = (target: Element | null): boolean => (spies.clingRegister.mock.calls.at(-1)![1] as { refuses: (t: EventTarget | null) => boolean }).refuses(target);

  /* A spun thread's ORIGIN box (docs/plans/2026-11-15-origin-box-effects-design.md, sections 2, 4 and 6): the effect sits in the box's area,
     inside the opening post's body, which may hold a glitter host of its own. The nearest marked area is this one's. */
  describe("in the ORIGIN box, inside the opening post's body", () => {
    const rectOf = (w: number, h: number, left = 0, top = 0) => ({ x: left, y: top, left, top, right: left + w, bottom: top + h, width: w, height: h, toJSON: () => ({}) });
    const inBox = (lift: 'none' | 'around' = 'none') => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this.classList.contains('kb-act-main')) return rectOf(900, 700);
        if (this.classList.contains('kb-origin-area')) return rectOf(600, 300, 10, 40);
        return rectOf(300, 120, 20, 60);
      });
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 900 : this.classList.contains('kb-origin-area') ? 600 : 0; });
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 700 : this.classList.contains('kb-origin-area') ? 300 : 0; });
      const area = (
        <div className="kb-origin-area" data-kb-content-area>
          <p className="lifted" data-kb-over-ink>History</p>
          <GlitterBombEffect {...props()} place="origin" />
        </div>
      );
      render(<div className="kb-act-main" data-kb-content-area>{lift === 'around' ? <div className="kb-origin" data-kb-over-ink>{area}</div> : area}</div>);
      see(1);
      frames(2);
      return document.querySelector('.kb-origin-area') as HTMLElement;
    };

    test('the surface is placed over the area, not the outer body', () => {
      inBox();
      const face = surfaceEl();
      /* The surface lies in the ground band's slot, which fills the area's padding box: its own corner is the area's corner, at the area's size. */
      expect([face.style.left, face.style.top, face.style.width, face.style.height], 'the surface is the area box').toEqual(['0px', '0px', '600px', '300px']);
      expect(face.closest('[data-kb-band]')!.parentElement, 'in the ORIGIN box\'s area, not the opening post\'s body').toBe(document.querySelector('.kb-origin-area'));
    });

    test('the hit cling is given is the area, and with nested glitter hosts the nearest area is the one that answers', () => {
      const area = inBox();
      const options = spies.clingRegister.mock.calls.at(-1)![1] as { hit?: unknown };
      expect(options.hit, 'the hit is the area').toBe(area);
      expect(options.hit, 'not the opening post body').not.toBe(document.querySelector('.kb-act-main'));
    });

    test('a pointermove in a lifted element inside the area is ignored', () => {
      inBox();
      expect(refuses(document.querySelector('.lifted')), 'a lifted thing in the body is not glitter').toBe(true);
      expect(refuses(box()), 'the words in the area are heard').toBe(false);
    });

    test('a pointermove in a lifted element that contains the area (the box itself) is heard', () => {
      inBox('around');
      expect(refuses(box()), 'the box is lifted over the opening post, not over its own glitter').toBe(false);
    });
  });

  /* The opening post's glitter, with the ORIGIN box inside its body and no glitter of the box's own (design section 4): the box is lifted
     whole over the opening post's ink, so the pointermove the box's words bubble to the post's body is ignored there. */
  test("on the opening post's body, a pointermove in the ORIGIN box's words is ignored and one in its own words is heard", () => {
    /* A body with a size, so the host has flakes to lend and registers with cling. */
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 300 : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 120 : 0; });
    render(
      <div className="kb-act-main" data-kb-content-area>
        <GlitterBombEffect {...props()} />
        <div className="kb-origin" data-kb-over-ink>
          <div className="kb-origin-area" data-kb-content-area><p className="box-words">Inside the box.</p></div>
        </div>
      </div>,
    );
    see(1);
    frames(2);
    expect(refuses(document.querySelector('.box-words')), "the box's words are the box's, not the opening post's glitter").toBe(true);
    expect(refuses(document.querySelector('[data-kb-words]')), "the opening post's own words are heard").toBe(false);
  });

  /* Issue #304: a body bigger than the words is redrawn at a share of the rate (engine/ui/cards/body.ts `paintShare`), and the lit
     layer repaints only the flakes on the rows the loop says are on screen. */
  test('in a post body four times its words\' area, the glitter is redrawn at a quarter of the rate', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 300 : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 480 : 0; });
    const r = render(<div className="kb-act-main" data-kb-content-area><GlitterBombEffect {...props()} /></div>);
    expect(probe.share(box())).toBe(0.25);
    r.unmount();
    render(<GlitterBombEffect {...props()} />);
    expect(probe.share(box())).toBe(1);
  });

  test('the lit layer is handed the rows the loop says are on screen', async () => {
    const real = await vi.importActual<typeof import('../../../../engine/ui/shine/flakes.ts')>('../../../../engine/ui/shine/flakes.ts');
    const lit: ReturnType<typeof vi.fn>[] = [];
    makeFlakes.mockImplementation((o) => { const f = real.makeFlakes(o); lit.push(vi.spyOn(f, 'drawLit')); return f; });
    size = { w: 300, h: 2000 };
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(200);
    const calls = lit.flatMap((l) => l.mock.calls);
    const spans = calls.map((c) => c[6] ?? null).filter((x) => x !== null);
    expect(spans.length, 'some draws redraw a span').toBeGreaterThan(0);
    for (const x of spans) expect(x).toEqual({ top: 0, bottom: window.innerHeight + SPAN_MARGIN });
  });

  const boardChange = (mode: string) => act(async () => { document.documentElement.setAttribute('data-kb-mode', mode); await Promise.resolve(); });

  test('the band is read in setup and when the board changes, never per draw', async () => {
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(40);
    expect(probe.draws(box())).toBeGreaterThan(10);
    expect(vi.mocked(bandFor).mock.calls.length).toBeLessThanOrEqual(1);
    const before = vi.mocked(bandFor).mock.calls.length;
    const draws = probe.draws(box());
    await boardChange('dark');
    frames(10, 1000);
    expect(vi.mocked(bandFor).mock.calls.length).toBe(before + 1);
    expect(probe.draws(box())).toBeGreaterThan(draws);
  });

  /* Brighter effects (docs/plans/2026-11-08-brighter-effects-design.md): the mark on the root makes the band bright, and a change of it redraws. */
  const brightMock = () => vi.mocked(bandFor).mockImplementation(() => (document.documentElement.getAttribute('data-kb-effects') === 'bright' ? { lo: 0, hi: 1, board: 'light', bright: true } : { lo: 0.59, hi: 1, board: 'light', bright: false }));
  const effectsChange = (on: boolean) => act(async () => { if (on) document.documentElement.setAttribute('data-kb-effects', 'bright'); else document.documentElement.removeAttribute('data-kb-effects'); await Promise.resolve(); });

  test('marked, the flakes are drawn with a bright band; when the mark changes the post is read again and redrawn with the other band', async () => {
    brightMock();
    const real = await vi.importActual<typeof import('../../../../engine/ui/shine/flakes.ts')>('../../../../engine/ui/shine/flakes.ts');
    const lit: ReturnType<typeof vi.fn>[] = [];
    makeFlakes.mockImplementation((o) => { const f = real.makeFlakes(o); lit.push(vi.spyOn(f, 'drawLit')); return f; });
    document.documentElement.setAttribute('data-kb-effects', 'bright');
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(10);
    expect(lit.at(-1)!.mock.calls.at(-1)![2]).toMatchObject({ bright: true });
    const reads = vi.mocked(bandFor).mock.calls.length;
    await effectsChange(false);
    frames(10, 1000);
    expect(vi.mocked(bandFor).mock.calls.length).toBe(reads + 1);
    expect(lit.at(-1)!.mock.calls.at(-1)![2]).toMatchObject({ bright: false });
    await effectsChange(true);
    frames(10, 2000);
    expect(lit.at(-1)!.mock.calls.at(-1)![2]).toMatchObject({ bright: true });
  });

  test('the mark is watched beside the board\'s mode, and an unrelated root change reads no band', async () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    render(<GlitterBombEffect {...props()} />);
    const mine = observe.mock.calls.find(([, o]) => (o as MutationObserverInit | undefined)?.attributeFilter?.includes('data-kb-mode'));
    expect((mine![1] as MutationObserverInit).attributeFilter).toEqual(['data-kb-mode', 'data-kb-effects']);
    see(1); frames(3);
    const reads = vi.mocked(bandFor).mock.calls.length;
    await act(async () => { document.documentElement.setAttribute('data-kb-text', '2'); await Promise.resolve(); });
    expect(vi.mocked(bandFor).mock.calls.length).toBe(reads);
    document.documentElement.removeAttribute('data-kb-text');
  });

  test('the stylesheet gives the words the firmer halo only under the mark', () => {
    const css = read('glitter.css').replace(/\/\*[\s\S]*?\*\//gu, '');
    expect(css).toMatch(/:root\[data-kb-effects="bright"\]\s+\.dw-glitter-words\s*\{[^}]*text-shadow:\s*0 0 1px var\(--kb-bg\),\s*0 0 2px var\(--kb-bg\),\s*0 0 3px var\(--kb-bg\),\s*0 0 6px var\(--kb-bg\),\s*0 0 10px var\(--kb-bg\)/u);
  });

  test('a band that could not be read is tried again at the board change, not on every draw, and nothing is drawn meanwhile', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(bandFor).mockImplementation(() => { throw new Error('not a hex color'); });
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(10);
    expect(makeFlakes).not.toHaveBeenCalled();
    expect(vi.mocked(bandFor).mock.calls.length).toBeLessThanOrEqual(1);
    vi.mocked(bandFor).mockImplementation(() => ({ lo: 0.59, hi: 1, board: 'light', bright: false }));
    await boardChange('dark');
    frames(5, 500);
    expect(makeFlakes).toHaveBeenCalledTimes(1);
  });

  test('a moment redraws when the board changes, with one more read, like a live post', async () => {
    render(<GlitterBombEffect {...inMoment()} />);
    see(1); frames(2);
    const before = vi.mocked(bandFor).mock.calls.length;
    await boardChange('dark');
    expect(vi.mocked(bandFor).mock.calls.length).toBe(before + 1);
  });

  test('an unmount mid-burst lets the flakes go, drops the over canvas and the cling registration, and the next mount fires its own burst', () => {
    const r = render(<GlitterBombEffect {...props()} />);
    fire(100);
    const first = lastFlakes();
    const canvasOver = over();
    const face = surfaceEl();
    expect(first.flying).toBeGreaterThan(0);
    expect(canvasOver.width).toBe(300);
    r.unmount();
    expect(release).toHaveBeenCalledWith(first);
    expect(first.flying).toBe(0);
    expect(spies.clingUnregister).toHaveBeenCalledWith(face);
    expect(document.contains(canvasOver)).toBe(false);
    expect(flakesModule.burstProbe.inFlight()).toBe(0);
    render(<GlitterBombEffect {...props()} />);
    fire(2000);
    const second = lastFlakes();
    expect(second).not.toBe(first);
    expect(burst.mock.calls.filter(([f]) => f === second)).toHaveLength(1);
    expect(second.flying).toBeGreaterThan(0);
    expect(over().width).toBe(300);
  });

  test('the box is measured by getBoundingClientRect, fractions included, and the backing store is round(box x density)', () => {
    size = { w: 300.4, h: 119.6 };
    vi.stubGlobal('devicePixelRatio', 1.5);
    render(<GlitterBombEffect {...props()} />);
    for (const c of [under(), flash()]) {
      expect(c.width).toBe(Math.round(300.4 * 1.5));
      expect(c.height).toBe(Math.round(119.6 * 1.5));
    }
    see(1); frames(2);
    expect(makeFlakes.mock.calls[0]![0].box).toEqual({ w: 300.4, h: 119.6 });
  });

  test('the over canvas is sized only while a burst runs, zeroed when it ends', () => {
    render(<GlitterBombEffect {...props()} />);
    expect(over().width).toBe(0);
    see(0.2); frames(3);
    expect(over().width).toBe(0);
    fire(100);
    expect(lastFlakes().flying).toBeGreaterThan(0);
    expect(over().width).toBe(300);
    expect(over().height).toBe(120);
    frames(160, 600);
    expect(lastFlakes().flying).toBe(0);
    expect(over().width).toBe(0);
    expect(over().height).toBe(0);
    expect(under().width).toBe(300);
  });

  test('out of view every backing store is freed, and the return sizes the canvases under the words again (the over one only if a burst runs)', () => {
    render(<GlitterBombEffect {...props()} />);
    fire();
    expect(under().width).toBe(300);
    expect(flash().width).toBe(300);
    expect(over().width).toBe(300);
    see(0);
    for (const c of [under(), flash(), over()]) { expect(c.width).toBe(0); expect(c.height).toBe(0); }
    frames(4, 100);
    see(1); frames(3, 1000);
    for (const c of [under(), flash()]) { expect(c.width).toBe(300); expect(c.height).toBe(120); }
    expect(over().width).toBe(0);
  });

  test('a resize while out of view keeps the backing stores freed, and the return sizes to the new box', () => {
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(3);
    see(0);
    size = { w: 200, h: 80 };
    act(() => resizes[0]!.cb());
    expect(under().width).toBe(0);
    expect(flash().width).toBe(0);
    see(1); frames(3, 1000);
    for (const c of [under(), flash()]) { expect(c.width).toBe(200); expect(c.height).toBe(80); }
  });

  test('a resize repaints the under canvas at once with the held light and band, before any frame', async () => {
    const real = await vi.importActual<typeof import('../../../../engine/ui/shine/flakes.ts')>('../../../../engine/ui/shine/flakes.ts');
    const drawn: ReturnType<typeof vi.fn>[] = [];
    const based: ReturnType<typeof vi.fn>[] = [];
    makeFlakes.mockImplementation((o) => { const f = real.makeFlakes(o); drawn.push(vi.spyOn(f, 'drawLit')); based.push(vi.spyOn(f, 'drawBase')); return f; });
    render(<GlitterBombEffect {...props()} />);
    see(1); frames(3);
    const lastLight = drawn[0]!.mock.calls.at(-1)![1];
    const reads = vi.mocked(bandFor).mock.calls.length;
    size = { w: 200, h: 80 };
    act(() => resizes[0]!.cb());
    /* No frame has run: the resize cleared the canvas, so it is painted in the same task, from the held light and band. */
    expect(drawn).toHaveLength(2);
    expect(makeFlakes.mock.calls.at(-1)![0].box).toEqual({ w: 200, h: 80 });
    const call = drawn[1]!.mock.calls.at(-1)!;
    expect(call[1]).toEqual(lastLight);
    expect(call[2]).toEqual({ lo: 0.59, hi: 1, board: 'light', bright: false });
    expect(based[1]!).toHaveBeenCalledTimes(1);
    expect(under().width).toBe(200);
    expect(flash().width).toBe(200);
    expect(vi.mocked(bandFor).mock.calls.length).toBe(reads + 1);
  });

  test('a resize before anything was drawn has no light to repaint with, and waits for the loop', () => {
    render(<GlitterBombEffect {...props()} />);
    size = { w: 200, h: 80 };
    act(() => resizes[0]!.cb());
    expect(makeFlakes).not.toHaveBeenCalled();
  });

  test('the burst point in the view and the content area half shown: no burst, however long it waits', () => {
    render(<GlitterBombEffect {...props()} />);
    size = { w: 300, h: 200 };
    areaTop = -100; // 100 of 200 px show
    spotTop = 10;
    see(1); aim(true);
    frames(120);
    expect(burst).not.toHaveBeenCalled();
  });

  test('a post taller than the view, its burst point below the view: no burst until that part is scrolled into view, then 300 ms later', () => {
    render(<GlitterBombEffect {...props()} />);
    size = { w: 300, h: 2000 };
    areaTop = 0; // fills the whole view
    spotTop = 1500;
    see(1); aim(true);
    frames(60);
    expect(burst, 'the area fills the view, the spot is below it').not.toHaveBeenCalled();
    spotTop = 300;
    scrolled(1000);
    frames(18, 1000);
    expect(burst, 'not before 300 ms').not.toHaveBeenCalled();
    frames(3, 1288);
    expect(burst).toHaveBeenCalledTimes(1);
  });

  test('a short post wholly in view with its burst point in it: the burst goes off 300 ms later', () => {
    render(<GlitterBombEffect {...props()} />);
    areaTop = 100;
    spotTop = 110;
    see(1); aim(true);
    frames(18);
    expect(burst).not.toHaveBeenCalled();
    frames(3, 288);
    expect(burst).toHaveBeenCalledTimes(1);
  });

  test('a host moved under another content area is watched on the new one: a framed report there bursts 300 ms later', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 300 : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 120 : 0; });
    render(<div><div className="kb-act-main" data-kb-content-area data-n="1"><GlitterBombEffect {...props()} /></div><div className="kb-act-main" data-kb-content-area data-n="2" /></div>);
    const first = document.querySelector<HTMLElement>('.kb-act-main[data-n="1"]')!;
    const second = document.querySelector<HTMLElement>('.kb-act-main[data-n="2"]')!;
    see(1); frames(2);
    expect([...burstWatch().flatMap((o) => [...o.seen])]).toContain(first);
    second.append(box());
    act(() => { for (const r of resizes) r.cb(); });
    const watched = burstWatch().flatMap((o) => [...o.seen]);
    expect(watched, 'the area the host left is no longer watched').not.toContain(first);
    expect(watched, 'the area it moved under is').toContain(second);
    aim(true);
    frames(18, 100);
    expect(burst, 'not before 300 ms').not.toHaveBeenCalled();
    frames(3, 388);
    expect(burst).toHaveBeenCalledTimes(1);
  });

  test('the burst point is measured where the first draw places it: a post whose burst point lands below the view, with no scroll, does not burst', () => {
    /* The point stands at the post's middle (in view) until the first draw puts it at its seeded place, here far below the view. */
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      if (this.classList.contains('dw-glitter-origin')) {
        const top = (this as HTMLElement).style.top === '' ? 10 : 5000;
        return { x: 0, y: top, left: 0, top, right: 1, bottom: top + 1, width: 1, height: 1, toJSON: () => ({}) };
      }
      return { x: 0, y: 0, left: 0, top: 0, right: size.w, bottom: size.h, width: size.w, height: size.h, toJSON: () => ({}) };
    });
    render(<GlitterBombEffect {...props()} />);
    see(1); aim(true);
    frames(60);
    expect(surfaceEl().querySelector<HTMLElement>('.dw-glitter-origin')!.style.top).not.toBe('');
    expect(burst).not.toHaveBeenCalled();
  });

  test('a watch made again with the same answer does not restart the 300 ms wait', () => {
    render(<GlitterBombEffect {...props()} />);
    see(1); aim(true);
    frames(10); // framed since the first draw, at 16 ms
    /* Out of view and back: the flakes are built again, which places the burst point again and makes the watch again; it is framed still. */
    see(0); see(1);
    frames(8, 160);
    expect(burst, 'not before 300 ms from the first framing').not.toHaveBeenCalled();
    frames(2, 304);
    expect(burst).toHaveBeenCalledTimes(1);
  });

  test('the burst point\'s watch is made once at mount, on the content area with the burst point, not before the first setup is done', () => {
    vi.mocked(watchFramed).mockClear();
    render(<GlitterBombEffect {...props()} />);
    expect(watchFramed).toHaveBeenCalledTimes(1);
    expect(vi.mocked(watchFramed).mock.calls[0]![2]!.spot).toBe(document.querySelector('.dw-glitter-origin'));
  });

  describe('in a body drawn at a quarter of the rate, a draw waits for credit unless the burst point asks for one', () => {
    /* Runs frames one at a time until the host has just drawn, so the next frames are the credit's: three that draw nothing, the fourth drawing. */
    const justDrew = (): { host: HTMLElement; at: number } => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 300 : 0; });
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? 480 : 0; });
      render(<div className="kb-act-main" data-kb-content-area><GlitterBombEffect {...props()} /></div>);
      const host = box();
      see(1);
      let t = 0;
      frames(8, t, 16); t = 8 * 16;
      const seen = probe.draws(host);
      for (let i = 0; i < 12; i++) {
        t += 16;
        flush(t);
        if (probe.draws(host) > seen) return { host, at: t };
      }
      throw new Error('the host never drew');
    };

    test('framed: the next frame draws at once, without the credit', () => {
      const { host, at } = justDrew();
      const before = probe.draws(host);
      aim(true);
      flush(at + 16);
      expect(probe.draws(host) - before).toBe(1);
    });

    test('not framed: the next frame draws nothing, as the credit says', () => {
      const { host, at } = justDrew();
      const before = probe.draws(host);
      aim(false);
      flush(at + 16);
      expect(probe.draws(host) - before).toBe(0);
    });
  });

  test('once the burst has fired the burst point\'s watcher is stopped: no more of its callbacks are handled', () => {
    render(<GlitterBombEffect {...props()} />);
    const mine = burstWatch()[0]!;
    expect(mine.seen.size).toBe(1);
    fire();
    expect(burst).toHaveBeenCalledTimes(1);
    expect(mine.seen.size).toBe(0);
  });

  test('reduced motion turned on mid-burst lands what is in the air at rest and frees the over canvas', async () => {
    render(<GlitterBombEffect {...props()} />);
    fire();
    const f = lastFlakes();
    expect(f.flying).toBeGreaterThan(0);
    expect(over().width).toBe(300);
    await act(async () => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); await Promise.resolve(); });
    frames(3, 600);
    expect(release).toHaveBeenCalledWith(f);
    expect(f.flying).toBe(0);
    expect(f.settled.length).toBe(f.total);
    expect(flakesModule.burstProbe.inFlight()).toBe(0);
    expect(over().width).toBe(0);
    expect(over().height).toBe(0);
  });
});

describe('Glitter Bomb teardown', () => {
  test('unmounting disconnects the resize and mode observers and removes the color-scheme listener it added', () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    const queries = new Map<string, { addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn> }>();
    vi.stubGlobal('matchMedia', (q: string) => {
      if (!queries.has(q)) queries.set(q, { addEventListener: vi.fn(), removeEventListener: vi.fn() });
      return { matches: false, media: q, ...queries.get(q)! };
    });
    const r = render(<GlitterBombEffect {...props()} />);
    const scheme = queries.get('(prefers-color-scheme: dark)')!;
    expect(scheme.addEventListener).toHaveBeenCalledTimes(1);
    expect(resizes.reduce((n, o) => n + o.watching.size, 0)).toBe(1);
    const at = observe.mock.calls.findIndex(([, o]) => (o as MutationObserverInit | undefined)?.attributeFilter?.includes('data-kb-mode'));
    expect(at).toBeGreaterThanOrEqual(0);
    const mine = observe.mock.contexts[at];
    expect(disconnect.mock.contexts).not.toContain(mine);
    r.unmount();
    expect(disconnect.mock.contexts).toContain(mine);
    expect(resizes.every((o) => o.watching.size === 0)).toBe(true);
    expect(scheme.removeEventListener).toHaveBeenCalledTimes(1);
    expect(scheme.removeEventListener.mock.calls[0]).toEqual(scheme.addEventListener.mock.calls[0]);
  });

  test('a StrictMode mount (mount, cleanup, mount) leaves one registration, one resize watch, one burst-point watch and no leaked flakes', () => {
    const r = render(<StrictMode><GlitterBombEffect {...props()} /></StrictMode>);
    const host = box();
    expect(observers.reduce((n, o) => n + o.seen.size, 0)).toBe(2);
    expect(resizes.reduce((n, o) => n + o.watching.size, 0)).toBe(1);
    see(1); frames(3);
    expect(probe.draws(host)).toBeGreaterThanOrEqual(1);
    r.unmount();
    expect(observers.reduce((n, o) => n + o.seen.size, 0)).toBe(0);
    expect(resizes.reduce((n, o) => n + o.watching.size, 0)).toBe(0);
    expect(flakesModule.burstProbe.inFlight()).toBe(0);
    frames(3, 500);
    expect(probe.running()).toBe(false);
  });

  test('the story\'s window.__kbShineDraws hook is removed on unmount', async () => {
    const src = read('Glitter.board.stories.tsx');
    expect(src).toMatch(/window\.__kbShineDraws = /u);
    expect(src).toMatch(/delete window\.__kbShineDraws/u);
  });
});

describe('the board stories', () => {
  test('the story seeds its play before the page mounts (e2e/glitter.spec.ts proves the glitter shows)', () => {
    const src = read('Glitter.board.stories.tsx');
    expect(src).toMatch(/thread && ready \? <LoadedThread/u);
    expect(src).toMatch(/setReady\(true\)/u);
  });

  test('the Glitter Bomb stories show the light and the dark board, and the still one, and are listed', () => {
    const src = read('Glitter.board.stories.tsx');
    expect(src).toMatch(/title: 'Boards\/09 Glitter Bomb'/u);
    expect(src).toMatch(/export const Light: Story = \{[^}]*mode: 'light'/u);
    expect(src).toMatch(/export const Dark: Story = \{[^}]*mode: 'dark'/u);
    expect(src).toMatch(/export const Still: Story = \{[^}]*reduced: true/u);
    expect(src).toMatch(/export const Kept: Story = \{[^}]*kept: true/u);
    expect(src).toMatch(/data-kb-glitter/u);
    expect(boardStoryIds()).toEqual(expect.arrayContaining(['boards-09-glitter-bomb--light', 'boards-09-glitter-bomb--dark', 'boards-09-glitter-bomb--still', 'boards-09-glitter-bomb--kept']));
  });
});

/* Under Console Slog (`redrawn`) the glitter is the terminal's sparkle: no canvas is drawn, no flake is made, and the card's ground is given. */
describe('Glitter Bomb under a redrawn post', () => {
  const seen: GroundNow[] = [];
  const Probe = () => { seen.push(useGround()); return <p data-kb-words>Hello there.</p>; };
  const redrawn = (): EffectProps => ({ ...props(), redrawn: true, children: <Probe /> });
  beforeEach(() => { seen.length = 0; });

  test('it draws no canvas and makes no flakes, and the words are still drawn', () => {
    render(<GlitterBombEffect {...redrawn()} />);
    expect(box().querySelector('canvas')).toBeNull();
    expect(box().querySelector('.dw-glitter-words')).toHaveTextContent('Hello there.');
    fire();
    expect(makeFlakes).not.toHaveBeenCalled();
    expect(spies.clingRegister).not.toHaveBeenCalled();
  });

  test('it gives one sparkle of its glyphs and density, seeded the same for every render of the play, moving unless motion is reduced', () => {
    render(<GlitterBombEffect {...redrawn()} />);
    const first = seen.at(-1)!;
    expect(first.inks).toBeUndefined();
    expect(first.sparkles).toHaveLength(1);
    expect(first.sparkles[0]).toMatchObject({ glyphs: "*+.'", density: 0.025, still: false });
    expect(Number.isInteger(first.sparkles[0]!.seed)).toBe(true);
    cleanup(); seen.length = 0;
    render(<GlitterBombEffect {...redrawn()} />);
    expect(seen.at(-1)!.sparkles[0]!.seed).toBe(first.sparkles[0]!.seed);
  });

  test('reduced motion keeps the sparkle still', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(<GlitterBombEffect {...redrawn()} />);
    expect(seen.at(-1)!.sparkles[0]!.still).toBe(true);
  });

  test('not redrawn it gives no ground and draws its canvases as before', () => {
    render(<GlitterBombEffect {...props()} children={<Probe />} />);
    expect(seen.at(-1)!.sparkles).toEqual([]);
    expect(under()).not.toBeNull();
  });

  test('a release (redrawn to not redrawn on one mounted post) wires its canvases and builds its flakes', () => {
    const view = render(<GlitterBombEffect {...redrawn()} />);
    expect(makeFlakes).not.toHaveBeenCalled();
    view.rerender(<GlitterBombEffect {...props()} />);
    see(1);
    frames(2);
    expect(under()).not.toBeNull();
    expect(makeFlakes).toHaveBeenCalled();
  });
});

describe('the draw comes from the context\'s chance', () => {
  test('two mounts with chances seeded alike are given the same seed; another seed gives another', () => {
    const seedOf = (name: string): string => {
      makeFlakes.mockClear();
      chance = seededChance(name);
      const view = render(<GlitterBombEffect {...props()} />);
      see(1); frames(2);
      const seed = makeFlakes.mock.calls[0]![0].seed as string;
      view.unmount();
      return seed;
    };
    const a = seedOf('same');
    expect(a).toMatch(/^g1:p1:[0-9a-z]+$/u);
    expect(seedOf('same')).toBe(a);
    expect(seedOf('another')).not.toBe(a);
  });
});

/* A post opened from a fold is first measured while the fold swings its row, nearly edge on (thread/fold.tsx): the words' own box is read with the row laid flat, so the post is as sharp, and redrawn as often, as one with no fold (#2438). */
test('in a row a fold is turning, the sharpness and the rate follow the words\' own box, not the sliver it is drawn as', () => {
  const AREA = { w: 400, h: 200 }, OWN = { w: 400, h: 120 };
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(AREA.w);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(AREA.h);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const row = this.closest<HTMLElement>('[data-kb-post-row]');
    const h = (this.hasAttribute('data-kb-content-area') ? AREA.h : OWN.h) * (row && row.style.transform !== 'none' ? 0.05 : 1);
    return { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: h, width: 400, height: h, toJSON: () => ({}) };
  });
  render(<div data-kb-post-row="" style={{ transform: 'rotateX(-87deg)' }}><div data-kb-content-area=""><GlitterBombEffect {...props()} /></div></div>);
  expect(probe.share(box())).toBeCloseTo(0.6, 5);
  /* The square root of 0.6 of the area, at a density of 1. */
  expect(under().width).toBe(Math.round(400 * Math.sqrt(0.6)));
  expect(document.querySelector<HTMLElement>('[data-kb-post-row]')!.style.transform).toBe('rotateX(-87deg)');
});
