/**
 * Tune It Out's row cover (docs/plans/2026-11-27-season-two-cards-design.md, section 4; the plan's Task 10): the two dials as sliders that move by the same step however they are
 * turned, the lamp and the words of the state, the lock that releases the reader and opens the row after its reveal, what a reader keeps in their browser, the hiss and a channel's
 * sound mixed by the dials and the view, and that only the post in view runs the hiss or loads a clip. The sound hub and the view's observers are stand-ins.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, RowCover } from '../../../../engine/ui/cards/types.ts';
import { renderInWorld as renderIn, type WorldOptions } from '../../../../engine/ui/test-world.tsx';
import { seededChance } from '../../../../engine/ui/chance.ts';
import { readerMemory } from '../../../../engine/ui/cards/reader-memory.ts';
import { LIBRARY } from './channels.ts';
import { useRef, useState } from 'react';
import { MomentEffects, momentStore, momentTime } from '../../../../engine/ui/cards/Effects.tsx';
import { CoveredCtx } from '../../../../engine/ui/thread/cover.tsx';
import { FoldedRow } from '../../../../engine/ui/thread/fold.tsx';
import { usePostRow } from '../../../../engine/ui/thread/row.tsx';
import type { Act, PlayMoment } from '../../../../engine/ui/data/api.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';
import { TuneItOutCover, TvSet } from './Cover.tsx';
import { MOST_PX } from './row-picture.ts';
import { useDialTurned } from './status.ts';
import { CATCH_MS, DEGAUSS_MS, REVEAL_MS, STILL_MS } from './Cover.tsx';

/* The cover draws from the context's chance. By default a seeded one; a test that wants the dice to land somewhere sets `dice`. */
let dice: () => number = seededChance('tune-it-out-test').random;
const renderInWorld: typeof renderIn = (element, options = {} as WorldOptions) => renderIn(element, { chance: { random: () => dice(), seed: () => 0 }, ...options });

const hub = vi.hoisted(() => ({ handles: [] as { key: string; id: string; setGain: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; el?: unknown; caption?: unknown }[], draw: vi.fn() }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  const loop = (key: string, o: { id: string }) => {
    const h = { key, id: o.id, setGain: vi.fn(), stop: vi.fn() };
    hub.handles.push(h);
    return h;
  };
  const element = (el: unknown, o: { id: string; caption: unknown }) => {
    const h = { key: 'element', id: o.id, el, caption: o.caption, setGain: vi.fn(), stop: vi.fn() };
    hub.handles.push(h);
    return h;
  };
  return { ...actual, useSound: () => ({ play: vi.fn(async () => null), loop, element, caption: vi.fn() }) };
});
/* Two channels with clips (their own sound is their element's), so that "only the nearest loads" has a nearest, and a drawn one voiced by the bars' tone slot. */
vi.mock('./channels.ts', () => {
  const list = [
    { key: 'a', caption: '[clip a]', clip: { webm: '/a.webm', mp4: '/a.mp4' } },
    { key: 'b', caption: '[clip b]', clip: { webm: '/b.webm', mp4: '/b.mp4' } },
    { key: 'd', caption: '[drawn d]', sound: 'tuneItOut.bars', draw: hub.draw },
  ];
  return { CHANNELS: list, LIBRARY: list, channelOf: (k: string | undefined) => list.find((c) => c.key === k) };
});

/* The view's two observers: one for how much of the post shows, one (with a margin) for whether it is near. */
interface FakeIO { cb: IntersectionObserverCallback; margin: string | undefined }
const observers: FakeIO[] = [];
class FakeObserver {
  constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) { observers.push({ cb, margin: o?.rootMargin }); }
  observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
}
const ratio = (r: number) => act(() => { for (const o of observers.filter((x) => x.margin === undefined)) o.cb([{ intersectionRatio: r, isIntersecting: r > 0 } as IntersectionObserverEntry], {} as IntersectionObserver); });
const near = (is: boolean) => act(() => { for (const o of observers.filter((x) => x.margin !== undefined)) o.cb([{ intersectionRatio: is ? 1 : 0, isIntersecting: is } as IntersectionObserverEntry], {} as IntersectionObserver); });

/** The row a post is drawn in, as the engine draws it for any place (`FoldedRow`): the element carries `data-kb-post-row` under either class, the cover sits in `.kb-row-cover` beside the words. */
function Row({ klass = 'kb-act-grid', area = false, children }: { readonly klass?: 'kb-act-grid' | 'kb-origin-row'; readonly area?: boolean; readonly children: ReactNode }) {
  return <div className={klass} data-kb-post-row="">{area ? <div data-kb-content-area=""><p>The words of the post</p></div> : <p>The words of the post</p>}<div className="kb-row-cover">{children}</div></div>;
}

const play: CardPlay = { id: 'play-1', card: 'tune-it-out', layer: 1, caster: 'c1', message: '', config: {}, playedAt: '2026-11-28T10:00:00.000Z', post: 'p1' };
const cover = () => ({ shut: 1, total: 1, open: vi.fn(), encore: vi.fn() }) satisfies RowCover;
const release = () => vi.fn(async (id: string) => ({ ok: true as const, value: { play: id, releasedAt: '2026-11-28T10:01:00.000Z' } }));
const keep = (kept: unknown) => localStorage.setItem('kb-reader:play-1', JSON.stringify(kept));
const kept = () => JSON.parse(localStorage.getItem('kb-reader:play-1') ?? 'null') as { station: { x: number; y: number }; dials: { x: number; y: number }; channels: { x: number; y: number }[]; deal?: string[] } | null;
const STATION = { x: 0.6, y: 0.4 };
const NO_CHANNELS = { 'tuneItOut.channels': 0 };
function show(over: { deal?: string[]; dials?: { x: number; y: number }; channels?: { x: number; y: number }[]; released?: boolean; settings?: Record<string, number>; c?: RowCover; rel?: ReturnType<typeof release>; settling?: (busy: boolean) => void } = {}) {
  const c = over.c ?? cover();
  const rel = over.rel ?? release();
  const channels = over.channels ?? [];
  /* Station i is dealt the library's i-th key (a, b, a, ...), so which clip a station plays does not depend on the dice. */
  keep({ station: STATION, dials: over.dials ?? { x: 0.3, y: 0.1 }, channels, deal: over.deal ?? channels.map((_, i) => (i % 2 === 0 ? 'a' : 'b')) });
  const view = renderInWorld(
    <TuneItOutCover plays={[play]} cover={c} post="p1" released={new Set(over.released ? [play.id] : [])} release={rel} settling={over.settling ?? (() => {})} />,
    { settings: { cardSettings: { ...(channels.length === 0 ? NO_CHANNELS : { 'tuneItOut.channels': channels.length }), ...over.settings } } as never },
  );
  return { ...view, c, rel };
}
/** What this reader kept for the play, in the browser and in the page's own memory (which a cleared storage does not clear). */
const forget = () => { localStorage.clear(); readerMemory('play-1', () => null).clear(); };
const fine = () => screen.getByRole('slider', { name: 'Fine tuning' });
const hold = () => screen.getByRole('slider', { name: 'Vertical hold' });
const now = (el: HTMLElement) => Number(el.getAttribute('aria-valuenow'));

beforeEach(() => {
  dice = seededChance('tune-it-out-test').random;
  forget();
  observers.length = 0;
  hub.handles.length = 0;
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData() {}, drawImage() {}, clearRect() {}, fillRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {}, ellipse() {}, fillStyle: '' })) as never;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

describe('a dial turned is told to the card\'s effect', () => {
  function Hears({ into }: { readonly into: () => void }) { useDialTurned('play-1', into); return null; }
  test('a turn of either dial, by key, is said once each; a mount and a moment\'s turn say nothing', () => {
    const told = vi.fn();
    keep({ station: STATION, dials: { x: 0.3, y: 0.1 }, channels: [], deal: [] });
    renderInWorld(<><Hears into={told} /><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></>, { settings: { cardSettings: NO_CHANNELS } as never });
    expect(told).not.toHaveBeenCalled();
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(told).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(hold(), { key: 'ArrowRight' });
    expect(told).toHaveBeenCalledTimes(2);
    cleanup();
    const inMoment = vi.fn();
    renderInWorld(<><Hears into={inMoment} /><Row klass="kb-origin-row"><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} moment settling={() => {}} /></Row></>, { settings: { cardSettings: NO_CHANNELS } as never });
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(inMoment).not.toHaveBeenCalled();
  });
});

describe('a set under another card\'s shut cover (#2396)', () => {
  test('stands at rest: it watches no view, so it draws and sounds nothing, and dials kept on the station neither release nor reveal until it is uncovered', () => {
    vi.useFakeTimers();
    keep({ station: STATION, dials: STATION, channels: [], deal: [] });
    const c = cover(), rel = release();
    let uncover = (): void => {};
    function Under() {
      const [covered, setCovered] = useState(true);
      uncover = () => setCovered(false);
      return <CoveredCtx.Provider value={covered}><Row><TuneItOutCover plays={[play]} cover={c} post="p1" released={new Set()} release={rel} settling={() => {}} /></Row></CoveredCtx.Provider>;
    }
    const { container } = renderInWorld(<Under />, { settings: { cardSettings: NO_CHANNELS } as never });
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(observers).toHaveLength(0);
    expect(rel).not.toHaveBeenCalled();
    expect(container.querySelector('.dw-tune')).toHaveAttribute('data-phase', 'tuning');
    act(() => uncover());
    expect(observers.length).toBeGreaterThan(0);
    expect(rel).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(c.open).toHaveBeenCalled();
  });

  test('a channel its dials were left on keeps its station: the segment does not run out under a cover', () => {
    vi.useFakeTimers();
    dice = () => 0.9;
    const AT = { x: 0.2, y: 0.8 };
    keep({ station: STATION, dials: AT, channels: [AT], deal: ['d'] });
    const set = (covered: boolean) => <CoveredCtx.Provider value={covered}><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></CoveredCtx.Provider>;
    let uncover = (): void => {};
    function Under() { const [covered, setCovered] = useState(true); uncover = () => setCovered(false); return set(covered); }
    renderInWorld(<Under />, { settings: { cardSettings: { 'tuneItOut.channels': 1, 'tuneItOut.segmentMs': 5000 } } as never });
    act(() => { vi.advanceTimersByTime(5100); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(kept()!.channels[0]).toEqual(AT);
    act(() => uncover());
    act(() => { vi.advanceTimersByTime(5100); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(kept()!.channels[0], 'and it runs out once the set is the one the reader is at').not.toEqual(AT);
  });
});

describe('the dials', () => {
  test('are two sliders, fine tuning and vertical hold, each with a value from 0 to 1000, and a lamp that is off', () => {
    show({ dials: { x: 0.3, y: 0.1 } });
    expect([fine(), hold()].map((d) => [d.getAttribute('aria-valuemin'), d.getAttribute('aria-valuemax'), now(d)])).toEqual([['0', '1000', 300], ['0', '1000', 100]]);
    expect(screen.getByText('Tuned').closest('[data-dw-lamp]')).toHaveAttribute('data-on', 'false');
  });

  test('an arrow key moves a dial by the step and sets its value, and Page Up and Page Down move it five', () => {
    show({ dials: { x: 0.3, y: 0.1 } });
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(now(fine())).toBe(308);
    fireEvent.keyDown(fine(), { key: 'ArrowUp' });
    expect(now(fine())).toBe(316);
    fireEvent.keyDown(fine(), { key: 'ArrowLeft' });
    fireEvent.keyDown(fine(), { key: 'ArrowDown' });
    expect(now(fine())).toBe(300);
    fireEvent.keyDown(fine(), { key: 'PageUp' });
    expect(now(fine())).toBe(340);
    fireEvent.keyDown(fine(), { key: 'PageDown' });
    expect(now(fine())).toBe(300);
    expect(now(hold()), 'the other dial stays').toBe(100);
    fireEvent.keyDown(hold(), { key: 'ArrowRight' });
    expect(now(hold())).toBe(108);
  });

  test('the wheel moves a dial by the same step, and a dial stops at both ends of its range', () => {
    show({ dials: { x: 0.995, y: 0.003 } });
    fireEvent.wheel(hold(), { deltaY: 100 });
    expect(now(hold())).toBe(11);
    fireEvent.wheel(hold(), { deltaY: -100 });
    fireEvent.wheel(hold(), { deltaY: -100 });
    expect(now(hold())).toBe(0);
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(now(fine())).toBe(1000);
  });

  test('the wheel keeps the page scrolling unless the dial really moves: it is not stopped at the end of the range, or once locked', () => {
    show({ dials: { x: 0.5, y: 0 } });
    expect(fireEvent.wheel(hold(), { deltaY: -100 }), 'at the low end, turning down').toBe(true);
    expect(fireEvent.wheel(hold(), { deltaY: 100 }), 'turning up moves it').toBe(false);
    cleanup();
    show({ dials: { x: 1, y: 0.3 } });
    expect(fireEvent.wheel(fine(), { deltaY: 100 }), 'at the high end, turning up').toBe(true);
    expect(fireEvent.wheel(fine(), { deltaY: -100 })).toBe(false);
  });

  test('a locked dial lets the page scroll', () => {
    vi.useFakeTimers();
    show({ dials: { x: 0.57, y: 0.4 } });
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(fireEvent.wheel(fine(), { deltaY: 100 })).toBe(true);
  });

  test('a drag round the dial turns it by the share of its range the angle covers: a quarter turn of a one and a half turn range is a sixth', () => {
    show({ dials: { x: 0.3, y: 0.1 } });
    fireEvent.pointerDown(fine(), { clientX: 10, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(fine(), { clientX: 0, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(fine(), { pointerId: 1 });
    expect(now(fine())).toBe(467);
    /* Moving with no press does nothing. */
    fireEvent.pointerMove(fine(), { clientX: 10, clientY: 0, pointerId: 1 });
    expect(now(fine())).toBe(467);
  });

  test('the step and the turns are the instance\'s settings', () => {
    show({ dials: { x: 0.3, y: 0.1 }, settings: { 'tuneItOut.step': 0.02 } });
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(now(fine())).toBe(320);
  });
});

describe('what the screen says', () => {
  test('the state in words follows the dials: heavy snow and a rolling picture far from the station, light and steady near it', () => {
    show({ dials: { x: 0.0, y: 0.9 } });
    expect(screen.getByRole('status')).toHaveTextContent('Static heavy, picture rolling');
    cleanup();
    show({ dials: { x: 0.47, y: 0.4 } });
    expect(screen.getByRole('status')).toHaveTextContent('Static light, picture steady');
  });

  test('the post is drawn on the screen as the row has it, aside from the cover, and out of reach of a reader and a screen reader', () => {
    keep({ station: STATION, dials: { x: 0.3, y: 0.1 }, channels: [] });
    const { container } = renderInWorld(
      <Row><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></Row>,
      { settings: { cardSettings: NO_CHANNELS } as never },
    );
    near(true);
    const pic = container.querySelector('[data-dw-pic]')!;
    expect(within(pic as HTMLElement).getAllByText('The words of the post').length).toBeGreaterThan(0);
    expect(pic.querySelector('.kb-row-cover')).toBeNull();
    expect(pic.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(pic.closest('[inert]')).not.toBeNull();
  });

  test('the picture\'s copies of the row carry none of the engine\'s settling and loading marks, even when the row bore them as it was copied', () => {
    keep({ station: STATION, dials: { x: 0.3, y: 0.1 }, channels: [] });
    const { container } = renderInWorld(
      <div className="kb-act-grid" data-kb-post-row=""><div data-kb-content-area="" data-kb-settling="" data-kb-loading=""><p>The words of the post</p></div><div className="kb-row-cover"><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></div></div>,
      { settings: { cardSettings: NO_CHANNELS } as never },
    );
    near(true);
    const pic = container.querySelector('[data-dw-pic]')!;
    expect(within(pic as HTMLElement).getAllByText('The words of the post').length).toBeGreaterThan(0);
    expect(pic.querySelectorAll('[data-kb-settling], [data-kb-loading]')).toHaveLength(0);
  });
});

describe('the lock', () => {
  const nearlyThere = { x: 0.57, y: 0.4 };

  test('both dials in tolerance release the reader from the play, light the lamp, and open the row once the reveal is over, not before', () => {
    vi.useFakeTimers();
    const { c, rel } = show({ dials: nearlyThere });
    expect(rel).not.toHaveBeenCalled();
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(rel).toHaveBeenCalledTimes(1);
    expect(rel).toHaveBeenCalledWith('play-1');
    expect(screen.getByText('Tuned').closest('[data-dw-lamp]')).toHaveAttribute('data-on', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Tuned');
    act(() => { vi.advanceTimersByTime(REVEAL_MS - 50); });
    expect(c.open).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(100); });
    expect(c.open).toHaveBeenCalledTimes(1);
  });

  test('a dial no longer moves once locked, and one dial in tolerance is not a lock', () => {
    vi.useFakeTimers();
    const { rel } = show({ dials: { x: 0.57, y: 0.2 } });
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(rel).not.toHaveBeenCalled();
    for (let i = 0; i < 5; i++) fireEvent.keyDown(hold(), { key: 'PageUp' });
    expect(rel).toHaveBeenCalledTimes(1);
    const was = now(fine());
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(now(fine())).toBe(was);
  });

  test('a reader whose dials are already on the station (a release that failed, a reload) is let through without turning anything, and asks to be released again', () => {
    vi.useFakeTimers();
    const { c, rel } = show({ dials: { x: 0.6, y: 0.4 } });
    expect(rel).toHaveBeenCalledWith('play-1');
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(c.open).toHaveBeenCalledTimes(1);
  });

  test('a reader released from the play, on this device or any other, sees no cover at all and the row opens at once', () => {
    const { c, container } = show({ released: true });
    expect(container.querySelector('[role="slider"]')).toBeNull();
    expect(container.querySelector('[data-dw-tune]')).toBeNull();
    expect(c.open).toHaveBeenCalledTimes(1);
  });

  test('under reduced motion the reveal is a plain crossfade, over the same time', () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { c, container } = show({ dials: nearlyThere });
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(container.querySelector('[data-dw-tune]')).toHaveAttribute('data-phase', 'fade');
    expect(container.querySelector('[data-dw-tune]')).toHaveAttribute('data-dw-crossfade', 'true');
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(c.open).toHaveBeenCalledTimes(1);
  });

  test('with motion on, the reveal goes from the catch through the degauss to the fade', () => {
    vi.useFakeTimers();
    const { container } = show({ dials: nearlyThere });
    const phase = () => container.querySelector('[data-dw-tune]')?.getAttribute('data-phase') ?? 'open';
    expect(phase()).toBe('tuning');
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    const seen = [phase()];
    for (let t = 0; t < REVEAL_MS; t += 50) { act(() => { vi.advanceTimersByTime(50); }); const p = phase(); if (p !== seen.at(-1)) seen.push(p); }
    expect(seen).toEqual(['catch', 'degauss', 'fade', 'open']);
  });
});

describe('what a reader keeps', () => {
  test('a run of turns is written once it settles, not at each one; the station is kept at once, and what is unwritten is kept when the set goes', () => {
    vi.useFakeTimers();
    const set = vi.spyOn(Storage.prototype, 'setItem');
    show({ dials: { x: 0.3, y: 0.1 } });
    const atMount = set.mock.calls.length;
    for (let i = 0; i < 20; i++) fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(set.mock.calls.length - atMount, 'no write for each of twenty presses').toBeLessThanOrEqual(1);
    act(() => { vi.advanceTimersByTime(500); });
    expect(kept()!.dials.x).toBeCloseTo(0.46, 6);
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    cleanup();
    expect(kept()!.dials.x, 'written as the set went').toBeCloseTo(0.468, 6);
  });

  test('a station is chosen at random for each reader, and kept with the dials and the channels in their browser', () => {
    forget();
    let n = 0;
    dice = () => ((n += 1) * 0.37) % 1;
    renderInWorld(<TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} />);
    const first = kept()!;
    cleanup();
    forget();
    renderInWorld(<TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} />);
    const second = kept()!;
    expect(first.station).not.toEqual(second.station);
    expect(first.channels).toHaveLength(3);
    expect(first.dials).toEqual({ x: expect.any(Number), y: expect.any(Number) });
  });

  test('with a chance seeded alike, two readers are dealt the same station, channels and keys; another seed deals otherwise', () => {
    const dealtBy = (name: string) => {
      forget();
      renderInWorld(<TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} />, { chance: seededChance(name) });
      const got = kept()!;
      cleanup();
      return { station: got.station, channels: got.channels, deal: got.deal };
    };
    const a = dealtBy('same');
    expect(dealtBy('same')).toEqual(a);
    expect(dealtBy('another')).not.toEqual(a);
  });

  test('a kept deal with a non-string in it keeps the other stations\' keys where they were, and redeals only that one', () => {
    show({ channels: [{ x: 0.2, y: 0.8 }, { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.2 }], deal: ['a', 5, 'b'] as unknown as string[] });
    const d = kept()!.deal!;
    expect(d[0]).toBe('a');
    expect(d[2]).toBe('b');
    expect(d[1]).toBe('d');
  });

  test('a turn is kept as it is made, and a remount (a reload, another post and back) starts from the kept dials and station', () => {
    show({ dials: { x: 0.3, y: 0.1 } });
    vi.useFakeTimers();
    fireEvent.keyDown(fine(), { key: 'PageUp' });
    fireEvent.keyDown(hold(), { key: 'ArrowRight' });
    act(() => { vi.advanceTimersByTime(500); });
    expect(kept()).toEqual({ station: STATION, dials: { x: expect.closeTo(0.34, 6), y: expect.closeTo(0.108, 6) }, channels: [], deal: [] });
    cleanup();
    renderInWorld(<TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} />, { settings: { cardSettings: NO_CHANNELS } as never });
    expect([now(fine()), now(hold())]).toEqual([340, 108]);
    expect(kept()!.station).toEqual(STATION);
  });
});

describe('the sound', () => {
  const hiss = () => hub.handles.filter((h) => h.key === 'tuneItOut.hiss');
  const lastGain = (h: { setGain: ReturnType<typeof vi.fn> }) => h.setGain.mock.calls.at(-1)?.[0] as number;

  test('no hiss runs until the post is in view, and it is gone when the post is out of it again', () => {
    show({ dials: { x: 0.42, y: 0.4 } });
    expect(hiss()).toHaveLength(0);
    ratio(0.5);
    expect(hiss()).toHaveLength(1);
    ratio(0);
    expect(hiss()[0]!.stop).toHaveBeenCalled();
  });

  /* The static as it is drawn (the snow canvas's opacity): a faint floor while the picture is clear, so the hiss is never quieter than the snow looks. */
  const drawn = (snow: number) => Math.min(1, 0.08 + snow * 1.02);
  test('the hiss\'s gain is the share of the post in view times the static as it is drawn', () => {
    show({ dials: { x: 0.6 - 0.18, y: 0.4 } });
    const snow = 1 - Math.exp(-0.5);
    ratio(0.5);
    expect(lastGain(hiss()[0]!)).toBeCloseTo(0.5 * drawn(snow), 6);
    ratio(1);
    expect(lastGain(hiss()[0]!)).toBeCloseTo(drawn(snow), 6);
    fireEvent.keyDown(fine(), { key: 'PageUp' });
    expect(lastGain(hiss()[0]!)).toBeCloseTo(drawn(1 - Math.exp(-((0.6 - 0.46) ** 2) / (2 * 0.18 ** 2))), 6);
  });

  test('on a channel its own sound plays, mixed against the drawn static and the roll by the dials, and the hiss lets go to the static\'s floor as the signal clears', () => {
    show({ dials: { x: 0.2, y: 0.8 }, channels: [{ x: 0.2, y: 0.8 }], deal: ['d'] });
    ratio(1);
    const own = hub.handles.filter((h) => h.key === 'tuneItOut.bars');
    expect(own).toHaveLength(1);
    expect(lastGain(own[0]!)).toBeCloseTo(1 - drawn(0), 6);
    expect(lastGain(hiss()[0]!)).toBeCloseTo(drawn(0), 6);
    fireEvent.keyDown(fine(), { key: 'PageUp' });
    expect(lastGain(own[0]!)).toBeLessThan(1 - drawn(0));
    expect(lastGain(hiss()[0]!)).toBeGreaterThan(drawn(0));
    ratio(0.5);
    expect(lastGain(own[0]!)).toBeLessThan(0.5);
  });

  test('a slip\'s surge raises the hiss to the share in view as the snow surges, and the channel\'s sound is gone under it', () => {
    vi.useFakeTimers();
    show({ dials: { x: 0.2, y: 0.8 }, channels: [{ x: 0.2, y: 0.8 }], deal: ['d'] });
    ratio(1);
    expect(lastGain(hiss()[0]!)).toBeLessThan(0.2);
    /* A drawn channel's segment runs out, and the signal slips: its station moves and the snow surges to full. */
    act(() => { vi.advanceTimersByTime(12_100); });
    expect(lastGain(hiss()[0]!), 'the hiss surges with the snow').toBeCloseTo(1, 6);
    /* The slip moved the channel's station off the dials, so its sound is let go (faded out) under the surge, not left playing. */
    const own = hub.handles.filter((h) => h.key === 'tuneItOut.bars');
    expect(own.length).toBeGreaterThan(0);
    for (const h of own) expect(h.stop, 'the channel\'s sound is let go under the surge').toHaveBeenCalled();
    vi.useRealTimers();
  });

  test('leaving the screen ends every loop', () => {
    const { unmount } = show({ dials: { x: 0.2, y: 0.8 }, channels: [{ x: 0.2, y: 0.8 }] });
    ratio(1);
    unmount();
    expect(hub.handles.length).toBeGreaterThan(0);
    for (const h of hub.handles) expect(h.stop, `${h.key} was stopped`).toHaveBeenCalled();
  });

  test('the lock silences the hiss for good', () => {
    vi.useFakeTimers();
    show({ dials: { x: 0.57, y: 0.4 } });
    ratio(1);
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(lastGain(hiss()[0]!)).toBe(0);
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(hiss()[0]!.stop).toHaveBeenCalled();
  });
});

describe('the channels', () => {
  const videos = (c: HTMLElement) => [...c.querySelectorAll('video')];

  test('no clip is loaded until the post is near the view, and then only the channel nearest the fine tuning', () => {
    const { container } = show({ dials: { x: 0.25, y: 0.4 }, channels: [{ x: 0.2, y: 0.8 }, { x: 0.9, y: 0.1 }] });
    expect(videos(container)).toHaveLength(0);
    near(true);
    expect(videos(container)).toHaveLength(1);
    expect(videos(container)[0]!.querySelector('source')!.getAttribute('src')).toBe('/a.webm');
    expect(videos(container)[0]!.getAttribute('preload')).toBe('metadata');
    expect(videos(container)[0]!.hasAttribute('loop'), 'a clip ends and the station slips, it does not loop').toBe(false);
    expect(videos(container)[0]!.muted, 'muted in its markup; the mixer unmutes it once connected').toBe(true);
    near(false);
    expect(videos(container)).toHaveLength(0);
  });

  test('turning toward the next channel loads it instead', () => {
    const { container } = show({ dials: { x: 0.6, y: 0.1 }, channels: [{ x: 0.2, y: 0.8 }, { x: 0.9, y: 0.1 }] });
    near(true);
    expect(videos(container)[0]!.querySelector('source')!.getAttribute('src')).toBe('/b.webm');
    for (let i = 0; i < 12; i++) fireEvent.keyDown(fine(), { key: 'PageDown' });
    expect(videos(container)[0]!.querySelector('source')!.getAttribute('src')).toBe('/a.webm');
  });

  test('a channel plays its segment and then the signal slips: its station moves away from the post\'s, and the dials are left on static', () => {
    vi.useFakeTimers();
    /* The dice put it at the far corner, so that the picture it leaves is not another one's. */
    dice = () => 0.9;
    show({ dials: { x: 0.2, y: 0.8 }, channels: [{ x: 0.2, y: 0.8 }], deal: ['d'], settings: { 'tuneItOut.segmentMs': 5000 } });
    act(() => { vi.advanceTimersByTime(4900); });
    expect(kept()!.channels[0]).toEqual({ x: 0.2, y: 0.8 });
    act(() => { vi.advanceTimersByTime(200); });
    act(() => { vi.advanceTimersByTime(500); });
    const moved = kept()!.channels[0]!;
    expect(Math.hypot(moved.x - STATION.x, moved.y - STATION.y)).toBeGreaterThanOrEqual(0.2);
    expect(moved).not.toEqual({ x: 0.2, y: 0.8 });
    expect(screen.getByRole('status')).not.toHaveTextContent('[drawn');
  });
});

describe('the deal', () => {
  test('a kept set with no deal (as kept before clips) is dealt from the library, keeps its dials, and is written back with one', () => {
    const dials = { x: 0.31, y: 0.12 };
    keep({ station: STATION, dials, channels: [{ x: 0.2, y: 0.8 }, { x: 0.9, y: 0.1 }] });
    renderInWorld(<TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} />, { settings: { cardSettings: { 'tuneItOut.channels': 2 } as never } as never });
    const k = kept()!;
    expect(k.dials).toEqual(dials);
    expect(k.station).toEqual(STATION);
    expect(k.channels).toHaveLength(2);
    expect(k.deal).toHaveLength(2);
    expect(new Set(k.deal).size).toBe(2);
    for (const key of k.deal!) expect(['a', 'b', 'd']).toContain(key);
  });

  test('a dealt key the library no longer has is dealt again', () => {
    keep({ station: STATION, dials: { x: 0.3, y: 0.1 }, channels: [{ x: 0.2, y: 0.8 }], deal: ['gone'] });
    renderInWorld(<TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} />, { settings: { cardSettings: { 'tuneItOut.channels': 1 } as never } as never });
    expect(['a', 'b', 'd']).toContain(kept()!.deal![0]);
  });

  test('a slip deals that station a fresh key, one not on the set while the library has a spare', () => {
    vi.useFakeTimers();
    dice = () => 0.9;
    show({ dials: { x: 0.2, y: 0.8 }, channels: [{ x: 0.2, y: 0.8 }], deal: ['d'], settings: { 'tuneItOut.segmentMs': 5000 } });
    expect(kept()!.deal).toEqual(['d']);
    act(() => { vi.advanceTimersByTime(5100); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(kept()!.deal).toEqual(['b']);
  });
});

describe('the picture', () => {
  const inGrid = () => renderInWorld(
    <Row><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></Row>,
    { settings: { cardSettings: NO_CHANNELS } as never },
  );

  test('is made only while the post is near the view, and dropped when it is far', () => {
    keep({ station: STATION, dials: { x: 0.3, y: 0.1 }, channels: [] });
    const { container } = inGrid();
    const pic = () => container.querySelector('[data-dw-pic]')!;
    expect(pic().childElementCount).toBe(0);
    near(true);
    expect(pic().childElementCount).toBe(3);
    near(false);
    expect(pic().childElementCount).toBe(0);
    near(true);
    expect(pic().childElementCount).toBe(3);
  });
});

describe('the dials, to a screen reader and by keys', () => {
  test('say in plain words the fault each owns: the snow for fine tuning, the picture for vertical hold', () => {
    show({ dials: { x: 0.0, y: 0.9 } });
    expect(fine()).toHaveAttribute('aria-valuetext', 'Static heavy');
    expect(hold()).toHaveAttribute('aria-valuetext', 'Picture rolling');
    fireEvent.keyDown(fine(), { key: 'PageUp' });
    expect(fine()).toHaveAttribute('aria-valuetext', 'Static heavy');
    cleanup();
    show({ dials: { x: 0.6, y: 0.1 } });
    expect(fine()).toHaveAttribute('aria-valuetext', 'Static clear');
  });

  test('Home and End take a dial to either end of its range', () => {
    show({ dials: { x: 0.3, y: 0.1 } });
    fireEvent.keyDown(fine(), { key: 'End' });
    expect(now(fine())).toBe(1000);
    fireEvent.keyDown(fine(), { key: 'Home' });
    expect(now(fine())).toBe(0);
  });
});

describe('where focus goes', () => {
  test('when the set opens on a lock, focus moves to the post\'s content area and does not drop to the page', () => {
    vi.useFakeTimers();
    keep({ station: STATION, dials: { x: 0.57, y: 0.4 }, channels: [] });
    const { container } = renderInWorld(
      <Row area><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></Row>,
      { settings: { cardSettings: NO_CHANNELS } as never },
    );
    fine().focus();
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(document.activeElement).toBe(container.querySelector('[data-kb-content-area]'));
  });
});

describe('the clip', () => {
  beforeEach(() => {
    HTMLMediaElement.prototype.play = vi.fn(async () => {}) as never;
    HTMLMediaElement.prototype.pause = vi.fn() as never;
  });

  test('plays only while its channel is the picture, and is paused when it is not', () => {
    const { container } = show({ dials: { x: 0.25, y: 0.4 }, channels: [{ x: 0.2, y: 0.8 }, { x: 0.9, y: 0.1 }] });
    near(true);
    expect(container.querySelector('video')).not.toHaveAttribute('autoplay');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    for (let i = 0; i < 12; i++) fireEvent.keyDown(fine(), { key: 'PageUp' });
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  test('a clip that is not the picture is never played', () => {
    show({ dials: { x: 0.45, y: 0.1 }, channels: [{ x: 0.2, y: 0.8 }, { x: 0.9, y: 0.1 }] });
    near(true);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });
});

describe('the frame loop', () => {
  let queue: FrameRequestCallback[];
  let cancelled: number;
  const frame = (at: number) => act(() => { const run = queue.splice(0); for (const cb of run) cb(at); });

  beforeEach(() => {
    queue = [];
    cancelled = 0;
    vi.spyOn(performance, 'now').mockReturnValue(950);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queue.push(cb); return queue.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { cancelled += 1; queue.length = 0; });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 400 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 300 });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 600 });
  });
  afterEach(() => {
    delete (HTMLElement.prototype as { offsetHeight?: unknown }).offsetHeight;
    delete (HTMLElement.prototype as { clientHeight?: unknown }).clientHeight;
    delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth;
  });

  const inGrid = (dials: { x: number; y: number }) => {
    keep({ station: STATION, dials, channels: [] });
    return renderInWorld(
      <Row><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></Row>,
      { settings: { cardSettings: NO_CHANNELS } as never },
    );
  };

  /** The set in a row, the dials on a false station's fine tuning and at the given hold; the station at (0.6, 0.4) is the post's, so a hold of 0.1 is far from both. */
  const onChannel = (key: string, y: number) => {
    keep({ station: STATION, dials: { x: 0.2, y }, channels: [{ x: 0.2, y: 0.8 }], deal: [key] });
    return renderInWorld(
      <Row><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></Row>,
      { settings: { cardSettings: { 'tuneItOut.channels': 1 } } as never },
    );
  };

  test('does nothing for a post that is not near the view', () => {
    inGrid({ x: 0.0, y: 0.9 });
    expect(queue).toHaveLength(0);
  });

  test('rolls the picture by the hold, draws the snow, keeps asking for frames, and stops when the post is far or the set is gone', () => {
    const put = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: put, clearRect() {}, fillRect() {} })) as never;
    const { container, unmount } = inGrid({ x: 0.0, y: 0.9 });
    near(true);
    expect(queue).toHaveLength(1);
    frame(1000);
    frame(1050);
    const roll = container.querySelector<HTMLElement>('.dw-tune-roll')!;
    expect(roll.scrollTop, 'the hold is far off, so the picture has rolled').toBeGreaterThan(0);
    expect(put, 'the snow was drawn').toHaveBeenCalled();
    expect(queue, 'and a next frame is asked for').toHaveLength(1);
    near(false);
    expect(cancelled, 'a post that is far stops the loop').toBeGreaterThan(0);
    expect(queue).toHaveLength(0);
    near(true);
    expect(queue).toHaveLength(1);
    const before = cancelled;
    unmount();
    expect(cancelled, 'the set going stops it').toBeGreaterThan(before);
  });

  test('another channel\'s picture rolls with the hold, and is steady with the hold on its own station', () => {
    const far = onChannel('d', 0.1);
    near(true);
    frame(1000);
    frame(1050);
    expect(far.container.querySelector('.dw-tune-chan-roll'), 'the channel has a strip').not.toBeNull();
    expect(far.container.querySelector<HTMLElement>('.dw-tune-chan-roll')!.scrollTop, 'the hold is far from the channel, so its picture has rolled').toBeGreaterThan(0);
    cleanup();
    observers.length = 0;
    queue.length = 0;
    const steady = onChannel('d', 0.8);
    near(true);
    frame(1000);
    frame(1050);
    frame(1100);
    expect(steady.container.querySelector('.dw-tune-chan-roll'), 'the channel has a strip').not.toBeNull();
    expect(steady.container.querySelector<HTMLElement>('.dw-tune-chan-roll')!.scrollTop, 'the hold is on the channel, so its picture is steady').toBeLessThanOrEqual(1);
  });

  describe('the copy that lets the strip wrap', () => {
    const contexts = new Map<Element, { drawImage: ReturnType<typeof vi.fn>; clearRect: ReturnType<typeof vi.fn> }>();
    beforeEach(() => {
      contexts.clear();
      HTMLCanvasElement.prototype.getContext = vi.fn(function (this: HTMLCanvasElement) {
        let g = contexts.get(this);
        if (!g) { g = { drawImage: vi.fn(), clearRect: vi.fn() }; contexts.set(this, g); }
        return Object.assign(g, { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData() {}, fillRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {}, ellipse() {}, fillStyle: '' });
      }) as never;
    });
    const drawn = (c: HTMLElement) => contexts.get(c.querySelector('.dw-tune-chan-copy')!)?.drawImage;

    test('is drawn from the channel\'s canvas on a drawn channel', () => {
      const { container } = onChannel('d', 0.1);
      near(true);
      frame(1000);
      frame(1050);
      const copy = drawn(container);
      expect(copy, 'a copy canvas stands in the second frame').toBeDefined();
      expect(copy).toHaveBeenCalledWith(container.querySelector('.dw-tune-chan'), 0, 0);
    });

    test('is drawn from the video, cropped, once it has a frame, and not before', () => {
      HTMLMediaElement.prototype.play = vi.fn(async () => {}) as never;
      HTMLMediaElement.prototype.pause = vi.fn() as never;
      const { container } = onChannel('a', 0.1);
      near(true);
      const v = container.querySelector('video')!;
      Object.defineProperty(v, 'videoWidth', { configurable: true, value: 1600 });
      Object.defineProperty(v, 'videoHeight', { configurable: true, value: 900 });
      Object.defineProperty(v, 'readyState', { configurable: true, value: 1 });
      frame(1000);
      frame(1050);
      expect(drawn(container), 'a copy canvas stands in the second frame').toBeDefined();
      expect(drawn(container)!.mock.calls.filter((c) => c[0] === v), 'no frame yet').toHaveLength(0);
      expect(contexts.get(container.querySelector('.dw-tune-chan-copy')!)!.clearRect, 'the copy is blank until the clip has a frame, never the last channel\'s picture').toHaveBeenCalled();
      Object.defineProperty(v, 'readyState', { configurable: true, value: 2 });
      Object.defineProperty(v, 'videoWidth', { configurable: true, value: 0 });
      frame(1075);
      expect(drawn(container)!.mock.calls.filter((c) => c[0] === v), 'a frame with no size has no crop to draw').toHaveLength(0);
      Object.defineProperty(v, 'videoWidth', { configurable: true, value: 1600 });
      frame(1100);
      const calls = drawn(container)!.mock.calls.filter((c) => c[0] === v);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0]).toHaveLength(9);
    });
  });

  describe('the post on its station, as it is (#2396)', () => {
    /* What each canvas was drawn with: a stand-in context for each element, since jsdom draws nothing. */
    const draws = new Map<Element, ReturnType<typeof vi.fn>>();
    beforeEach(() => {
      draws.clear();
      HTMLCanvasElement.prototype.getContext = vi.fn(function (this: HTMLCanvasElement) {
        const drawImage = draws.get(this) ?? vi.fn();
        draws.set(this, drawImage);
        return { drawImage, clearRect() {}, createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData() {}, fillRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {}, ellipse() {}, fillStyle: '' };
      }) as never;
    });
    /** A post whose effect is drawn on a canvas, under a set with a drawn channel's station at (0.2, 0.8). */
    const inked = (dials: { x: number; y: number }) => {
      keep({ station: STATION, dials, channels: [{ x: 0.2, y: 0.8 }], deal: ['d'] });
      const view = renderInWorld(
        <div className="kb-act-grid" data-kb-post-row=""><canvas data-ink="" width={300} height={200} /><div className="kb-row-cover"><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></div></div>,
        { settings: { cardSettings: { 'tuneItOut.channels': 1 } } as never },
      );
      const ink = view.container.querySelector<HTMLCanvasElement>('[data-kb-post-row] > [data-ink]')!;
      const twins = () => [...view.container.querySelectorAll<HTMLCanvasElement>('[data-dw-pic] [data-ink]')];
      const copied = () => twins().map((t) => (draws.get(t)?.mock.calls ?? []).filter((c) => c[0] === ink).length);
      return { ...view, ink, twins, copied };
    };

    test('an effect drawn on a canvas is in both of the picture\'s copies, and is copied again at each frame', () => {
      const { copied } = inked({ x: 0.58, y: 0.1 });
      near(true);
      frame(1000);
      const once = copied();
      expect(once, 'the canvas is drawn in each copy').toHaveLength(2);
      expect(Math.min(...once)).toBeGreaterThan(0);
      frame(1016);
      expect(copied()[0]!).toBeGreaterThan(once[0]!);
    });

    test('is copied only while the station shows: not under full snow, nor while another channel is on', () => {
      const snowed = inked({ x: 1, y: 0.1 });
      near(true);
      frame(1000);
      frame(1016);
      expect(snowed.twins()).toHaveLength(2);
      expect(snowed.copied()).toEqual([0, 0]);
      cleanup();
      observers.length = 0;
      queue.length = 0;
      const other = inked({ x: 0.2, y: 0.8 });
      near(true);
      frame(1000);
      frame(1016);
      expect(other.twins()).toHaveLength(2);
      expect(other.copied()).toEqual([0, 0]);
    });

    test('what the row gains after the set came up is in the picture', () => {
      const { container } = inked({ x: 0.58, y: 0.1 });
      near(true);
      frame(1000);
      const late = document.createElement('p');
      late.textContent = 'an effect that loaded late';
      container.querySelector('[data-kb-post-row]')!.append(late);
      frame(1016);
      expect(within(container.querySelector<HTMLElement>('[data-dw-pic]')!).getAllByText('an effect that loaded late')).toHaveLength(2);
    });

    test('goes on through the lock\'s wobble, so what moves under the set is not a stale picture when it fades, and stops at the fade', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { container, copied } = inked({ x: 0.6, y: 0.4 });
      near(true);
      act(() => { vi.advanceTimersByTime(CATCH_MS + 10); });
      expect(container.querySelector('.dw-tune')).toHaveAttribute('data-phase', 'degauss');
      const at = copied()[0]!;
      frame(2000);
      expect(copied()[0]!).toBeGreaterThan(at);
      act(() => { vi.advanceTimersByTime(DEGAUSS_MS); });
      expect(container.querySelector('.dw-tune')).toHaveAttribute('data-phase', 'fade');
      expect(queue, 'the row itself is what the fade shows, so nothing is copied').toHaveLength(0);
      expect(container.querySelector<HTMLElement>('.dw-tune-roll')!.scrollTop, 'and the picture is not left rolled').toBe(0);
    });

    test('is given the row\'s own size, and lets go of the row and of what measures it when the post is far', () => {
      const letGo = vi.fn();
      vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() { letGo(); } });
      const { container, twins } = inked({ x: 0.58, y: 0.1 });
      near(true);
      const set = container.querySelector<HTMLElement>('.dw-tune')!;
      expect([set.style.getPropertyValue('--dw-tune-w'), set.style.getPropertyValue('--dw-tune-h')]).toEqual(['600px', '300px']);
      expect(twins()).toHaveLength(2);
      const before = letGo.mock.calls.length;
      near(false);
      expect(twins()).toHaveLength(0);
      expect(letGo.mock.calls.length - before, 'the row\'s and the screen\'s').toBeGreaterThanOrEqual(2);
    });

    test('under reduced motion every effect is in the still picture at once, however many there are', () => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      const side = Math.ceil(Math.sqrt(MOST_PX));
      const { ink, container } = inked({ x: 0.58, y: 0.1 });
      ink.width = side; ink.height = side;
      const second = document.createElement('canvas');
      second.setAttribute('data-second', '');
      ink.after(second);
      near(true);
      const twin = container.querySelector('[data-dw-pic] [data-second]')!;
      expect((draws.get(twin)?.mock.calls ?? []).some((c) => c[0] === second)).toBe(true);
    });

    test('under reduced motion the still picture has the effect too, with no frame loop, and catches up with an effect that draws late', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      const { copied } = inked({ x: 0.58, y: 0.1 });
      near(true);
      expect(queue).toHaveLength(0);
      const once = copied();
      expect(once).toHaveLength(2);
      expect(Math.min(...once)).toBeGreaterThan(0);
      act(() => { vi.advanceTimersByTime(STILL_MS + 1); });
      expect(copied()[0]!).toBeGreaterThan(once[0]!);
      near(false);
      act(() => { vi.advanceTimersByTime(STILL_MS * 4); });
      expect(vi.getTimerCount(), 'a post that is far copies nothing').toBe(0);
    });
  });

  test('does not read the layout at each frame with a channel on the set', () => {
    const { container } = onChannel('d', 0.1);
    near(true);
    frame(1000);
    const reads = vi.fn(() => 400);
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: reads });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: reads });
    for (let t = 1050; t < 1500; t += 50) frame(t);
    expect(reads).not.toHaveBeenCalled();
    expect(container.querySelector('.dw-tune-chan-roll')).not.toBeNull();
  });

  test('does not read the layout at each frame: the row\'s height is read when the picture is made', () => {
    const { container } = inGrid({ x: 0.0, y: 0.9 });
    near(true);
    frame(1000);
    const reads = vi.fn(() => 400);
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: reads });
    for (let t = 1050; t < 1500; t += 50) frame(t);
    expect(reads).not.toHaveBeenCalled();
    expect(container.querySelector('.dw-tune-roll')).not.toBeNull();
  });
});

/* A clip's own sound, its end, where the reader left it, and its subtitles (docs/plans/2026-11-29-tune-it-out-clips-plan.md, Task 5). */
describe('a clip on the set', () => {
  const DIALS = { x: 0.2, y: 0.8 };
  const ON_A = { dials: DIALS, channels: [{ x: 0.2, y: 0.8 }] };
  const video = (c: HTMLElement) => c.querySelector('video')!;
  const elements = () => hub.handles.filter((h) => h.key === 'element');
  const gain = (h: { setGain: ReturnType<typeof vi.fn> }) => h.setGain.mock.calls.at(-1)?.[0] as number;
  const SRT = '1\n00:00:01,000 --> 00:00:03,000\nHello <i>there</i>\n\n2\n00:00:05,000 --> 00:00:06,000\nBye\n';
  const FAULTY = '1\n00:00:01,000 --> nonsense\nHello\n';
  let t = 0;
  let original: PropertyDescriptor | undefined;
  let nth = 0;
  const srtWith = (text: string, status = 200) => { nth += 1; (LIBRARY[0] as { clip: { srt?: string } }).clip.srt = `/a-${nth}.srt`; const f = vi.fn(async () => ({ ok: status === 200, text: async () => text })); vi.stubGlobal('fetch', f); return f; };
  const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
  const sub = (c: HTMLElement) => c.querySelector('.dw-tune-sub')!;

  beforeEach(() => {
    t = 0;
    original = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get: () => t, set: (v: number) => { t = v; } });
    HTMLMediaElement.prototype.play = vi.fn(async () => {}) as never;
    HTMLMediaElement.prototype.pause = vi.fn() as never;
    delete (LIBRARY[0] as { clip: { srt?: string } }).clip.srt;
  });
  afterEach(() => {
    if (original) Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', original);
    else delete (HTMLMediaElement.prototype as { currentTime?: unknown }).currentTime;
    delete (LIBRARY[0] as { clip: { srt?: string } }).clip.srt;
  });

  test('tuned onto a clip in view, the set routes its element with the clip\'s caption and mixes it by the dials; tuned away, it stops it', () => {
    const { container } = show({ ...ON_A });
    ratio(1);
    near(true);
    expect(elements()).toHaveLength(1);
    expect(elements()[0]!.el).toBe(video(container));
    expect(elements()[0]!.id).toBe('tune-it-out:play-1:voice');
    expect(elements()[0]!.caption).toEqual({ text: '[clip a]', kind: 'important' });
    expect(gain(elements()[0]!)).toBeCloseTo(1 - 0.08, 6); /* under the drawn static's floor */
    expect(hub.handles.filter((h) => h.key === 'tuneItOut.bars'), 'a clip has no generated loop').toHaveLength(0);
    ratio(0.5);
    expect(gain(elements()[0]!)).toBeCloseTo(0.5 * (1 - 0.08), 6);
    for (let i = 0; i < 12; i++) fireEvent.keyDown(fine(), { key: 'PageUp' });
    expect(elements()[0]!.stop).toHaveBeenCalledWith(150);
  });

  test('the video is no sound for a post that is not in view', () => {
    show({ ...ON_A });
    near(true);
    expect(elements()).toHaveLength(0);
  });

  test('its end, while tuning, slips the station and surges the snow, and the timer never slips a clip', () => {
    vi.useFakeTimers();
    dice = () => 0.9;
    const { container } = show({ ...ON_A, settings: { 'tuneItOut.segmentMs': 5000 } });
    near(true);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(kept()!.channels[0], 'no timer slip for a clip').toEqual({ x: 0.2, y: 0.8 });
    expect(kept()!.deal).toEqual(['a']);
    fireEvent.ended(video(container));
    expect(container.querySelector('[data-dw-tune]')).toHaveAttribute('data-dw-surge', 'true');
    act(() => { vi.advanceTimersByTime(500); });
    expect(kept()!.channels[0]).not.toEqual({ x: 0.2, y: 0.8 });
    expect(kept()!.deal).toEqual(['d']);
  });

  test('where the reader paused is where it comes back; a slip starts it over', () => {
    const { container } = show({ ...ON_A });
    near(true);
    t = 7.5;
    fireEvent.pause(video(container));
    near(false);
    expect(container.querySelector('video')).toBeNull();
    t = 0;
    near(true);
    fireEvent.loadedMetadata(video(container));
    expect(t).toBe(7.5);
    t = 9;
    fireEvent.pause(video(container));
    dice = () => 0;
    fireEvent.ended(video(container));
    t = 0;
    near(false);
    near(true);
    fireEvent.loadedMetadata(video(container));
    expect(t, 'a slip forgets where the station was').toBe(0);
    expect(localStorage.getItem('kb-reader:play-1') ?? '', 'never kept in the reader\'s memory').not.toContain('7.5');
  });

  test('a clip that plays out is not remembered: pause fires before ended, and its end is no place to come back to', () => {
    const { container } = show({ ...ON_A });
    near(true);
    const v = video(container);
    Object.defineProperty(v, 'ended', { configurable: true, get: () => true });
    t = 30;
    fireEvent.pause(v);
    near(false);
    t = 0;
    near(true);
    fireEvent.loadedMetadata(video(container));
    expect(t, 'coming back starts at the beginning, though no slip forgot the place').toBe(0);
  });

  test('a play() the browser rejects throws nothing and leaves no unhandled rejection', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    HTMLMediaElement.prototype.play = vi.fn(() => Promise.reject(new Error('NotAllowedError'))) as never;
    expect(() => { show({ ...ON_A }); near(true); }).not.toThrow();
    await settle();
    await new Promise((r) => setTimeout(r, 0));
    process.off('unhandledRejection', unhandled);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
  });

  test('tuned away and back at once, the old element\'s handle is stopped and only one is live', () => {
    const { container } = show({ dials: DIALS, channels: [{ x: 0.2, y: 0.8 }, { x: 0.9, y: 0.1 }] });
    ratio(1);
    near(true);
    expect(elements()).toHaveLength(1);
    const first = video(container);
    for (let i = 0; i < 20; i++) fireEvent.keyDown(fine(), { key: 'PageUp' });
    const away = video(container);
    expect(away, 'the other station is its own element').not.toBe(first);
    expect(elements()[0]!.stop).toHaveBeenCalledWith(150);
    for (let i = 0; i < 20; i++) fireEvent.keyDown(fine(), { key: 'PageDown' });
    const back = video(container);
    expect(back).not.toBe(away);
    expect(elements().filter((h) => !h.stop.mock.calls.length), 'one live handle, on the element that is mounted').toHaveLength(1);
    expect(elements().filter((h) => !h.stop.mock.calls.length)[0]!.el).toBe(back);
    expect(elements().filter((h) => h.stop.mock.calls.length).every((h) => h.el !== back)).toBe(true);
  });

  test('a clip keeps its place on unmount too', () => {
    const { container, unmount } = show({ ...ON_A });
    near(true);
    t = 4;
    unmount();
    expect(container).toBeTruthy();
    const again = show({ ...ON_A });
    near(true);
    again.container.ownerDocument.body.querySelectorAll('video').forEach((v) => fireEvent.loadedMetadata(v));
    expect(t).toBe(4);
  });

  test('its subtitles follow the cue at the video\'s time, out of reach of a screen reader, before the snow, and empty between cues', async () => {
    const f = srtWith(SRT);
    const { container } = show({ ...ON_A });
    near(true);
    await settle();
    expect(f).toHaveBeenCalledTimes(1);
    const el = sub(container);
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el.compareDocumentPosition(container.querySelector('.dw-tune-snow')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(video(container).compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.textContent).toBe('');
    t = 2;
    fireEvent.timeUpdate(video(container));
    expect(el.textContent).toBe('Hello there');
    expect(el.querySelector('i')?.textContent).toBe('there');
    t = 4;
    fireEvent.timeUpdate(video(container));
    expect(el.textContent).toBe('');
  });

  test('a file with a fault shows no subtitles, and throws nothing', async () => {
    srtWith(FAULTY);
    const { container } = show({ ...ON_A });
    near(true);
    await settle();
    t = 2;
    fireEvent.timeUpdate(video(container));
    expect(sub(container).textContent).toBe('');
    srtWith('', 404);
    cleanup();
    const second = show({ ...ON_A });
    near(true);
    await settle();
    fireEvent.timeUpdate(video(second.container));
    expect(sub(second.container).textContent).toBe('');
  });

  test('a subtitle fetch that failed is tried again on the next mount, and its cues show', async () => {
    const f = srtWith('', 404);
    const first = show({ ...ON_A });
    near(true);
    await settle();
    expect(f).toHaveBeenCalledTimes(1);
    cleanup();
    observers.length = 0;
    const good = vi.fn(async () => ({ ok: true, text: async () => SRT }));
    vi.stubGlobal('fetch', good);
    const second = show({ ...ON_A });
    near(true);
    await settle();
    expect(good).toHaveBeenCalledTimes(1);
    t = 2;
    fireEvent.timeUpdate(video(second.container));
    expect(sub(second.container).textContent).toBe('Hello there');
    expect(first.container).toBeTruthy();
  });

  test('the .srt is fetched once for two mounts, and never for a post that is not near', async () => {
    const f = srtWith(SRT);
    show({ ...ON_A });
    await settle();
    expect(f).not.toHaveBeenCalled();
    near(true);
    await settle();
    cleanup();
    observers.length = 0;
    show({ ...ON_A });
    near(true);
    await settle();
    expect(f).toHaveBeenCalledTimes(1);
  });

  test('the subtitles\' twin in the strip\'s second frame holds the same cue, italics included, and changes with it', async () => {
    srtWith(SRT);
    const { container } = show({ ...ON_A });
    ratio(1);
    near(true);
    await settle();
    const both = () => [...container.querySelectorAll('.dw-tune-sub')];
    t = 2;
    fireEvent.timeUpdate(video(container));
    expect(both(), 'a subtitle box in each frame').toHaveLength(2);
    expect(both().map((e) => e.innerHTML)).toEqual(['Hello <i>there</i>', 'Hello <i>there</i>']);
    t = 5.5;
    fireEvent.timeUpdate(video(container));
    expect(both().map((e) => e.innerHTML)).toEqual(['Bye', 'Bye']);
    t = 4;
    fireEvent.timeUpdate(video(container));
    expect(both().map((e) => e.innerHTML)).toEqual(['', '']);
  });

  describe('under reduced motion, which changes none of it', () => {
    beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });

    test('it still plays, sounds, follows its cues by timeupdate alone, and slips at its end', async () => {
      srtWith(SRT);
      dice = () => 0.9;
      const { container } = show({ ...ON_A });
      ratio(1);
      near(true);
      await settle();
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
      expect(elements()).toHaveLength(1);
      t = 2;
      fireEvent.timeUpdate(video(container));
      expect(sub(container).textContent).toBe('Hello there');
      fireEvent.ended(video(container));
      expect(container.querySelector('[data-dw-tune]')).toHaveAttribute('data-dw-surge', 'true');
    });

    test('the channel\'s picture leans by the hold as the post\'s does, and is upright with the hold on its station', () => {
      const lean = (c: HTMLElement) => [c.querySelector<HTMLElement>('.dw-tune-chan-pic')?.style.transform, c.querySelector<HTMLElement>('.dw-tune-pic')!.style.transform];
      const far = show({ dials: { x: 0.2, y: 0.1 }, channels: [{ x: 0.2, y: 0.8 }], deal: ['d'] });
      const [strip, post] = lean(far.container);
      expect(post).toMatch(/^skewX\((?!0\.0deg)/);
      expect(strip, 'the same value as the post\'s').toBe(post);
      cleanup();
      const on = show({ dials: DIALS, channels: [{ x: 0.2, y: 0.8 }], deal: ['d'] });
      expect(lean(on.container)).toEqual(['skewX(0.0deg)', 'skewX(0.0deg)']);
    });

    test('a drawn channel is still one still picture, drawn once at 0', () => {
      hub.draw.mockClear();
      show({ dials: DIALS, channels: [{ x: 0.2, y: 0.8 }], deal: ['d'] });
      expect(hub.draw).toHaveBeenCalledTimes(1);
      expect(hub.draw.mock.calls[0]![1]).toBe(0);
    });
  });
});

/* A moment's row (CoverProps.moment; docs/plans/2026-11-16-playable-moments-design.md, section 8: a moment's effects sound as on a live post). */
describe('a set in a moment\'s row', () => {
  const nearlyThere = { x: 0.57, y: 0.4 };
  const hiss = () => hub.handles.filter((h) => h.key === 'tuneItOut.hiss');
  const inMoment = (rel = release(), c = cover()) => renderInWorld(
    <Row klass="kb-origin-row"><TuneItOutCover plays={[play]} cover={c} post="p1" released={new Set()} release={rel} moment settling={() => {}} /></Row>,
    { settings: { cardSettings: NO_CHANNELS } as never },
  );

  test('starts its hiss once the post is in view and lets it go as it leaves: it is not silent', () => {
    keep({ station: STATION, dials: { x: 0.3, y: 0.1 }, channels: [] });
    inMoment();
    expect(hiss()).toHaveLength(0);
    ratio(1);
    expect(hiss()).toHaveLength(1);
    expect(hiss()[0]!.id).toBe('tune-it-out:play-1:hiss');
    ratio(0);
    expect(hiss()[0]!.stop).toHaveBeenCalled();
  });

  test('keeps nothing: the reader\'s kept set is not loaded (it starts on static) and nothing it does overwrites it', () => {
    vi.useFakeTimers();
    /* The reader tuned the live post: their kept dials sit on the station. A set that read them would lock at once. */
    keep({ station: STATION, dials: nearlyThere, channels: [] });
    const before = localStorage.getItem('kb-reader:play-1');
    const rel = release();
    const c = cover();
    inMoment(rel, c);
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(rel, 'the kept dials were not loaded, so the set did not lock on its own').not.toHaveBeenCalled();
    expect(c.open).not.toHaveBeenCalled();
    expect(now(fine()), 'it starts as it landed, not where the reader left the live set').not.toBe(570);
    for (let i = 0; i < 6; i++) fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    act(() => { vi.advanceTimersByTime(5000); });
    cleanup();
    expect(localStorage.getItem('kb-reader:play-1'), 'the reader\'s live set is as they left it').toBe(before);
  });

  test('a lock in a moment opens the moment\'s row and releases nothing', () => {
    vi.useFakeTimers();
    const rel = release();
    const c = cover();
    renderInWorld(
      <Row klass="kb-origin-row"><TuneItOutCover plays={[play]} cover={c} post="p1" released={new Set()} release={rel} moment settling={() => {}} /></Row>,
      { settings: { cardSettings: { ...NO_CHANNELS, 'tuneItOut.tolerance': 2 } } as never },
    );
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(c.open).toHaveBeenCalledTimes(1);
    expect(rel).not.toHaveBeenCalled();
    expect(localStorage.getItem('kb-reader:play-1')).toBeNull();
  });

  test('a live set (no `moment`) is not told to forget: it starts where the reader kept it', () => {
    keep({ station: STATION, dials: nearlyThere, channels: [] });
    show({ dials: nearlyThere });
    expect(now(fine())).toBe(570);
  });
});

/* The row's lookups hold for any row, not the thread's `.kb-act-grid` alone: the ORIGIN box's row is `.kb-origin-row` (engine/ui/cards/body.ts `rowOf`, `areaOfRow`). */
describe.each([['a thread\'s row', 'kb-act-grid'], ['the ORIGIN box\'s row', 'kb-origin-row']] as const)('in %s', (_name, klass) => {
  test('the set gives the row its room, and takes it back when the set goes', () => {
    keep({ station: STATION, dials: { x: 0.3, y: 0.1 }, channels: [] });
    const { container, unmount } = renderInWorld(<Row klass={klass}><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></Row>, { settings: { cardSettings: NO_CHANNELS } as never });
    expect(container.querySelector('[data-kb-post-row]')).toHaveAttribute('data-dw-tune-set');
    unmount();
  });

  test('the screen draws the row\'s own cells, twice, and out of reach', () => {
    keep({ station: STATION, dials: { x: 0.3, y: 0.1 }, channels: [] });
    const { container } = renderInWorld(<Row klass={klass}><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></Row>, { settings: { cardSettings: NO_CHANNELS } as never });
    near(true);
    const pic = container.querySelector('[data-dw-pic]')!;
    expect(pic.childElementCount).toBe(3);
    expect(within(pic as HTMLElement).getAllByText('The words of the post').length).toBeGreaterThan(0);
    expect(pic.querySelector('.kb-row-cover')).toBeNull();
  });

  test('on the lock, focus goes to the row\'s content area', () => {
    vi.useFakeTimers();
    keep({ station: STATION, dials: { x: 0.57, y: 0.4 }, channels: [] });
    const { container } = renderInWorld(<Row klass={klass} area><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set()} release={release()} settling={() => {}} /></Row>, { settings: { cardSettings: NO_CHANNELS } as never });
    fine().focus();
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(document.activeElement).toBe(container.querySelector('[data-kb-content-area]'));
  });
});

/* A whole moment: the ORIGIN box's row over the moment's own store, its effects inside it, the engine drawing the Cover (docs/plans/2026-11-29-origin-row-plan.md, Task 5). */
describe('a Tune It Out set in a full moment', () => {
  const POST = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-11-28T09:00:00.000Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null } as Act;
  const played: Act = { id: 'play-1', character: 'c1', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: '2026-11-28T10:00:00.000Z', payload: { card: 'tune-it-out', message: '', config: {}, layer: 1, ends: '2026-12-05T10:00:00.000Z' }, currentPayload: {}, editedAt: null, shownEditedAt: null };
  const m: PlayMoment = { version: POST, layers: [{ act: played, state: null }], above: [], recorded: true, at: '2026-11-28T10:30:00.000Z' };
  function MomentRow() {
    const { instance: inst, ui } = useKayfa();
    const article = useRef<HTMLElement>(null);
    const { fold, cover, fill } = usePostRow({ plays: momentStore(m, inst.cards, ui.cards), actId: m.version.id, act: null, eligible: true, now: momentTime(m), cards: ui.cards, order: ui.rowOrder, article, release: async () => ({ ok: false, error: 'nothing in a moment is saved' }), moment: true });
    return (
      <article ref={article}>
        <FoldedRow fold={fold} cover={cover} fill={fill} id="row" className="kb-origin-row" bar={{ person: undefined, name: 'Someone', spoken: 'someone', seq: 1, marks: null }}>
          <MomentEffects moment={m} place="origin" nameOf={() => 'x'} onView={() => {}}><div data-kb-content-area=""><p>then</p></div></MomentEffects>
        </FoldedRow>
      </article>
    );
  }
  const hiss = () => hub.handles.filter((h) => h.key === 'tuneItOut.hiss');

  test('sounds as on a live post, and keeps nothing of the reader\'s live set', async () => {
    localStorage.setItem('kb-reader:play-1', JSON.stringify({ station: STATION, dials: { x: 0.57, y: 0.4 }, channels: [] }));
    const before = localStorage.getItem('kb-reader:play-1');
    const { container } = renderInWorld(<MomentRow />, { instance, cards: instanceUi.cards, settings: { cardSettings: NO_CHANNELS } as never });
    await vi.waitFor(() => expect(container.querySelector('[data-dw-tune]')).not.toBeNull());
    ratio(1);
    expect(hiss(), 'the moment\'s set hisses once the post is in view').toHaveLength(1);
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(now(fine())).not.toBe(578);
    cleanup();
    expect(localStorage.getItem('kb-reader:play-1')).toBe(before);
  });
});

describe('it says when it has taken its place', () => {
  /* The row's size is reported to the set's observer when the test says. */
  const sized: (() => void)[] = [];
  const stage = () => {
    sized.length = 0;
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { sized.push(cb); } observe() {} unobserve() {} disconnect() { sized.length = 0; } });
    /* jsdom lays nothing out: the row is given a box, as a rendered one has. */
    boxes(() => [{ width: 300, height: 120 } as DOMRect]);
  };
  const boxes = (rects: () => DOMRect[]) => vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(() => rects() as unknown as DOMRectList);
  const said = () => vi.fn<(busy: boolean) => void>();
  const last = (say: ReturnType<typeof said>) => say.mock.calls.at(-1)?.[0];
  const inRow = (say: (busy: boolean) => void, released = false) =>
    renderInWorld(<Row><TuneItOutCover plays={[play]} cover={cover()} post="p1" released={new Set(released ? [play.id] : [])} release={release()} settling={say} /></Row>, { settings: { cardSettings: NO_CHANNELS } as never });

  test('busy from the set\'s mount, until the row has been laid with its room', () => {
    stage();
    const say = said();
    inRow(say);
    expect(document.querySelector('[data-dw-tune-set]')).not.toBeNull();
    expect(last(say)).toBe(true);
    act(() => { for (const cb of [...sized]) cb(); });
    expect(last(say)).toBe(false);
  });

  test('where the browser cannot report a size it is not left busy', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const say = said();
    inRow(say);
    expect(say.mock.calls.some(([b]) => b === true)).toBe(true);
    expect(last(say)).toBe(false);
  });

  test('a row that is not rendered (a fold shut over it) reports no size, and is not waited on', () => {
    stage();
    (HTMLElement.prototype as { checkVisibility?: () => boolean }).checkVisibility = () => false;
    try {
      const say = said();
      inRow(say);
      expect(last(say)).toBe(false);
    } finally { delete (HTMLElement.prototype as { checkVisibility?: unknown }).checkVisibility; }
  });

  test('a row with no box, or a box of no size, never reports a size (no checkVisibility to say so), and is not waited on', () => {
    for (const rects of [() => [], () => [{ width: 0, height: 0 } as DOMRect]]) {
      cleanup();
      stage();
      boxes(rects);
      const say = said();
      inRow(say);
      expect(last(say)).toBe(false);
    }
  });

  test('a reader already released is never covered, and is not busy', () => {
    stage();
    const say = said();
    inRow(say, true);
    expect(say.mock.calls.some(([b]) => b === true)).toBe(false);
  });

  test('the set going away while it is busy (the cover opened, the post ended) leaves it not busy', () => {
    stage();
    const say = said();
    const { unmount } = inRow(say);
    expect(last(say)).toBe(true);
    unmount();
    expect(last(say)).toBe(false);
  });

  test('under reduced motion the set takes its place the same way', () => {
    stage();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const say = said();
    inRow(say);
    expect(last(say)).toBe(true);
    act(() => { for (const cb of [...sized]) cb(); });
    expect(last(say)).toBe(false);
  });
});

describe('the set drawn with the art', () => {
  const dialOf = (slider: HTMLElement) => slider.closest('.dw-tune-dial') as HTMLElement;
  const frame = (slider: HTMLElement) => dialOf(slider).style.getPropertyValue('--dw-knob-frame');

  test('the glass, then the bezel, stand in the screen after the vignette, each hidden from a screen reader and out of a press\'s way', () => {
    const { container } = show();
    const screenBox = container.querySelector('.dw-tune-screen')!;
    const kids = [...screenBox.children].map((c) => c.className);
    expect(kids.slice(-3)).toEqual(['dw-tune-vignette', 'dw-tune-glass', 'dw-tune-bezel']);
    for (const sel of ['.dw-tune-glass', '.dw-tune-bezel']) expect(container.querySelector(sel), sel).toHaveAttribute('aria-hidden', 'true');
  });

  test('the plate holds both dials and the lamp, and the grille stands after it in the panel, hidden from a screen reader', () => {
    const { container } = show();
    const panel = container.querySelector('.dw-tune-panel')!;
    expect([...panel.children].map((c) => c.className)).toEqual(['dw-tune-plate', 'dw-tune-grille']);
    const plate = panel.querySelector('.dw-tune-plate')!;
    expect(plate, 'the plate holds the sliders, so it is not hidden').not.toHaveAttribute('aria-hidden');
    expect([...plate.children].map((c) => c.hasAttribute('data-dw-lamp') ? 'lamp' : c.querySelector('[role=slider]')?.getAttribute('aria-label'))).toEqual(['Fine tuning', 'lamp', 'Vertical hold']);
    expect(panel.querySelector('.dw-tune-grille')).toHaveAttribute('aria-hidden', 'true');
  });

  test("each dial's root names the strip's frame for its angle, and a turn changes it", () => {
    show({ dials: { x: 0.3, y: 0.1 } });
    expect([frame(fine()), frame(hold())]).toEqual(['6', '12']);
    fireEvent.keyDown(fine(), { key: 'ArrowRight' });
    expect(frame(fine()), 'a step is 4.32 degrees: two more frames').toBe('8');
    expect(frame(hold()), 'the other dial stays').toBe('12');
    fireEvent.keyDown(hold(), { key: 'End' });
    expect(frame(hold()), 'the end of the range, a turn and a half, is the first frame again').toBe('0');
  });

  test("the plate's places come from the art's manifest, as custom properties both layouts carry, so the stylesheet swaps them", () => {
    const { container } = show();
    const panel = container.querySelector<HTMLElement>('.dw-tune-panel')!;
    const prop = (name: string) => panel.style.getPropertyValue(name);
    expect([prop('--dw-v-width'), prop('--dw-v-height'), prop('--dw-v-a'), prop('--dw-v-lamp'), prop('--dw-v-b')]).toEqual(['112px', '232px', '24px 18px', '28px 82px', '24px 138px']);
    expect([prop('--dw-h-width'), prop('--dw-h-height'), prop('--dw-h-a'), prop('--dw-h-lamp'), prop('--dw-h-b')]).toEqual(['280px', '108px', '24px 14px', '112px -4px', '192px 14px']);
  });

  test('the lamp is the element it was: its data-on, and the word Tuned in the page', () => {
    show({ dials: { x: 0.3, y: 0.1 } });
    const lamp = screen.getByText('Tuned').closest('[data-dw-lamp]')!;
    expect(lamp).toHaveAttribute('data-on', 'false');
    expect(lamp.querySelector('.dw-tune-lamp')).toHaveAttribute('aria-hidden', 'true');
  });

  test('each slider is still described by the set\'s how-to, and the hold\'s words start with a capital', () => {
    const { container } = show({ dials: { x: 0.3, y: 0.1 } });
    for (const slider of [fine(), hold()]) {
      const how = container.querySelector(`[id="${slider.getAttribute('aria-describedby')}"]`);
      expect(how, slider.getAttribute('aria-label')!).toHaveClass('dw-tune-how');
    }
    expect(hold().getAttribute('aria-valuetext')).toMatch(/^Picture /u);
  });

  test('nothing new can be tabbed to: the two sliders and no more', () => {
    const { container } = show();
    const set = container.querySelector('.dw-tune')!;
    expect([...set.querySelectorAll('[tabindex]')].map((e) => e.getAttribute('role'))).toEqual(['slider', 'slider']);
    expect(set.querySelectorAll('a[href], button, input, select, textarea, video[controls]')).toHaveLength(0);
  });
});
