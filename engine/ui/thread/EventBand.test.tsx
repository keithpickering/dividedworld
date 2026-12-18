/**
 * The event band in a thread (docs/plans/2026-12-14-event-band-plan.md, Task 6): the entrance plays once, when the band has stayed framed for 300ms; it plays in turn with another;
 * what a remount, leaving the view or reduced motion do to it; the haze is mounted only near the view; and an unmount cancels everything and leaves the queue.
 *
 * The browser's observers, Web Animations and audio are stood in for (jsdom has none that work); the band's own modules, the framed watch, the in-view watch, the sound mixer and the glass
 * parts are the real ones. A sound is told apart by the file it was fetched for, which the stand-in decoder carries to the source that starts it.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { captions } from '../audio/captions.ts';
import type { MixerDeps } from '../audio/mixer.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import type { SoundSlot } from '../audio/types.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { EventBand, resetEventBands } from './EventBand.tsx';
import { debutCard, eventCard, type EventCard } from './event.ts';
import { eventTimeline, restCue } from './event-timeline.ts';
import { fieldMasks, type LoadMask } from '../glass/field.ts';
import type { FieldLayer, GlassTheme } from '../types.ts';

/* ------------------------------------------------------------------------ the browser ---- */
class FakeIO {
  static all: FakeIO[] = [];
  readonly els = new Set<Element>();
  constructor(readonly cb: IntersectionObserverCallback, readonly options?: IntersectionObserverInit) { FakeIO.all.push(this); }
  observe(el: Element) { this.els.add(el); }
  unobserve(el: Element) { this.els.delete(el); }
  disconnect() { this.els.clear(); }
  takeRecords() { return []; }
}
/** Tells the observers watching `el` that it is in view or out of it: those that were given a margin (the haze's range), or those that were not (the framed watch and the in-view watch). */
function report(el: Element, visible: boolean, margin?: boolean): void {
  act(() => {
    for (const o of FakeIO.all) {
      if (!o.els.has(el)) continue;
      if (margin !== undefined && (o.options?.rootMargin !== undefined) !== margin) continue;
      o.cb([{ target: el, isIntersecting: visible, intersectionRatio: visible ? 1 : 0 } as IntersectionObserverEntry], o as unknown as IntersectionObserver);
    }
  });
}

interface Run { readonly el: Element; readonly frames: Keyframe[]; readonly delay: number; readonly ms: number; cancelled: boolean }
let runs: Run[] = [];
let heard: string[] = [];

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
const makeContext = (): ReturnType<MixerDeps['makeContext']> => ({
  currentTime: 0, destination: {},
  resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
  decodeAudioData: vi.fn(async (b: ArrayBuffer) => ({ duration: 1.5, key: new TextDecoder().decode(b) })),
  createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
  createMediaElementSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
  createBufferSource: () => {
    const s = { buffer: null as unknown as { key: string }, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), stop: vi.fn(), start: vi.fn(() => { heard.push(s.buffer.key); }) };
    return s;
  },
}) as unknown as ReturnType<MixerDeps['makeContext']>;
let fetched: string[] = [];
const fetchBytes = async (src: string) => {
  fetched.push(src);
  return new TextEncoder().encode(src.replace(/^\//u, '').replace(/\.mp3$/u, '')).buffer as ArrayBuffer;
};

const slot = (key: string): SoundSlot => ({ key, src: `/${key}.mp3`, bus: 'game', caption: key, captionKind: 'incidental' });
const KEYS = { open: 'open', latch: 'latch', blade: 'blade', arrive: 'arrive', empty: 'empty', hit: 'hit' };
const eventBand = { cues: KEYS, hits: { heel: 'hit-heel' } };
const ui = { glass: testGlass, sounds: { slots: [...Object.values(KEYS), 'hit-heel'].map(slot) }, eventBand } as unknown as Kayfa['ui'];
const world = { ui } as unknown as Kayfa;

const classes = (k: string) => k.toUpperCase();
const card = (over: Partial<EventCard> = {}): EventCard => ({ ...eventCard({ id: 'a', kind: 'unmask', payload: { class: 'heel', message: 'It was me.' } }, 'Mara', classes, [])!, ...over });
const band = (id: string, c: EventCard = card()): ReactElement => (
  <EventBand key={id} id={id} card={c} name="Mara" star={<i />} meta={<a href="#x">#3</a>} className={classes} date={(iso) => iso} />
);
const bands = (...els: ReactElement[]) => <RouterProvider><KayfaProvider value={world}>{els}</KayfaProvider></RouterProvider>;

const windows = () => [...document.querySelectorAll<HTMLElement>('.kb-event-window')];
const panes = () => [...document.querySelectorAll<HTMLElement>('.kb-event-window [data-kb-pane]')];
const opening = (r: Run) => (r.frames[0] as { clipPath?: string }).clipPath === 'inset(50% 0 50% 0)' && r.el.classList.contains('kb-event-window');
const opens = () => runs.filter(opening);
/** Every band's window and pane are in view, framed and near. */
const frameAll = () => { for (const w of windows()) report(w, true); for (const p of panes()) report(p, true); };
/** Time passes, and the sounds it started (which decode first) are heard. */
const elapse = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); for (let i = 0; i < 20; i++) await Promise.resolve(); });
const END = eventTimeline('unseal').endsAt;

beforeEach(() => {
  vi.useFakeTimers();
  FakeIO.all = []; runs = []; heard = []; fetched = [];
  vi.stubGlobal('IntersectionObserver', FakeIO);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 400, left: 0, right: 300, width: 300, height: 300, x: 0, y: 100, toJSON: () => ({}) });
  (Element.prototype as { animate?: unknown }).animate = function animate(this: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) {
    const run: Run = { el: this, frames, delay: Number(opts.delay), ms: Number(opts.duration), cancelled: false };
    runs.push(run);
    return { finished: new Promise(() => {}), cancel: () => { run.cancelled = true; } };
  };
  document.documentElement.removeAttribute('data-kb-motion');
  resetEventBands();
  resetSound({ makeContext, fetchBytes, now: () => 0 });
  captions.reset();
  setSoundPreference({ gameSound: 'on', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
  delete (Element.prototype as { animate?: unknown }).animate;
  document.documentElement.removeAttribute('data-kb-motion');
  captions.reset(); resetSound();
});
/** The page is unlocked by a press, as the mixer asks. */
const unlock = () => act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); await Promise.resolve(); });

describe('the entrance', () => {
  test('framed for 300ms plays once, its stings in the story\'s order, and the band is at rest when it ends', async () => {
    render(bands(band('a')));
    await unlock();
    const w = windows()[0]!;
    expect(w).toHaveAttribute('data-kb-phase', 'waiting');
    frameAll();
    await elapse(299);
    expect(runs).toEqual([]);
    expect(heard).toEqual([]);
    await elapse(1);
    expect(opens()).toHaveLength(1);
    expect(w).toHaveAttribute('data-kb-phase', 'play');
    await elapse(END + 200);
    expect(heard).toEqual(['open', 'latch', 'latch', 'blade', 'hit-heel']);
    expect(w).toHaveAttribute('data-kb-phase', 'rest');
  });

  test('a band that is not framed for the 300ms plays nothing', async () => {
    render(bands(band('a')));
    frameAll();
    await elapse(200);
    for (const p of panes()) report(p, false);
    await elapse(END);
    expect(runs).toEqual([]);
    expect(heard).toEqual([]);
  });

  test('leaving the view and coming back does not play it again', async () => {
    render(bands(band('a')));
    await unlock();
    frameAll();
    await elapse(300 + END + 200);
    const first = runs.length;
    const sounds = heard.length;
    for (const p of panes()) report(p, false);
    await elapse(1000);
    frameAll();
    await elapse(2000);
    expect(runs).toHaveLength(first);
    expect(heard).toHaveLength(sounds);
  });

  test('Replay plays it again, from the start, and cancels what is running', async () => {
    render(bands(band('a')));
    await unlock();
    frameAll();
    await elapse(300 + 1000);
    const before = runs.filter((r) => !r.cancelled).length;
    expect(before).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Replay' }));
    expect(runs.slice(0, before).every((r) => r.cancelled), 'the old run is cancelled').toBe(true);
    await elapse(END + 200);
    expect(opens()).toHaveLength(2);
    expect(heard.filter((k) => k === 'hit-heel')).toHaveLength(1);
    expect(heard.filter((k) => k === 'open')).toHaveLength(2);
  });

  test('it is scaled by the feel: snappy is faster, by the timeline\'s own pace', async () => {
    document.documentElement.setAttribute('data-kb-motion-feel', 'snappy');
    render(bands(band('a')));
    frameAll();
    await elapse(300);
    expect(opens()[0]!.ms).toBe(eventTimeline('unseal', 0.7).beats.find((b) => b.move === 'open')!.ms);
    document.documentElement.removeAttribute('data-kb-motion-feel');
  });

  test('two bands framed together play one after the other, their sounds never stacked', async () => {
    render(bands(band('a'), band('b', card())));
    await unlock();
    frameAll();
    await elapse(300);
    await elapse(5);
    const [first, second] = windows();
    expect(opens().map((r) => r.el)).toEqual([first]);
    expect(heard).toEqual(['open']);
    await elapse(END - 100);
    expect(opens().map((r) => r.el)).toEqual([first]);
    await elapse(200);
    expect(opens().map((r) => r.el)).toEqual([first, second]);
    await elapse(END + 200);
    expect(heard).toEqual(['open', 'latch', 'latch', 'blade', 'hit-heel', 'open', 'latch', 'latch', 'blade', 'hit-heel']);
  });

  test('a band that leaves the view while it waits leaves the queue, is at rest, and never plays', async () => {
    render(bands(band('a'), band('b')));
    frameAll();
    await elapse(300);
    const [, second] = panes();
    report(second!, false);
    expect(windows()[1]).toHaveAttribute('data-kb-phase', 'rest');
    await elapse(END * 2);
    expect(opens().map((r) => r.el)).toEqual([windows()[0]]);
  });
});

describe('the parts of the face', () => {
  const onPart = (cls: string) => runs.filter((r) => r.el.classList.contains(cls));

  test('a Turn that cuts and slams plays the blade, the bloom and the glint', async () => {
    const c = eventCard({ id: 'a', kind: 'announce', payload: { what: 'turn', was: 'face', class: 'heel' } }, 'Mara', classes, [])!;
    render(bands(band('a', c)));
    frameAll();
    await elapse(300);
    await elapse(5);
    expect(onPart('kb-event-blade').map((r) => (r.frames[0] as { transform?: string }).transform)).toEqual(['rotate(var(--kb-move-turn, 0deg)) scaleX(0)']);
    expect(onPart('kb-event-bloom')).toHaveLength(1);
    expect(onPart('kb-event-glint')).toHaveLength(1);
    expect(onPart('kb-event-shutters')).toHaveLength(0);
  });

  test('a Turn that cuts stands the class it leaves whole, then drains its two halves and never the plate that holds them', async () => {
    const c = eventCard({ id: 'a', kind: 'announce', payload: { what: 'turn', was: 'face', class: 'heel' } }, 'Mara', classes, [])!;
    render(bands(band('a', c)));
    frameAll();
    await elapse(300);
    await elapse(5);
    const drain = eventTimeline('cut-slam').beats.find((b) => b.part === 'from' && b.move === 'drain')!;
    const halves = onPart('kb-event-half');
    expect(halves).toHaveLength(2);
    expect(new Set(halves.map((r) => r.el)).size).toBe(2);
    for (const r of halves) {
      expect([r.delay, r.ms]).toEqual([drain.at, drain.ms]);
      /* Whole from the first frame (the move's fill holds it through the delay), and no slip named at the end: each half's own rest is where it goes. */
      expect((r.frames[0] as { transform?: string }).transform).toBe('none');
      expect('transform' in (r.frames.at(-1) as object)).toBe(false);
    }
    /* The plate itself only wipes in. */
    expect(onPart('kb-event-from').map((r) => Object.keys(r.frames[0] as object))).toEqual([['clipPath']]);
  });

  test('a reveal plays its shutters apart', async () => {
    render(bands(band('a')));
    frameAll();
    await elapse(305);
    expect(onPart('kb-event-shutters')).toHaveLength(1);
    expect(onPart('kb-event-blade')).toHaveLength(0);
  });

  test('the scan light is given the mount\'s width to run', async () => {
    const c = eventCard({ id: 'a', kind: 'announce', payload: { what: 'turn' } }, 'Mara', classes, [])!;
    render(bands(band('a', c)));
    frameAll();
    await elapse(305);
    const scan = onPart('kb-event-scan');
    expect(scan).toHaveLength(1);
    expect((scan[0]!.el as HTMLElement).style.getPropertyValue('--kb-move-span')).toMatch(/px$/u);
  });
});

describe('what it warms, draws and offers', () => {
  /** The page's sound is made anew, so what the next band asks for is fetched again if it asks at all. */
  const freshMixer = () => { resetSound({ makeContext, fetchBytes, now: () => 0 }); fetched = []; };

  test('warms the sounds of the story, once each', async () => {
    render(bands(band('a')));
    await unlock();
    expect([...new Set(fetched)].sort()).toEqual(['/blade.mp3', '/hit-heel.mp3', '/latch.mp3', '/open.mp3']);
  });

  test('warms none for a band that has played, when it is mounted again', async () => {
    const first = render(bands(band('a')));
    await unlock();
    frameAll();
    await elapse(300 + END + 200);
    first.unmount();
    freshMixer();
    render(bands(band('a')));
    await unlock();
    expect(fetched).toEqual([]);
  });

  test('warms none for a band that has sounded its rest cue, with reduced motion, when it is mounted again', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const first = render(bands(band('a')));
    await unlock();
    frameAll();
    await elapse(300);
    first.unmount();
    freshMixer();
    render(bands(band('a')));
    await unlock();
    expect(fetched).toEqual([]);
  });

  test('Replay is a quiet, small control', () => {
    render(bands(band('a')));
    const replay = screen.getByRole('button', { name: 'Replay' });
    expect(replay).toHaveAttribute('data-kb-kind', 'quiet');
    expect(replay).toHaveAttribute('data-kb-size', 's');
  });
});

describe('the air', () => {
  const shape: FieldLayer = { kind: 'soft', lit: 'floor', scale: [1, 2], seed: 3, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max: 0.5, drift: { seconds: 28, travel: 120 } };
  const glass = {
    ...testGlass,
    smoke: {
      field: { layers: [shape], lights: { floor: {} }, masks: { wide: [{ width: 1024, height: 768, density: 1, urls: ['/haze/w-0.webp'] }], narrow: [] } },
      recipes: { air: { colors: [{ color: '#204060', opacity: 0.3 }] }, 'air-heel': { colors: [{ color: '#c02040', opacity: 0.5 }] } },
      surfaces: { event: 'air' },
      tints: { event: { heel: 'air-heel' } },
    },
  } as unknown as GlassTheme;
  const airy = { ui: { ...ui, glass } } as unknown as Kayfa;
  const instant: LoadMask = async (url) => url;
  const ink = () => document.querySelector<HTMLElement>('.kb-smoke-layer')?.style.getPropertyValue('--kb-field-ink');
  const draw = () => render(<RouterProvider><KayfaProvider value={airy}>{band('a')}</KayfaProvider></RouterProvider>);
  beforeEach(() => { fieldMasks.reset(); fieldMasks.setLoader(instant); });
  afterEach(() => { fieldMasks.reset(); });

  test('is the class\'s at rest, from the first frame', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    draw();
    report(windows()[0]!, true, true);
    await elapse(5);
    expect(ink()).toBe('#c02040');
  });

  test('is the house\'s until the hit, and the class\'s after', async () => {
    draw();
    report(windows()[0]!, true, true);
    frameAll();
    await elapse(5);
    expect(ink()).toBe('#204060');
    await elapse(300 + END + 200);
    expect(ink()).toBe('#c02040');
  });

  test('stays the house\'s when a new key arrives for a band whose pane was never shown, until that key plays', async () => {
    const view = draw();
    report(windows()[0]!, true, true);
    await elapse(5);
    expect(ink()).toBe('#204060');
    view.rerender(<RouterProvider><KayfaProvider value={airy}>{<EventBand key="a" id="b" card={card()} name="Mara" star={<i />} meta={<a href="#x">#3</a>} className={classes} date={(iso) => iso} />}</KayfaProvider></RouterProvider>);
    await elapse(5);
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'waiting');
    expect(ink()).toBe('#204060');
  });
});

describe('leaving the line', () => {
  test('a band waiting its turn when motion is reduced rings its rest cue once and is at rest', async () => {
    render(bands(band('a'), band('b')));
    await unlock();
    frameAll();
    await elapse(305);
    act(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
    await elapse(2000);
    expect(windows().map((w) => w.getAttribute('data-kb-phase'))).toEqual(['rest', 'rest']);
    expect(heard.filter((k) => k === 'hit-heel')).toHaveLength(1);
  });

  test('a band unmounted while it waits its turn is at rest when it is mounted again', async () => {
    const view = render(bands(band('a'), band('b')));
    frameAll();
    await elapse(305);
    view.unmount();
    render(bands(band('b')));
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'rest');
  });

  test('where the browser has no observer the band is drawn at rest and sounds once', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(bands(band('a')));
    await unlock();
    await elapse(400);
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'rest');
    expect(runs).toEqual([]);
    expect(heard).toEqual(['hit-heel']);
  });
});

describe('a second run', () => {
  test('a band that is mounted again (a page change and back) is at rest, with no sound and nothing in the queue', async () => {
    const view = render(bands(band('a')));
    await unlock();
    frameAll();
    await elapse(300 + 1000);
    const played = runs.length;
    view.unmount();
    await elapse(END);
    heard.length = 0;
    render(bands(band('a'), band('b')));
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'rest');
    frameAll();
    await elapse(300);
    expect(runs.slice(played).filter(opening), 'only the other band opens').toHaveLength(1);
    expect(opens().at(-1)!.el).toBe(windows()[1]);
  });

  test('a re-render with the same Act starts nothing and sounds nothing', async () => {
    const view = render(bands(band('a')));
    await unlock();
    frameAll();
    await elapse(300 + END + 200);
    const played = runs.length;
    const sounds = heard.length;
    view.rerender(bands(band('a', card({ line: 'It was me.' }))));
    frameAll();
    await elapse(1000);
    expect(runs).toHaveLength(played);
    expect(heard).toHaveLength(sounds);
  });

  test('strict mode plays it once and sounds it once', async () => {
    render(<StrictMode>{bands(band('a'))}</StrictMode>);
    await unlock();
    frameAll();
    await elapse(300 + END + 200);
    expect(opens()).toHaveLength(1);
    expect(heard.filter((k) => k === 'hit-heel')).toHaveLength(1);
  });
});

describe('reduced motion, and no feel', () => {
  test('reduced motion draws the band at rest with no controls, and sounds the rest cue once when it is framed', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(bands(band('a')));
    await unlock();
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'rest');
    expect(screen.queryByRole('button', { name: 'Replay' })).toBeNull();
    frameAll();
    await elapse(300);
    for (const p of panes()) report(p, false);
    frameAll();
    await elapse(3000);
    expect(runs).toEqual([]);
    expect(restCue('unseal')).toBe('hit');
    expect(heard).toEqual(['hit-heel']);
  });

  test('a debut at rest sounds the instance\'s class-less hit once when it is framed, and not again when it is framed again', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(bands(band('post-1', debutCard('Mara'))));
    await unlock();
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'rest');
    frameAll();
    await elapse(300);
    expect(restCue('debut')).toBe('hit');
    expect(heard).toEqual(['hit']);
    for (const p of panes()) report(p, false);
    frameAll();
    await elapse(3000);
    expect(heard).toEqual(['hit']);
    expect(runs).toEqual([]);
  });

  test('a story with no class rests on the empty ring', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(bands(band('a', card({ story: 'scan', from: null, to: null, line: '' }))));
    await unlock();
    frameAll();
    await elapse(300);
    expect(heard).toEqual(['empty']);
  });
});

describe('the haze', () => {
  test('is not mounted out of range, and is while the band is within a screen of the view', () => {
    render(bands(band('a')));
    const w = windows()[0]!;
    expect(w.querySelector('[data-kb-smoke]')).toBeNull();
    expect(w.querySelector('[data-kb-ground]'), 'the ground alone').not.toBeNull();
    report(w, true, true);
    expect(w.querySelector('[data-kb-smoke]')).not.toBeNull();
    report(w, false, true);
    expect(w.querySelector('[data-kb-smoke]')).toBeNull();
  });

  test('asks the watch for a margin of the window\'s own height', () => {
    Object.defineProperty(window, 'innerHeight', { value: 777, configurable: true });
    render(bands(band('a')));
    expect(FakeIO.all.some((o) => o.options?.rootMargin === '777px 0px')).toBe(true);
  });
});

describe('unmounting', () => {
  test('cancels every animation and timer, and leaves the queue to the next band', async () => {
    const view = render(bands(band('a'), band('b')));
    await unlock();
    frameAll();
    await elapse(300 + 1000);
    expect(runs.some((r) => !r.cancelled)).toBe(true);
    const sounds = heard.length;
    view.unmount();
    expect(runs.every((r) => r.cancelled)).toBe(true);
    await elapse(END * 3);
    expect(heard).toHaveLength(sounds);
    expect(opens()).toHaveLength(1);
    render(bands(band('c')));
    frameAll();
    await elapse(300);
    expect(opens(), 'the next band is not held by the one that went').toHaveLength(2);
  });
});
