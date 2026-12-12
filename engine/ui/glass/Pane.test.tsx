/**
 * The pane (engine/ui/glass/Pane.tsx; the glass look plan, Task 3; the glass language design, section 5): a frame of its own for the air
 * behind it, its face and its edge two `aria-hidden` children under its content. jsdom paints nothing, so what a pane is is held two ways:
 * the markup it renders and the properties the glass writes for it (`glassVars`, `applyGlass`), and the stylesheets read as text, as
 * base.test.tsx reads the cuts. What it looks like is e2e/chamfer-borders.spec.ts and e2e/glass-text.spec.ts; the numbers the guard holds
 * it to are tools/test-glass-contrast.mjs's.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen } from '@testing-library/react';
import { StrictMode, createRef } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { GlassTheme } from '../types.ts';
import { applyGlass, glassVars } from './apply.ts';
import { light } from './light.ts';
import { Pane } from './Pane.tsx';

/*
 * A stand-in glass, as apply.test.tsx's: the engine never reads an instance's (CLAUDE.md, "KayfaBB never knows which instance it runs").
 * Each kind has numbers and token names of its own, so a writer that wrote one kind's for another is caught.
 */
const glass = {
  keys: {
    standard: { '--kb-glass-ground': { value: '#07050d' }, '--kb-glass-text': { value: '#f1ecff', tags: ['body'] } },
    high: { '--kb-glass-ground': { value: '#000000' }, '--kb-glass-text': { value: '#ffffff', tags: ['body'] } },
  },
  panes: {
    pane: { fill: '--kb-glass-pane', solid: '--kb-glass-pane-solid', light: '--kb-glass-light', dim: 0.44, blur: 24, saturate: 1.2 },
    bar: { fill: '--kb-glass-bar', solid: '--kb-glass-bar-solid', light: '--kb-glass-light-bar', dim: 0.5, blur: 16, saturate: 1.1 },
    slab: { fill: '--kb-glass-slab', solid: '--kb-glass-slab-solid', light: '--kb-glass-light-slab', dim: 0.3, blur: 32, saturate: 1.4 },
    control: { fill: '--kb-glass-control', solid: '--kb-glass-control-solid', light: '--kb-glass-light-control', dim: 0.6, blur: 8, saturate: 1 },
  },
  smoke: { recipes: {}, surfaces: {} },
  calm: { opacity: 0.85, feather: 32 }, dim: { opacity: 0.5 },
  type: {
    display: { face: 'display', weight: 400, px: 112, phone: 64, leading: 'solid' },
    body: { face: 'body', weight: 600, px: 21, phone: 17, leading: 'open' },
  },
  weights: { regular: 600 },
  leadings: { solid: 1, open: 1.5 },
  trackings: { none: 0 },
  strengths: { faint: 8, soft: 14, mid: 35, strong: 55, dense: 80 },
  lines: { edge: 1, frame: 2, mark: 3, side: 4 },
  space: { m: 16 },
  measures: {},
  fonts: [],
  classes: {}, orbs: { gradients: [], body: { core: '', edge: '' } },
} as unknown as GlassTheme;
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string) => fs.readFileSync(path.join(here, file), 'utf8');
const KINDS = ['pane', 'bar', 'slab', 'control'] as const;

describe('the markup', () => {
  test('a pane is marked with its kind, a pane by default, and with its cut, a panel by default', () => {
    render(<Pane aria-label="Standings">Words</Pane>);
    const pane = screen.getByLabelText('Standings');
    expect(pane).toHaveAttribute('data-kb-pane', 'pane');
    expect(pane).toHaveAttribute('data-kb-cut', 'panel');
    expect(pane).toHaveClass('kb-glass-pane');
  });

  test.each(KINDS)('the %s kind is the mark', (kind) => {
    render(<Pane kind={kind} aria-label="A">Words</Pane>);
    expect(screen.getByLabelText('A')).toHaveAttribute('data-kb-pane', kind);
  });

  test.each(['panel', 'dialog', 'none'] as const)('the %s cut is the mark', (cut) => {
    render(<Pane cut={cut} aria-label="A">Words</Pane>);
    expect(screen.getByLabelText('A')).toHaveAttribute('data-kb-cut', cut);
  });

  test('its face and its edge are the first two children, both aria-hidden, under its content', () => {
    render(<Pane aria-label="A"><p>Words</p></Pane>);
    const kids = [...screen.getByLabelText('A').children];
    expect(kids).toHaveLength(3);
    expect(kids[0]).toHaveClass('kb-glass-pane-face');
    expect(kids[1]).toHaveClass('kb-glass-pane-edge');
    for (const k of kids.slice(0, 2)) { expect(k).toHaveAttribute('aria-hidden', 'true'); expect(k).toBeEmptyDOMElement(); }
    expect(kids[2]).toHaveTextContent('Words');
  });

  test('it renders the element it is given, keeps its own classes and passes its attributes on', () => {
    render(<Pane as="section" className="mine" id="x" aria-label="Standings">Words</Pane>);
    const pane = screen.getByRole('region', { name: 'Standings' });
    expect(pane.tagName).toBe('SECTION');
    expect(pane).toHaveClass('kb-glass-pane', 'mine');
    expect(pane).toHaveAttribute('id', 'x');
  });

  test('the face and the edge add nothing to what a screen reader reads', () => {
    render(<Pane as="section" aria-label="Standings"><p>Words</p></Pane>);
    expect(screen.getByRole('region', { name: 'Standings' })).toHaveTextContent(/^Words$/u);
  });
});

describe('solid (the glass screens plan, Task 1)', () => {
  test('a pane is not solid by default, and `solid` sets the mark the styles read', () => {
    render(<><Pane aria-label="A">x</Pane><Pane solid aria-label="B">x</Pane></>);
    expect(screen.getByLabelText('A')).not.toHaveAttribute('data-kb-solid');
    expect(screen.getByLabelText('B')).toHaveAttribute('data-kb-solid');
    expect(screen.getByLabelText('B')).toHaveAttribute('data-kb-pane', 'pane');
    expect(screen.getByLabelText('B')).toHaveAttribute('data-kb-cut', 'panel');
  });

  test('the solid mark is an empty attribute: present with no value, and absent where the pane is not solid', () => {
    render(<><Pane aria-label="A">x</Pane><Pane solid aria-label="B">x</Pane></>);
    expect(screen.getByLabelText('B').getAttribute('data-kb-solid')).toBe('');
    expect(screen.getByLabelText('A').getAttribute('data-kb-solid')).toBeNull();
  });

  test('the mark is not passed on to the element as `solid`', () => {
    render(<Pane solid aria-label="B">x</Pane>);
    expect(screen.getByLabelText('B')).not.toHaveAttribute('solid');
  });

  test('a solid pane\'s face is the kind\'s solid fill with no backdrop filter, and its edge and cut are a pane\'s', () => {
    const css = read('base.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
    const m = /\.kb-glass-pane\[data-kb-solid\] > \.kb-glass-pane-face\s*\{([^}]*)\}/u.exec(css);
    expect(m, 'a rule for the solid face').not.toBeNull();
    expect(m![1]).toContain('var(--kb-pane-solid)');
    expect(m![1]).toMatch(/backdrop-filter: none/u);
    expect(css).not.toMatch(/\[data-kb-solid\] > \.kb-glass-pane-edge/u);
  });
});

describe('what the glass writes for each kind', () => {
  test.each(KINDS)('%s: its dim, blur and saturate, and the names of its tokens', (kind) => {
    const v = glassVars(glass, 'standard');
    const p = glass.panes[kind];
    expect(v[`--kb-glass-${kind}-dim`]).toBe(String(p.dim));
    expect(v[`--kb-glass-${kind}-blur`]).toBe(`${p.blur}px`);
    expect(v[`--kb-glass-${kind}-saturate`]).toBe(String(p.saturate));
    expect(v[`--kb-glass-${kind}-uses-fill`]).toBe(`var(${p.fill})`);
    expect(v[`--kb-glass-${kind}-uses-solid`]).toBe(`var(${p.solid})`);
    expect(v[`--kb-glass-${kind}-uses-light`]).toBe(`var(${p.light})`);
  });

  test('the high key writes the same names (the numbers are the key\'s and the instance\'s, not the contrast\'s)', () => {
    expect(Object.keys(glassVars(glass, 'high')).filter((k) => /^--kb-glass-(?:pane|bar|slab|control)-(?:dim|blur|saturate|uses-fill|uses-solid|uses-light)$/u.test(k))).toHaveLength(24);
  });
});

describe('where the browser cannot blur', () => {
  afterEach(() => { vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-kb-pane-solid'); });
  const support = (supported: boolean) => vi.stubGlobal('CSS', { supports: (prop: string, value: string) => (prop === 'backdrop-filter' && value === 'blur(1px)' ? supported : false) });

  test('the root is marked pane-solid, once, so a test can ask for the fallback', () => {
    support(false);
    applyGlass(document.documentElement, glass, 'standard');
    expect(document.documentElement).toHaveAttribute('data-kb-pane-solid');
  });

  test('where it can, the root carries no mark, and a mark left from an earlier call is taken off', () => {
    support(false);
    applyGlass(document.documentElement, glass, 'standard');
    support(true);
    applyGlass(document.documentElement, glass, 'standard');
    expect(document.documentElement).not.toHaveAttribute('data-kb-pane-solid');
  });

  test('where CSS cannot be asked at all (a test\'s window), it is not marked', () => {
    vi.stubGlobal('CSS', undefined);
    applyGlass(document.documentElement, glass, 'standard');
    expect(document.documentElement).not.toHaveAttribute('data-kb-pane-solid');
  });
});

describe('the stylesheets', () => {
  const base = read('base.css');
  const contrast = read('contrast.css');
  const squash = (s: string) => s.replace(/\s+/gu, ' ').trim();
  /* Every rule that names the selector, bodies joined. */
  const rule = (css: string, selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((x) => x[1]!.split(',').map(squash).includes(selector)).map((x) => squash(x[2]!)).join(' ');

  test('the face is cut and blurs its backdrop by its kind\'s numbers, saturate and then brightness', () => {
    const face = rule(base, '.kb-glass-pane-face');
    expect(face).toContain('backdrop-filter: blur(var(--kb-pane-blur)) saturate(var(--kb-pane-saturate)) brightness(var(--kb-pane-dim))');
    expect(face).toContain('radial-gradient(circle at var(--kb-light-x, 70%) var(--kb-light-y, 40%)');
  });

  test('the edge is clipped to the ring between the cut and the cut one border in', () => {
    const edge = [...base.matchAll(/\.kb-glass-pane-edge[^{]*\{[^}]*\}/gu)].map((m) => squash(m[0])).join('\n');
    expect(edge).toContain('polygon(evenodd');
    expect(edge).toContain('var(--kb-edge-hi)');
    expect(edge).toContain('var(--kb-edge-lo)');
    expect(edge).toContain('var(--kb-edge-warm)');
  });

  test('where the browser cannot blur, the face is the solid fill with no filter', () => {
    const solid = squash([...base.matchAll(/:root\[data-kb-pane-solid\][^{]*\{[^}]*\}/gu)].map((m) => m[0]).join(' '));
    expect(solid).toMatch(/kb-glass-pane-face/u);
    expect(solid).toContain('var(--kb-pane-solid)');
    expect(solid).toContain('backdrop-filter: none');
  });

  test('under the high key the face is the opaque ground, the edge the text color, and no highlight', () => {
    const high = squash([...contrast.matchAll(/:root\[data-kb-contrast='high'\][^{]*kb-glass-pane[^{]*\{[^}]*\}/gu)].map((m) => m[0]).join(' '));
    expect(high).toContain('backdrop-filter: none');
    expect(high).toContain('var(--kb-glass-ground)');
    expect(high).toContain('var(--kb-glass-text)');
  });

  test('under forced colors the edge is CanvasText and the face Canvas', () => {
    const forced = squash(base.slice(base.indexOf('@media (forced-colors: active)')));
    expect(forced).toMatch(/\.kb-glass-pane-face \{[^}]*Canvas/u);
    expect(forced).toMatch(/\.kb-glass-pane-edge \{[^}]*CanvasText/u);
  });
});

describe('the refs and the light', () => {
  test('an object ref, a function ref and a ref swapped between renders each get the node, and null on unmount', () => {
    const object = createRef<HTMLDivElement>();
    const seen: (Element | null)[] = [];
    const fn = (n: Element | null) => { seen.push(n); };
    const other = createRef<HTMLDivElement>();
    const { rerender, unmount } = render(<Pane ref={object} aria-label="A">x</Pane>);
    expect(object.current).toBe(screen.getByLabelText('A'));
    rerender(<Pane ref={other} aria-label="A">x</Pane>);
    expect(object.current).toBeNull();
    expect(other.current).toBe(screen.getByLabelText('A'));
    rerender(<Pane ref={fn} aria-label="A">x</Pane>);
    expect(other.current).toBeNull();
    expect(seen.at(-1)).toBe(screen.getByLabelText('A'));
    unmount();
    expect(seen.at(-1)).toBeNull();
  });

  test('a callback ref that returns a cleanup has it called, and is not called with null', () => {
    const cleanup = vi.fn();
    const ref = vi.fn(() => cleanup);
    const { unmount } = render(<Pane ref={ref} aria-label="A">x</Pane>);
    expect(ref).toHaveBeenCalledTimes(1);
    unmount();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(ref).toHaveBeenCalledTimes(1);
  });

  test.each([false, true])('registers with the light on mount and unregisters on unmount (StrictMode %s)', (strict) => {
    const off = vi.fn();
    const register = vi.spyOn(light, 'register').mockImplementation(() => off);
    const tree = <Pane aria-label="A">x</Pane>;
    const { unmount } = render(strict ? <StrictMode>{tree}</StrictMode> : tree);
    const pane = screen.getByLabelText('A');
    expect(register).toHaveBeenCalled();
    expect(register.mock.calls.at(-1)![0]).toBe(pane);
    expect(off.mock.calls.length).toBe(register.mock.calls.length - 1);
    unmount();
    expect(off.mock.calls.length).toBe(register.mock.calls.length);
    register.mockRestore();
  });

  test('a pane that says `live={false}` is not a receiver, and registers when it turns live (the glass screens plan, Task 8: the hand\'s drawer, only while the hand is open)', () => {
    const off = vi.fn();
    const register = vi.spyOn(light, 'register').mockImplementation(() => off);
    const { rerender, unmount } = render(<Pane aria-label="A" live={false}>x</Pane>);
    expect(register).not.toHaveBeenCalled();
    rerender(<Pane aria-label="A" live>x</Pane>);
    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0]![0]).toBe(screen.getByLabelText('A'));
    rerender(<Pane aria-label="A" live={false}>x</Pane>);
    expect(off).toHaveBeenCalledTimes(1);
    unmount();
    register.mockRestore();
  });

  test('a pane\'s live prop is not passed to the element', () => {
    render(<Pane aria-label="A" live={false}>x</Pane>);
    expect(screen.getByLabelText('A')).not.toHaveAttribute('live');
  });

  test('a pane whose element changes registers the new element', () => {
    const register = vi.spyOn(light, 'register').mockImplementation(() => () => {});
    const { rerender } = render(<Pane as="div" aria-label="A">x</Pane>);
    rerender(<Pane as="section" aria-label="A">x</Pane>);
    expect(register.mock.calls.at(-1)![0]).toBe(screen.getByLabelText('A'));
    expect(register.mock.calls.at(-1)![0].tagName).toBe('SECTION');
    register.mockRestore();
  });
});
