import { StrictMode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ratio, tokensOf } from '../contrast.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { Location, Navigation } from '../router.tsx';
import { shortenPath } from './address.ts';
import { Toolbar } from './Toolbar.tsx';
import { useMeter } from './meter.ts';
import { takeSplashLanding, useEndSplash } from './splash/handoff.ts';

/* The router's two signals the meter reads, held here so a test moves them. */
const nav: { value: Navigation } = { value: { pending: null, tracking: 0, outcome: null, track: (p) => p } };
const place: { value: Location } = { value: { path: '/', query: new URLSearchParams(), hash: '', popped: false, state: null } };
vi.mock('../router.tsx', async (orig) => ({
  ...(await orig<typeof import('../router.tsx')>()),
  useNavigation: () => nav.value,
  useLocation: () => place.value,
  useStop: () => vi.fn(),
  useNavigate: () => vi.fn(),
  useBoardMoves: () => ({ back: vi.fn(), forward: vi.fn(), reload: vi.fn() }),
}));

/* The toolbar draws the meter; it reads the instance's context only for its words, which these tests do not use. */
const Wearing = () => <KayfaProvider value={{ ui: {} } as unknown as Kayfa}><Toolbar /></KayfaProvider>;

const THREAD = '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';
const pending = (to: string): Navigation => ({ pending: { to, startedAt: 0, source: null, silent: false }, tracking: 0, outcome: null, track: (p) => p });
const ended = (kind: 'landed' | 'cancelled' | 'failed', seq = 1): Navigation => ({ pending: null, tracking: 0, outcome: { seq, kind }, track: (p) => p });
const idle: Navigation = ended('landed');
const where = (path: string): Location => ({ path, query: new URLSearchParams(), hash: '', popped: false, state: null });

const bar = () => screen.getByRole('progressbar', { name: 'Loading the page' });
const now = () => Number(bar().getAttribute('aria-valuenow'));
const view = () => render(<Wearing />);
const move = (r: ReturnType<typeof view>, navigation: Navigation, path = place.value.path) => {
  nav.value = navigation;
  place.value = where(path);
  r.rerender(<Wearing />);
};
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => { takeSplashLanding(); vi.useFakeTimers(); nav.value = idle; place.value = where('/'); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('the meter', () => {
  test('at rest it shows an empty bar, and says nothing', () => {
    view();
    expect(now()).toBe(0);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  test('shortenPath cuts only UUID segments and drops the query and the fragment', () => {
    expect(shortenPath(`/t/${THREAD}?x=1#y`)).toBe('/t/3f2a9c1e…');
    expect(shortenPath('/b/general')).toBe('/b/general');
    expect(shortenPath('/')).toBe('/');
  });

  test('the value rises toward 90 and never past it while pending', () => {
    const r = view();
    move(r, pending('/b/general'));
    const seen: number[] = [now()];
    for (let i = 0; i < 200; i++) { tick(120); seen.push(now()); }
    expect(seen[1]).toBeGreaterThan(0);
    expect(seen[1]).toBeCloseTo(15, -1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]!);
    expect(Math.max(...seen)).toBeLessThanOrEqual(90);
    expect(seen.at(-1)).toBeGreaterThan(85);
  });

  test('landing sets 100, then 0 after 250 ms, and the status says Page loaded', () => {
    const r = view();
    move(r, pending('/b/general'));
    tick(600);
    move(r, idle, '/b/general');
    expect(now()).toBe(100);
    expect(screen.getByRole('status').textContent).toBe('Page loaded');
    tick(249);
    expect(now()).toBe(100);
    tick(1);
    expect(now()).toBe(0);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  test('a swap answered at once flashes full and never shows a value between 1 and 99', () => {
    const r = view();
    const values: number[] = [now()];
    move(r, idle, '/b/general');
    values.push(now());
    for (let i = 0; i < 10; i++) { tick(50); values.push(now()); }
    expect(values).toContain(100);
    expect(values.filter((v) => v > 0 && v < 100)).toEqual([]);
    expect(values.at(-1)).toBe(0);
    expect(screen.queryByText(/Opening/)).toBeNull();
  });

  test('a load stopped by Escape leaves 0 and says nothing', () => {
    const r = view();
    move(r, pending('/b/general'));
    tick(600);
    expect(now()).toBeGreaterThan(0);
    move(r, ended('cancelled'));
    expect(now()).toBe(0);
    expect(screen.getByRole('status').textContent).toBe('');
    tick(300);
    expect(now()).toBe(0);
  });

  test('a tracked read that rejects does not say Page loaded', () => {
    const r = view();
    move(r, { pending: null, tracking: 1, outcome: null, track: (p) => p });
    tick(300);
    move(r, ended('failed'));
    expect(now()).toBe(0);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  test('a page that lands as the cannot-be-displayed page does not say Page loaded', () => {
    const r = view();
    move(r, pending('/b/general'));
    tick(300);
    move(r, ended('failed'), '/b/general');
    expect(now()).toBe(0);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  test('a landing says Page loaded once, not twice', () => {
    const r = view();
    move(r, pending('/b/general'));
    tick(300);
    move(r, ended('landed', 2), '/b/general');
    tick(200);
    expect(now()).toBe(100);
    tick(50);
    expect(now()).toBe(0);
  });

  test('after a failure, an instant move that reports landed flashes full', () => {
    const r = view();
    move(r, ended('failed', 1), '/b/x');
    move(r, ended('landed', 2), '/b/y');
    expect(now()).toBe(100);
    expect(screen.getByRole('status').textContent).toBe('Page loaded');
  });

  test('a tracked read runs the meter without the Opening text', () => {
    const r = view();
    move(r, { pending: null, tracking: 1, outcome: null, track: (p) => p });
    tick(240);
    expect(now()).toBeGreaterThan(0);
    expect(screen.queryByText(/Opening/)).toBeNull();
    move(r, idle);
    expect(now()).toBe(100);
  });

  test('the fill has no transition when motion is reduced', () => {
    const css = readFileSync(join(process.cwd(), 'engine/ui/frame/frame.css'), 'utf8');
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*?\.kb-meter-fill[\s\S]*?transition: none/);
    expect(css).toMatch(/data-kb-motion="reduce"[^{]*\.kb-meter-fill[^{]*\{[^}]*transition: none/);
  });
});

describe('the meter\'s phase', () => {
  const Probe = () => {
    const { phase, to, busy } = useMeter();
    return <span data-testid="meter" data-phase={phase} data-to={to ?? ''} data-has-to={String(to !== null)} data-busy={String(busy)} />;
  };
  const read = () => {
    const el = screen.getByTestId('meter');
    return { phase: el.dataset.phase, to: el.dataset.hasTo === 'true' ? el.dataset.to : null, busy: el.dataset.busy };
  };
  const tracked: Navigation = { pending: null, tracking: 1, outcome: null, track: (p) => p };
  const silent = (to: string): Navigation => { const n = pending(to); return { ...n, pending: { ...n.pending!, silent: true } }; };

  test('rest: nothing out, no address, not busy', () => {
    render(<Probe />);
    expect(read()).toEqual({ phase: 'rest', to: null, busy: 'false' });
  });

  test('opening: a click\'s load is out, with its address, busy', () => {
    nav.value = pending('/b/general');
    render(<Probe />);
    expect(read()).toEqual({ phase: 'opening', to: '/b/general', busy: 'true' });
  });

  test('waiting: a tracked read with nothing pending, no address, busy', () => {
    nav.value = tracked;
    render(<Probe />);
    expect(read()).toEqual({ phase: 'waiting', to: null, busy: 'true' });
  });

  test('waiting: a silent retry is out, with its address, busy', () => {
    nav.value = silent('/b/general');
    render(<Probe />);
    expect(read()).toEqual({ phase: 'waiting', to: '/b/general', busy: 'true' });
  });

  test('opening wins over a tracked read when both are out', () => {
    nav.value = { ...pending('/b/general'), tracking: 1 };
    render(<Probe />);
    expect(read()).toEqual({ phase: 'opening', to: '/b/general', busy: 'true' });
  });
});

describe('the meter\'s colors', () => {
  /* The meter is Windows Classic's in every mode now (the owner's word of 2026-12-06), so the dark modes read the same navy on the same face as the light ones; the pairs it holds are unchanged. */
  const sheet = readFileSync(join(process.cwd(), 'engine/ui/tokens.css'), 'utf8');
  test.each(Object.entries(tokensOf(sheet)))('%s: the fill reads against the face, and the well against the board', (_mode, t) => {
    expect(ratio(t['--kb-meter-fill']!, t['--kb-meter-face']!)).toBeGreaterThanOrEqual(3);
    expect(ratio(t['--kb-meter-lo']!, t['--kb-bg']!)).toBeGreaterThanOrEqual(3);
  });
});

describe('after a first-load splash', () => {
  const End = () => { useEndSplash(); return null; };
  const plant = () => document.body.insertAdjacentHTML('afterbegin', '<div id="kb-splash"></div>');

  test('the meter starts full, says Page loaded, and empties after the hold', () => {
    plant();
    render(<><End /><Wearing /></>);
    expect(now()).toBe(100);
    expect(screen.getByRole('status').textContent).toBe('Page loaded');
    tick(250);
    expect(now()).toBe(0);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  test('an end and a meter in different commits do not land: the flag is dropped between them', async () => {
    plant();
    render(<End />);
    await Promise.resolve();
    cleanup();
    render(<Wearing />);
    expect(now()).toBe(0);
  });

  test('under StrictMode the remount never leaves the meter stuck full', () => {
    plant();
    render(<StrictMode><End /><Wearing /></StrictMode>);
    tick(250);
    expect(now()).toBe(0);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  test('with no splash the meter starts empty', () => {
    view();
    expect(now()).toBe(0);
  });
});
