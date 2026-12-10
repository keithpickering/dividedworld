/**
 * The smoke's behavior (docs/plans/2026-10-29-screens-web-plan.md, Task 1; the glass polish design,
 * section 6): the smoke is one field of layers, and a surface draws each layer as a masked element
 * in its recipe's color. None is drawn under `off`; a third of each layer's opacity under `low`;
 * the ground is there before the masks have decoded, and when they never do. jsdom paints nothing and
 * decodes no image, so these read the elements and their styles with a stand-in loader: what the page
 * looks like is tools/check-glass-contrast.mjs's model and e2e/glass-text.spec.ts's measurement.
 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { renderInWorld, testGlass } from '../test-world.tsx';
import type { FieldLayer, GlassTheme, LayerColor } from '../types.ts';
import { fieldMasks, GRACE_MS, type LoadMask } from './field.ts';
import { Page } from './Page.tsx';
import { Smoke } from './Smoke.tsx';
import { holdSmoke, smokeClock } from './smoke-hold.ts';

const shape = (seed: number, seconds = 28, travel = 120, lit: FieldLayer['lit'] = 'floor'): FieldLayer => ({
  kind: 'soft', lit, scale: [1, 2], seed, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max: 0.5, drift: { seconds, travel },
});
const LIGHTS = { top: { at: 0.58, spread: 0.4 }, floor: {} } as const;
const color = (c: string, opacity: number): LayerColor => ({ color: c, opacity });
/** A baked set for a class of the size jsdom's window is (1024 by 768), a mask for each of `n` layers, named by the tag and the layer. */
const masksFor = (wide: number, narrow: number) => ({
  wide: [{ width: 1024, height: 768, density: 1, urls: Array.from({ length: wide }, (_, i) => `/haze/w-${i}.webp`) }],
  narrow: [{ width: 390, height: 844, density: 1, urls: Array.from({ length: narrow }, (_, i) => `/haze/n-${i}.webp`) }],
});

/* A field of three layers and one narrow, and two recipes: one with narrow colors of its own, one plain. */
const glass = {
  keys: { standard: {}, high: {} },
  smoke: {
    field: { layers: [shape(3, 28, 120), shape(7, 40, 90), shape(9, 60, 60)], narrow: [shape(11, 90, 40)], lights: LIGHTS, masks: masksFor(3, 1) },
    recipes: {
      deep: { colors: [color('#8040ff', 1), color('#00e0ff', 0.55), color('#000000', 0)], narrowColors: [color('#8040ff', 0.6)] },
      calm: { colors: [color('#00e0ff', 0.6), color('#8040ff', 0.4), color('#ff0000', 0.2)] },
    },
    surfaces: { hud: 'deep', hand: 'calm', play: 'calm', react: 'calm', turn: 'calm', effect: 'calm', vending: 'calm', characters: 'calm', rankings: 'calm', log: 'deep', settings: 'calm', account: 'calm', settlement: 'calm' },
  },
  calm: { opacity: 0.85, feather: 32 },
  type: {}, weights: {}, leadings: {}, trackings: {}, space: {}, measures: {}, fonts: [], classes: {}, orbs: { gradients: [], body: { core: '', edge: '' } },
} as unknown as GlassTheme;

const world = { ui: { glass } } as unknown as Kayfa;
const inWorld = (node: ReactNode) => <KayfaProvider value={world}>{node}</KayfaProvider>;

let asked: string[] = [];
/** A loader that answers at once, and counts what it was asked. */
const instant: LoadMask = async (url) => { asked.push(url); return url; };
let narrow = false;
let mediaCalls = 0;
let narrowListeners: ((e: { matches: boolean }) => void)[] = [];

beforeEach(() => {
  asked = []; narrow = false; narrowListeners = [];
  fieldMasks.reset();
  fieldMasks.setLoader(instant);
  mediaCalls = 0;
  vi.stubGlobal('matchMedia', (q: string) => (mediaCalls++, {
    get matches() { return /max-width/.test(q) && narrow; }, media: q,
    addEventListener: (_: string, f: (e: { matches: boolean }) => void) => { narrowListeners.push(f); },
    removeEventListener: (_: string, f: (e: { matches: boolean }) => void) => { narrowListeners = narrowListeners.filter((x) => x !== f); },
  }));
});
afterEach(() => {
  fieldMasks.reset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-kb-motion');
  document.documentElement.removeAttribute('data-kb-smoke-level');
});

/** Let the loader's promises land and React draw what they gave. */
const ready = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
const layers = (c: HTMLElement | Document = document) => [...c.querySelectorAll<HTMLElement>('.kb-smoke-layer')];
/** A layer's drawn color as [r, g, b, a], from the ink and alpha the component hands to base.css (which mixes them). */
function rgba(el: HTMLElement): number[] {
  const ink = el.style.getPropertyValue('--kb-field-ink');
  const n = ink ? Number.parseInt(ink.slice(1), 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, Number(el.style.getPropertyValue('--kb-field-alpha'))];
}

describe('Smoke', () => {
  it('draws one masked element per field layer, in the recipe\'s colors at its opacities, and no svg', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    const els = layers(container);
    expect(els).toHaveLength(3);
    expect(rgba(els[0]!)).toEqual([0x80, 0x40, 0xff, 1]);
    expect(rgba(els[1]!)).toEqual([0x00, 0xe0, 0xff, 0.55]);
    expect(container.querySelector('svg')).toBeNull();
    /* Each layer's mask is its own baked image, by the URL the instance gave it. */
    expect(els.map((e) => e.style.getPropertyValue('--kb-field-mask'))).toEqual([
      'url("/haze/w-0.webp")', 'url("/haze/w-1.webp")', 'url("/haze/w-2.webp")',
    ]);
  });

  it('draws a layer the recipe gives opacity 0 as an element in transparent color, so a crossing can fade it in', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(rgba(layers(container)[2]!)[3]).toBe(0);
  });

  it('chooses the recipe by the surface', async () => {
    const { container } = render(inWorld(<Smoke surface="hand" />));
    await ready();
    expect(layers(container).map((e) => rgba(e)[3])).toEqual([0.6, 0.4, 0.2]);
  });

  it('shows the ground alone until the masks have decoded, then draws over it', async () => {
    const answers: (() => void)[] = [];
    fieldMasks.setLoader((url) => new Promise((res) => { answers.push(() => res(url)); }));
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(layers(container)).toHaveLength(0);
    expect(container.querySelector('[data-kb-ground]')).not.toBeNull();
    /* Its data mark is there from the start: the surface says what it will draw. */
    expect(container.querySelector('[data-kb-smoke]')).not.toBeNull();
    expect(answers).toHaveLength(3);
    answers.forEach((a) => a());
    await ready();
    expect(layers(container)).toHaveLength(3);
  });

  it('draws no smoke element under off, and keeps the ground', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" level="off" />));
    await ready();
    expect(container.querySelector('[data-kb-smoke]')).toBeNull();
    expect(layers(container)).toHaveLength(0);
    expect(container.querySelector('[data-kb-ground]')).not.toBeNull();
    expect(asked).toEqual([]);
  });

  it('draws a third of each layer\'s opacity under low', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" level="low" />));
    await ready();
    const got = layers(container).map((e) => rgba(e)[3]!);
    expect(got[0]).toBeCloseTo(1 / 3, 3);
    expect(got[1]).toBeCloseTo(0.55 / 3, 3);
    expect(got[2]).toBe(0);
  });

  it('takes the player\'s preference from the root when no level is given, and follows it when it changes', async () => {
    const root = document.documentElement;
    root.setAttribute('data-kb-smoke-level', 'off');
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(container.querySelector('[data-kb-smoke]')).toBeNull();
    expect(container.querySelector('[data-kb-ground]')).not.toBeNull();
    await act(async () => { root.setAttribute('data-kb-smoke-level', 'low'); await Promise.resolve(); });
    await ready();
    expect(rgba(layers(container)[0]!)[3]).toBeCloseTo(1 / 3, 3);
    await act(async () => { root.removeAttribute('data-kb-smoke-level'); await Promise.resolve(); });
    expect(rgba(layers(container)[0]!)[3]).toBe(1);
  });

  it('draws the field\'s narrow layers below 600px, in the recipe\'s narrow colors, else its first colors', async () => {
    narrow = true;
    const deep = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(layers(deep.container).map((e) => rgba(e))).toEqual([[0x80, 0x40, 0xff, 0.6]]);
    deep.unmount();
    const plain = render(inWorld(<Smoke surface="hand" />));
    await ready();
    expect(layers(plain.container).map((e) => rgba(e))).toEqual([[0x00, 0xe0, 0xff, 0.6]]);
  });

  it('moves to the other set when the width class changes, and lets the old masks go', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(layers(container)).toHaveLength(3);
    const first = masksFor(3, 1).wide[0]!.urls;
    expect(first.every((u) => fieldMasks.ready(u))).toBe(true);
    narrow = true;
    await act(async () => { for (const f of narrowListeners) f({ matches: true }); });
    await ready();
    expect(layers(container)).toHaveLength(1);
    expect(layers(container)[0]!.style.getPropertyValue('--kb-field-mask')).toBe('url("/haze/n-0.webp")');
    expect(fieldMasks.ready('/haze/n-0.webp')).toBe(true);
  });

  it('lets every mask go once smoke goes off and the grace has passed', async () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(inWorld(<Smoke surface="hud" />));
      await ready();
      const urls = masksFor(3, 1).wide[0]!.urls;
      expect(urls.every((u) => fieldMasks.ready(u))).toBe(true);
      rerender(inWorld(<Smoke surface="hud" level="off" />));
      await ready();
      expect(layers(container)).toHaveLength(0);
      expect(urls.every((u) => fieldMasks.ready(u))).toBe(true);
      await act(async () => { await vi.advanceTimersByTimeAsync(GRACE_MS); });
      expect(urls.some((u) => fieldMasks.ready(u))).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it('draws no layer where the instance supplies no masks, and the ground shows', async () => {
    const bare = { ui: { glass: { ...glass, smoke: { ...glass.smoke, field: { ...glass.smoke.field, masks: undefined } } } } } as unknown as Kayfa;
    const { container } = render(<KayfaProvider value={bare}><Smoke surface="hud" /></KayfaProvider>);
    await ready();
    expect(layers(container)).toHaveLength(0);
    expect(container.querySelector('[data-kb-ground]')).not.toBeNull();
    expect(container.querySelector('[data-kb-drawn]')).toBeNull();
    expect(asked).toEqual([]);
  });

  it('draws a layer from no canvas and no WebGL: the page makes neither for the haze', async () => {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const created = vi.spyOn(document, 'createElement');
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(layers(container)).toHaveLength(3);
    expect(canvas).not.toHaveBeenCalled();
    expect(created.mock.calls.filter(([tag]) => String(tag).toLowerCase() === 'canvas')).toEqual([]);
  });

  it('draws only the wide layers where the field has no narrow ones, at any width', async () => {
    narrow = true;
    const bare = { ui: { glass: { ...glass, smoke: { ...glass.smoke, field: { layers: glass.smoke.field.layers, lights: LIGHTS, masks: masksFor(3, 0) } } } } } as unknown as Kayfa;
    const { container } = render(<KayfaProvider value={bare}><Smoke surface="hud" /></KayfaProvider>);
    await ready();
    expect(layers(container)).toHaveLength(3);
  });

  describe('the top light', () => {
    /* A field of two layers lit from the top and one from the floor, and a narrow one of each. */
    const lit = {
      ...glass,
      smoke: {
        ...glass.smoke,
        field: {
          layers: [shape(3, 28, 120, 'top'), shape(7, 40, 90, 'top'), shape(9, 60, 60, 'floor')],
          narrow: [shape(11, 90, 40, 'top'), shape(13, 60, 30, 'floor')],
          lights: LIGHTS,
          masks: masksFor(3, 2),
        },
      },
    } as unknown as GlassTheme;
    const topWorld = { ui: { glass: lit } } as unknown as Kayfa;
    const view = (node: ReactNode) => <KayfaProvider value={topWorld}>{node}</KayfaProvider>;
    const wrapper = (c: HTMLElement) => c.querySelector<HTMLElement>('.kb-smoke-top');

    it('wraps the layers lit from the top in one element, and leaves a floor layer outside it', async () => {
      const { container } = render(view(<Smoke surface="hud" />));
      await ready();
      const top = wrapper(container)!;
      expect(top).not.toBeNull();
      expect(container.querySelectorAll('.kb-smoke-top')).toHaveLength(1);
      expect([...top.children].map((e) => e.className)).toEqual(['kb-smoke-layer', 'kb-smoke-layer']);
      const all = layers(container);
      expect(all).toHaveLength(3);
      expect(top.contains(all[0]!) && top.contains(all[1]!)).toBe(true);
      expect(top.contains(all[2]!)).toBe(false);
    });

    it('hands the wrapper the light\'s place and spread, and the window\'s place, and the layers inside none of their own', async () => {
      const { container } = render(view(<Smoke surface="hud" />));
      await ready();
      const top = wrapper(container)!;
      expect(top.style.getPropertyValue('--kb-top-at')).toBe('0.58');
      expect(top.style.getPropertyValue('--kb-top-spread')).toBe('0.4');
      expect(top.style.getPropertyValue('--kb-field-x')).not.toBe('');
      const all = layers(container);
      expect(all[0]!.style.getPropertyValue('--kb-field-x')).toBe('');
      expect(all[2]!.style.getPropertyValue('--kb-field-x')).not.toBe('');
    });

    it('draws the wrapper with no light\'s place when the field is narrow: the light spans the width', async () => {
      narrow = true;
      const { container } = render(view(<Smoke surface="hud" />));
      await ready();
      const top = wrapper(container)!;
      expect(top).not.toBeNull();
      expect(top.style.getPropertyValue('--kb-top-at')).toBe('');
      expect(top.style.getPropertyValue('--kb-top-spread')).toBe('');
      expect(layers(container)).toHaveLength(2);
    });

    it('lays the envelope as a veil on a top group that is the field\'s first, and keeps the mask on one that comes after a floor layer', async () => {
      const first = render(view(<Smoke surface="hud" />));
      await ready();
      expect(wrapper(first.container)).toHaveAttribute('data-kb-veil', '');
      first.unmount();
      /* A floor layer before the top ones: a veil would hide it, so that group keeps its mask. */
      const after = {
        ...glass,
        smoke: { ...glass.smoke, field: { layers: [shape(9, 60, 60, 'floor'), shape(3, 28, 120, 'top'), shape(7, 40, 90, 'top')], lights: LIGHTS, masks: masksFor(3, 0) } },
      } as unknown as GlassTheme;
      const late = render(<KayfaProvider value={{ ui: { glass: after } } as unknown as Kayfa}><Smoke surface="hud" /></KayfaProvider>);
      await ready();
      expect(wrapper(late.container)).not.toBeNull();
      expect(wrapper(late.container)).not.toHaveAttribute('data-kb-veil');
    });

    it('draws no wrapper where no layer is lit from the top', async () => {
      const { container } = render(inWorld(<Smoke surface="hud" />));
      await ready();
      expect(wrapper(container)).toBeNull();
    });
  });

  it('is hidden from the accessibility tree: it says nothing', () => {
    const { container } = render(inWorld(<Smoke surface="hud" />));
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });

  it('puts an opaque ground under the smoke, before the smoke in the document', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    const ground = container.querySelector<HTMLElement>('[data-kb-ground]');
    const smoke = container.querySelector('[data-kb-smoke]');
    expect(ground!.style.background).toBe('var(--kb-glass-ground)');
    expect(ground!.compareDocumentPosition(smoke!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the data marks the rendered measurement reads: the surface on the window, the recipe on the layers', async () => {
    const { container } = render(inWorld(<Smoke surface="log" />));
    await ready();
    expect(container.querySelector('.kb-smoke')).toHaveAttribute('data-kb-surface', 'log');
    expect(container.querySelector('.kb-smoke-layers')).toHaveAttribute('data-kb-smoke', 'deep');
  });
});

describe('the crossing', () => {
  it('changes each layer\'s color on the same elements when the surface changes, never remounting them', async () => {
    const { container, rerender } = render(inWorld(<Smoke surface="hand" />));
    await ready();
    const before = layers(container);
    const colors = before.map((e) => rgba(e));
    rerender(inWorld(<Smoke surface="hud" />));
    await ready();
    const after = layers(container);
    expect(after).toHaveLength(before.length);
    after.forEach((e, i) => expect(e).toBe(before[i]));
    expect(after.map((e) => rgba(e))).not.toEqual(colors);
    expect(rgba(after[0]!)).toEqual([0x80, 0x40, 0xff, 1]);
  });

  it('does the same on one mounted Page moving from the Vending Machine\'s surface to the log\'s', async () => {
    function Moves() {
      const [surface, set] = useState<'vending' | 'log'>('vending');
      return <><button type="button" onClick={() => set('log')}>Cross</button><Page surface={surface}><p>page</p></Page></>;
    }
    const { container } = renderInWorld(<Moves />, { path: '/vending', glass: { ...testGlass, smoke: glass.smoke } });
    await ready();
    /* The page's own window: the menu bar's pane stands on a window of the same surface of its own (checked below). */
    const own = () => [...container.querySelectorAll<HTMLElement>('.kb-glass-page > .kb-smoke .kb-smoke-layer')];
    const before = own();
    expect(before).toHaveLength(3);
    const colors = before.map((e) => rgba(e));
    await act(async () => { await userEvent.click(screen.getByRole('button', { name: 'Cross' })); });
    await ready();
    const after = own();
    after.forEach((e, i) => expect(e).toBe(before[i]));
    expect(after.map((e) => rgba(e))).not.toEqual(colors);
    expect(container.querySelector('.kb-glass-page > .kb-smoke')).toHaveAttribute('data-kb-surface', 'log');
    expect(container.querySelector('nav.kb-glass-menu > .kb-smoke')).toHaveAttribute('data-kb-surface', 'log');
  });

  it('shares one set of masks between windows: two surfaces ask for three URLs, not six', async () => {
    render(inWorld(<><Smoke surface="hud" /><Smoke surface="hand" /></>));
    await ready();
    expect(asked).toEqual(['/haze/w-0.webp', '/haze/w-1.webp', '/haze/w-2.webp']);
  });
});

describe('the windows', () => {
  /** Puts each window's own element where a test says it is, and the viewport as jsdom has it. */
  function place(at: Record<string, { left: number; top: number; width?: number }>, laidOut?: number) {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const p = at[this.dataset.kbSurface ?? ''] ?? { left: 0, top: 0 };
      return { left: p.left, top: p.top, right: p.left + (p.width ?? 100), bottom: p.top + 100, width: p.width ?? 100, height: 100, x: p.left, y: p.top, toJSON: () => ({}) } as DOMRect;
    });
    if (laidOut !== undefined) vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(laidOut);
  }
  const translate = (el: HTMLElement) => [el.style.getPropertyValue('--kb-field-x'), el.style.getPropertyValue('--kb-field-y')];

  it('translates each layer by minus its window\'s own place, so two windows differ by exactly their offset', async () => {
    place({ hud: { left: 120, top: 700 }, log: { left: 0, top: 0 } });
    const { container } = render(inWorld(<><div id="a"><Smoke surface="log" /></div><div id="b"><Smoke surface="hud" /></div></>));
    await ready();
    const [a, b] = [container.querySelector<HTMLElement>('#a .kb-smoke-layer')!, container.querySelector<HTMLElement>('#b .kb-smoke-layer')!];
    expect(translate(a)).toEqual(['0px', '0px']);
    expect(translate(b)).toEqual(['-120px', '-700px']);
    expect(Number.parseFloat(translate(a)[0]!) - Number.parseFloat(translate(b)[0]!)).toBe(120);
    expect(Number.parseFloat(translate(a)[1]!) - Number.parseFloat(translate(b)[1]!)).toBe(700);
  });

  it('sizes each layer to the viewport plus its own travel, so the drift never bares an edge', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    const [w, h] = [document.documentElement.clientWidth || window.innerWidth, window.innerHeight];
    expect(layers(container).map((e) => [e.style.width, e.style.height])).toEqual([
      [`${w + 120}px`, `${h}px`], [`${w + 90}px`, `${h}px`], [`${w + 60}px`, `${h}px`],
    ]);
  });

  it('measures again when the window resizes, and when its own box changes size (a drawer opened)', async () => {
    place({ hud: { left: 0, top: 500 } });
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(translate(layers(container)[0]!)).toEqual(['0px', '-500px']);
    place({ hud: { left: 0, top: 640 } });
    await act(async () => { window.dispatchEvent(new Event('resize')); await new Promise((r) => requestAnimationFrame(() => r(null))); });
    expect(translate(layers(container)[0]!)).toEqual(['0px', '-640px']);
  });

  it('measures again when an overlay says it has placed itself', async () => {
    place({ hud: { left: 0, top: 10 } });
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    place({ hud: { left: 33, top: 77 } });
    await act(async () => { window.dispatchEvent(new Event('kb-field-placed')); await new Promise((r) => requestAnimationFrame(() => r(null))); });
    expect(translate(layers(container)[0]!)).toEqual(['-33px', '-77px']);
  });

  it('works in its own pixels inside a zoomed window (the HUD below 1440px): sizes and offsets divide by the zoom', async () => {
    /* The window is drawn at half scale: 100px of its box is 50px on screen. */
    place({ hud: { left: 100, top: 400, width: 50 } }, 100);
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    const el = layers(container)[0]!;
    const [w, h] = [document.documentElement.clientWidth || window.innerWidth, window.innerHeight];
    expect(translate(el)).toEqual(['-200px', '-800px']);
    expect(el.style.width).toBe(`${(w + 120) * 2}px`);
    expect(el.style.height).toBe(`${h * 2}px`);
    expect(el.style.getPropertyValue('--kb-field-travel')).toBe('240px');
  });
});

describe('the drift clock', () => {
  it('starts each layer at a negative delay from the page\'s clock, so a window that mounts later is in phase', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(100_000);
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    const els = layers(container);
    /* 100s into the page: a layer of 28s runs back and forth in 56s, so it is 44s in; 40s in 80s: 20s; 60s in 120s: 100s. */
    expect(els.map((e) => e.style.getPropertyValue('--kb-field-delay'))).toEqual(['-44s', '-20s', '-100s']);
    expect(els.map((e) => e.style.getPropertyValue('--kb-field-seconds'))).toEqual(['28s', '40s', '60s']);
    expect(els.map((e) => e.style.getPropertyValue('--kb-field-travel'))).toEqual(['120px', '90px', '60px']);
  });

  it('is the same phase in a window that mounts later: delay and time since the mount add up to the same point of the cycle', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    const first = render(inWorld(<Smoke surface="hud" />));
    await ready();
    now.mockReturnValue(31_000);
    const second = render(inWorld(<Smoke surface="hand" />));
    await ready();
    const delay = (c: HTMLElement) => Number.parseFloat(layers(c)[0]!.style.getPropertyValue('--kb-field-delay'));
    /* At 31s: the first window's layer is 21s into its run on top of its start, the second's has just begun. */
    const cycle = 56;
    const phaseAt31 = (d: number, mountedAt: number) => (((-d + (31 - mountedAt)) % cycle) + cycle) % cycle;
    expect(phaseAt31(delay(first.container), 10)).toBeCloseTo(phaseAt31(delay(second.container), 31), 6);
  });

  it('keeps its delay when the surface changes, so a crossing does not restart the drift', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(5_000);
    const { container, rerender } = render(inWorld(<Smoke surface="hand" />));
    await ready();
    const first = layers(container).map((e) => e.style.getPropertyValue('--kb-field-delay'));
    now.mockReturnValue(9_000);
    rerender(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(layers(container).map((e) => e.style.getPropertyValue('--kb-field-delay'))).toEqual(first);
  });

  /* A layer element is only drawn once its mask has decoded, so its phase is the clock then, not at its window's mount. */
  it('takes a layer\'s delay when its element is first drawn, not when its window mounted', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    const answers: (() => void)[] = [];
    fieldMasks.setLoader((url) => new Promise((res) => { answers.push(() => res(url)); }));
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(layers(container)).toHaveLength(0);
    now.mockReturnValue(50_000);
    await act(async () => { answers.forEach((r) => r()); await Promise.resolve(); });
    await ready();
    /* 50s into the page: the 28s layer's run is 56s, so it is 50s in. */
    expect(layers(container)[0]!.style.getPropertyValue('--kb-field-delay')).toBe('-50s');
  });

  it('gives two windows mounted at different times the same delay for elements drawn on the same tick', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    const answers: (() => void)[] = [];
    fieldMasks.setLoader((url) => new Promise((res) => { answers.push(() => res(url)); }));
    const first = render(inWorld(<Smoke surface="hud" />));
    await ready();
    now.mockReturnValue(20_000);
    const second = render(inWorld(<Smoke surface="hand" />));
    await ready();
    now.mockReturnValue(30_000);
    await act(async () => { answers.forEach((r) => r()); await Promise.resolve(); });
    await ready();
    const delays = (c: HTMLElement) => layers(c).map((e) => e.style.getPropertyValue('--kb-field-delay'));
    expect(delays(first.container)).toHaveLength(3);
    expect(delays(second.container)).toEqual(delays(first.container));
    expect(delays(first.container)[0]).toBe('-30s');
  });

  it('draws a layer that comes back (after off) at the clock then, and keeps it through a crossing', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(5_000);
    const { container, rerender } = render(inWorld(<Smoke surface="hand" />));
    await ready();
    expect(layers(container)[0]!.style.getPropertyValue('--kb-field-delay')).toBe('-5s');
    rerender(inWorld(<Smoke surface="hand" level="off" />));
    await ready();
    now.mockReturnValue(40_000);
    rerender(inWorld(<Smoke surface="hand" />));
    await ready();
    expect(layers(container)[0]!.style.getPropertyValue('--kb-field-delay')).toBe('-40s');
    now.mockReturnValue(41_000);
    rerender(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(layers(container)[0]!.style.getPropertyValue('--kb-field-delay')).toBe('-40s');
  });

  it('hears a burst of resizes as one, for every window together, once a frame', async () => {
    render(inWorld(<><Smoke surface="hud" /><Smoke surface="hand" /><Smoke surface="log" /></>));
    await ready();
    const before = mediaCalls;
    await act(async () => {
      for (let i = 0; i < 10; i++) window.dispatchEvent(new Event('resize'));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });
    expect(mediaCalls - before).toBeLessThanOrEqual(1);
  });
});

/*
 * A paused animation keeps its layer on the GPU (#1505), so a held layer has no animation: it stands where the drift was (`--kb-field-still`, which base.css
 * draws only while the root is held), and when the hold ends it draws the animation again from that frame.
 */
describe('a held smoke', () => {
  /* A hold a failed test left standing is let go, so it does not stop the next one's clock. */
  let release = () => {};
  afterEach(() => { release(); release = () => {}; });
  const still = (el: HTMLElement) => el.style.getPropertyValue('--kb-field-still');
  const delays = (c: HTMLElement) => layers(c).map((e) => e.style.getPropertyValue('--kb-field-delay'));
  /* The page's time such that the smoke's clock reads `seconds`: the clock is the page's time less every hold so far, which an earlier test may have left. */
  const clockAt = (now: ReturnType<typeof vi.spyOn>, seconds: number) => {
    now.mockReturnValue(0);
    const spent = -smokeClock() * 1000;
    now.mockReturnValue(spent + seconds * 1000);
  };

  it('hands each layer the frame the drift stands at while held, and none while it runs', async () => {
    const now = vi.spyOn(performance, 'now');
    clockAt(now, 14);
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(layers(container).map(still)).toEqual(['', '', '']);
    act(() => { release = holdSmoke(); });
    /* 14s into a 28s run there and back is halfway along the 120px; the 40s layer is 14/40 of the way along its 90px, short of halfway by the curve. */
    expect(still(layers(container)[0]!)).toBe('translateX(-60px)');
    const second = Number.parseFloat(still(layers(container)[1]!).slice('translateX('.length));
    expect(second).toBeLessThan(0);
    expect(second).toBeGreaterThan(-45);
    act(() => { release(); });
    expect(layers(container).map(still)).toEqual(['', '', '']);
  });

  it('draws a window that mounts while held at the same frame as one that was there', async () => {
    const now = vi.spyOn(performance, 'now');
    clockAt(now, 14);
    const first = render(inWorld(<Smoke surface="hud" />));
    await ready();
    act(() => { release = holdSmoke(); });
    const second = render(inWorld(<Smoke surface="hand" />));
    await ready();
    expect(layers(second.container).map(still)).toEqual(layers(first.container).map(still));
    act(() => { release(); });
  });

  it('draws the animation again from the frame it stood at when the hold ends, not from where the layer was born', async () => {
    const now = vi.spyOn(performance, 'now');
    clockAt(now, 5);
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    expect(delays(container)).toEqual(['-5s', '-5s', '-5s']);
    clockAt(now, 20);
    const pageTime = performance.now();
    act(() => { release = holdSmoke(); });
    /* Held for 30s: the clock stands at 20s while the page's time goes on. */
    now.mockReturnValue(pageTime + 30_000);
    act(() => { release(); });
    expect(delays(container)).toEqual(['-20s', '-20s', '-20s']);
  });
});

describe('what a window listens to', () => {
  const reads = () => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
  const flush = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });

  it('re-measures a window in the page\'s flow when the page scrolls', async () => {
    const spy = reads();
    render(inWorld(<div><Smoke surface="log" /></div>));
    await ready();
    spy.mockClear();
    await act(async () => { window.dispatchEvent(new Event('scroll')); });
    await flush();
    expect(spy).toHaveBeenCalled();
  });

  it('does not re-measure a fixed window when the page scrolls, and does when what it is fixed in scrolls', async () => {
    const spy = reads();
    const { container } = render(inWorld(<div data-testid="fixed" style={{ position: 'fixed' }}><div><Smoke surface="hud" /></div></div>));
    await ready();
    spy.mockClear();
    await act(async () => { window.dispatchEvent(new Event('scroll')); });
    await flush();
    expect(spy).not.toHaveBeenCalled();
    await act(async () => { container.querySelector('[data-testid="fixed"]')!.dispatchEvent(new Event('scroll')); });
    await flush();
    expect(spy).toHaveBeenCalled();
  });
});
