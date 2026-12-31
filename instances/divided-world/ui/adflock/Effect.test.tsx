/**
 * AdFlock's effect (docs/plans/2026-11-27-season-two-cards-plan.md, Task 11; design section 5), read as a reader gets it: the windows over a row and over a content area, each
 * decoy of the three, the call to action, dragging by the title bar and the arrow keys, and nothing at all while a cover is shut. The instance's ads are a mutable pool so that a test
 * deals exactly the ads it presses; jsdom has no layout, so the boxes are the ones `getBoundingClientRect` is told, by class.
 */
import { useState } from 'react';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROW_Z_BASE } from '../../../../engine/ui/thread/cover.tsx';
import { bodyOf } from '../../../../engine/ui/cards/body.ts';
import { seeded } from '../seeded.ts';
import { GONE_PX } from '../steel-chair/lid.ts';
import type { Ad } from './ads.ts';

/* The pool the effect deals from, set by each test; the real list is ads.ts's. */
const pool = vi.hoisted(() => ({ ads: [] as Ad[] }));
vi.mock('./ads.ts', async (original) => {
  const actual = await original<typeof import('./ads.ts')>();
  return { ...actual, get ADS() { return pool.ads; }, dealt: () => pool.ads };
});
/* A toy that presses the window's `setCta`, so a test sees the call to action relabeled and restored. */
vi.mock('./toys/index.ts', async () => {
  const { lazy } = await import('react');
  const Probe = ({ setCta, spawn, random, launch, still }: { setCta: (c: { words: string; press(): void } | null) => void; spawn: () => void; random: () => number; still: boolean; launch?: (from: DOMRect, draw: unknown, dir: 1 | -1) => void }) => {
    (window as { __toyStill?: boolean[] }).__toyStill = [...((window as { __toyStill?: boolean[] }).__toyStill ?? []), still];
    ((window as { __toySeen?: unknown[][] }).__toySeen ??= []).push([random, spawn, setCta]);
    return (
      <div className="dw-ad-stage">
        <button type="button" onClick={() => setCta({ words: 'Go there', press: () => { (window as { __toyPressed?: number }).__toyPressed = ((window as { __toyPressed?: number }).__toyPressed ?? 0) + 1; } })}>toy relabels</button>
        <button type="button" onClick={() => setCta(null)}>toy restores</button>
        <button type="button" onClick={spawn}>toy spawns</button>
        <button type="button" onClick={() => launch?.({ left: 40, top: 30, width: 50, height: 40, right: 90, bottom: 70, x: 40, y: 30, toJSON: () => ({}) } as DOMRect, null, 1)}>toy launches bare</button>
        <button type="button" onClick={() => { const f = (window as { __toyFrom?: { left: number; top: number } }).__toyFrom ?? { left: 40, top: 30 }; launch?.({ left: f.left, top: f.top, width: 50, height: 40, right: f.left + 50, bottom: f.top + 40, x: f.left, y: f.top, toJSON: () => ({}) } as DOMRect, <i data-flown="" />, (window as { __toyDir?: 1 | -1 }).__toyDir ?? 1); }}>toy launches</button>
      </div>
    );
  };
  const probe = lazy(async () => ({ default: Probe as never }));
  /* The keygen's is its own, used by the one test that watches a toy load. */
  const slow = lazy(async () => ({ default: Probe as never }));
  return { TOYS: { wiggler: probe, keygen: slow, catch: probe } };
});
/* `useSound` is faked and records each `loop(key, { id })` and what its handle is told, so a test sees the music start, follow the board and stop. */
const heard = vi.hoisted(() => ({ loops: [] as { key: string; id: string; gains: number[]; stops: number[] }[], plays: [] as { key: string; opts: Record<string, unknown> | undefined }[], warmed: [] as string[][] }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  const sound = {
    play: async (key: string, opts?: Record<string, unknown>) => { heard.plays.push({ key, opts }); return null; },
    caption() {},
    loop(key: string, o: { id: string }) {
      const l = { key, id: o.id, gains: [] as number[], stops: [] as number[] };
      heard.loops.push(l);
      return { setGain(g: number) { l.gains.push(g); }, setRate() {}, setTone() {}, stop(ms: number) { l.stops.push(ms); } };
    },
  };
  return { ...actual, useSound: () => sound, useWarmSounds: (keys: readonly string[] | undefined) => { heard.warmed.push([...(keys ?? [])]); } };
});
/* The framed watch is the engine's (its tests are there); here it is a fake that says framed at once, as a page with no IntersectionObserver does, until a test takes the say (`framing.auto` false) and gives it by `frame`. */
const framing = vi.hoisted(() => ({ auto: true, watched: [] as Element[], says: [] as ((framed: boolean) => void)[], stops: 0 }));
vi.mock('../../../../engine/ui/cards/framed.ts', () => ({
  watchFramed: (area: Element, say: (framed: boolean) => void) => {
    framing.watched.push(area);
    framing.says.push(say);
    if (framing.auto) say(true);
    return () => { framing.stops++; framing.says = framing.says.filter((x) => x !== say); };
  },
}));
import { AdFlock, AdFlockEffect, ToyOf } from './Effect.tsx';
import { MUSIC_FADE_MS, musicBoard } from './music.ts';
import { ALERT_GROUP, ALERT_VOICES, ALERTS, DODGE_RATE, LANDING_CAPTION, LANDING_MS, alertKey } from './sounds.ts';
import { ARRIVAL_GAP } from './arrival.ts';

const ad = (key: string, decoy: Ad['decoy'], extra: Partial<Ad> = {}): Ad => ({ key, look: 'classic', title: `Title ${key}`, art: '🎁', text: `Words of ${key}.`, cta: `Cta ${key}`, decoy, ...extra });
const post = { id: 'post-1', character: 'author', kind: 'post', thread: 't', payload: { body: 'Hello.' }, currentPayload: { body: 'Hello.' }, targetActId: null, seq: 1, createdAt: '2026-11-27T10:00:00.000Z', editedAt: null, shownEditedAt: null } as unknown as Act;
const SOFT = 16;
const CARDS = { 'adFlock.cover': 1.6, 'adFlock.most': 16, 'adFlock.overhang': 14, 'adFlock.spawns': 3 };

const propsOf = (views: (CardView | null)[], o: { covered?: boolean; moment?: { at: number } | null; followed?: () => void } = {}): EffectProps => ({
  post, plays: [], states: {}, released: new Set<string>(), written: new Map(), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: o.moment ?? null,
  show: (v: CardView | null) => { views.push(v); }, followed: o.followed ?? (() => {}), ink: NO_INK, holdScreen: () => {}, marks: null, save: async () => ({ ok: false as const, error: 'no' }), release: async () => ({ ok: false as const, error: 'no' }),
  nameOf: () => 'Spritey', give: async () => ({ ok: false as const, error: 'no' }), moreGifts: async () => {}, wallet: null, covered: o.covered ?? false, children: <p>Hello.</p>,
}) as unknown as EffectProps;

/* A row as the engine draws one: the grid, the post's content area with its words box, and the row's layer holding the effect (which is given no words). */
function Row({ props, klass = 'kb-act-grid', shut = false }: { props: EffectProps; klass?: 'kb-act-grid' | 'kb-origin-row'; shut?: boolean }) {
  return (
    <>
    {klass === 'kb-origin-row' && <p className="kb-origin-head">ORIGIN</p>}
    <div className={klass} data-kb-post-row="" hidden={shut}>
      <div data-kb-content-area><div data-kb-words-box><p>Hello.</p></div></div>
      <div className="kb-row-layer"><AdFlockEffect {...props} children={null} /></div>
    </div>
    </>
  );
}
const BOXES: Record<string, { left: number; top: number; width: number; height: number }> = {
  'kb-act-grid': { left: 0, top: 0, width: 988, height: 420 },
  'kb-words-box': { left: 150, top: 0, width: 838, height: 420 },
};
const rectOf = (el: Element) => {
  if (el.hasAttribute('data-nb')) { const top = 420 + Number(el.getAttribute('data-nb')); return { x: 0, y: top, left: 0, top, right: 988, bottom: top + 100, width: 988, height: 100, toJSON: () => ({}) }; }
  if (el.hasAttribute('data-col')) return { x: -14, y: 0, left: -14, top: 0, right: 1002, bottom: 900, width: 1016, height: 900, toJSON: () => ({}) };
  const key = el.classList.contains('kb-act-grid') || el.classList.contains('kb-origin-row') ? 'kb-act-grid' : el.hasAttribute('data-kb-words-box') || el.hasAttribute('data-kb-content-area') ? 'kb-words-box' : null;
  const b = key ? BOXES[key]! : { left: 0, top: 0, width: 300, height: 200 };
  return { x: b.left, y: b.top, left: b.left, top: b.top, right: b.left + b.width, bottom: b.top + b.height, width: b.width, height: b.height, toJSON: () => ({}) };
};

/* The row inside the post's article and the column, as the thread draws it, with a neighbor `gap` px below the row (none when null) and one above it (none when `above` is null). */
function Posted({ props, gap, above, shut }: { props: EffectProps; gap: number | null; above?: number | null; shut?: boolean }) {
  return (
    <div data-col>
      {above != null ? <article data-nb={-above - 100 - 420}><p>Above.</p></article> : null}
      <article><Row props={props} shut={shut} /></article>
      {gap !== null ? <article data-nb={gap}><p>Next.</p></article> : null}
    </div>
  );
}
const mountPosted = (gap: number | null, above: number | null = 20) => renderInWorld(<Posted props={propsOf([])} gap={gap} above={above} />, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });

const mountRow = (o: { views?: (CardView | null)[]; covered?: boolean; settings?: Record<string, number>; random?: () => number } = {}) =>
  renderInWorld(<Posted props={propsOf(o.views ?? [], { covered: o.covered })} gap={20} above={20} />, { settings: { cardSettings: { ...CARDS, ...o.settings } } as never, chance: { random: o.random ?? seeded('t'), seed: () => 0 } });
const mountArea = (o: { views?: (CardView | null)[]; covered?: boolean; moment?: { at: number } | null; followed?: () => void; settings?: Record<string, number> } = {}) =>
  renderInWorld(<AdFlockEffect {...propsOf(o.views ?? [], { covered: o.covered, moment: o.moment, followed: o.followed })} />, { settings: { cardSettings: { ...CARDS, ...o.settings } } as never, chance: { random: seeded('t'), seed: () => 0 } });

/* The windows as they are stacked, the top one last. Their order in the page is the order they were made in, whatever is raised (issue #2247). */
const windows = () => screen.queryAllByRole('dialog').sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex));
/* A flock arrives one window at a time (Task 5): a test that wants all of it takes fake timers before it mounts and lets them run. */
const settle = (): void => { act(() => { vi.advanceTimersByTime(60_000); }); };
const closeOf = (w: HTMLElement) => within(w).getAllByRole('button')[0]!;
const leftOf = (w: HTMLElement) => parseFloat(w.style.left);
const topOf = (w: HTMLElement) => parseFloat(w.style.top);

beforeEach(() => {
  pool.ads = [];
  heard.loops.length = 0;
  heard.plays.length = 0;
  heard.warmed.length = 0;
  framing.auto = true;
  framing.watched.length = 0;
  framing.says = [];
  framing.stops = 0;
  document.documentElement.setAttribute('data-kb-motion', 'full');
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return rectOf(this); });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AdFlock: the flock', () => {
  test('the windows are dealt over the words, not over the rest of the content area, and the effect says whether it is in a row', () => {
    pool.ads = [ad('a', null)];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return this.hasAttribute('data-kb-words-box') ? { ...rectOf(this), left: 700, width: 100, right: 800 } : rectOf(this); });
    const { unmount } = mountRow();
    /* A window's center is a quarter of the words' width from their middle at most (deal.ts), and the layer starts 14 px left of the row. */
    expect(Math.abs(leftOf(windows()[0]!) + 115 - 14 - 750)).toBeLessThanOrEqual(25);
    expect(document.querySelector('.dw-adflock')!.hasAttribute('data-dw-in-row')).toBe(true);
    unmount();
    mountArea();
    expect(document.querySelector('.dw-adflock')!.hasAttribute('data-dw-in-row')).toBe(false);
  });

  test('a load deals windows over the row, each a dialog labelled by its title, and the layer is the row plus the overhang, clipped', () => {
    pool.ads = [ad('a', null), ad('b', null), ad('c', null)];
    mountRow({ settings: { 'adFlock.cover': 0.5 } });
    const dialogs = windows();
    expect(dialogs.length).toBeGreaterThan(0);
    for (const w of dialogs) expect(w.getAttribute('aria-labelledby')).not.toBeNull();
    expect(screen.getByRole('dialog', { name: dialogs[0]!.querySelector('span')!.textContent! })).toBe(dialogs[0]);
    const layer = dialogs[0]!.parentElement!;
    expect(layer.style.left).toBe('-14px');
    expect(layer.style.top).toBe('-14px');
    expect(layer.style.width).toBe('1016px');
    expect(layer.style.height).toBe('448px');
    expect(getComputedStyle(layer).overflow).toBe('hidden');
    for (const w of dialogs) {
      expect(leftOf(w)).toBeGreaterThanOrEqual(0);
      expect(topOf(w)).toBeGreaterThanOrEqual(0);
      expect(leftOf(w) + 230).toBeLessThanOrEqual(1016);
    }
  });

  test('a window that is laid out taller than the layer is capped at its height and placed again from its measured size, so none stands past the layer', () => {
    const real = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return this.classList.contains('dw-ad') ? 700 : 0; } });
    try {
      pool.ads = [ad('a', null), ad('b', null), ad('c', null)];
      mountRow({ settings: { 'adFlock.cover': 0.5 } });
      const dialogs = windows();
      expect(dialogs.length).toBeGreaterThan(0);
      for (const w of dialogs) {
        expect(w.style.maxHeight, 'no window is taller than the layer (448 px)').toBe('448px');
        expect(topOf(w), 'a window taller than the layer is placed at its top, where its body scrolls').toBe(0);
      }
    } finally {
      if (real) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', real); else delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight;
    }
  });

  test('with a neighbor post 6 px below the layer stops at it, and a side with no neighbor post gets no overhang at all', () => {
    pool.ads = [ad('a', null), ad('b', null), ad('c', null)];
    mountPosted(6);
    let layer = windows()[0]!.parentElement!;
    expect(layer.style.top).toBe('-14px');
    expect(parseFloat(layer.style.height)).toBe(420 + 14 + 6);
    for (const w of windows()) expect(topOf(w) + 190).toBeLessThanOrEqual(420 + 14 + 6);
    cleanup();
    /* The last post: nothing below it but the page's own controls, so nothing hangs there. The first post's top is the same. */
    mountPosted(null, null);
    layer = windows()[0]!.parentElement!;
    expect(layer.style.top).toBe('0px');
    expect(parseFloat(layer.style.height)).toBe(420);
    for (const w of windows()) expect(topOf(w) + 190).toBeLessThanOrEqual(420);
  });

  test("a neighbor above takes its gap, and the sides take the column's room", () => {
    pool.ads = [ad('a', null)];
    renderInWorld(<Posted props={propsOf([])} gap={null} above={3} />, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });
    const layer = windows()[0]!.parentElement!;
    expect(layer.style.top).toBe('-3px');
    expect(layer.style.left).toBe('-14px');
  });

  test('a row with no article around it has no overhang anywhere', () => {
    pool.ads = [ad('a', null)];
    renderInWorld(<Row props={propsOf([])} />, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });
    const layer = windows()[0]!.parentElement!;
    expect([layer.style.left, layer.style.top, layer.style.width, layer.style.height]).toEqual(['0px', '0px', '988px', '420px']);
  });

  test.each([['a thread\'s row', 'kb-act-grid'], ['the ORIGIN box\'s row', 'kb-origin-row']] as const)('in %s the layer is the row plus the overhang, and the effect is not itself taken for a row', (_name, klass) => {
    pool.ads = [ad('a', null), ad('b', null)];
    renderInWorld(<article><Row props={propsOf([])} klass={klass} /></article>, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });
    const layer = windows()[0]!.parentElement!;
    expect(layer.style.width).toBe('988px');
    expect(layer.style.height).toBe('420px');
    /* The engine's row marker (`data-kb-post-row`, `rowOf`) is the row element's alone: the effect's root inside the layer must not carry it, or the row would be found as the effect. */
    expect(document.querySelectorAll('[data-kb-post-row]')).toHaveLength(1);
    expect(document.querySelector('[data-kb-post-row]')).toHaveClass(klass);
  });

  test('an ORIGIN box\'s row sits under its band: the layer starts at the row\'s top, with no overhang above, however much room the post has above', () => {
    pool.ads = [ad('a', null), ad('b', null)];
    renderInWorld(<div data-col><article data-nb={-120 - 100 - 420}><p>Above.</p></article><article><div className="kb-origin"><Row props={propsOf([])} klass="kb-origin-row" /></div></article></div>, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });
    const layer = windows()[0]!.parentElement!;
    expect(layer.style.top).toBe('0px');
    expect(layer.style.height).toBe('420px');
  });

  test('where the engine draws it around the words (the rewind\'s Present, Stick Around\'s view) it fills the content area and the words are still drawn', () => {
    pool.ads = [ad('a', null), ad('b', null)];
    mountArea();
    expect(screen.getByText('Hello.')).not.toBeNull();
    const layer = windows()[0]!.parentElement!;
    expect(layer.style.left).toBe('0px');
    expect(layer.style.width).toBe('300px');
    expect(layer.style.height).toBe('200px');
    expect(layer.style.overflow || getComputedStyle(layer).overflow).toBe('hidden');
  });

  test('a new mount deals again, and a second random another flock', () => {
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    const first = mountRow({ random: seeded('one') });
    const a = windows().map((w) => `${w.textContent}@${w.style.left},${w.style.top}`).join('|');
    first.unmount();
    mountRow({ random: seeded('two') });
    const b = windows().map((w) => `${w.textContent}@${w.style.left},${w.style.top}`).join('|');
    expect(a).not.toBe(b);
  });

  test('no more windows than the card allows', () => {
    vi.useFakeTimers();
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    mountRow({ settings: { 'adFlock.most': 3, 'adFlock.cover': 1.6 } });
    settle();
    expect(windows().length).toBe(3);
  });

  test('nothing renders while a cover is shut, and the flock is dealt once it opens', () => {
    pool.ads = [ad('a', null), ad('b', null)];
    const ctl: { set: (c: boolean) => void } = { set: () => {} };
    function Held() {
      const [covered, set] = useState(true);
      ctl.set = set;
      return <Posted props={propsOf([], { covered })} gap={20} above={20} />;
    }
    renderInWorld(<Held />, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });
    expect(windows()).toEqual([]);
    expect(screen.queryAllByRole('button')).toEqual([]);
    act(() => ctl.set(false));
    expect(windows().length).toBeGreaterThan(0);
  });

  test('the flock is dealt once: a window closed stays closed when the cover shuts and opens again', () => {
    vi.useFakeTimers();
    pool.ads = [ad('a', null), ad('b', null), ad('c', null)];
    const ctl: { set: (c: boolean) => void } = { set: () => {} };
    function Held() {
      const [covered, set] = useState(false);
      ctl.set = set;
      return <Posted props={propsOf([], { covered })} gap={20} above={20} />;
    }
    renderInWorld(<Held />, { settings: { cardSettings: { ...CARDS, 'adFlock.cover': 0.5 } } as never, chance: { random: seeded('t'), seed: () => 0 } });
    settle();
    const dealt = windows().length;
    expect(dealt).toBeGreaterThan(1);
    fireEvent.click(closeOf(windows()[0]!));
    act(() => ctl.set(true));
    act(() => ctl.set(false));
    expect(windows().length).toBe(dealt - 1);
  });

  test('a page with no row and a shut cover draws only the words', () => {
    pool.ads = [ad('a', null)];
    mountArea({ covered: true });
    expect(windows()).toEqual([]);
    expect(screen.getByText('Hello.')).not.toBeNull();
  });
});

describe('AdFlock: closing and the three decoys', () => {
  test("a plain ad's × closes it", () => {
    pool.ads = [ad('plain', null)];
    mountRow({ settings: { 'adFlock.most': 1 } });
    expect(windows().length).toBe(1);
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
  });

  test("a dodging ad's × leaps away twice and closes on the third press", () => {
    pool.ads = [ad('dodge', 'dodge')];
    mountRow({ settings: { 'adFlock.most': 1 } });
    const w = windows()[0]!;
    const home = [leftOf(w), topOf(w)];
    fireEvent.click(closeOf(w));
    expect(windows().length).toBe(1);
    const first = [leftOf(windows()[0]!), topOf(windows()[0]!)];
    expect(first).not.toEqual(home);
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows().length).toBe(1);
    expect([leftOf(windows()[0]!), topOf(windows()[0]!)]).not.toEqual(first);
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
  });

  test('a dodge slides, and under reduced motion it jumps', () => {
    pool.ads = [ad('dodge', 'dodge')];
    mountRow({ settings: { 'adFlock.most': 1 } });
    expect(windows()[0]!.style.transition).toBe('');
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()[0]!.style.transition).toMatch(/left/u);
    cleanup();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mountRow({ settings: { 'adFlock.most': 1 } });
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()[0]!.style.transition).toBe('');
    expect(windows().length).toBe(1);
  });

  test("a hydra's × closes it and opens another until the load's spawns are spent, and then just closes", () => {
    pool.ads = [ad('h1', 'hydra'), ad('h2', 'hydra')];
    mountRow({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 2 } });
    expect(windows().length).toBe(1);
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows().length).toBe(1);
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows().length).toBe(1);
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
  });

  test('with no spawns a hydra only closes', () => {
    pool.ads = [ad('h1', 'hydra')];
    mountRow({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 0 } });
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
  });

  test("a no-thanks ad's × does nothing, and its tiny line closes it", () => {
    pool.ads = [ad('nt', 'nothanks', { noThanks: 'No thanks, I prefer being poor' })];
    mountRow({ settings: { 'adFlock.most': 1 } });
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows().length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'No thanks, I prefer being poor' }));
    expect(windows()).toEqual([]);
  });

  test("the instance's staking ad is titled aura.pyramid, a name that is nobody's address, on its window, its title bar and its × (issue #2476)", async () => {
    const { ADS } = await vi.importActual<typeof import('./ads.ts')>('./ads.ts');
    pool.ads = ADS.filter((a) => a.key === 'aura-finance');
    mountRow();
    const w = windows()[0]!;
    expect(w).toHaveAccessibleName('aura.pyramid');
    expect(within(w).getByRole('group')).toHaveAccessibleName(/^aura\.pyramid, title bar/);
    expect(closeOf(w)).toHaveAccessibleName('Close aura.pyramid');
  });

  test("an ad's call to action always pops up another, and spends no spawn", () => {
    pool.ads = [ad('plain', null)];
    mountRow({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 0 } });
    for (let n = 2; n <= 8; n++) {
      fireEvent.click(screen.getAllByRole('button', { name: 'Cta plain' })[0]!);
      expect(windows().length).toBe(n);
    }
    expect(windows()[1]!.style.transition, 'a window a press opens appears where it is, with no glide').toBe('');
  });

  test("a hydra's × keeps the spawn budget: with one spawn it opens one and the next only closes", () => {
    pool.ads = [ad('h', 'hydra')];
    mountRow({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 1 } });
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows().length).toBe(1);
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
  });

  test('every close, real or decoy, is a button in the tab order', () => {
    pool.ads = [ad('p', null), ad('d', 'dodge'), ad('h', 'hydra'), ad('n', 'nothanks', { noThanks: 'nope' })];
    mountRow();
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('tabindex')).not.toBe('-1');
    for (const w of windows()) expect(within(w).getAllByRole('button').length).toBeGreaterThanOrEqual(2);
  });
});

describe('AdFlock: moving a window', () => {
  test('arrow keys on a focused title bar move its window', () => {
    pool.ads = [ad('plain', null)];
    mountRow({ settings: { 'adFlock.most': 1 } });
    const w = windows()[0]!;
    const bar = within(w).getByRole('group');
    const [x, y] = [leftOf(w), topOf(w)];
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(leftOf(windows()[0]!)).toBe(x + 20);
    fireEvent.keyDown(bar, { key: 'ArrowDown' });
    expect(topOf(windows()[0]!)).toBe(y + 20);
    fireEvent.keyDown(bar, { key: 'ArrowLeft' });
    fireEvent.keyDown(bar, { key: 'ArrowUp' });
    expect([leftOf(windows()[0]!), topOf(windows()[0]!)]).toEqual([x, y]);
  });

  test('the title bar carries a hint that the arrow keys move the window, inside the bar and hidden from a screen reader, which hears the bar\'s label', () => {
    /* Shown only while the bar has keyboard focus (adflock.css, `:focus-visible`), which e2e/season-two-cards.spec.ts reads in a browser. */
    pool.ads = [ad('plain', null)];
    mountRow({ settings: { 'adFlock.most': 1 } });
    const bar = within(windows()[0]!).getByRole('group');
    const hint = bar.querySelector<HTMLElement>('.dw-ad-hint');
    expect(hint, 'the hint is in the title bar').not.toBeNull();
    expect(hint!.textContent).toBe('Arrow keys move');
    expect(hint!.getAttribute('aria-hidden')).toBe('true');
    expect(bar.getAttribute('aria-label')).toMatch(/press an arrow key, to move this window$/);
  });

  test('an arrow key never moves a window off the layer', () => {
    pool.ads = [ad('plain', null)];
    mountRow({ settings: { 'adFlock.most': 1 } });
    const bar = within(windows()[0]!).getByRole('group');
    for (let i = 0; i < 80; i++) fireEvent.keyDown(bar, { key: 'ArrowLeft' });
    expect(leftOf(windows()[0]!)).toBe(0);
    for (let i = 0; i < 80; i++) fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(leftOf(windows()[0]!) + 230).toBe(1016);
  });

  test('a drag by the title bar moves the window by what the pointer moved, within the layer, and a press on its × is no drag', () => {
    pool.ads = [ad('plain', null)];
    mountRow({ settings: { 'adFlock.most': 1 } });
    const w = windows()[0]!;
    const bar = within(w).getByRole('group');
    bar.setPointerCapture = () => {};
    const [x, y] = [leftOf(w), topOf(w)];
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 130, clientY: 90 });
    expect([leftOf(windows()[0]!), topOf(windows()[0]!)]).toEqual([x + 30, y - 10]);
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: -5000, clientY: 90 });
    expect(leftOf(windows()[0]!)).toBe(0);
    fireEvent.pointerUp(bar, { pointerId: 1 });
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 900, clientY: 90 });
    expect(leftOf(windows()[0]!)).toBe(0);
    fireEvent.pointerDown(closeOf(windows()[0]!), { pointerId: 2, clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(bar, { pointerId: 2, clientX: 400, clientY: 0 });
    expect(leftOf(windows()[0]!)).toBe(0);
  });

  test('a pressed window comes to the front', () => {
    vi.useFakeTimers();
    pool.ads = [ad('a', null), ad('b', null)];
    mountRow({ settings: { 'adFlock.most': 2 } });
    settle();
    const first = windows()[0]!;
    const z = (el: HTMLElement) => Number(el.style.zIndex);
    expect(z(first)).toBeLessThan(z(windows()[1]!));
    fireEvent.pointerDown(first, { pointerId: 1, button: 0 });
    const now = windows().find((w) => w.textContent === first.textContent)!;
    expect(z(now)).toBeGreaterThan(z(windows().find((w) => w !== now)!));
    for (const w of windows()) expect(z(w)).toBeLessThan(100);
    expect(Math.min(...windows().map(z)), 'the lowest window stands at level 1, over the layer\'s own content').toBe(1);
  });

  test('a raise changes the windows\' levels and never moves one in the page, so the button pressed is still there for its click, and Tab and a reader meet the windows in the order they were made (issue #2247)', () => {
    vi.useFakeTimers();
    pool.ads = [ad('a', null), ad('b', null), ad('c', null)];
    mountRow({ settings: { 'adFlock.most': 3 } });
    settle();
    const inPage = () => screen.getAllByRole('dialog');
    const z = (el: HTMLElement) => Number(el.style.zIndex);
    const [a, b, c] = inPage() as [HTMLElement, HTMLElement, HTMLElement];
    const moved: Node[] = [];
    const insert = Node.prototype.insertBefore, append = Node.prototype.appendChild;
    const note = (node: Node): void => { if (node.isConnected) moved.push(node); };
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, node: T, child: Node | null): T { note(node); return insert.call(this, node, child) as T; });
    vi.spyOn(Node.prototype, 'appendChild').mockImplementation(function <T extends Node>(this: Node, node: T): T { note(node); return append.call(this, node) as T; });
    /* By a press, then by an arrow key: both raise. */
    fireEvent.pointerDown(closeOf(a), { pointerId: 1, button: 0 });
    expect([z(b), z(c), z(a)], 'the pressed window is on top, the rest as they stood').toEqual([1, 2, 3]);
    expect(inPage(), 'and every window keeps its place in the page').toEqual([a, b, c]);
    fireEvent.keyDown(within(b).getByRole('group'), { key: 'ArrowLeft' });
    expect([z(c), z(a), z(b)]).toEqual([1, 2, 3]);
    expect(inPage()).toEqual([a, b, c]);
    expect(moved, 'no window left the page and came back').toEqual([]);
  });

  test('a drag that raises its window keeps the pointer: a capture lost to the raise is taken again (issue #2127)', () => {
    vi.useFakeTimers();
    pool.ads = [ad('a', null), ad('b', null)];
    mountRow({ settings: { 'adFlock.most': 2 } });
    settle();
    /* The browser as it stands: one capture at a time, and an element taken out of the page (a move is a take-out and a put-back) loses it. jsdom keeps none of this. */
    let held: { el: Element; id: number } | null = null;
    /* A raise moves no element now (issue #2247), so the loss the guard is for is made by hand: `lose` drops the capture once, before the guard's look at the raise's layout. */
    let lose = false;
    const dropIfMoved = (node: Node): void => { if (held && node.isConnected && node.contains(held.el)) held = null; };
    const insert = Node.prototype.insertBefore, append = Node.prototype.appendChild;
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto.setPointerCapture = function (this: Element, id: number): void { held = { el: this, id }; };
    proto.hasPointerCapture = function (this: Element, id: number): boolean { if (lose) { lose = false; held = null; } return held?.el === this && held.id === id; };
    const spies = [
      vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, node: T, child: Node | null): T { dropIfMoved(node); return insert.call(this, node, child) as T; }),
      vi.spyOn(Node.prototype, 'appendChild').mockImplementation(function <T extends Node>(this: Node, node: T): T { dropIfMoved(node); return append.call(this, node) as T; }),
    ];
    try {
      const lower = windows()[0]!;
      const name = lower.textContent;
      const bar = within(lower).getByRole('group');
      lose = true;
      fireEvent.pointerDown(bar, { pointerId: 7, clientX: 100, clientY: 100, button: 0 });
      expect(lose, 'the capture was lost at the raise').toBe(false);
      const raised = windows().at(-1)!;
      expect(raised.textContent, 'the press raised the lower window').toBe(name);
      expect(within(raised).getByRole('group').hasPointerCapture(7), 'its title bar still holds the pointer after the raise').toBe(true);
      /* The moves after the raise reach the bar, and the window follows them. */
      const [x, y] = [leftOf(raised), topOf(raised)];
      fireEvent.pointerMove(within(raised).getByRole('group'), { pointerId: 7, clientX: 130, clientY: 120 });
      expect([leftOf(windows().at(-1)!), topOf(windows().at(-1)!)], 'the raised window follows the pointer').toEqual([x + 30, y + 20]);
      /* A press on the top window moves nothing, and its capture is the one it took. */
      fireEvent.pointerUp(within(raised).getByRole('group'), { pointerId: 7 });
      fireEvent.pointerDown(within(raised).getByRole('group'), { pointerId: 8, clientX: 100, clientY: 100, button: 0 });
      expect(within(windows().at(-1)!).getByRole('group').hasPointerCapture(8)).toBe(true);
      /* A drag whose release never reached its bar, and the browser has since let the pointer go: a press on another window raises that one, and the old bar takes nothing (it would take the new press's pointer from under it). */
      held = null;
      /* Nor does a later layout that leaves it on top (an arrow key's move): its press raised nothing, so it has nothing to take again. */
      fireEvent.keyDown(within(windows().at(-1)!).getByRole('group'), { key: 'ArrowLeft' });
      expect(held, 'an arrow key after a top window\'s missed release takes no pointer').toBeNull();
      const other = windows()[0]!;
      fireEvent.pointerDown(other, { pointerId: 8, clientX: 10, clientY: 10, button: 0 });
      expect(windows().at(-1)!.textContent, 'the press raised the other window').toBe(other.textContent);
      expect(held, 'no bar took the pointer of a press that is no drag').toBeNull();
      /* A lower window's drag takes the pointer again once, at its own raise, and never after: its release missed, an arrow key's move later takes nothing. */
      const again = windows()[0]!;
      lose = true;
      fireEvent.pointerDown(within(again).getByRole('group'), { pointerId: 9, clientX: 100, clientY: 100, button: 0 });
      expect(within(windows().at(-1)!).getByRole('group').hasPointerCapture(9), 'the raise took it again').toBe(true);
      held = null;
      fireEvent.keyDown(within(windows().at(-1)!).getByRole('group'), { key: 'ArrowLeft' });
      expect(held, 'an arrow key after a raised window\'s missed release takes no pointer').toBeNull();
    } finally {
      for (const s of spies) s.mockRestore();
      delete proto.setPointerCapture;
      delete proto.hasPointerCapture;
    }
  });
});

describe('AdFlock: what it says', () => {
  test('its views pass the Lens words check, name the way out, and are plain about the decoys', () => {
    pool.ads = [ad('a', 'dodge')];
    const views: (CardView | null)[] = [];
    mountRow({ views, settings: { 'adFlock.most': 1 } });
    const view = views.filter((v): v is CardView => v !== null).at(-1)!;
    expect(viewProblems(view, { holds: false, covers: true })).toEqual([]);
    expect(view.state).toBe('1 ad up');
    expect(view.ends).toMatch(/drag/iu);
    expect(view.report, 'the Lens has no report to read').toBeUndefined();
    fireEvent.click(closeOf(windows()[0]!));
    fireEvent.click(closeOf(windows()[0]!));
    fireEvent.click(closeOf(windows()[0]!));
    expect(views.filter((v): v is CardView => v !== null).at(-1)!.state).toBe('Every ad closed');
  });

  test('while a cover is shut it says so, and a moment meets nothing but draws the flock', () => {
    pool.ads = [ad('a', null)];
    const views: (CardView | null)[] = [];
    mountRow({ views, covered: true });
    expect(views.filter((v): v is CardView => v !== null).at(-1)!.state).toBe('Ads wait behind a cover');
    cleanup();
    const followed = vi.fn();
    mountArea({ moment: { at: 1 }, followed });
    expect(windows().length).toBeGreaterThan(0);
    expect(followed).not.toHaveBeenCalled();
    cleanup();
    mountArea({ followed });
    /* The ads opening is no gesture of the reader's: nothing is followed until they close one. */
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('AdFlock: focus when a window closes', () => {
  const inPost = () => document.activeElement !== null && document.activeElement !== document.body && document.querySelector('.kb-act-grid')!.contains(document.activeElement);
  const focusClose = (w: HTMLElement) => { const b = closeOf(w); b.focus(); return { click: () => fireEvent.click(b) }; };

  test('a plain ×: focus goes to the next window\'s title bar, and to the post when none remain', () => {
    vi.useFakeTimers();
    pool.ads = [ad('a', null), ad('b', null)];
    mountRow({ settings: { 'adFlock.most': 2 } });
    settle();
    const first = windows()[0]!;
    focusClose(first).click();
    expect(windows().length).toBe(1);
    expect(document.activeElement).toBe(within(windows()[0]!).getByRole('group'));
    focusClose(windows()[0]!).click();
    expect(windows()).toEqual([]);
    expect(inPost()).toBe(true);
  });

  test('after a raise, focus still goes to the next window Tab would meet, so closing from the keyboard passes none over (issue #2247)', () => {
    vi.useFakeTimers();
    pool.ads = [ad('a', null), ad('b', null), ad('c', null)];
    mountRow({ settings: { 'adFlock.most': 3 } });
    settle();
    const [a, b] = screen.getAllByRole('dialog') as [HTMLElement, HTMLElement, HTMLElement];
    /* The middle window is raised over the last: the stack is a, c, b, and the page is a, b, c still. */
    fireEvent.pointerDown(b, { pointerId: 1, button: 0 });
    closeOf(a).focus();
    fireEvent.click(closeOf(a));
    expect(document.activeElement, 'the next in the page, not the next in the stack').toBe(within(b).getByRole('group'));
  });

  test('a window closed with none after it in the page gives focus to the last in the page, whichever is on top', () => {
    vi.useFakeTimers();
    pool.ads = [ad('a', null), ad('b', null), ad('c', null)];
    mountRow({ settings: { 'adFlock.most': 3 } });
    settle();
    const [a, b, c] = screen.getAllByRole('dialog') as [HTMLElement, HTMLElement, HTMLElement];
    fireEvent.pointerDown(a, { pointerId: 1, button: 0 });
    closeOf(c).focus();
    fireEvent.click(closeOf(c));
    expect(document.activeElement).toBe(within(b).getByRole('group'));
  });

  test('a window closed while focus is elsewhere leaves focus where it is', () => {
    vi.useFakeTimers();
    pool.ads = [ad('a', null), ad('b', null), ad('c', null)];
    mountRow({ settings: { 'adFlock.most': 3 } });
    settle();
    const [first, , third] = windows() as [HTMLElement, HTMLElement, HTMLElement];
    const bar = within(third).getByRole('group');
    bar.focus();
    fireEvent.click(closeOf(first));
    expect(windows().length).toBe(2);
    expect(document.activeElement, 'focus stays on the third window\'s bar, not the next after the closed one').toBe(bar);
  });

  test("a hydra's ×, the no-thanks line, the dodge's third press and the call to action keep focus in the post", () => {
    pool.ads = [ad('h', 'hydra')];
    mountRow({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 1 } });
    focusClose(windows()[0]!).click();
    expect(document.activeElement).toBe(within(windows()[0]!).getByRole('group'));
    focusClose(windows()[0]!).click();
    expect(windows()).toEqual([]);
    expect(inPost()).toBe(true);
    cleanup();
    pool.ads = [ad('nt', 'nothanks', { noThanks: 'nope' })];
    mountRow({ settings: { 'adFlock.most': 1 } });
    const line = screen.getByRole('button', { name: 'nope' });
    line.focus();
    fireEvent.click(line);
    expect(inPost()).toBe(true);
    cleanup();
    pool.ads = [ad('d', 'dodge')];
    mountRow({ settings: { 'adFlock.most': 1 } });
    for (let i = 0; i < 3; i++) focusClose(windows()[0]!).click();
    expect(windows()).toEqual([]);
    expect(inPost()).toBe(true);
    cleanup();
    pool.ads = [ad('p', null)];
    mountRow({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 1 } });
    const cta = screen.getByRole('button', { name: 'Cta p' });
    cta.focus();
    fireEvent.click(cta);
    expect(windows().length).toBe(2);
    expect(inPost()).toBe(true);
  });
});

describe('AdFlock: the tabindex it lends the post for focus', () => {
  const lastClose = () => {
    const b = closeOf(windows()[0]!);
    b.focus();
    fireEvent.click(b);
  };
  const area = () => document.querySelector<HTMLElement>('[data-kb-content-area]')!;

  test('is taken back once focus leaves the area, and on unmount', () => {
    pool.ads = [ad('p', null)];
    const m = mountRow({ settings: { 'adFlock.most': 1 } });
    lastClose();
    expect(document.activeElement).toBe(area());
    expect(area().getAttribute('tabindex')).toBe('-1');
    act(() => { area().blur(); });
    expect(area().hasAttribute('tabindex')).toBe(false);
    m.unmount();
    cleanup();
    pool.ads = [ad('p', null)];
    const again = mountRow({ settings: { 'adFlock.most': 1 } });
    lastClose();
    const kept = area();
    again.unmount();
    expect(kept.hasAttribute('tabindex')).toBe(false);
  });

  test('a tabindex the area already had is left alone', () => {
    pool.ads = [ad('p', null)];
    mountRow({ settings: { 'adFlock.most': 1 } });
    area().setAttribute('tabindex', '0');
    lastClose();
    act(() => { area().blur(); });
    expect(area().getAttribute('tabindex')).toBe('0');
  });
});

describe('AdFlock: smaller things held', () => {
  test('a cancelled pointer (the browser took the gesture) releases a drag', () => {
    pool.ads = [ad('plain', null)];
    mountRow({ settings: { 'adFlock.most': 1 } });
    const bar = within(windows()[0]!).getByRole('group');
    bar.setPointerCapture = () => {};
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 110, clientY: 100 });
    const at = leftOf(windows()[0]!);
    fireEvent.pointerCancel(bar, { pointerId: 1 });
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 200, clientY: 100 });
    expect(leftOf(windows()[0]!)).toBe(at);
  });

  test('every z-index in adflock.css is under the row\'s lowest level, which the engine\'s own scan does not read for this folder', () => {
    const css = readFileSync(join(process.cwd(), 'instances/divided-world/ui/adflock/adflock.css'), 'utf8');
    const levels = (text: string) => [...text.matchAll(/z-index:\s*(-?\d+)/gu)].map((m) => Number(m[1]));
    expect(levels('.x { z-index: 140; }')).toEqual([140]);
    for (const z of levels(css)) expect(z).toBeLessThan(ROW_Z_BASE);
  });

  test('the layer is a labelled group, and has no label while no ad is up', () => {
    pool.ads = [ad('plain', null)];
    mountRow({ settings: { 'adFlock.most': 1 } });
    expect(screen.getByRole('group', { name: 'Pop-up ads' })).toBe(windows()[0]!.parentElement);
    const layer = windows()[0]!.parentElement!;
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
    expect(layer.hasAttribute('role')).toBe(false);
    expect(layer.hasAttribute('aria-label')).toBe(false);
  });
});

describe('AdFlock: a moment and a version still', () => {
  test('a moment deals the same flock however the screen\'s random falls, seeded from its play, and still draws none', () => {
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    const withPlays = (o: Partial<EffectProps>) => ({ ...propsOf([], { moment: { at: 1 } }), plays: [{ id: 'play-9' } as never], ...o }) as EffectProps;
    const flockOf = (random: () => number, o: Partial<EffectProps> = {}) => {
      const m = renderInWorld(<Posted props={withPlays(o)} gap={20} above={20} />, { settings: { cardSettings: CARDS } as never, chance: { random, seed: () => 0 } });
      const out = windows().map((w) => `${w.textContent}@${w.style.left},${w.style.top}`).join('|');
      m.unmount();
      return out;
    };
    const a = flockOf(seeded('one'));
    expect(a).not.toBe('');
    expect(flockOf(seeded('two'))).toBe(a);
    expect(flockOf(seeded('one'), { still: true, moment: null })).toBe('');
  });
});

describe('AdFlock: followed', () => {
  test('an ad closed follows the cue once, and the ads opening follows nothing', () => {
    pool.ads = [ad('plain', null)];
    const followed = vi.fn();
    mountArea({ followed, settings: { 'adFlock.most': 1 } });
    expect(windows().length).toBe(1);
    expect(followed).not.toHaveBeenCalled();
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('a dodging ad leaping away is not closed and follows nothing; its closing does', () => {
    pool.ads = [ad('dodge', 'dodge')];
    const followed = vi.fn();
    mountArea({ followed, settings: { 'adFlock.most': 1 } });
    fireEvent.click(closeOf(windows()[0]!));
    expect(followed).not.toHaveBeenCalled();
    fireEvent.click(closeOf(windows()[0]!));
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('a window dragged aside by its title bar follows the cue once; a press on the x alone is no drag', () => {
    pool.ads = [ad('plain', null)];
    const followed = vi.fn();
    mountArea({ followed, settings: { 'adFlock.most': 1 } });
    const bar = within(windows()[0]!).getByRole('group');
    bar.setPointerCapture = () => {};
    fireEvent.pointerDown(closeOf(windows()[0]!), { pointerId: 2, clientX: 0, clientY: 0, button: 0 });
    expect(followed).not.toHaveBeenCalled();
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(followed, 'a zero-distance move is no drag').not.toHaveBeenCalled();
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 130, clientY: 90 });
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 150, clientY: 90 });
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('an arrow key moving a window follows the cue', () => {
    pool.ads = [ad('plain', null)];
    const followed = vi.fn();
    mountArea({ followed, settings: { 'adFlock.most': 1 } });
    fireEvent.keyDown(within(windows()[0]!).getByRole('group'), { key: 'ArrowRight' });
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('in a moment nothing is followed, whatever the reader does', () => {
    pool.ads = [ad('plain', null)];
    const followed = vi.fn();
    mountArea({ followed, moment: { at: 1 }, settings: { 'adFlock.most': 1 } });
    fireEvent.click(closeOf(windows()[0]!));
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('AdFlock: an ad with a toy', () => {
  const toyAd = (key: string, extra: Partial<Ad> = {}): Ad => ad(key, null, { size: 'large', text: '', art: '🐛', toy: { kind: 'wiggler' }, ...extra });
  afterEach(() => { delete (window as { __toyPressed?: number }).__toyPressed; delete (window as { __toySeen?: unknown[] }).__toySeen; delete (window as { __toyStill?: boolean[] }).__toyStill; delete (window as { __toyFrom?: unknown }).__toyFrom; });

  test('a toy ad is a large window that draws its toy\'s stage in place of its art, and its empty text is not drawn', async () => {
    pool.ads = [toyAd('toy')];
    mountArea({ settings: { 'adFlock.most': 1 } });
    const w = windows()[0]!;
    expect(w.getAttribute('data-size')).toBe('large');
    expect(await within(w).findByRole('button', { name: 'toy relabels' })).toBeTruthy();
    expect(w.querySelector('.dw-ad-stage')).not.toBeNull();
    expect(w.querySelector('.dw-ad-art')).toBeNull();
    expect(w.textContent).not.toContain('🐛');
    const bd = w.querySelector('.dw-ad-bd')!;
    const empty = [...bd.children].filter((c) => c.tagName === 'DIV' && c.textContent === '' && !c.classList.contains('dw-ad-stage'));
    expect(empty.length, 'no empty text line').toBe(0);
  });

  test('while its toy loads, the window shows an empty stage already, and a plain ad stays normal and keeps its art', async () => {
    pool.ads = [toyAd('toy', { toy: { kind: 'keygen' } as never })];
    mountArea({ settings: { 'adFlock.most': 1 } });
    const w = windows()[0]!;
    expect(w.querySelector('.dw-ad-stage'), 'the stage is there before the lazy toy resolves').not.toBeNull();
    expect(within(w).queryByRole('button', { name: 'toy relabels' })).toBeNull();
    await within(w).findByRole('button', { name: 'toy relabels' });
    cleanup();
    pool.ads = [ad('plain', null)];
    mountArea({ settings: { 'adFlock.most': 1 } });
    const p = windows()[0]!;
    expect(p.getAttribute('data-size')).toBeNull();
    expect(p.querySelector('.dw-ad-art')).not.toBeNull();
    expect(p.querySelector('.dw-ad-stage')).toBeNull();
    expect(within(p).getByText('Words of plain.')).toBeTruthy();
  });

  test('a toy\'s random, spawn and setCta are the same functions on every render, such as one a drag causes', async () => {
    pool.ads = [toyAd('toy')];
    mountArea({ settings: { 'adFlock.most': 1 } });
    const w = windows()[0]!;
    await within(w).findByRole('button', { name: 'toy relabels' });
    const seen = (window as { __toySeen?: unknown[][] }).__toySeen!;
    const before = seen.length;
    fireEvent.keyDown(within(w).getByRole('group'), { key: 'ArrowRight' });
    fireEvent.keyDown(within(w).getByRole('group'), { key: 'ArrowDown' });
    expect(seen.length, 'the drag rendered the toy again').toBeGreaterThan(before);
    for (const s of seen) for (let i = 0; i < 3; i++) expect(s[i], `argument ${i}`).toBe(seen[0]![i]);
  });

  test('a toy that goes gives the window its own call to action back', () => {
    const setCta = vi.fn();
    const view = renderInWorld(<ToyOf toy={{ kind: 'wiggler' }} ad={toyAd('toy')} reduced={false} random={() => 0} still={false} spawn={() => {}} setCta={setCta} />);
    view.unmount();
    expect(setCta).toHaveBeenLastCalledWith(null);
  });

  test('an ad\'s call to action opens an ad chosen by the random, not always the first', () => {
    pool.ads = [ad('a', null), ad('b', null)];
    renderInWorld(<AdFlockEffect {...propsOf([])} />, { settings: { cardSettings: { ...CARDS, 'adFlock.most': 1 } } as never, chance: { random: () => 0.99, seed: () => 0 } });
    expect(windows().map((w) => w.querySelector('span')!.textContent)).toEqual(['Title a']);
    fireEvent.click(screen.getByRole('button', { name: 'Cta a' }));
    expect(windows().map((w) => w.querySelector('span')!.textContent)).toEqual(['Title a', 'Title b']);
  });

  test('the air layer is a sibling of the flock layer, placed as it is, and holds nothing until a toy launches', async () => {
    pool.ads = [toyAd('toy')];
    mountRow({ settings: { 'adFlock.most': 1 } });
    await within(windows()[0]!).findByRole('button', { name: 'toy launches' });
    const air = document.querySelector<HTMLElement>('.dw-adflock-air')!;
    const flock = document.querySelector<HTMLElement>('.dw-adflock-layer')!;
    expect(air.parentElement).toBe(flock.parentElement);
    for (const k of ['left', 'top', 'width', 'height'] as const) expect(air.style[k], k).toBe(flock.style[k]);
    expect(air.style.width).not.toBe('');
    expect(air.children.length).toBe(0);
    expect(air.getAttribute('aria-hidden')).toBe('true');
  });

  test('the air layer is never clipped and takes no pointer, which the stylesheet says', () => {
    const css = readFileSync(join(__dirname, 'adflock.css'), 'utf8');
    const rule = /\.dw-adflock-air\s*\{([^}]*)\}/.exec(css)![1]!;
    expect(rule).toMatch(/overflow:\s*visible/);
    expect(rule).toMatch(/pointer-events:\s*none/);
    expect(rule).not.toMatch(/clip|contain/);
  });

  test('the air layer is drawn above every window, whatever the flock holds, and under the row\'s levels, which the stylesheet says', () => {
    const css = readFileSync(join(__dirname, 'adflock.css'), 'utf8');
    const z = (sel: string): number => {
      const body = new RegExp(`${sel.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)![1]!;
      const m = /z-index:\s*(-?\d+)\s*;/.exec(body);
      expect(m, `${sel} has an integer z-index`).not.toBeNull();
      return Number(m![1]);
    };
    /* The windows' levels (1, 2, 3...) are held inside the flock layer's own stacking context, so no count of windows reaches the air layer, which is its sibling and above it. */
    expect(/\.dw-adflock-layer\s*\{[^}]*position:\s*absolute/.test(css)).toBe(true);
    expect(z('.dw-adflock-air')).toBeGreaterThan(z('.dw-adflock-layer'));
    expect(z('.dw-adflock-air')).toBeLessThan(100);
  });

  test('a toy that launches is flown from its box on the lid\'s arc and removed when the arc is done, its frame loop ending with it', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    try {
      pool.ads = [toyAd('toy')];
      mountRow({ settings: { 'adFlock.most': 1 } });
      const press = await within(windows()[0]!).findByRole('button', { name: 'toy launches' });
      fireEvent.click(press);
      const air = document.querySelector<HTMLElement>('.dw-adflock-air')!;
      const flight = air.querySelector<HTMLElement>('.dw-adflock-flight')!;
      expect(flight.querySelector('[data-flown]')).not.toBeNull();
      expect(flight.style.width).toBe('50px');
      expect(flight.style.height).toBe('40px');
      act(() => { vi.advanceTimersByTime(300); });
      expect(flight.style.transform).toMatch(/^translate\(.*\) rotate\(.*rad\)$/);
      expect(flight.style.transform).not.toBe('translate(0px, 0px) rotate(0rad)');
      act(() => { vi.advanceTimersByTime(2000); });
      expect(air.querySelector('.dw-adflock-flight')).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  /** Launches the toy from a box at (`left`, `top`) in a layer whose own corner stands at (`at.x`, `at.y`), and returns the flight and a way to read its transform after `ms` of frames. */
  async function flown(from: { left: number; top: number }, at: { x: number; y: number }, random: () => number = seeded('flight')) {
    (window as { __toyFrom?: unknown }).__toyFrom = from;
    pool.ads = [toyAd('toy')];
    renderInWorld(<Posted props={propsOf([])} gap={20} above={20} />, { settings: { cardSettings: { ...CARDS, 'adFlock.most': 1 } } as never, chance: { random, seed: () => 0 } });
    const go = await within(windows()[0]!).findByRole('button', { name: 'toy launches' });
    const base = rectOf;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.classList.contains('dw-adflock-air') ? { x: at.x, y: at.y, left: at.x, top: at.y, right: at.x + 300, bottom: at.y + 200, width: 300, height: 200, toJSON: () => ({}) } : base(this);
    });
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    fireEvent.click(go);
    const flight = document.querySelector<HTMLElement>('.dw-adflock-flight')!;
    const at1 = (ms: number): { x: number; y: number } => {
      act(() => { vi.advanceTimersByTime(ms); });
      const m = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(flight.style.transform)!;
      return { x: Number(m[1]), y: Number(m[2]) };
    };
    return { flight, at1 };
  }

  test('a flight starts where the toy\'s box stands in the air layer (the box less the layer\'s own corner)', async () => {
    try {
      const { flight } = await flown({ left: 40, top: 30 }, { x: 10, y: 20 });
      expect(flight.style.left).toBe('30px');
      expect(flight.style.top).toBe('10px');
    } finally { vi.useRealTimers(); }
  });

  /* #2122: the Wiggler breaks out through a wall the way he is going, so the flight goes the way the toy sends it, not toward the nearer side. */
  test('a flight leaves the way the toy sends it, whichever half of the layer its box is in, quickly, and rises first', async () => {
    try {
      /* A box whose middle (165) is on the right half of a layer 300 wide, near its top, sent left: it goes left at about the lid's speed, and up. */
      (window as { __toyDir?: number }).__toyDir = -1;
      const right = await flown({ left: 140, top: 30 }, { x: 0, y: 0 });
      const a = right.at1(150);
      expect(a.x).toBeLessThan(-18);
      expect(a.y).toBeLessThan(0);
      vi.useRealTimers();
      cleanup();
      delete (window as { __toyFrom?: unknown }).__toyFrom;
      /* A box on the left half, sent right. */
      (window as { __toyDir?: number }).__toyDir = 1;
      const left = await flown({ left: 40, top: 30 }, { x: 0, y: 0 });
      expect(left.at1(150).x).toBeGreaterThan(18);
    } finally { vi.useRealTimers(); delete (window as { __toyDir?: unknown }).__toyDir; }
  });

  test('a flight is done when the middle of its box is GONE_PX past the layer\'s border: it is removed on the frame it gets there', async () => {
    try {
      /* A box whose middle is at 265 in a layer 300 wide, sent right: its middle passes 300 + GONE_PX long before the arc's time is up or it falls out of the bottom. */
      (window as { __toyDir?: number }).__toyDir = 1;
      const { flight, at1 } = await flown({ left: 240, top: 30 }, { x: 0, y: 0 });
      let last = 265;
      for (let f = 0; f < 60 && flight.isConnected; f++) { const x = 265 + at1(16).x; if (flight.isConnected) last = x; }
      expect(flight.isConnected).toBe(false);
      expect(last).toBeLessThan(300 + GONE_PX);
      expect(last).toBeGreaterThan(300 + GONE_PX - 8);
    } finally { vi.useRealTimers(); delete (window as { __toyDir?: unknown }).__toyDir; }
  });

  test('a box near the top of the layer is flown only as fast as keeps its peak inside (never out through the top)', async () => {
    try {
      const { at1 } = await flown({ left: 140, top: 0 }, { x: 0, y: 0 });
      const a = at1(150);
      expect(a.x).toBeGreaterThan(5);
      expect(a.x).toBeLessThan(19);
    } finally { vi.useRealTimers(); }
  });

  test('the landing\'s take is drawn from the flight\'s own generator: across launches both takes come up', async () => {
    const takes = new Set<string>();
    for (let i = 0; i < 10; i++) {
      heard.plays.length = 0;
      try {
        await flown({ left: 40, top: 30 }, { x: 0, y: 0 }, () => (i + 0.5) / 10);
        act(() => { vi.advanceTimersByTime(LANDING_MS); });
        for (const p of heard.plays) if (p.key.startsWith('steel-chair.can-settle-')) takes.add(p.key);
      } finally { vi.useRealTimers(); cleanup(); }
    }
    expect([...takes].sort()).toEqual(['steel-chair.can-settle-1', 'steel-chair.can-settle-2']);
  });

  test('the air layer is placed as the flock layer is in a content area too (no row)', () => {
    pool.ads = [ad('a', null)];
    mountArea({ settings: { 'adFlock.most': 1 } });
    const air = document.querySelector<HTMLElement>('.dw-adflock-air')!;
    const flock = document.querySelector<HTMLElement>('.dw-adflock-layer')!;
    expect(flock.style.width).not.toBe('');
    for (const k of ['left', 'top', 'width', 'height'] as const) expect(air.style[k], k).toBe(flock.style[k]);
  });

  test('a flight in the air ends with the effect: its frame loop is cancelled', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    try {
      pool.ads = [toyAd('toy')];
      const view = mountRow({ settings: { 'adFlock.most': 1 } });
      fireEvent.click(await within(windows()[0]!).findByRole('button', { name: 'toy launches' }));
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      view.unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  test('the landing is the effect\'s: a can-settle take with the landing words LANDING_MS after the launch, heard though the window was closed, and a launch with no drawing flies nothing but lands the same', async () => {
    pool.ads = [toyAd('toy')];
    mountRow({ settings: { 'adFlock.most': 1 } });
    const w = windows()[0]!;
    const bare = await within(w).findByRole('button', { name: 'toy launches bare' });
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(bare);
      expect(document.querySelector('.dw-adflock-flight')).toBeNull();
      fireEvent.click(closeOf(w));
      expect(windows().length).toBe(0);
      const takes = () => heard.plays.filter((p) => /^steel-chair\.can-settle-[12]$/.test(p.key));
      act(() => { vi.advanceTimersByTime(LANDING_MS - 1); });
      expect(takes().length).toBe(0);
      act(() => { vi.advanceTimersByTime(1); });
      expect(takes().length).toBe(1);
      expect(takes()[0]!.opts).toEqual({ caption: LANDING_CAPTION });
    } finally { vi.useRealTimers(); }
  });

  test('a landing not yet heard is silenced only when the whole effect unmounts', async () => {
    pool.ads = [toyAd('toy')];
    const view = mountRow({ settings: { 'adFlock.most': 1 } });
    const go = await within(windows()[0]!).findByRole('button', { name: 'toy launches' });
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(go);
      view.unmount();
      act(() => { vi.advanceTimersByTime(LANDING_MS * 2); });
      expect(heard.plays.filter((p) => p.key.startsWith('steel-chair.can-settle-'))).toEqual([]);
    } finally { vi.useRealTimers(); }
  });

  test('in a moment the toy is handed a still (no clock, no sound, no flight), as a version\'s is', async () => {
    pool.ads = [toyAd('toy')];
    mountArea({ moment: { at: 1 }, settings: { 'adFlock.most': 1 } });
    await within(windows()[0]!).findByRole('button', { name: 'toy launches' });
    expect((window as { __toyStill?: boolean[] }).__toyStill!.every((x) => x === true)).toBe(true);
    cleanup();
    delete (window as { __toyStill?: boolean[] }).__toyStill;
    pool.ads = [toyAd('toy')];
    mountArea({ settings: { 'adFlock.most': 1 } });
    await within(windows()[0]!).findByRole('button', { name: 'toy launches' });
    expect((window as { __toyStill?: boolean[] }).__toyStill!.every((x) => x === false)).toBe(true);
  });

  test('a toy that asks to spawn opens another window', async () => {
    pool.ads = [toyAd('toy')];
    mountArea({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 3 } });
    fireEvent.click(await within(windows()[0]!).findByRole('button', { name: 'toy spawns' }));
    expect(windows().length).toBe(2);
  });

  test('setCta relabels the call to action and redirects it, and null gives the ad\'s own back (its words, opening another ad)', async () => {
    pool.ads = [toyAd('toy', { cta: 'Own words' })];
    mountArea({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 3 } });
    const w = windows()[0]!;
    fireEvent.click(await within(w).findByRole('button', { name: 'toy relabels' }));
    expect(within(w).queryByRole('button', { name: 'Own words' })).toBeNull();
    fireEvent.click(within(w).getByRole('button', { name: 'Go there' }));
    expect((window as { __toyPressed?: number }).__toyPressed).toBe(1);
    expect(windows().length, 'a redirected call to action opens no ad').toBe(1);
    fireEvent.click(within(w).getByRole('button', { name: 'toy restores' }));
    expect(within(w).queryByRole('button', { name: 'Go there' })).toBeNull();
    fireEvent.click(within(w).getByRole('button', { name: 'Own words' }));
    expect(windows().length, 'the ad\'s own call to action opens another ad').toBe(2);
  });
});

describe('AdFlock: under a fold (issue #3023)', () => {
  /*
   * A fold hides the row (`hidden`), which then measures zero, and opens it by an inline height and turn on the row (engine/ui/thread/fold.tsx `useFoldMotion`). The boxes here answer as a browser's do: none while
   * the row is hidden, and a sliver of the row while it is partly open or turned. The observer reports when a test says so, as a browser's does at each change of the row's size.
   */
  let sized: { cb: () => void; on: boolean }[];
  beforeEach(() => {
    sized = [];
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', class {
      o: { cb: () => void; on: boolean };
      constructor(cb: () => void) { this.o = { cb, on: false }; sized.push(this.o); }
      observe() { this.o.on = true; }
      unobserve() {}
      disconnect() { this.o.on = false; }
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const r = rectOf(this);
      const row = this.closest<HTMLElement>('[data-kb-post-row]') ?? document.querySelector<HTMLElement>('[data-kb-post-row]')!;
      /* The next post stands under the row, so it moves up with it. */
      const share = row.hidden ? 0 : (row.style.height ? parseFloat(row.style.height) / 420 : 1);
      if (Number(this.getAttribute('data-nb')) > 0) { const top = r.top - 420 * (1 - share); return { ...r, y: top, top, bottom: top + r.height }; }
      if (!row.contains(this)) return r;
      if (row.hidden) return { ...r, x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
      const height = r.height * share * (row.style.transform && row.style.transform !== 'none' ? 0.03 : 1);
      return { ...r, height, bottom: r.top + height };
    });
  });
  const row = () => document.querySelector<HTMLElement>('[data-kb-post-row]')!;
  const resized = (): void => act(() => { for (const o of sized) if (o.on) o.cb(); });
  /** The fold's motion at one of its frames: the row this high and turned this far. */
  const swing = (height: number, turn: number): void => { row().hidden = false; row().style.height = `${height}px`; row().style.transform = `rotateX(${turn}deg)`; resized(); };
  const rest = (): void => { row().hidden = false; row().style.removeProperty('height'); row().style.removeProperty('transform'); };
  const shutNow = (): void => { rest(); row().hidden = true; resized(); };
  const opens = (): void => { swing(0, -88); swing(200, -30); swing(420, -4); rest(); };
  const places = () => windows().map((w) => `${w.getAttribute('aria-labelledby')} ${w.textContent}@${w.style.left},${w.style.top}`);
  const layer = () => document.querySelector<HTMLElement>('.dw-adflock-layer')!;
  const mountFold = (o: { shut: boolean; views?: (CardView | null)[]; props?: Partial<EffectProps> }) => {
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    return renderInWorld(<Posted props={{ ...propsOf(o.views ?? []), ...o.props } as EffectProps} gap={20} above={20} shut={o.shut} />, { settings: { cardSettings: { ...CARDS, 'adFlock.most': 6 } } as never, chance: { random: seeded('t'), seed: () => 0 } });
  };
  /** What the same load deals over the same post with no fold on it. */
  const bare = (props?: Partial<EffectProps>): string[] => {
    const m = mountFold({ shut: false, props });
    settle();
    const out = windows().map((w) => `${w.textContent}@${w.style.left},${w.style.top}`);
    m.unmount();
    heard.plays.length = 0;
    return out;
  };
  const hand = () => windows().map((w) => `${w.textContent}@${w.style.left},${w.style.top}`);

  test('a post loaded under a shut fold deals nothing until it opens, and then the whole flock, where it would stand with no fold', () => {
    const whole = bare();
    expect(whole.length).toBe(6);
    mountFold({ shut: true });
    resized();
    settle();
    expect(windows(), 'a shut fold shows no window').toEqual([]);
    expect(heard.plays, 'and plays no alert').toEqual([]);
    opens();
    settle();
    expect(hand()).toEqual(whole);
    expect([layer().style.width, layer().style.height]).toEqual(['1016px', '448px']);
  });

  test('with motion off the row opens at once, and the flock is the same', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduced');
    const whole = bare();
    mountFold({ shut: true });
    rest();
    resized();
    settle();
    expect(hand()).toEqual(whole);
  });

  test('the flock arrives by its usual timing once the opened post is framed', () => {
    framing.auto = false;
    mountFold({ shut: true });
    opens();
    settle();
    expect(windows(), 'dealt, and waiting to be framed').toEqual([]);
    expect(layer().hasAttribute('data-dw-arriving')).toBe(true);
    act(() => { for (const say of [...framing.says]) say(true); });
    expect(windows().length).toBe(1);
    act(() => { vi.advanceTimersByTime(ARRIVAL_GAP.max); });
    expect(windows().length).toBeGreaterThan(1);
    expect(windows().length).toBeLessThan(6);
    settle();
    expect(windows().length).toBe(6);
  });

  test('shut and opened again, by the motion or at once, the windows are where they were, and one closed stays closed', () => {
    mountFold({ shut: false });
    settle();
    fireEvent.click(closeOf(windows()[0]!));
    const stood = places();
    expect(stood.length).toBe(5);
    swing(420, 0);
    swing(120, -60);
    shutNow();
    opens();
    settle();
    expect(places()).toEqual(stood);
    shutNow();
    rest();
    resized();
    settle();
    expect(places()).toEqual(stood);
  });

  test('a row that comes back at another size keeps every window inside it, as a resize does', () => {
    mountFold({ shut: false });
    settle();
    shutNow();
    const wide = BOXES['kb-act-grid']!;
    BOXES['kb-act-grid'] = { ...wide, width: 500 };
    try {
      rest();
      resized();
      for (const w of windows()) expect(leftOf(w) + 230).toBeLessThanOrEqual(parseFloat(layer().style.width));
      expect(layer().style.width).not.toBe('1016px');
    } finally { BOXES['kb-act-grid'] = wide; }
  });

  test('the motion is left as it was found: a measure takes the row\'s height and turn off and gives both back', () => {
    mountFold({ shut: true });
    swing(200, -30);
    expect([row().style.height, row().style.transform]).toEqual(['200px', 'rotateX(-30deg)']);
  });

  test('the Lens does not call a flock not yet dealt cleared', () => {
    const views: (CardView | null)[] = [];
    mountFold({ shut: true, views });
    expect(views.at(-1)!.state).toBe('0 ads up');
    opens();
    settle();
    expect(views.at(-1)!.state).toBe('6 ads up');
  });

  test('a moment under a fold shows its own flock, all at once, when it opens, and a version\'s still shows none', () => {
    const moment = { moment: { at: 1 } as never, plays: [{ id: 'play-9' } as never] };
    const whole = bare(moment);
    const m = mountFold({ shut: true, props: moment });
    expect(windows()).toEqual([]);
    opens();
    expect(hand()).toEqual(whole);
    expect(heard.plays).toEqual([]);
    m.unmount();
    mountFold({ shut: true, props: { still: true } });
    opens();
    settle();
    expect(windows()).toEqual([]);
  });

  test('the flock is dealt from what the card is given when the fold opens, not when the page loaded', () => {
    const ctl: { set: (a: Ad[]) => void } = { set: () => {} };
    function Held() {
      const [ads, set] = useState<Ad[]>([ad('early', null)]);
      ctl.set = set;
      return <article><div data-kb-post-row="" className="kb-act-grid" hidden><div data-kb-content-area><div data-kb-words-box /></div><div className="kb-row-layer"><AdFlock {...propsOf([])} ads={ads}>{null}</AdFlock></div></div></article>;
    }
    renderInWorld(<Held />, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });
    act(() => ctl.set([ad('late', null)]));
    opens();
    settle();
    expect(windows().map((w) => w.querySelector('.dw-ad-title')!.textContent)).toEqual(['Title late']);
  });

  test('an ORIGIN box in a post a fold is opening is dealt the overhang the post has at its full height', () => {
    pool.ads = [ad('a', null), ad('b', null)];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const r = rectOf(this);
      if (!this.hasAttribute('data-opening')) return r;
      /* The opening post is as tall as its own row, which the fold has partway open. */
      const own = this.firstElementChild as HTMLElement, height = own.style.height ? parseFloat(own.style.height) : 800;
      return { ...r, left: -5, top: 0, height, bottom: height };
    });
    renderInWorld(<article data-opening><div data-kb-post-row="" style={{ height: '100px' }}><Row props={propsOf([])} klass="kb-origin-row" /></div></article>, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });
    expect(layer().style.height, 'the row, and the 14 px there is room for under it').toBe('434px');
    expect(layer().style.left, 'and at the side the 5 px there is to the post\'s edge').toBe('-5px');
  });

  test('where there is no row, a content area with no size waits for one too', () => {
    pool.ads = [ad('a', null), ad('b', null)];
    let size = { width: 0, height: 0 };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return { ...rectOf(this), ...size, right: size.width, bottom: size.height }; });
    mountArea();
    resized();
    settle();
    expect(windows()).toEqual([]);
    size = { width: 300, height: 200 };
    resized();
    settle();
    expect(windows().length).toBeGreaterThan(0);
    const stood = places();
    size = { width: 0, height: 0 };
    resized();
    expect(places()).toEqual(stood);
    expect([layer().style.width, layer().style.height], 'and with none again the layer stays as it was').toEqual(['300px', '200px']);
  });

  test('where a cover is shut too, the flock waits for both', () => {
    const ctl: { set: (c: boolean) => void } = { set: () => {} };
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    function Held() {
      const [covered, set] = useState(true);
      ctl.set = set;
      return <Posted props={propsOf([], { covered })} gap={20} above={20} shut />;
    }
    renderInWorld(<Held />, { settings: { cardSettings: CARDS } as never, chance: { random: seeded('t'), seed: () => 0 } });
    act(() => ctl.set(false));
    resized();
    settle();
    expect(windows()).toEqual([]);
    opens();
    settle();
    expect(windows().length).toBeGreaterThan(1);
  });
});

describe('AdFlock: the music', () => {
  /* The observers a test makes: the effect watches each music window's box, and a test says what the observer saw. */
  let observers: { cb: (e: { isIntersecting: boolean; target: Element }[]) => void; seen: Element[]; gone: boolean }[];
  beforeEach(() => {
    observers = [];
    vi.stubGlobal('IntersectionObserver', class {
      o = { cb: undefined as never, seen: [] as Element[], gone: false };
      constructor(cb: never) { this.o.cb = cb; observers.push(this.o); }
      observe(el: Element) { this.o.seen.push(el); }
      unobserve() {}
      disconnect() { this.o.gone = true; }
    });
  });
  const track = (key: string, music: Ad['music'] = 'mayhem', extra: Partial<Ad> = {}): Ad => ad(key, 'nothanks', { noThanks: 'no thanks', music, ...extra });
  const see = (i: number, isIntersecting: boolean): void => act(() => { const o = observers[i]!; o.cb([{ isIntersecting, target: o.seen[0]! }]); });
  const one = { settings: { 'adFlock.most': 1 } };

  test('a window whose ad has music starts its track\'s loop when it arrives, watches its own box, and is silent until the board says it plays', () => {
    pool.ads = [track('k', 'overdrive')];
    mountArea(one);
    expect(heard.loops.map((l) => l.key)).toEqual(['adflock.overdrive']);
    expect(observers.length).toBe(1);
    expect(observers[0]!.seen).toEqual([windows()[0]]);
    expect(heard.loops[0]!.gains.at(-1), 'silent before its observer reports').toBe(0);
    see(0, true);
    expect(heard.loops[0]!.gains.at(-1), 'the only window plays, at full').toBe(1);
  });

  test('a window holds no music until its observer first says it is on screen, so a flock that loads below the fold never takes the music from one in view', () => {
    pool.ads = [track('a')];
    mountArea(one);
    see(0, true);
    expect(heard.loops[0]!.gains.at(-1)).toBe(1);
    pool.ads = [track('b', 'overdrive')];
    renderInWorld(<AdFlockEffect {...propsOf([])} />, { settings: { cardSettings: { ...CARDS, ...one.settings } } as never, chance: { random: seeded('u'), seed: () => 0 } });
    expect(heard.loops[1]!.gains.at(-1), 'the newer window, not yet seen, is silent').toBe(0);
    expect(heard.loops[0]!.gains.at(-1), 'the window in view keeps its music').toBe(1);
    see(1, false);
    expect(heard.loops[0]!.gains.at(-1)).toBe(1);
  });

  test('an ad with no music starts no loop and watches nothing', () => {
    pool.ads = [ad('plain', 'nothanks', { noThanks: 'no thanks' })];
    mountArea(one);
    expect(heard.loops).toEqual([]);
    expect(observers).toEqual([]);
  });

  test('its gain follows the board: it falls to 0 when its window leaves the screen and returns to 1 when it comes back', () => {
    pool.ads = [track('k')];
    mountArea(one);
    see(0, false);
    expect(heard.loops[0]!.gains.at(-1)).toBe(0);
    expect(musicBoard.playing()).toBeNull();
    see(0, true);
    expect(heard.loops[0]!.gains.at(-1)).toBe(1);
  });

  test('of two windows on the page the newer plays, and the older takes the music back when the newer leaves the screen or closes', () => {
    pool.ads = [track('a')];
    const first = mountArea(one);
    const firstGain = () => heard.loops[0]!.gains.at(-1);
    see(0, true);
    expect(firstGain()).toBe(1);
    /* a second post's flock */
    pool.ads = [track('b', 'overdrive')];
    const second = renderInWorld(<AdFlockEffect {...propsOf([])} />, { settings: { cardSettings: { ...CARDS, ...one.settings } } as never, chance: { random: seeded('u'), seed: () => 0 } });
    expect(heard.loops.map((l) => l.id).length).toBe(2);
    see(1, true);
    expect(firstGain(), 'the older window\'s music is faded out').toBe(0);
    expect(heard.loops[1]!.gains.at(-1)).toBe(1);
    see(1, false);
    expect(firstGain(), 'the newer left the screen').toBe(1);
    see(1, true);
    expect(firstGain()).toBe(0);
    second.unmount();
    expect(firstGain(), 'the newer window\'s effect is gone').toBe(1);
    first.unmount();
    expect(musicBoard.playing()).toBeNull();
  });

  test('closing the window stops its loop, tears down its observer and takes it off the board', () => {
    pool.ads = [track('k')];
    mountArea(one);
    see(0, true);
    expect(musicBoard.playing()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'no thanks' }));
    expect(windows().length).toBe(0);
    expect(heard.loops[0]!.stops).toEqual([MUSIC_FADE_MS]);
    expect(observers[0]!.gone).toBe(true);
    expect(musicBoard.playing()).toBeNull();
  });

  test('a closed window\'s loop is told nothing more: the board\'s later changes reach only the windows still open', () => {
    vi.useFakeTimers();
    pool.ads = [track('a'), track('b', 'overdrive')];
    mountArea({ settings: { 'adFlock.most': 2 } });
    settle();
    see(0, true);
    see(1, true);
    const [older, newer] = heard.loops as [typeof heard.loops[0], typeof heard.loops[0]];
    const closing = newer.gains.at(-1) === 1 ? newer : older;
    const staying = closing === newer ? older : newer;
    const gone = observers[heard.loops.indexOf(closing)]!;
    const close = within(windows().find((w) => observers[heard.loops.indexOf(closing)]!.seen.includes(w))!).getByRole('button', { name: 'no thanks' });
    fireEvent.click(close);
    expect(gone.gone).toBe(true);
    const told = closing.gains.length;
    see(heard.loops.indexOf(staying), false);
    see(heard.loops.indexOf(staying), true);
    expect(staying.gains.slice(-2)).toEqual([0, 1]);
    expect(closing.gains.length, 'the closed window\'s loop hears nothing after its close').toBe(told);
  });

  test('each window\'s loop has an id of its own, so one window\'s caption is never released by another\'s', () => {
    vi.useFakeTimers();
    pool.ads = [track('a'), track('b', 'overdrive')];
    mountArea({ settings: { 'adFlock.most': 2 } });
    settle();
    const ids = heard.loops.map((l) => l.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(id).not.toBe('');
  });

  test('unmounting the effect stops every loop, tears down every observer and leaves the board empty', () => {
    vi.useFakeTimers();
    pool.ads = [track('a'), track('b', 'overdrive')];
    const { unmount } = mountArea({ settings: { 'adFlock.most': 2 } });
    settle();
    expect(heard.loops.length).toBe(2);
    see(0, true);
    see(1, true);
    expect(musicBoard.playing()).not.toBeNull();
    unmount();
    expect(heard.loops.map((l) => l.stops)).toEqual([[MUSIC_FADE_MS], [MUSIC_FADE_MS]]);
    expect(observers.every((o) => o.gone)).toBe(true);
    expect(musicBoard.playing()).toBeNull();
  });

  test('a post under a shut cover has no windows and so starts no music', () => {
    pool.ads = [track('k')];
    mountArea({ ...one, covered: true });
    expect(heard.loops).toEqual([]);
  });

  test('a moment starts none', () => {
    pool.ads = [track('k')];
    mountArea({ ...one, moment: { at: 1 } });
    expect(windows().length).toBe(1);
    expect(heard.loops).toEqual([]);
    expect(observers).toEqual([]);
  });

  test('a version\'s still starts none', () => {
    pool.ads = [track('k')];
    renderInWorld(<AdFlockEffect {...({ ...propsOf([]), still: true } as EffectProps)} />, { settings: { cardSettings: { ...CARDS, ...one.settings } } as never, chance: { random: seeded('t'), seed: () => 0 } });
    expect(heard.loops).toEqual([]);
  });

  test('with no IntersectionObserver the window counts as on screen', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    pool.ads = [track('k')];
    mountArea(one);
    expect(heard.loops[0]!.gains.at(-1)).toBe(1);
  });
});

describe('AdFlock: the flock arrives one window at a time, with its sounds', () => {
  /* Three windows, every gap 470 ms (the random at one half): they arrive at 0, 470 and 940. */
  const GAP = ARRIVAL_GAP.min + 0.5 * (ARRIVAL_GAP.max - ARRIVAL_GAP.min);
  const three = { settings: { 'adFlock.most': 3, 'adFlock.cover': 1.6 } };
  const half = (): number => 0.5;
  const mountThree = (o: { views?: (CardView | null)[]; moment?: { at: number } | null; covered?: boolean } = {}) => {
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    return renderInWorld(<AdFlockEffect {...propsOf(o.views ?? [], { covered: o.covered, moment: o.moment })} />, { settings: { cardSettings: { ...CARDS, ...three.settings } } as never, chance: { random: half, seed: () => 0 } });
  };
  const frame = (on: boolean): void => act(() => { for (const say of [...framing.says]) say(on); });
  const pass = (ms: number): void => act(() => { vi.advanceTimersByTime(ms); });
  const alerts = () => heard.plays.filter((p) => p.opts?.group === ALERT_GROUP);
  beforeEach(() => { vi.useFakeTimers(); });

  test('no window is drawn until the post is framed; then the first comes at once and each next after its gap, in the deal\'s order', () => {
    framing.auto = false;
    mountThree();
    expect(windows()).toEqual([]);
    pass(5000);
    expect(windows(), 'a post never framed shows its words alone').toEqual([]);
    frame(true);
    expect(windows().length).toBe(1);
    pass(GAP - 1);
    expect(windows().length).toBe(1);
    pass(1);
    expect(windows().length).toBe(2);
    pass(GAP - 1);
    expect(windows().length).toBe(2);
    pass(1);
    expect(windows().length).toBe(3);
    pass(10000);
    expect(windows().length).toBe(3);
    expect(vi.getTimerCount(), 'nothing is left running').toBe(0);
  });

  test('the layer is marked arriving from the deal until the last window lands, and never in a moment', () => {
    framing.auto = false;
    const { unmount } = mountThree();
    const layer = (): Element => document.querySelector('.dw-adflock-layer')!;
    expect(layer().hasAttribute('data-dw-arriving'), 'dealt and waiting to be framed').toBe(true);
    frame(true);
    pass(GAP);
    expect(windows().length).toBe(2);
    expect(layer().hasAttribute('data-dw-arriving'), 'one still to come').toBe(true);
    pass(GAP);
    expect(windows().length).toBe(3);
    expect(layer().hasAttribute('data-dw-arriving'), 'every window has landed').toBe(false);
    unmount();
    framing.auto = true;
    mountThree({ moment: { at: 1 } });
    expect(layer().hasAttribute('data-dw-arriving'), 'a moment has every window at once').toBe(false);
  });

  test('the area watched is the content area of the post\'s row, or the body where there is no row', () => {
    pool.ads = [ad('a', null), ad('b', null)];
    mountRow();
    expect(framing.watched.length).toBeGreaterThan(0);
    expect(framing.watched.every((el) => el.hasAttribute('data-kb-content-area'))).toBe(true);
  });

  test('where there is no row the watch is on the body the effect wraps', () => {
    pool.ads = [ad('a', null)];
    mountArea({ settings: { 'adFlock.most': 1 } });
    const root = document.querySelector('.dw-adflock')!;
    expect(framing.watched.length).toBeGreaterThan(0);
    expect(framing.watched.every((el) => el === (bodyOf(root) ?? root))).toBe(true);
  });

  test('the framed watch is stopped once the last window has landed, not only on unmount', () => {
    framing.auto = false;
    mountThree();
    frame(true);
    expect(framing.stops).toBe(0);
    pass(GAP);
    expect(framing.stops, 'one still to come').toBe(0);
    pass(GAP);
    expect(windows().length).toBe(3);
    expect(framing.stops).toBeGreaterThan(0);
    expect(framing.says).toEqual([]);
  });

  test('a pop-up lands on top: a spawn made while the deal still waits arrives at once with its alert, and a later deal window lands above it', () => {
    framing.auto = false;
    mountThree();
    frame(true);
    const before = windows();
    expect(before.length).toBe(1);
    heard.plays.length = 0;
    fireEvent.click(within(before[0]!).getByRole('button', { name: /^Cta / }));
    const spawned = windows().filter((w) => !before.includes(w));
    expect(spawned.length, 'the spawn is there at once').toBe(1);
    expect(heard.plays.map((p) => p.opts?.group)).toEqual([undefined, ALERT_GROUP]);
    pass(GAP);
    const now = windows();
    expect(now.length).toBe(3);
    const z = (el: HTMLElement) => Number(el.style.zIndex);
    const newcomer = now.find((w) => !before.includes(w) && !spawned.includes(w))!;
    expect(z(newcomer)).toBeGreaterThan(z(spawned[0]!));
    expect(z(newcomer)).toBeGreaterThan(z(before[0]!));
  });

  test('all four alerts are warmed: any may be drawn', () => {
    pool.ads = [ad('a', null, { alert: 'ding' }), ad('b', null, { alert: 'chimes' })];
    mountArea({ settings: { 'adFlock.most': 1, 'adFlock.cover': 0.1 } });
    expect(windows().length).toBe(1);
    const keys = heard.warmed.at(-1)!;
    expect(keys).toEqual(expect.arrayContaining([...ALERTS.map((a) => `adflock.${a}`), 'adflock.click', 'adflock.error']));
  });

  test('each window plays an alert as it appears, in the alerts\' group with their voices', () => {
    framing.auto = false;
    mountThree();
    frame(true);
    expect(alerts().length).toBe(1);
    expect(ALERTS.map((a) => `adflock.${a}`)).toContain(alerts()[0]!.key);
    expect(alerts()[0]!.opts).toEqual({ group: ALERT_GROUP, voices: ALERT_VOICES });
    pass(GAP * 2);
    expect(alerts().length).toBe(3);
    expect(alerts().every((p) => p.opts?.group === ALERT_GROUP && p.opts?.voices === ALERT_VOICES)).toBe(true);
  });

  test('a toy ad plays its own alert, or its look\'s', () => {
    pool.ads = [ad('a', null, { alert: 'ding', toy: { kind: 'wiggler' } }), ad('b', null, { look: 'keygen', toy: { kind: 'wiggler' } })];
    renderInWorld(<AdFlockEffect {...propsOf([])} />, { settings: { cardSettings: { ...CARDS, 'adFlock.most': 2, 'adFlock.cover': 1.6 } } as never, chance: { random: half, seed: () => 0 } });
    pass(2000);
    expect(alerts().map((p) => p.key).sort()).toEqual(pool.ads.map(alertKey).sort());
  });

  test('the alerts are drawn: a flock\'s windows do not all play the same, and none plays what the one before it did', () => {
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    let n = 0;
    const walk = (): number => { n += 0.37; return n % 1; };
    renderInWorld(<AdFlockEffect {...propsOf([])} />, { settings: { cardSettings: { ...CARDS, 'adFlock.most': 8, 'adFlock.cover': 3 } } as never, chance: { random: walk, seed: () => 0 } });
    pass(20000);
    const keys = alerts().map((p) => p.key);
    expect(keys.length).toBeGreaterThan(3);
    expect(new Set(keys).size, 'more than one alert sounds').toBeGreaterThan(1);
    keys.forEach((k, i) => { if (i > 0) expect(k, `window ${i} repeats the one before`).not.toBe(keys[i - 1]); });
  });

  test('an alert drawn with the deal is the one a window plays when it arrives: arriving draws nothing again unless a spawn just played the same', () => {
    framing.auto = false;
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    let late = false;
    /* Zero at the deal draws chord, ding, chord (each away from the one before); a random drawn on arrival (0.99) would pick another. */
    const random = (): number => (late ? 0.99 : 0);
    renderInWorld(<AdFlockEffect {...propsOf([])} />, { settings: { cardSettings: { ...CARDS, ...three.settings } } as never, chance: { random, seed: () => 0 } });
    frame(true);
    late = true;
    pass(GAP * 2);
    expect(alerts().map((p) => p.key)).toEqual(['adflock.chord', 'adflock.ding', 'adflock.chord']);
  });

  test('the arrival runs once a load: framed again, it goes on from where it was', () => {
    framing.auto = false;
    mountThree();
    frame(true);
    pass(300);
    frame(false);
    pass(5000);
    expect(windows().length, 'out of frame nothing arrives').toBe(1);
    frame(true);
    expect(windows().length, 'the ones that arrived stay, and it does not start over').toBe(1);
    pass(GAP - 300 - 1);
    expect(windows().length, 'the gap goes on from the 300 ms it had run').toBe(1);
    pass(1);
    expect(windows().length).toBe(2);
    frame(false);
    frame(true);
    pass(GAP);
    expect(windows().length).toBe(3);
    expect(alerts().length, 'each alert played once').toBe(3);
  });

  test('a cover shut holds the arrival back, and it goes on when the cover opens', () => {
    pool.ads = Array.from({ length: 11 }, (_, i) => ad(`k${i}`, null));
    const ctl: { set: (c: boolean) => void } = { set: () => {} };
    function Held() {
      const [covered, set] = useState(true);
      ctl.set = set;
      return <AdFlockEffect {...propsOf([], { covered })} />;
    }
    renderInWorld(<Held />, { settings: { cardSettings: { ...CARDS, ...three.settings } } as never, chance: { random: half, seed: () => 0 } });
    pass(5000);
    expect(windows()).toEqual([]);
    act(() => ctl.set(false));
    expect(windows().length).toBe(1);
    act(() => ctl.set(true));
    pass(5000);
    expect(windows()).toEqual([]);
    act(() => ctl.set(false));
    expect(windows().length, 'the one that arrived is still there').toBe(1);
    pass(GAP);
    expect(windows().length).toBe(2);
  });

  test('a window that has not arrived is not in the Lens\'s count, and the flock is not cleared before all have arrived', () => {
    framing.auto = false;
    const views: (CardView | null)[] = [];
    mountThree({ views });
    const last = () => views.filter((v): v is CardView => v !== null).at(-1)!;
    expect(last().state).toBe('0 ads up');
    expect(last().yours).toBe(false);
    frame(true);
    expect(last().state).toBe('1 ad up');
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows()).toEqual([]);
    expect(last().state, 'every one closed so far, but two are yet to come').toBe('0 ads up');
    pass(GAP);
    expect(last().state).toBe('1 ad up');
    fireEvent.click(closeOf(windows()[0]!));
    pass(GAP);
    fireEvent.click(closeOf(windows()[0]!));
    expect(last().state).toBe('Every ad closed');
  });

  test('a moment shows every window at once and plays nothing, framed or not', () => {
    framing.auto = false;
    mountThree({ moment: { at: 1 } });
    expect(windows().length).toBe(3);
    pass(5000);
    expect(heard.plays).toEqual([]);
    expect(framing.watched).toEqual([]);
    expect(heard.loops).toEqual([]);
    expect(heard.warmed.every((keys) => keys.length === 0)).toBe(true);
  });

  test('the sounds the dealt ads use are warmed, the alerts and the click and the error', () => {
    pool.ads = [ad('a', null), ad('b', null, { alert: 'ding' })];
    mountArea({ settings: { 'adFlock.most': 2 } });
    const keys = heard.warmed.at(-1)!;
    expect(keys).toEqual(expect.arrayContaining([...ALERTS.map((a) => `adflock.${a}`), 'adflock.click', 'adflock.error']));
  });

  test('every timer is cleared when the effect goes', () => {
    framing.auto = false;
    const world = mountThree();
    frame(true);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    world.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(framing.stops).toBeGreaterThan(0);
  });

  test('each window\'s music starts when it arrives, not when the flock is dealt', () => {
    const watching: { cb: (e: { isIntersecting: boolean; target: Element }[]) => void }[] = [];
    vi.stubGlobal('IntersectionObserver', class { constructor(cb: never) { watching.push({ cb }); } observe() {} unobserve() {} disconnect() {} });
    framing.auto = false;
    pool.ads = Array.from({ length: 3 }, (_, i) => ad(`m${i}`, null, { music: 'mayhem' }));
    renderInWorld(<AdFlockEffect {...propsOf([])} />, { settings: { cardSettings: { ...CARDS, ...three.settings } } as never, chance: { random: half, seed: () => 0 } });
    expect(heard.loops).toEqual([]);
    frame(true);
    expect(heard.loops.length).toBe(1);
    pass(GAP);
    expect(heard.loops.length).toBe(2);
    pass(GAP);
    expect(heard.loops.length).toBe(3);
  });

  describe('the sounds at a press', () => {
    const one = (extra: Record<string, number> = {}) => ({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 3, ...extra } });
    const clear = (): void => { heard.plays.length = 0; };
    const press = (name: string): void => { fireEvent.click(screen.getByRole('button', { name })); };

    test('an honest × plays the click, uncaptioned, and no alert', () => {
      pool.ads = [ad('a', null)];
      mountArea(one());
      clear();
      fireEvent.click(closeOf(windows()[0]!));
      expect(heard.plays).toEqual([{ key: 'adflock.click', opts: { caption: null } }]);
    });

    test('a call to action plays the click, then the alert of the ad it opens', () => {
      pool.ads = [ad('a', null)];
      mountArea(one());
      clear();
      press('Cta a');
      expect(heard.plays.map((p) => p.key)).toEqual(['adflock.click', expect.stringMatching(/^adflock\.(chord|ding|chimes|error)$/)]);
      expect(heard.plays[0]!.opts).toEqual({ caption: null });
      expect(heard.plays[1]!.opts).toEqual({ group: ALERT_GROUP, voices: ALERT_VOICES });
      expect(windows().length, 'the spawn arrived at once').toBe(2);
    });

    test('a no-thanks ad\'s × plays the error and stays; its line plays the click and closes', () => {
      pool.ads = [ad('a', 'nothanks', { noThanks: 'no thanks' })];
      mountArea(one());
      clear();
      fireEvent.click(closeOf(windows()[0]!));
      expect(heard.plays).toEqual([{ key: 'adflock.error', opts: undefined }]);
      expect(windows().length).toBe(1);
      clear();
      press('no thanks');
      expect(heard.plays).toEqual([{ key: 'adflock.click', opts: { caption: null } }]);
      expect(windows()).toEqual([]);
    });

    test('a dodging × plays the error at the dodge rate each time it leaps, and the click when it closes', () => {
      pool.ads = [ad('a', 'dodge')];
      mountArea(one());
      clear();
      fireEvent.click(closeOf(windows()[0]!));
      fireEvent.click(closeOf(windows()[0]!));
      expect(heard.plays).toEqual([{ key: 'adflock.error', opts: { rate: DODGE_RATE } }, { key: 'adflock.error', opts: { rate: DODGE_RATE } }]);
      clear();
      fireEvent.click(closeOf(windows()[0]!));
      expect(heard.plays).toEqual([{ key: 'adflock.click', opts: { caption: null } }]);
    });

    test('a hydra\'s × plays the click and then its spawn\'s alert; with no spawns left it plays the click alone', () => {
      pool.ads = [ad('a', 'hydra')];
      mountArea(one());
      clear();
      fireEvent.click(closeOf(windows()[0]!));
      expect(heard.plays.map((p) => p.key)).toEqual(['adflock.click', expect.stringMatching(/^adflock\.(chord|ding|chimes|error)$/)]);
      cleanup();
      mountArea(one({ 'adFlock.spawns': 0 }));
      clear();
      fireEvent.click(closeOf(windows()[0]!));
      expect(heard.plays.map((p) => p.key)).toEqual(['adflock.click']);
    });

    test('a spawn of a toy arrives at once with its alert, and a toy\'s redirected call to action plays no click', async () => {
      vi.useRealTimers();
      pool.ads = [ad('toy', null, { size: 'large', text: '', art: '🐛', toy: { kind: 'wiggler' }, alert: 'ding' })];
      mountArea(one());
      const w = windows()[0]!;
      clear();
      fireEvent.click(await within(w).findByRole('button', { name: 'toy spawns' }));
      expect(heard.plays.map((p) => p.key)).toEqual(['adflock.ding']);
      expect(heard.plays[0]!.opts).toEqual({ group: ALERT_GROUP, voices: ALERT_VOICES });
      clear();
      fireEvent.click(within(w).getByRole('button', { name: 'toy relabels' }));
      fireEvent.click(within(w).getByRole('button', { name: 'Go there' }));
      expect(heard.plays).toEqual([]);
    });

    test('nothing plays at a press in a moment', () => {
      pool.ads = [ad('a', 'hydra')];
      mountArea({ ...one(), moment: { at: 1 } });
      fireEvent.click(closeOf(windows()[0]!));
      expect(heard.plays).toEqual([]);
    });
  });
});

describe('AdFlock: the soft limit of windows a post shows', () => {
  const cta = (w: HTMLElement): HTMLElement => within(w).getByRole('button', { name: /^Cta / });
  /** Presses the call to action of `from` and returns the windows now up. */
  const pressCta = (from: HTMLElement): HTMLElement[] => { fireEvent.click(cta(from)); return windows(); };
  /** A flock of plain ads grown to `n` windows by presses on the newest, with the windows in the order they were made. */
  const grow = (n: number): HTMLElement[] => {
    pool.ads = [ad('a', null), ad('b', null)];
    mountRow({ settings: { 'adFlock.most': 2, 'adFlock.spawns': 0 } });
    settle();
    const order = [...windows()];
    while (order.length < n) {
      const now = pressCta(order[order.length - 1]!);
      order.push(now.find((w) => !order.includes(w))!);
    }
    return order;
  };
  beforeEach(() => { vi.useFakeTimers(); });

  test('at 16 windows another press recycles the oldest one that is not focused or pressed, and the count stays 16', () => {
    const order = grow(16);
    expect(windows().length).toBe(16);
    within(order[1]!).getByRole('group').focus();
    expect(order[1]!.contains(document.activeElement)).toBe(true);
    pressCta(order[15]!);
    expect(windows().length).toBe(16);
    expect(windows().includes(order[0]!), 'the oldest is gone').toBe(false);
    expect(windows().includes(order[1]!), 'the focused window stays').toBe(true);
    expect(order[1]!.contains(document.activeElement), 'and keeps its focus').toBe(true);
    /* The pressed window is not the one recycled even where it is the oldest eligible: order[2] is pressed, focus is on order[1], so order[3] goes. */
    pressCta(order[2]!);
    expect(windows().length).toBe(16);
    expect(windows().includes(order[2]!), 'the pressed window stays').toBe(true);
    expect(windows().includes(order[3]!), 'the next oldest is gone').toBe(false);
  });

  test('the oldest is the earliest made, not the longest unraised: a window the reader raised is still the one recycled', () => {
    const order = grow(16);
    /* A press on a window raises it to the top of the stack; it was still made first. */
    fireEvent.pointerDown(order[0]!);
    expect(windows()[15], 'the raised window is at the top of the stack').toBe(order[0]!);
    pressCta(order[15]!);
    expect(windows().length).toBe(16);
    expect(windows().includes(order[0]!), 'the earliest made is gone, raised or not').toBe(false);
    expect(windows().includes(order[1]!), 'and the next earliest stays').toBe(true);
  });

  test('a window still waiting to arrive is never the one recycled: the post recycles an arrived one or none, and every waiting window arrives', () => {
    const all = Array.from({ length: 18 }, (_, i) => ad(`w${i}`, null));
    pool.ads = all;
    const mount = () => mountRow({ settings: { 'adFlock.most': 18, 'adFlock.cover': 50, 'adFlock.spawns': 0 } });
    mount();
    settle();
    const dealtAll = windows().length;
    expect(dealtAll, 'a hand past the limit is dealt').toBeGreaterThanOrEqual(SOFT);
    cleanup();
    mount();
    expect(windows().length, 'only the first has arrived').toBe(1);
    expect(document.querySelector('.dw-adflock-layer[data-dw-arriving]'), 'the rest are waiting').not.toBeNull();
    pressCta(windows()[0]!);
    expect(windows().length, 'the only arrived window is the pressed one, so none is recycled').toBe(2);
    settle();
    expect(windows().length, 'every waiting window arrived, and the spawn is there too').toBe(dealtAll + 1);
  });

  test('a call to action spends no spawn of a hydra: with one spawn, presses on the call to action leave it for the hydra\'s ×', () => {
    pool.ads = [ad('h', 'hydra')];
    mountRow({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 1 } });
    for (let n = 2; n <= 5; n++) { pressCta(windows()[0]!); expect(windows().length).toBe(n); }
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows().length, 'the hydra closed and one opened in its place').toBe(5);
    fireEvent.click(closeOf(windows()[0]!));
    expect(windows().length, 'the one spawn is spent now: the next × only closes').toBe(4);
  });

  test('below 16 windows nothing is recycled', () => {
    const order = grow(15);
    pressCta(order[14]!);
    expect(windows().length).toBe(16);
    for (const w of order) expect(windows().includes(w)).toBe(true);
  });

  test('a recycled window adds no sound beyond the click and alert of the spawn itself', () => {
    const order = grow(16);
    const before = heard.plays.length;
    pressCta(order[15]!);
    const plays = heard.plays.slice(before).map((p) => p.key);
    expect(plays, 'the click and the new window\'s alert, as at any spawn').toEqual(['adflock.click', expect.stringMatching(/^adflock\.(chord|ding|chimes|error)$/)]);
  });

  test('the pressed window is never recycled even where focus is elsewhere and it is the oldest', () => {
    const order = grow(16);
    pressCta(order[0]!);
    expect(windows().includes(order[0]!)).toBe(true);
    expect(windows().includes(order[1]!)).toBe(false);
    expect(windows().length).toBe(16);
  });
});

describe('AdFlock: focus when a hydra\'s × closes among more windows than the limit', () => {
  const toyAd = (key: string): Ad => ad(key, null, { size: 'large', text: '', art: '🐛', toy: { kind: 'wiggler' } });
  afterEach(() => { delete (window as { __toySeen?: unknown[] }).__toySeen; delete (window as { __toyStill?: boolean[] }).__toyStill; });

  test('focus goes to the window that followed the hydra, though an older one below it in the list was recycled in the same update', async () => {
    const toy = toyAd('toy');
    pool.ads = [toy];
    /* What the screen's random draws, set by the test: below the limit 0 is the first ad of the pool (the toy); at the limit a spawn draws from the ads that are no toy's, where 0.4 and 0 are the plain one and 0.9 the hydra. */
    let pick = 0;
    renderInWorld(<AdFlockEffect {...propsOf([])} />, { settings: { cardSettings: { ...CARDS, 'adFlock.most': 1, 'adFlock.spawns': 3 } } as never, chance: { random: () => pick, seed: () => 0 } });
    const button = await within(windows()[0]!).findByRole('button', { name: 'toy spawns' });
    const spawnToy = (): void => { fireEvent.click(button); };
    const added = (act_: () => void): HTMLElement => { const before = windows(); act_(); return windows().find((w) => !before.includes(w))!; };
    /* Toys past the limit, which recycles none of them: the pool is the toy alone, so a spawn at the limit still draws it. */
    for (let n = 0; n < 40 && windows().length < 17; n++) spawnToy();
    expect(windows().length, 'a pool of toys alone opens a window at every press, up to 17 and past the limit').toBe(17);
    pool.ads.push(ad('p', null), ad('h', 'hydra'));
    pick = 0.4;
    const plain = added(spawnToy);
    /* The plain window holds focus while the hydra and then a toy after it open, so the limit recycles neither. */
    within(plain).getByRole('group').focus();
    pick = 0.9;
    const hydra = added(spawnToy);
    pick = 0;
    const after = added(() => fireEvent.click(within(hydra).getByRole('button', { name: /^Cta h/ })));
    expect(windows().length, 'past the limit, with nothing to recycle').toBe(20);
    const x = closeOf(hydra);
    x.focus();
    expect(hydra.contains(document.activeElement)).toBe(true);
    /* The × closes the hydra and opens another plain window; the first plain window, no longer focused, is the earliest-made one that may go, and it stood below the hydra. */
    fireEvent.click(x);
    expect(windows().includes(plain), 'the plain window was recycled').toBe(false);
    expect(windows().includes(hydra)).toBe(false);
    expect(document.activeElement, 'focus is on the title bar of the window that followed the hydra').toBe(within(after).getByRole('group'));
  });
});

describe('AdFlock: a toy\'s spawn and the soft limit', () => {
  const toyAd = (key: string): Ad => ad(key, null, { size: 'large', text: '', art: '🐛', toy: { kind: 'wiggler' } });
  afterEach(() => { delete (window as { __toySeen?: unknown[] }).__toySeen; delete (window as { __toyStill?: boolean[] }).__toyStill; });

  test('a toy\'s spawn spends no budget: at zero spawns it still opens a window, again and again', async () => {
    pool.ads = [toyAd('toy')];
    mountArea({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 0 } });
    const button = await within(windows()[0]!).findByRole('button', { name: 'toy spawns' });
    for (let n = 2; n <= 5; n++) {
      fireEvent.click(button);
      expect(windows().length).toBe(n);
    }
  });

  test('when no window may be recycled (all are toys) the new one is added anyway, past 16, and no toy is removed', async () => {
    pool.ads = [toyAd('toy')];
    mountArea({ settings: { 'adFlock.most': 1, 'adFlock.spawns': 0 } });
    const first = windows()[0]!;
    const button = await within(first).findByRole('button', { name: 'toy spawns' });
    for (let n = 0; n < 20; n++) fireEvent.click(button);
    expect(windows().length).toBe(21);
    expect(windows().includes(first)).toBe(true);
  });

  test('a toy window survives the limit among plain ones, and the plain ones go; once the post shows 16, a spawn draws no toy, so the post holds 16', async () => {
    vi.useFakeTimers();
    pool.ads = [toyAd('toy'), ad('p', null)];
    mountArea({ settings: { 'adFlock.most': 2, 'adFlock.spawns': 0 } });
    settle();
    const toy = windows().find((w) => w.getAttribute('data-size') === 'large') ?? null;
    const plain = windows().find((w) => w !== toy);
    if (!toy || !plain) throw new Error('both ads are dealt');
    const isToy = (w: HTMLElement): boolean => w.getAttribute('data-size') === 'large';
    const seenToys = new Set<HTMLElement>([toy]);
    let last = plain;
    let atLimit = 0;
    for (let n = 0; n < 40; n++) {
      const before = windows();
      fireEvent.click(cta(last));
      const made = windows().find((w) => !before.includes(w))!;
      /* The owner's answer to question 26: a spawn made while the post shows 16 windows draws from the ads that are no toy's. */
      if (before.length >= 16) { atLimit++; expect(isToy(made), `press ${n + 1}, at ${before.length} windows, drew a toy`).toBe(false); }
      for (const w of windows()) if (isToy(w)) seenToys.add(w);
      last = windows().filter((w) => !isToy(w)).pop() ?? last;
    }
    expect(atLimit, 'most presses were made at the limit').toBeGreaterThan(20);
    for (const t of seenToys) expect(windows().includes(t), 'no toy is ever recycled').toBe(true);
    expect(seenToys.size, 'toys were drawn below the limit').toBeGreaterThan(1);
    expect(windows().length, 'the post holds at the limit').toBe(16);
  });
  const cta = (w: HTMLElement): HTMLElement => within(w).getByRole('button', { name: /^Cta / });
});
