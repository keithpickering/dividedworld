/**
 * The move band in a thread (docs/plans/2026-12-17-move-band-plan.md, Task 6), on the glass band the event band shares: what it sounds at rest, how a play key that changes while it is mounted
 * (an end arriving live) is a new entrance played as a turnover with no opening, and that a move band and an event band play in turn. The event band's own behavior is EventBand.test.tsx's.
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
import { MoveBand } from './MoveBand.tsx';
import { moveTimeline } from './move-timeline.ts';
import type { MoveNow } from '../data/api.ts';
import { debutCard, eventCard, type EventCard } from './event.ts';
import { eventTimeline } from './event-timeline.ts';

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
const eventBand = { cues: KEYS, hits: { heel: 'hit-heel' }, moveHits: { land: 'hit-land', met: 'hit-met', struck: 'hit-struck' } };
const copy = { roleWord: 'The Boss' };
const ui = { glass: testGlass, copy, sounds: { slots: [...Object.values(KEYS), 'hit-heel', 'hit-land', 'hit-met', 'hit-struck'].map(slot) }, eventBand } as unknown as Kayfa['ui'];
const world = { ui } as unknown as Kayfa;
const plainUi = { ...ui, eventBand: { cues: KEYS } } as unknown as Kayfa['ui'];

const classes = (k: string) => k.toUpperCase();
const card = (over: Partial<EventCard> = {}): EventCard => ({ ...eventCard({ id: 'a', kind: 'unmask', payload: { class: 'heel', message: 'It was me.' } }, 'Mara', classes, [])!, ...over });
const aMove = (over: Partial<MoveNow> = {}): MoveNow => ({
  act: 'm1', seq: 1, thread: 't1', character: 'c1', office: 'boss', kind: 'renameBoard', params: {}, demand: null,
  landedAt: '2026-12-10T10:00:00Z', expiresAt: null, progress: null, end: null, keep: null, ...over,
});
const ended = (act: string, why: string): MoveNow['end'] => ({ act, why, by: 'tick', at: '2026-12-14T08:00:00Z', progress: null } as unknown as MoveNow['end']);
const mband = (move: MoveNow, star = 'S'): ReactElement => (
  <MoveBand key="m" move={move} star={<i>{star}</i>} meta={<a href="#m">#4</a>} line={<span>The line.</span>} keeper={null} />
);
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
const inForce = aMove();
const END_LAND = moveTimeline('land').endsAt;
const END_MET = moveTimeline('met', 1, true).endsAt;
const END_MET_FULL = moveTimeline('met').endsAt;
const END_EVENT = eventTimeline('unseal').endsAt;
/** The runs of a band's window that open it: the opening a turnover leaves out. */
const windowOpens = (w: Element) => opens().filter((r) => r.el === w);

describe('at rest', () => {
  test('under reduced motion it sounds its story\'s moveHits once, when framed', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(bands(mband(inForce)));
    await unlock();
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'rest');
    expect(heard).toEqual([]);
    frameAll();
    await elapse(300);
    expect(heard).toEqual(['hit-land']);
    frameAll();
    await elapse(3000);
    expect(heard).toEqual(['hit-land']);
    expect(runs).toEqual([]);
  });

  test('a story with no moveHits sounds the instance\'s hit', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(<RouterProvider><KayfaProvider value={{ ui: plainUi } as unknown as Kayfa}>{mband(aMove({ end: ended('e1', 'met') }))}</KayfaProvider></RouterProvider>);
    await unlock();
    frameAll();
    await elapse(300);
    expect(heard).toEqual(['hit']);
  });

  test('an ended move sounds its ending\'s hit', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(bands(mband(aMove({ end: ended('e1', 'met') }))));
    await unlock();
    frameAll();
    await elapse(300);
    expect(heard).toEqual(['hit-met']);
  });
});

describe('the controls', () => {
  const controls = () => document.querySelector('.kb-event-controls');

  test('a band with no Replay and no link down draws no controls box', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(bands(mband(inForce)));
    expect(controls()).toBeNull();
  });

  test('a link down to the end is drawn in the controls box, and so is Replay where the entrance can play', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const down = <a href="#end">Down to the end</a>;
    const view = render(<RouterProvider><KayfaProvider value={world}><MoveBand move={inForce} star={<i />} meta={<a href="#m">#4</a>} line={<span>The line.</span>} keeper={null} down={down} /></KayfaProvider></RouterProvider>);
    expect(controls()).toContainElement(screen.getByRole('link', { name: 'Down to the end' }));
    expect(screen.queryByRole('button', { name: 'Replay' })).toBeNull();
    view.unmount();
    document.documentElement.removeAttribute('data-kb-motion');
    render(bands(mband(inForce)));
    expect(controls()).toContainElement(screen.getByRole('button', { name: 'Replay' }));
  });
});

describe('the entrance', () => {
  test('framed for 300ms it opens the window, and ends at rest with its story\'s hit', async () => {
    render(bands(mband(inForce)));
    await unlock();
    frameAll();
    await elapse(300);
    await elapse(5);
    expect(windowOpens(windows()[0]!)).toHaveLength(1);
    await elapse(END_LAND + 200);
    expect(heard).toEqual(['open', 'latch', 'arrive', 'hit-land']);
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'rest');
  });
});

describe('an end that arrives before the landing was framed', () => {
  test('is a whole entrance, window and all, with the landing never played, and a remount at that key plays nothing', async () => {
    const view = render(bands(mband(inForce)));
    await unlock();
    const w = windows()[0]!;
    expect(w).toHaveAttribute('data-kb-phase', 'waiting');
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    /* Nothing of the ending shows early: the pane is still unrevealed, and the face still holds the landing's look. */
    expect(w).toHaveAttribute('data-kb-phase', 'waiting');
    expect(document.querySelector('.kb-move-face .kb-event-plate')).toBeNull();
    frameAll();
    await elapse(299);
    expect(runs).toEqual([]);
    await elapse(1);
    await elapse(5);
    expect(windowOpens(w)).toHaveLength(1);
    expect(document.querySelector('.kb-move-face .kb-event-plate')).not.toBeNull();
    await elapse(END_MET_FULL + 200);
    expect(heard).toEqual(['open', 'latch', 'latch', 'blade', 'arrive', 'hit-met']);
    expect(heard).not.toContain('hit-land');
    expect(w).toHaveAttribute('data-kb-phase', 'rest');
    view.unmount();
    heard = [];
    const again = runs.length;
    render(bands(mband(aMove({ end: ended('e1', 'met') }))));
    frameAll();
    await elapse(3000);
    expect(heard).toEqual([]);
    expect(runs).toHaveLength(again);
  });
});

describe('an end that arrives after the landing was framed but not played', () => {
  test('is a turnover with no window when the band left the view and rested, shown, behind another band', async () => {
    const view = render(bands(band('a'), mband(inForce)));
    await unlock();
    frameAll();
    await elapse(400);
    const [first, second] = windows();
    expect(windowOpens(first!)).toHaveLength(1);
    /* Framed past 300ms, waiting its turn; the reader scrolls away, and the band rests, shown. */
    for (const p of panes()) if (p.closest('.kb-event-window') === second) report(p, false);
    expect(second).toHaveAttribute('data-kb-phase', 'rest');
    await elapse(END_EVENT + 200);
    expect(heard).not.toContain('hit-land');
    view.rerender(bands(band('a'), mband(aMove({ end: ended('e1', 'met') }))));
    expect(second).toHaveAttribute('data-kb-phase', 'rest');
    frameAll();
    await elapse(300 + END_MET + 400);
    expect(windowOpens(second!)).toHaveLength(0);
    expect(heard.filter((k) => k === 'hit-met')).toHaveLength(1);
  });
});

describe('a play key that changes while it is mounted', () => {
  test('is one more entrance, framed for 300ms, with no window beat, and a remount at that key plays nothing', async () => {
    const view = render(bands(mband(inForce)));
    await unlock();
    frameAll();
    await elapse(300 + END_LAND + 200);
    const w = windows()[0]!;
    expect(windowOpens(w)).toHaveLength(1);
    heard = [];
    const before = runs.length;
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    expect(w).toHaveAttribute('data-kb-phase', 'rest');
    frameAll();
    await elapse(299);
    expect(runs).toHaveLength(before);
    await elapse(1);
    await elapse(5);
    expect(w).toHaveAttribute('data-kb-phase', 'play');
    await elapse(END_MET + 200);
    expect(windowOpens(w)).toHaveLength(1);
    expect(runs.slice(before).some((r) => r.el === w && (r.frames[0] as { clipPath?: string }).clipPath === 'inset(50% 0 50% 0)')).toBe(false);
    expect(runs.length).toBeGreaterThan(before);
    expect(heard).toEqual(['latch', 'blade', 'arrive', 'hit-met']);
    expect(w).toHaveAttribute('data-kb-phase', 'rest');
    /* A page change and back, at that key: at rest, no sound. */
    view.unmount();
    heard = [];
    const again = runs.length;
    render(bands(mband(aMove({ end: ended('e1', 'met') }))));
    frameAll();
    await elapse(3000);
    expect(heard).toEqual([]);
    expect(runs).toHaveLength(again);
  });

  test('while it waits in the line behind another band plays its ending once, and never the old key', async () => {
    const view = render(bands(band('a'), mband(inForce)));
    await unlock();
    frameAll();
    await elapse(305);
    const [first, second] = windows();
    expect(windowOpens(first!)).toHaveLength(1);
    expect(windowOpens(second!)).toHaveLength(0);
    view.rerender(bands(band('a'), mband(aMove({ end: ended('e1', 'met') }))));
    frameAll();
    await elapse(END_EVENT + 200);
    await elapse(300 + END_MET_FULL + 400);
    /* Its landing was never played, so the ending is a whole entrance, window and all. */
    expect(windowOpens(second!)).toHaveLength(1);
    expect(heard.filter((k) => k === 'hit-met')).toHaveLength(1);
    expect(heard).not.toContain('hit-land');
    expect(second).toHaveAttribute('data-kb-phase', 'rest');
  });

  test('while another band plays, before it has been framed long enough, it joins the line when it has', async () => {
    const view = render(bands(band('a'), mband(inForce)));
    await unlock();
    frameAll();
    await elapse(100);
    view.rerender(bands(band('a'), mband(aMove({ end: ended('e1', 'met') }))));
    frameAll();
    await elapse(250);
    const [first, second] = windows();
    expect(windowOpens(first!)).toHaveLength(1);
    expect(heard).toEqual(['open']);
    await elapse(END_EVENT + 200);
    await elapse(300 + END_MET_FULL + 400);
    expect(windowOpens(second!)).toHaveLength(1);
    expect(heard.filter((k) => k === 'hit-met')).toHaveLength(1);
  });

  test('while its own entrance plays cancels it and stands at rest until the new key is framed', async () => {
    const view = render(bands(mband(inForce)));
    await unlock();
    frameAll();
    await elapse(300 + 500);
    const w = windows()[0]!;
    expect(w).toHaveAttribute('data-kb-phase', 'play');
    const live = runs.filter((r) => !r.cancelled).length;
    expect(live).toBeGreaterThan(0);
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    expect(w).toHaveAttribute('data-kb-phase', 'rest');
    expect(runs.filter((r) => !r.cancelled)).toHaveLength(0);
  });

  test('twice in quick succession (an end, then a reversal) plays the last once', async () => {
    const view = render(bands(mband(inForce)));
    await unlock();
    frameAll();
    await elapse(300 + END_LAND + 200);
    heard = [];
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    frameAll();
    await elapse(150);
    view.rerender(bands(mband(aMove({ end: ended('e2', 'reversed') }))));
    frameAll();
    await elapse(300 + moveTimeline('struck', 1, true).endsAt + 400);
    expect(heard.filter((k) => k === 'hit-struck')).toHaveLength(1);
    expect(heard).not.toContain('hit-met');
    expect(windowOpens(windows()[0]!)).toHaveLength(1);
    expect(heard.filter((k) => k === 'arrive')).toHaveLength(1);
  });
});

describe('the face while an ending waits', () => {
  const plate = () => document.querySelector('.kb-move-face .kb-event-plate');
  const ghost = () => document.querySelector('.kb-move-face .kb-event-ghost')?.textContent;
  const said = () => document.querySelector('.kb-move-face .kb-event-said')?.textContent ?? '';

  test('stands as it was, with no plate and the ghost still saying In force, until the ending plays', async () => {
    const view = render(bands(mband(inForce)));
    await unlock();
    frameAll();
    await elapse(300 + END_LAND + 200);
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    expect(plate()).toBeNull();
    expect(ghost()).toBe('In force');
    expect(said()).toContain('has ended');
    frameAll();
    await elapse(299);
    expect(plate()).toBeNull();
    await elapse(10);
    expect(plate()).not.toBeNull();
    expect(ghost()).toBe('Demand met');
  });

  test('stands as it was while another band plays, until its own turn', async () => {
    const view = render(bands(band('a'), mband(inForce)));
    await unlock();
    frameAll();
    await elapse(305);
    view.rerender(bands(band('a'), mband(aMove({ end: ended('e1', 'met') }))));
    frameAll();
    await elapse(1000);
    expect(plate()).toBeNull();
    expect(ghost()).toBe('In force');
    await elapse(END_EVENT + 400);
    expect(plate()).not.toBeNull();
  });

  test('under reduced motion shows the ended look at rest at once', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const view = render(bands(mband(inForce)));
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    expect(plate()).not.toBeNull();
    expect(ghost()).toBe('Demand met');
  });

  test('a band that leaves the view before it is framed long enough still holds its look until it plays', async () => {
    const view = render(bands(mband(inForce)));
    await unlock();
    frameAll();
    await elapse(300 + END_LAND + 200);
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    frameAll();
    await elapse(100);
    for (const p of panes()) report(p, false);
    expect(plate()).toBeNull();
    await elapse(500);
    frameAll();
    await elapse(300 + 10);
    expect(plate()).not.toBeNull();
  });
});

describe('what is warmed', () => {
  test('a key that may play whole warms the opening\'s sound, as well as the turnover\'s', async () => {
    const view = render(bands(mband(inForce)));
    await unlock();
    resetSound({ makeContext, fetchBytes, now: () => 0 });
    setSoundPreference({ gameSound: 'on', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
    fetched = [];
    await unlock();
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    await elapse(10);
    expect([...new Set(fetched)]).toContain('/open.mp3');
  });
});

describe('where nothing can be watched, or heard', () => {
  const plate = () => document.querySelector('.kb-move-face .kb-event-plate');

  test('with no observer an ending that arrives shows the ended look at once', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const view = render(bands(mband(inForce)));
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    expect(plate()).not.toBeNull();
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'rest');
  });

  test('an instance with no eventBand plays its entrance without a sound, and does not throw', async () => {
    const bare = { ui: { ...ui, eventBand: undefined } } as unknown as Kayfa;
    render(<RouterProvider><KayfaProvider value={bare}>{mband(inForce)}</KayfaProvider></RouterProvider>);
    await unlock();
    frameAll();
    await elapse(300 + END_LAND + 200);
    expect(opens()).toHaveLength(1);
    expect(heard).toEqual([]);
  });
});

describe('an unmount mid-turnover', () => {
  test('leaves the line, so the next band plays at once', async () => {
    const view = render(bands(mband(inForce)));
    await unlock();
    frameAll();
    await elapse(300 + END_LAND + 200);
    view.rerender(bands(mband(aMove({ end: ended('e1', 'met') }))));
    frameAll();
    await elapse(300 + 400);
    expect(windows()[0]).toHaveAttribute('data-kb-phase', 'play');
    view.unmount();
    const before = opens().length;
    render(bands(band('b')));
    frameAll();
    await elapse(305);
    expect(opens()).toHaveLength(before + 1);
  });
});

describe('a keep', () => {
  test('changes the star and plays nothing', async () => {
    const view = render(bands(mband(inForce, 'one')));
    await unlock();
    frameAll();
    await elapse(300 + END_LAND + 200);
    heard = [];
    const before = runs.length;
    view.rerender(bands(mband(aMove({ keep: { act: 'k1', character: 'c2', at: '2026-12-11T00:00:00Z' } }), 'two')));
    frameAll();
    await elapse(3000);
    expect(screen.getByText('two')).toBeInTheDocument();
    expect(screen.queryByText('one')).toBeNull();
    expect(runs).toHaveLength(before);
    expect(heard).toEqual([]);
  });
});

describe('with an event band', () => {
  test('an event band and a move band framed together play one after the other', async () => {
    render(bands(band('a'), mband(inForce)));
    await unlock();
    frameAll();
    await elapse(305);
    const [first, second] = windows();
    expect(opens().map((r) => r.el)).toEqual([first]);
    await elapse(END_EVENT - 100);
    expect(opens().map((r) => r.el)).toEqual([first]);
    await elapse(200);
    expect(opens().map((r) => r.el)).toEqual([first, second]);
    await elapse(END_LAND + 200);
    expect(heard).toEqual(['open', 'latch', 'latch', 'blade', 'hit-heel', 'open', 'latch', 'arrive', 'hit-land']);
  });
});
