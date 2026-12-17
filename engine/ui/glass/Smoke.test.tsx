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
import { FADE_MS, Smoke } from './Smoke.tsx';
import { holdSmoke } from './smoke-hold.ts';
import type { HazeMotion, HazeMotionStatus } from './haze-motion.ts';
import { HazeLoop, HazeMotionContext } from './haze-motion-react.tsx';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* The canvas is MotionCanvas.test.tsx's; here it is a stand-in that says what its smoke is told (`onLive`) and draws its marked element. */
const canvasLive = vi.hoisted(() => new Set<(on: boolean) => void>());
/** What each render of the stand-in was given, in order. */
const canvasProps = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('./MotionCanvas.tsx', async () => {
  const { createElement, useEffect } = await import('react');
  return {
    MotionCanvas: (props: { surface: string; onLive?: (on: boolean) => void }) => {
      const { surface, onLive } = props;
      canvasProps.push(props as unknown as Record<string, unknown>);
      useEffect(() => { if (!onLive) return undefined; canvasLive.add(onLive); return () => { canvasLive.delete(onLive); }; }, [onLive]);
      return createElement('div', { className: 'kb-smoke-motion', 'data-kb-motion-canvas': surface });
    },
  };
});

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
      air: { colors: [color('#204060', 0.3), color('#204060', 0.2), color('#4020a0', 0.1)] },
      'air-heel': { colors: [color('#204060', 0.3), color('#204060', 0.2), color('#c02040', 0.5)] },
    },
    surfaces: { hud: 'deep', hand: 'calm', play: 'calm', react: 'calm', turn: 'calm', effect: 'calm', vending: 'calm', characters: 'calm', rankings: 'calm', log: 'deep', settings: 'calm', account: 'calm', settlement: 'calm', event: 'air', desktop: 'air' },
    tints: { event: { heel: 'air-heel', ghost: 'no-such-recipe' } },
  },
  calm: { opacity: 0.85, feather: 32 }, dim: { opacity: 0.5 },
  type: {}, weights: {}, leadings: {}, trackings: {}, strengths: { faint: 8, soft: 14, mid: 35, strong: 55, dense: 80 }, lines: { edge: 1, frame: 2, mark: 3, side: 4 }, space: {}, measures: {}, fonts: [], classes: {}, orbs: { gradients: [], body: { core: '', edge: '' } },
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

describe('a tint', () => {
  it('draws the recipe the instance names for the surface and the class key', async () => {
    const { container } = render(inWorld(<Smoke surface="event" tint="heel" />));
    await ready();
    expect(layers(container).map((e) => rgba(e))).toEqual([[0x20, 0x40, 0x60, 0.3], [0x20, 0x40, 0x60, 0.2], [0xc0, 0x20, 0x40, 0.5]]);
  });

  it('draws the surface\'s own recipe with no tint, and where the key names no tint on the surface', async () => {
    const { container, rerender } = render(inWorld(<Smoke surface="event" />));
    await ready();
    const own = layers(container).map((e) => rgba(e));
    expect(own[2]).toEqual([0x40, 0x20, 0xa0, 0.1]);
    rerender(inWorld(<Smoke surface="event" tint="face" />));
    await ready();
    expect(layers(container).map((e) => rgba(e))).toEqual(own);
  });

  it('falls back to the surface\'s recipe when the tint names a recipe the theme does not have', async () => {
    const { container } = render(inWorld(<Smoke surface="event" tint="ghost" />));
    await ready();
    expect(layers(container).map((e) => rgba(e)[3])).toEqual([0.3, 0.2, 0.1]);
  });

  it('ignores a tint on a surface that names none', async () => {
    const { container } = render(inWorld(<Smoke surface="hand" tint="heel" />));
    await ready();
    expect(layers(container).map((e) => rgba(e)[3])).toEqual([0.6, 0.4, 0.2]);
  });

  it('keeps the layers\' elements when the tint changes, so base.css fades the colors', async () => {
    const { container, rerender } = render(inWorld(<Smoke surface="event" />));
    await ready();
    const before = layers(container);
    rerender(inWorld(<Smoke surface="event" tint="heel" />));
    await ready();
    const after = layers(container);
    expect(after).toHaveLength(before.length);
    after.forEach((e, i) => expect(e).toBe(before[i]));
    expect(rgba(after[2]!)).toEqual([0xc0, 0x20, 0x40, 0.5]);
    rerender(inWorld(<Smoke surface="event" />));
    await ready();
    layers(container).forEach((e, i) => expect(e).toBe(before[i]));
    expect(rgba(layers(container)[2]!)).toEqual([0x40, 0x20, 0xa0, 0.1]);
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
  });
});

describe('the still haze', () => {
  it('stands still: a layer carries no drift variables, and the clock that set them is gone', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    for (const e of layers(container)) {
      for (const v of ['--kb-field-seconds', '--kb-field-travel', '--kb-field-delay', '--kb-field-still']) expect(e.style.getPropertyValue(v), v).toBe('');
    }
  });

  it('draws the same layers held as not: a hold changes nothing about an element that never moved', async () => {
    const { container } = render(inWorld(<Smoke surface="hud" />));
    await ready();
    const before = layers(container).map((e) => e.getAttribute('style'));
    let release = () => {};
    act(() => { release = holdSmoke(); });
    expect(layers(container).map((e) => e.getAttribute('style'))).toEqual(before);
    act(() => { release(); });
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

/** A controller the test drives: it says what its status is, and what it was asked. */
function stand() {
  let status: HazeMotionStatus = 'still';
  const watchers = new Set<() => void>();
  const asks: [unknown, string][] = [];
  /* The Motion mark the root carried when each ask was made: the controller reads it as it checks (haze-motion.ts `reduced`), so an ask made before the mark moved would check the old state. */
  const marks: (string | null)[] = [];
  const controller = {
    request: (m: unknown, level: string) => { asks.push([m, level]); marks.push(document.documentElement.getAttribute('data-kb-motion')); },
    status: () => status,
    onStatus: (l: () => void) => { watchers.add(l); return () => { watchers.delete(l); }; },
    video: () => null, motion: () => null, subscribe: () => () => {}, dispose: () => {},
  } as unknown as HazeMotion;
  const say = (s: HazeMotionStatus) => act(() => { status = s; for (const w of [...watchers]) w(); });
  return { controller, say, asks, marks };
}
const motionOf = { sources: [{ src: '/wide.webm', codec: 'av01.0.08M.08', bitrate: 1 }], seconds: 24, fps: 24, width: 1080, height: 1500, view: { width: 1024, height: 768 }, layers: [] };
const moving = { ...glass, smoke: { ...glass.smoke, field: { ...glass.smoke.field, motion: { wide: motionOf } } } } as unknown as GlassTheme;
const movingWorld = { ui: { glass: moving } } as unknown as Kayfa;

describe('still until the loop plays, then the loop (the haze in motion, 2.5)', () => {
  const canvases = (c: HTMLElement) => [...c.querySelectorAll('[data-kb-motion-canvas]')];
  const rig = (h: HazeMotion, node: ReactNode) => <KayfaProvider value={movingWorld}><HazeMotionContext.Provider value={h}>{node}</HazeMotionContext.Provider></KayfaProvider>;

  it('asks for the field\'s loop at the player\'s smoke level, and draws the still masks and no canvas until it plays', async () => {
    const t = stand();
    document.documentElement.setAttribute('data-kb-smoke-level', 'low');
    const { container } = render(rig(t.controller, <><HazeLoop /><Smoke surface="hud" loop /></>));
    await ready();
    expect(t.asks.at(-1)).toEqual([{ wide: motionOf }, 'low']);
    expect(layers(container)).toHaveLength(3);
    expect(canvases(container)).toHaveLength(0);
    await t.say('loading');
    expect(layers(container)).toHaveLength(3);
    expect(canvases(container)).toHaveLength(0);
  });

  it('fades the loop in over the still masks when it plays, and stops drawing the masks once it has', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const t = stand();
      const { container } = render(rig(t.controller, <><HazeLoop /><Smoke surface="hud" loop /></>));
      await ready();
      await t.say('ready');
      expect(canvases(container)).toHaveLength(1);
      expect(layers(container), 'the masks stand under the loop while it fades in').toHaveLength(3);
      act(() => { vi.advanceTimersByTime(FADE_MS); });
      expect(canvases(container)).toHaveLength(1);
      expect(layers(container), 'and are not drawn after').toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });

  it('goes back to the still masks, at once, if the loop fails', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const t = stand();
      const { container } = render(rig(t.controller, <><HazeLoop /><Smoke surface="hud" loop /></>));
      await ready();
      await t.say('ready');
      act(() => { vi.advanceTimersByTime(FADE_MS); });
      expect(layers(container)).toHaveLength(0);
      await t.say('failed');
      await ready();
      expect(canvases(container)).toHaveLength(0);
      expect(layers(container)).toHaveLength(3);
    } finally { vi.useRealTimers(); }
  });

  it('draws no canvas where the smoke is off, whatever the controller says', async () => {
    const t = stand();
    await t.say('ready');
    const { container } = render(rig(t.controller, <><HazeLoop /><Smoke surface="hud" level="off" loop /></>));
    await ready();
    expect(canvases(container)).toHaveLength(0);
  });

  it('asks again when the player switches Motion, with the new state already on the root, so the controller can start or let go of the loop', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    const t = stand();
    render(rig(t.controller, <><HazeLoop /><Smoke surface="hud" loop /></>));
    await ready();
    const n = t.asks.length;
    expect(t.marks.at(-1)).toBe('full');
    await act(async () => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
    expect(t.asks.length, 'asked again').toBeGreaterThan(n);
    expect(t.marks.at(-1), 'the root said reduce when the second request was made').toBe('reduce');
    expect(t.asks.at(-1)).toEqual([{ wide: motionOf }, 'full']);
  });

  it('restarts the fade when the status flips mid-fade: failed shows the masks at once, and ready again fades over them for a whole FADE_MS', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const t = stand();
      const { container } = render(rig(t.controller, <><HazeLoop /><Smoke surface="hud" loop /></>));
      await ready();
      await t.say('ready');
      act(() => { vi.advanceTimersByTime(FADE_MS - 200); });
      expect(layers(container), 'mid-fade the masks still stand').toHaveLength(3);
      await t.say('failed');
      await ready();
      expect(canvases(container), 'failed: no canvas, at once').toHaveLength(0);
      expect(layers(container), 'failed: the masks, at once').toHaveLength(3);
      await t.say('ready');
      expect(canvases(container)).toHaveLength(1);
      /* The first fade's timer would have ended at FADE_MS, 100ms ago by now; the restart has run FADE_MS - 100 of its own. */
      act(() => { vi.advanceTimersByTime(FADE_MS - 100); });
      expect(layers(container), 'the first fade\'s timer did not end the second').toHaveLength(3);
      act(() => { vi.advanceTimersByTime(100); });
      expect(layers(container), 'the second fade ends a whole FADE_MS after it began').toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });

  it('asks from the glass root alone: a smoke, at any level, with a loop or none, never asks, so it cannot let the page\'s loop go', async () => {
    const t = stand();
    const { container } = render(rig(t.controller, <><Smoke surface="hud" level="off" loop /><Smoke surface="hud" loop /><Smoke surface="hud" /></>));
    await ready();
    expect(t.asks).toHaveLength(0);
    await t.say('ready');
    expect(canvases(container), 'the smokes with a loop draw a canvas and the one without draws none').toHaveLength(1);
    expect(layers(container).length).toBeGreaterThan(0);
  });
  it('asks once for the whole page, whatever it draws, and a smoke that draws the loop does not ask', async () => {
    const t = stand();
    render(rig(t.controller, <><HazeLoop /><Smoke surface="hud" loop /><Smoke surface="hand" loop /><Smoke surface="log" loop /></>));
    await ready();
    expect(t.asks).toEqual([[{ wide: motionOf }, 'full']]);
  });
  it('a smoke with a loop draws the canvas when the loop plays, without asking', async () => {
    const t = stand();
    const { container } = render(rig(t.controller, <Smoke surface="hud" loop />));
    await ready();
    await t.say('ready');
    expect(canvases(container)).toHaveLength(1);
    expect(t.asks).toHaveLength(0);
  });
  it('keeps its still masks once the loop has played, where its canvas says it cannot draw (no context, or a lost one that has not come back), and draws the loop again when it can', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const t = stand();
      const { container } = render(rig(t.controller, <Smoke surface="hud" loop />));
      await ready();
      await t.say('ready');
      act(() => { vi.advanceTimersByTime(FADE_MS); });
      expect(layers(container), 'the loop has faded in over the masks').toHaveLength(0);
      const live = (on: boolean) => act(() => { for (const f of canvasLive) f(on); });
      live(false);
      expect(layers(container), 'the canvas cannot draw: the still masks').toHaveLength(3);
      live(true);
      expect(layers(container), 'the canvas draws again: no masks').toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });
});

describe('base.css', () => {
  const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'base.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  it('holds no animation, will-change or drift on the still layers: they stand still and are never compositor layers', () => {
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/\.kb-smoke-layer\b/.test(m[1]!)) continue;
      expect(m[2], m[1]!.trim()).not.toMatch(/animation(?!-)|animation-|will-change:\s*transform|transform:\s*var\(--kb-field-still/);
    }
    expect(css).not.toMatch(/kb-field-(drift|seconds|travel|delay|still)/);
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

describe('what the smoke hands its loop canvas', () => {
  const rig = (h: HazeMotion, node: ReactNode) => <KayfaProvider value={movingWorld}><HazeMotionContext.Provider value={h}>{node}</HazeMotionContext.Provider></KayfaProvider>;
  const lastProps = () => canvasProps.at(-1) as { colors: { color: string; opacity: number }[]; layers: unknown[]; top?: unknown; layer?: string };
  beforeEach(() => { canvasProps.length = 0; });

  it('hands the recipe\'s colors at the player\'s level, as values: a third of each opacity at low, and the recipe\'s own at full', async () => {
    const t = stand();
    await t.say('ready');
    const r = render(rig(t.controller, <Smoke surface="hud" level="low" loop />));
    await ready();
    expect(lastProps().colors.map((c) => c.color)).toEqual(['#8040ff', '#00e0ff', '#000000']);
    expect(lastProps().colors.map((c) => c.opacity)).toEqual([1 / 3, 0.55 / 3, 0]);
    r.rerender(rig(t.controller, <Smoke surface="hud" level="full" loop />));
    await ready();
    expect(lastProps().colors.map((c) => c.opacity), 'the level changed').toEqual([1, 0.55, 0]);
    expect(lastProps().layers, 'the field\'s layers').toHaveLength(3);
    expect(lastProps().top, 'the top light').toEqual(LIGHTS.top);
  });

  it('hands the canvas the tint\'s colors, and the surface\'s own again when the tint goes', async () => {
    const t = stand();
    await t.say('ready');
    const r = render(rig(t.controller, <Smoke surface="event" tint="heel" loop />));
    await ready();
    expect(lastProps().colors.map((c) => c.color)).toEqual(['#204060', '#204060', '#c02040']);
    r.rerender(rig(t.controller, <Smoke surface="event" loop />));
    await ready();
    expect(lastProps().colors.map((c) => c.color)).toEqual(['#204060', '#204060', '#4020a0']);
  });

  it('hands the same colors again to a render that changed none, so the canvas does not draw for it', async () => {
    const t = stand();
    await t.say('ready');
    const r = render(rig(t.controller, <Smoke surface="hud" loop />));
    await ready();
    const first = lastProps().colors;
    r.rerender(rig(t.controller, <Smoke surface="hud" loop />));
    expect(lastProps().colors).toBe(first);
  });

  it('hands the narrow layers\' colors, as many as there are narrow layers, and no top light, below 600px', async () => {
    narrow = true;
    const t = stand();
    await t.say('ready');
    render(rig(t.controller, <Smoke surface="hand" loop />));
    await ready();
    expect(lastProps().layers, 'the narrow layers').toHaveLength(1);
    expect(lastProps().colors, 'the recipe\'s first colors, one for each narrow layer').toEqual([{ color: '#00e0ff', opacity: 0.6 }]);
    expect(lastProps().top).toBeUndefined();
  });

  it('names the layer it holds under only where the caller names one', async () => {
    const t = stand();
    await t.say('ready');
    const r = render(rig(t.controller, <Smoke surface="hud" loop layer="page" />));
    await ready();
    expect(lastProps().layer).toBe('page');
    r.rerender(rig(t.controller, <Smoke surface="hud" loop />));
    await ready();
    expect('layer' in lastProps(), 'a smoke with no layer').toBe(false);
  });

  it('keeps its still masks standing for the whole fade of a loop that was already playing when it mounted, then drops them where the canvas has not said it cannot draw', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const t = stand();
      await t.say('ready');
      const { container } = render(rig(t.controller, <Smoke surface="hud" loop />));
      await ready();
      expect(layers(container), 'the masks stand while the loop fades in').toHaveLength(3);
      act(() => { vi.advanceTimersByTime(FADE_MS); });
      expect(layers(container), 'and go when it has').toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });

  it('starts each loop\'s fade afresh, and trusts its canvas again, after the loop has stopped playing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const t = stand();
      const { container } = render(rig(t.controller, <Smoke surface="hud" loop />));
      await ready();
      await t.say('ready');
      act(() => { vi.advanceTimersByTime(FADE_MS); });
      expect(layers(container)).toHaveLength(0);
      act(() => { for (const f of canvasLive) f(false); });
      expect(layers(container), 'the canvas cannot draw').toHaveLength(3);
      await t.say('loading');
      act(() => { vi.advanceTimersByTime(FADE_MS * 2); });
      await t.say('ready');
      expect(layers(container), 'a loop that plays again fades in over the masks').toHaveLength(3);
      act(() => { vi.advanceTimersByTime(FADE_MS); });
      expect(layers(container), 'and its canvas is trusted again').toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });
});
