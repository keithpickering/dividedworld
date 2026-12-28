/**
 * The host of a post's landings (`Landing.tsx`): it joins the post's store of landings, says when the post is framed, and runs a landing's
 * timetable (`landing-beats.ts`) against it: the thrown card over the row, the flood over the row (a cover only), the sting's two
 * sounds (the lead only), `shut`, the settle wait, the fall and `open` and `done`. The store is driven by hand (`landingsOf`), the clock is
 * fake, and the sound, the framed watch and `Element.animate` are stood in for: this holds what the host decides and when, not how it looks
 * (the board stories and e2e/play-landing.spec.ts do). The cards are the engine's own test cards, never an instance's.
 */
import { act, cleanup, render } from '@testing-library/react';
import { useRef, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { Act } from '../data/api.ts';
import { feelTokens } from '../glass/motion.ts';
import { buildWorld, testGlass, testInstance } from '../test-world.tsx';
import { rowZ, ShutCardsCtx } from '../thread/cover.tsx';
import { Landing } from './Landing.tsx';
import { landingPlace } from './landing-place.ts';
import { landingBeats, LANDING_FRAMED_MS, SETTLE_CAP_MS } from './landing-beats.ts';
import { landingsOf } from './landings.ts';
import { watchReach } from './marks-reach.ts';
import { CARD_BACK, createPlays } from './plays.ts';
import { createSettling, type Settling } from './settling.ts';
import type { CardUi, EffectProps } from './types.ts';

const sound = vi.hoisted(() => ({ play: vi.fn(() => Promise.resolve(null)), warm: vi.fn() }));
vi.mock('../audio/sound.ts', async (original) => ({ ...(await original<typeof import('../audio/sound.ts')>()), useSound: () => ({ play: sound.play }), useWarmSounds: sound.warm }));

/* The framed watch: the test says when each area is framed, as the page's observer would. */
const watched = vi.hoisted(() => ({ areas: [] as { area: Element; onChange: (framed: boolean) => void }[], answersAtOnce: false }));
vi.mock('./framed.ts', () => ({
  watchFramed: (area: Element, onChange: (framed: boolean) => void) => {
    const w = { area, onChange };
    watched.areas.push(w);
    /* A browser with no observer answers before it returns (framed.ts). */
    if (watched.answersAtOnce) onChange(true);
    return () => { watched.areas = watched.areas.filter((x) => x !== w); };
  },
}));

/* The feel: the real one, unless a test says Off while motion is not reduced (the two are read separately by the host). */
const feelOff = vi.hoisted(() => ({ on: false }));
vi.mock('../glass/motion.ts', async (original) => {
  const m = await original<typeof import('../glass/motion.ts')>();
  return { ...m, useFeel: (...a: Parameters<typeof m.useFeel>) => { const f = m.useFeel(...a); return feelOff.on ? null : f; } };
});

const rules = (key: string, extra: Partial<CardRules> = {}): CardRules => ({
  key, name: key, alignment: 'sweet', rarity: 'common', reaches: ['post', 'thread'], stack: 3, playPrice: () => 0, validateConfig: (c: unknown) => ok(c), lasts: { unit: 'day', count: 1 },
  canApply: (t, e, _config, now) => landsOn({ key, reaches: ['post', 'thread'] }, t, e, now), ...extra,
});
const instanceCards: CardRules[] = [rules('fab'), rules('tapper', { alignment: 'salty' }), rules('shutter'), rules('inner'), rules('folder')];
const instance: Instance = { ...testInstance, cards: instanceCards };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const look = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, ...extra });
const Draws = ({ children }: EffectProps): ReactNode => <div>{children}</div>;
const cards = [look('fab', { Effect: Draws }), look('tapper'), look('shutter', { Effect: Draws, coversRow: true }), look('inner', { Effect: Draws, coversRow: true }), look('folder', { Effect: Draws, foldsRow: true })];
/** The row's shut cards, outermost first, as `FoldedRow` provides them; `rowOrder` in `kayfa()` gives the rank `behindCovers` reads. */
const row = vi.hoisted(() => ({ shut: [] as readonly string[] }));
const landingUi = { throws: { sweet: 'throw-sweet', salty: 'throw-salty', back: 'throw-back' }, hits: { sweet: 'hit-sweet', salty: 'hit-salty', back: 'hit-back' } };

const T0 = '2026-10-29T12:00:00.000Z';
const post = (id: string, at = T0): Act => ({ id, character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: at, payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null });
const play = (id: string, card = 'fab', on = 'p1'): Act => ({ id, character: 'c9', kind: 'card', thread: 't1', targetActId: on, seq: null, createdAt: '2026-10-29T12:00:01.000Z', payload: { card, layer: 1, message: '', config: {} }, currentPayload: {}, editedAt: null, shownEditedAt: null });
const threadPlay = (id: string, card = 'fab'): Act => ({ id, character: 'c9', kind: 'card', thread: 't1', targetActId: null, seq: null, createdAt: '2026-10-29T12:00:01.000Z', payload: { card, layer: 1, message: '', config: {}, reach: 'thread', thread: 't1', ends: '2026-10-30T12:00:00.000Z' }, currentPayload: {}, editedAt: null, shownEditedAt: null });
const setFaceDown = (id: string, on = 'p1'): Act => ({ id, character: 'c9', kind: 'set', thread: 't1', targetActId: on, seq: null, createdAt: '2026-10-29T12:00:01.000Z', payload: {}, currentPayload: {}, editedAt: null, shownEditedAt: null, endsAt: '2026-10-30T12:00:00.000Z' } as unknown as Act);

const BEATS = landingBeats('cover', feelTokens('smooth').pace);
const TAP = landingBeats('tap', feelTokens('smooth').pace);

/** One post's row, its content area and its host: what `Post.tsx` and `PostEffects` give the host. */
function Stage({ plays, post: act, settles }: { plays: ReturnType<typeof createPlays>; post: Act; settles: Settling }) {
  const seat = useRef<HTMLElement | null>(null);
  return (
    <ShutCardsCtx.Provider value={row.shut}>
      <div data-kb-post-row data-testid={`row-${act.id}`}>
        <div data-kb-content-area data-testid={`area-${act.id}`}><div ref={(el) => { seat.current = el; }} /><Landing plays={plays} post={act} seat={seat} settles={settles} /></div>
      </div>
    </ShutCardsCtx.Provider>
  );
}

const animations: { el: Element; frames: Keyframe[]; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn>; reframed: number; readonly animation: Animation }[] = [];
let world: ReturnType<typeof buildWorld>;
/** On: every card's art and the back have a picture with a smaller copy. */
const copied = { on: false };
const pictured = { canvas: '/a.webp', canvasSet: [{ src: '/b3.webp', width: 324 }] };
const kayfa = (): Kayfa => ({ api: world, instance, ui: { ...(copied.on ? { cardBack: { mark: '/coin.svg', ...pictured } } : {}), cards: copied.on ? cards.map((c) => ({ ...c, art: { ...c.art, ...pictured } })) : cards, glass: testGlass, landing: landingUi, copy: {}, rowOrder: ['shutter', 'inner'] }, settings: instance.settings } as unknown as Kayfa);

function mount(posts: Act[], store = createPlays(), settles: Settling = createSettling()) {
  const view = render(<KayfaProvider value={kayfa()}>{posts.map((p) => <Stage key={p.id} plays={store} post={p} settles={settles} />)}</KayfaProvider>);
  return { store, settles, landings: landingsOf(store), ...view };
}
/** The post is framed: the observer says so, and the host's wait for it to hold (`LANDING_FRAMED_MS`) passes. */
function frame(id: string): void {
  const w = watched.areas.find((a) => a.area.getAttribute('data-testid') === `area-${id}`);
  if (!w) throw new Error(`no area of ${id} is watched`);
  act(() => { w.onChange(true); vi.advanceTimersByTime(LANDING_FRAMED_MS); });
}
/** A play arrives live, as the channel's or the caster's answer brings it. */
const arrive = (store: ReturnType<typeof createPlays>, acts: Act[]): void => { act(() => { store.add(acts, { arrived: true }); }); };
const tick = (ms: number): void => { act(() => { vi.advanceTimersByTime(ms); }); };
const phase = (landings: ReturnType<typeof landingsOf>, id = 'p1'): string | undefined => landings.state(id).run?.phase;
const layers = (): number => document.querySelectorAll('.kb-landing-layer, .kb-landing-flood').length;

beforeEach(() => {
  vi.useFakeTimers();
  sound.play.mockClear();
  sound.warm.mockClear();
  watched.areas = [];
  watched.answersAtOnce = false;
  feelOff.on = false;
  copied.on = false;
  row.shut = [];
  animations.length = 0;
  world = buildWorld({}, instance);
  /* jsdom has no Web Animations: record each one and its cancel. */
  Element.prototype.animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const cancel = vi.fn();
    /* An animation's keyframes may be set again while it runs (`KeyframeEffect.setKeyframes`): the record takes them, and counts the times. */
    const effect = { setKeyframes: (next: Keyframe[]) => { drawn.frames = next; drawn.reframed += 1; } };
    const animation = { cancel, effect, finished: Promise.resolve() } as unknown as Animation;
    const drawn = { el: this, frames, options, cancel, reframed: 0, animation };
    animations.push(drawn);
    return animation;
  } as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.removeAttribute('data-kb-motion');
  delete (Element.prototype as { animate?: unknown }).animate;
});

describe('joining and leaving', () => {
  test('a mounted host takes a play that arrives, once its post has been framed; an unmounted one does not', () => {
    const { store, landings, unmount } = mount([post('p1')]);
    arrive(store, [play('x1')]);
    expect(landings.state('p1').run).toBeNull();
    expect(landings.state('p1').withheld.has('x1')).toBe(true);
    frame('p1');
    expect(phase(landings)).toBe('flying');
    unmount();
    arrive(store, [play('x2')]);
    expect(landings.state('p1').withheld.has('x2')).toBe(false);
  });

  test('a host given another post leaves the first, whose landing ends, and takes the second\'s plays', () => {
    const { store, settles, landings, rerender } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    expect(phase(landings)).toBe('flying');
    rerender(<KayfaProvider value={kayfa()}><Stage key="p1" plays={store} post={post('p2')} settles={settles} /></KayfaProvider>);
    expect(landings.state('p1').run).toBeNull();
    expect(layers()).toBe(0);
    frame('p2');
    arrive(store, [play('x2', 'fab', 'p2')]);
    expect(phase(landings, 'p2')).toBe('flying');
  });

  test('a post that is scrolled away breaks the wait, and a play arriving then waits', () => {
    const { store, landings } = mount([post('p1')]);
    const w = watched.areas[0]!;
    act(() => { w.onChange(true); vi.advanceTimersByTime(LANDING_FRAMED_MS - 1); });
    act(() => { w.onChange(false); vi.advanceTimersByTime(LANDING_FRAMED_MS); });
    arrive(store, [play('x1')]);
    expect(landings.state('p1').run).toBeNull();
  });
});

describe('a post nothing observes', () => {
  test('where the watch answers at once (no observer), a play lands the moment it arrives, with no wait for the reader to stay', () => {
    watched.answersAtOnce = true;
    const { store, landings } = mount([post('p1')]);
    arrive(store, [play('x1')]);
    expect(phase(landings)).toBe('flying');
  });

  test('where the browser cannot animate, a run is at rest: over in the tick it starts, nothing drawn', () => {
    delete (Element.prototype as { animate?: unknown }).animate;
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    expect(landings.state('p1').run).toBeNull();
    expect(landings.state('p1').withheld.size).toBe(0);
    expect(layers()).toBe(0);
  });
});

describe('a run', () => {
  test('draws the card and the flood in the row, and takes them away at its end', () => {
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    const row = document.querySelector('[data-testid="row-p1"]')!;
    const area = document.querySelector('[data-testid="area-p1"]')!;
    expect(row.querySelector(':scope > .kb-landing-layer .kb-postcard')).not.toBeNull();
    expect(row.querySelector(':scope > .kb-landing-flood')).not.toBeNull();
    expect(area.querySelector('.kb-landing-flood')).toBeNull();
    /* The flood is cut to the row's corners (data-kb-row-layer); the thrown card's layer leaves the row and is neither marked nor left alone by the mark. */
    expect(row.querySelector(':scope > .kb-landing-flood')).toHaveAttribute('data-kb-row-layer', '');
    expect(row.querySelector(':scope > .kb-landing-layer')).not.toHaveAttribute('data-kb-row-layer');
    expect(row.querySelector(':scope > .kb-landing-layer')).not.toHaveAttribute('data-kb-leaves');
    for (const el of document.querySelectorAll('.kb-landing-layer, .kb-landing-flood')) {
      expect(el.getAttribute('aria-hidden')).toBe('true');
    }
    tick(BEATS.endsAt);
    tick(32);
    expect(landings.state('p1').run).toBeNull();
    expect(layers()).toBe(0);
    expect(row.getAttribute('style')).toBeNull();
    expect(area.getAttribute('style')).toBeNull();
  });

  test('a card with no effect draws the card and no flood', () => {
    const { store } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1', 'tapper')]);
    expect(document.querySelector('.kb-landing-layer .kb-postcard')).not.toBeNull();
    expect(document.querySelector('.kb-landing-flood')).toBeNull();
  });

  test('a play that lands in a row with a shut cover taps: its own card and no flood', () => {
    row.shut = ['shutter'];
    const { store } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1', 'fab')]);
    expect(document.querySelector('.kb-landing-layer .kb-postcard')).not.toBeNull();
    expect(document.querySelector('.kb-landing-flood')).toBeNull();
    expect(sound.play).toHaveBeenCalledWith('throw-sweet', expect.anything());
  });

  test('a second play of the shut cover\'s own card floods', () => {
    row.shut = ['shutter'];
    const { store } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1', 'shutter')]);
    expect(document.querySelector('.kb-landing-flood')).not.toBeNull();
  });

  test('a coversRow card ranked inside the shut cover taps: it would be drawn under it', () => {
    row.shut = ['shutter'];
    const { store } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1', 'inner')]);
    expect(document.querySelector('.kb-landing-layer .kb-postcard')).not.toBeNull();
    expect(document.querySelector('.kb-landing-flood')).toBeNull();
  });

  test('a foldsRow card floods under a shut cover: its bar is outside the grid', () => {
    row.shut = ['shutter'];
    const { store } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1', 'folder')]);
    expect(document.querySelector('.kb-landing-flood')).not.toBeNull();
  });

  test('the look is fixed when the run starts: a cover the reader opens mid-flight leaves it a tap, the run ends and the withheld play floods', () => {
    row.shut = ['shutter'];
    const settles = createSettling();
    const p1 = post('p1');
    const { store, landings, rerender } = mount([p1], createPlays(), settles);
    frame('p1');
    arrive(store, [play('x1', 'fab'), play('x2', 'fab')]);
    expect(landings.state('p1').run).toMatchObject({ play: 'x1', phase: 'flying' });
    expect(document.querySelector('.kb-landing-flood')).toBeNull();
    /* The reader opens the cover: the row's shut list empties and the host renders again. */
    row.shut = [];
    rerender(<KayfaProvider value={kayfa()}>{[<Stage key="p1" plays={store} post={p1} settles={settles} />]}</KayfaProvider>);
    expect(landings.state('p1').run).toMatchObject({ play: 'x1', phase: 'flying' });
    expect(document.querySelector('.kb-landing-flood')).toBeNull();
    tick(TAP.endsAt + 32);
    expect(landings.state('p1').run).toMatchObject({ play: 'x2' });
    expect(document.querySelector('.kb-landing-flood')).not.toBeNull();
  });

  test('a face-down play asks for the back, draws the card back and no flood', () => {
    const { store } = mount([post('p1')]);
    frame('p1');
    arrive(store, [setFaceDown('x1')]);
    expect(document.querySelector('.kb-landing-layer .kb-postcard-back')).not.toBeNull();
    expect(document.querySelector('.kb-landing-flood')).toBeNull();
    expect(sound.play).toHaveBeenCalledWith('throw-back', expect.anything());
    tick(TAP.hitAt);
    expect(sound.play).toHaveBeenCalledWith('hit-back', expect.anything());
  });

  test('two plays on one post land one after the other, the second all the way, when the store moves on before the view clears', () => {
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1'), play('x2')]);
    tick(BEATS.endsAt);
    expect(landings.state('p1').run).toMatchObject({ play: 'x1', phase: 'opened' });
    /* The store moves on to the next play before the first run's view has cleared itself (its frame is still ahead): one render sees the old view and the new run. */
    act(() => { landings.done('p1'); });
    expect(landings.state('p1').run).toMatchObject({ play: 'x2', phase: 'flying' });
    expect(document.querySelector('.kb-landing-layer .kb-postcard')).not.toBeNull();
    tick(BEATS.endsAt + 120);
    expect(landings.state('p1').run).toBeNull();
    expect(layers()).toBe(0);
  });

  test('is shut at shutAt, opened when the fall ends, and done a frame later', () => {
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    tick(BEATS.shutAt - 1);
    expect(phase(landings)).toBe('flying');
    tick(1);
    expect(phase(landings)).toBe('covered');
    tick(BEATS.endsAt - BEATS.shutAt - 1);
    expect(phase(landings)).toBe('covered');
    tick(1);
    expect(phase(landings)).toBe('opened');
    expect(landings.state('p1').run).not.toBeNull();
    tick(32);
    expect(landings.state('p1').run).toBeNull();
  });

  test('a busy settling store holds the fall, and the cap ends the wait', () => {
    const settles = createSettling();
    const { store, landings } = mount([post('p1')], createPlays(), settles);
    frame('p1');
    arrive(store, [play('x1')]);
    settles.set('fab', true);
    tick(BEATS.openAt + SETTLE_CAP_MS - 1);
    expect(phase(landings)).toBe('covered');
    tick(1 + BEATS.fallMs);
    expect(phase(landings)).toBe('opened');
  });

  test('a store that settles lets the fall go at once', () => {
    const settles = createSettling();
    const { store, landings } = mount([post('p1')], createPlays(), settles);
    frame('p1');
    arrive(store, [play('x1')]);
    settles.set('fab', true);
    tick(BEATS.openAt + 50);
    act(() => { settles.set('fab', false); });
    tick(BEATS.fallMs);
    expect(phase(landings)).toBe('opened');
  });

  test('a card whose own effect arrives at the end does not wait for the post to settle', () => {
    const settles = createSettling();
    const kept = cards[0]!;
    try {
      cards[0] = look('fab', { Effect: Draws, entrance: true });
      const { store, landings } = mount([post('p1')], createPlays(), settles);
      frame('p1');
      arrive(store, [play('x1')]);
      settles.set('fab', true);
      tick(BEATS.endsAt);
      expect(phase(landings)).toBe('opened');
    } finally {
      cards[0] = kept;
    }
  });

  test('unmounted while flying: no layer, every animation cancelled, the run gone, no sound after', () => {
    const { store, landings, unmount } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    tick(BEATS.hitAt - 10);
    expect(animations.length).toBeGreaterThan(0);
    const before = sound.play.mock.calls.length;
    unmount();
    tick(BEATS.endsAt + SETTLE_CAP_MS + 500);
    expect(layers()).toBe(0);
    for (const a of animations) expect(a.cancel).toHaveBeenCalled();
    expect(landings.state('p1').run).toBeNull();
    expect(sound.play.mock.calls.length).toBe(before);
  });

  test('unmounted during the settle wait: the cap timer calls nothing later', () => {
    const settles = createSettling();
    const { store, landings, unmount } = mount([post('p1')], createPlays(), settles);
    frame('p1');
    arrive(store, [play('x1')]);
    settles.set('fab', true);
    tick(BEATS.openAt + 10);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    const drawn = animations.length;
    const open = vi.spyOn(landings, 'open');
    const done = vi.spyOn(landings, 'done');
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    tick(SETTLE_CAP_MS + BEATS.fallMs + 500);
    expect(open).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    expect(animations.length).toBe(drawn);
  });

  test('a run the store drops mid-flight stops drawing at once: layers, timers and sounds are gone', () => {
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    tick(100);
    expect(layers()).toBeGreaterThan(0);
    const before = sound.play.mock.calls.length;
    act(() => { landings.done('p1'); });
    expect(landings.state('p1').run).toBeNull();
    expect(layers()).toBe(0);
    for (const a of animations) expect(a.cancel).toHaveBeenCalled();
    tick(BEATS.endsAt + 500);
    expect(sound.play.mock.calls.length).toBe(before);
  });

  /* A veil's own play changes the byline of the post it lands on (issue #2225). */
  describe('the post is drawn again under another character while its landing runs', () => {
    const under = (character: string, store: ReturnType<typeof createPlays>, settles: Settling) => <KayfaProvider value={kayfa()}><Stage key="p1" plays={store} post={{ ...post('p1'), character }} settles={settles} /></KayfaProvider>;

    test('the landing plays to its end on the layers it began with, cancels nothing on the way, and sounds its one sting', () => {
      const { store, settles, landings, rerender } = mount([post('p1')]);
      frame('p1');
      arrive(store, [play('x1')]);
      const drawn = [...document.querySelectorAll('.kb-landing-layer, .kb-landing-flood')];
      expect(drawn).toHaveLength(2);
      rerender(under('stand-in', store, settles));
      expect(phase(landings)).toBe('flying');
      expect([...document.querySelectorAll('.kb-landing-layer, .kb-landing-flood')]).toEqual(drawn);
      for (const a of animations) expect(a.cancel).not.toHaveBeenCalled();
      tick(BEATS.shutAt);
      expect(phase(landings)).toBe('covered');
      tick(BEATS.endsAt - BEATS.shutAt);
      tick(32);
      expect(landings.state('p1').run).toBeNull();
      expect(layers()).toBe(0);
      expect(sound.play.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['throw-sweet', 'hit-sweet']);
    });

    test('a play waiting behind it lands next, with no new wait for the post to be framed', () => {
      const { store, settles, landings, rerender } = mount([post('p1')]);
      frame('p1');
      arrive(store, [play('x1'), play('x2')]);
      rerender(under('stand-in', store, settles));
      expect(landings.state('p1').withheld.has('x2')).toBe(true);
      act(() => { landings.done('p1'); });
      expect(landings.state('p1').run?.play).toBe('x2');
    });

    test('a post whose place on the page changes takes its new turn in a cascade', () => {
      const at = (minute: number) => `2026-10-29T12:0${minute}:00.000Z`;
      const { store, settles, landings, rerender } = mount([post('p1', at(1)), post('p2', at(2))]);
      frame('p1');
      frame('p2');
      rerender(<KayfaProvider value={kayfa()}>{[post('p1', at(3)), post('p2', at(2))].map((p) => <Stage key={p.id} plays={store} post={p} settles={settles} />)}</KayfaProvider>);
      arrive(store, [threadPlay('x1')]);
      expect([landings.state('p2').run?.index, landings.state('p1').run?.index]).toEqual([0, 1]);
    });

    test('a play on the character the post is now drawn under reaches it', () => {
      const { store, settles, landings, rerender } = mount([post('p1')]);
      frame('p1');
      rerender(under('c2', store, settles));
      const on = (id: string, character: string): Act => { const a = threadPlay(id); return { ...a, payload: { ...a.payload, reach: 'character', character, thread: undefined } } as Act; };
      arrive(store, [on('x1', 'c1')]);
      expect(landings.state('p1').run).toBeNull();
      arrive(store, [on('x2', 'c2')]);
      expect(landings.state('p1').run?.play).toBe('x2');
    });
  });

  test('done comes on a timer where no frame ever does (a hidden tab), and only once', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    try {
      const { store, landings } = mount([post('p1')]);
      frame('p1');
      arrive(store, [play('x1')]);
      const done = vi.spyOn(landings, 'done');
      tick(BEATS.endsAt);
      expect(phase(landings)).toBe('opened');
      tick(150);
      expect(landings.state('p1').run).toBeNull();
      expect(done).toHaveBeenCalledTimes(1);
      tick(1000);
      expect(done).toHaveBeenCalledTimes(1);
    } finally {
      raf.mockRestore();
    }
  });

  test('done fires once when the frame does come', () => {
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    const done = vi.spyOn(landings, 'done');
    tick(BEATS.endsAt + 500);
    expect(done).toHaveBeenCalledTimes(1);
  });

  test('a press in the row ends it at once: no layer is left, the post is opened and done, and no sound is played after', () => {
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    sound.play.mockClear();
    tick(100);
    const row = document.querySelector('[data-testid="row-p1"]')!;
    act(() => { row.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(landings.state('p1').run).toBeNull();
    expect(layers()).toBe(0);
    for (const a of animations) expect(a.cancel).toHaveBeenCalled();
    tick(BEATS.endsAt);
    expect(sound.play).not.toHaveBeenCalled();
  });

  test('a key in the row ends it too', () => {
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    act(() => { document.querySelector('[data-testid="area-p1"]')!.dispatchEvent(new Event('keydown', { bubbles: true })); });
    expect(landings.state('p1').run).toBeNull();
    expect(layers()).toBe(0);
  });
});

describe('what a run draws, measured', () => {
  const rect = (left: number, top: number, width: number, height: number): DOMRect => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
  /** The row and the content area of a post, given the boxes jsdom cannot lay out. */
  function measured(id: string): { row: HTMLElement; area: HTMLElement } {
    const row = document.querySelector<HTMLElement>(`[data-testid="row-${id}"]`)!;
    const area = document.querySelector<HTMLElement>(`[data-testid="area-${id}"]`)!;
    row.getBoundingClientRect = () => rect(20, 10, 800, 400);
    area.getBoundingClientRect = () => rect(100, 50, 300, 200);
    Object.defineProperty(row, 'clientLeft', { value: 3 });
    Object.defineProperty(row, 'clientTop', { value: 2 });
    Object.defineProperty(row, 'clientWidth', { value: 794 });
    Object.defineProperty(row, 'clientHeight', { value: 396 });
    Object.defineProperty(area, 'clientWidth', { value: 300 });
    Object.defineProperty(area, 'clientHeight', { value: 200 });
    return { row, area };
  }

  test('the card is placed at the center of the content area, 45% down it, in the row\'s own coordinates, 42% of the area wide', () => {
    const { store } = mount([post('p1')]);
    measured('p1');
    frame('p1');
    arrive(store, [play('x1')]);
    const card = document.querySelector<HTMLElement>('.kb-landing-card')!;
    /* width 0.42 * 300 = 126; left 100 - 20 - 3 + 150 - 63; top 50 - 10 - 2 + 0.45 * 200 - 94.5. */
    expect(card.style.left).toBe('164px');
    expect(card.style.top).toBe('33.5px');
    expect(card.style.getPropertyValue('--kb-pc-w')).toBe('126px');
  });

  test('the landing card\'s art is sized for the width it lands at, face and back', () => {
    const canvasSet = [{ src: '/b3.webp', width: 324 }] as const;
    copied.on = true;
    for (const landed of [play('x1'), setFaceDown('x1')]) {
      const { store, unmount } = mount([post('p1')]);
      measured('p1');
      frame('p1');
      arrive(store, [landed]);
      const img = document.querySelector('.kb-landing-card img.kb-postcard-art')!;
      expect(img.getAttribute('sizes'), landed.kind).toBe('126px');
      expect(img.getAttribute('srcset'), landed.kind).toContain(`${canvasSet[0].src} 324w`);
      unmount();
    }
  });

  test('the flood is a child of the row, one level under the card\'s layer', () => {
    const { store } = mount([post('p1')]);
    const { row } = measured('p1');
    frame('p1');
    arrive(store, [play('x1')]);
    const flood = row.querySelector<HTMLElement>(':scope > .kb-landing-flood')!;
    const layer = row.querySelector<HTMLElement>(':scope > .kb-landing-layer')!;
    expect(flood).not.toBeNull();
    expect(Number(flood.style.zIndex)).toBe(Number(layer.style.zIndex) - 1);
    /* Over every level a row card can take (`rowZ(order, '')`, the over-ink boxes at `+ 1`), not only under the card. */
    expect(Number(flood.style.zIndex)).toBe(rowZ(['shutter', 'inner'], '') + 2);
  });

  test('the flood opens from the card\'s center to a circle that reaches past every corner of the row', () => {
    const { store } = mount([post('p1')]);
    measured('p1');
    frame('p1');
    arrive(store, [play('x1')]);
    const flood = animations.find((a) => a.frames.some((f) => typeof f.clipPath === 'string' && f.clipPath.startsWith('circle(')))!;
    /* The row's padding box is 794 by 396 (its border is 3 and 2); the area's box in it starts at (77, 38), so the center is (77 + 150, 38 + 0.45 * 200) = (227, 128). */
    const place = landingPlace({ area: { left: 100, top: 50, width: 300, height: 200 }, row: { left: 20, top: 10, width: 800, height: 400 }, rowBorder: { left: 3, top: 2 }, rowInner: { width: 794, height: 396 } });
    expect(place.origin).toEqual({ x: 227, y: 128 });
    expect(flood.frames.map((f) => f.clipPath)).toEqual(['circle(0px at 227px 128px)', `circle(${place.radius}px at 227px 128px)`]);
    /* The farthest corner is the padding box's bottom right: hypot(794 - 227, 396 - 128) = 627.1, so 628 + 2. */
    expect(place.radius).toBe(630);
  });

  test('the fall takes the flood and its seam down the row, the seam to the row\'s foot', () => {
    const { store } = mount([post('p1')]);
    measured('p1');
    frame('p1');
    arrive(store, [play('x1')]);
    expect(animations.filter((a) => a.frames.some((f) => f.clipPath === 'inset(100% 0 0 0)'))).toHaveLength(0);
    tick(BEATS.openAt);
    const recede = animations.filter((a) => a.frames.some((f) => f.clipPath === 'inset(100% 0 0 0)'));
    expect(recede).toHaveLength(1);
    expect(recede[0]!.options).toMatchObject({ duration: BEATS.recedeMs, delay: BEATS.recedeAt - BEATS.openAt });
    const seam = animations.find((a) => a.el.classList.contains('kb-landing-seam'))!;
    expect(seam.frames).toEqual([{ transform: 'translateY(0)' }, { transform: 'translateY(396px)' }]);
  });

  /*
   * A row that grows while the landing plays (issue #1940): You Were Saying typing a moment's words out again in the ORIGIN box grew the box under the flood,
   * and the circle, sized once as the run started, left the row's lower corners bare. The flood follows the row it fills: when the row is resized, its circle
   * reaches the new farthest corner from the same center, and the seam falls to the new foot. jsdom lays nothing out and has no ResizeObserver, so the row's
   * size is given here and the observer is stood in for.
   */
  describe('a row that is resized while the landing plays', () => {
    const observers: { targets: Element[]; call: () => void }[] = [];
    beforeEach(() => {
      observers.length = 0;
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
        private readonly watch: { targets: Element[]; call: () => void };
        constructor(call: () => void) { this.watch = { targets: [], call }; observers.push(this.watch); }
        observe(el: Element): void { this.watch.targets.push(el); }
        unobserve(el: Element): void { this.watch.targets = this.watch.targets.filter((t) => t !== el); }
        disconnect(): void { this.watch.targets = []; }
      };
    });
    afterEach(() => { delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver; });
    /** The row's padding box, which the test changes as a resize would; its border box follows it (borders 3 and 2, as `measured`'s). */
    function sized(id: string): { row: HTMLElement; grow: (height: number) => void } {
      const row = document.querySelector<HTMLElement>(`[data-testid="row-${id}"]`)!;
      const area = document.querySelector<HTMLElement>(`[data-testid="area-${id}"]`)!;
      let height = 396;
      row.getBoundingClientRect = () => rect(20, 10, 800, height + 4);
      area.getBoundingClientRect = () => rect(100, 50, 300, 200);
      Object.defineProperty(row, 'clientLeft', { value: 3 });
      Object.defineProperty(row, 'clientTop', { value: 2 });
      Object.defineProperty(row, 'clientWidth', { value: 794 });
      Object.defineProperty(row, 'clientHeight', { configurable: true, get: () => height });
      /* The row is resized, and each observer watching it is told, as the browser tells it before the next paint. */
      const grow = (next: number): void => {
        height = next;
        act(() => { for (const o of observers) if (o.targets.includes(row)) o.call(); });
      };
      return { row, grow };
    }
    const opening = () => animations.find((a) => a.frames.some((f) => typeof f.clipPath === 'string' && f.clipPath.startsWith('circle(')))!;

    test('the flood\'s circle reaches the grown row\'s farthest corner, from the same center', () => {
      const { store } = mount([post('p1')]);
      const { grow } = sized('p1');
      frame('p1');
      arrive(store, [play('x1')]);
      expect(opening().frames.map((f) => f.clipPath)).toEqual(['circle(0px at 227px 128px)', 'circle(630px at 227px 128px)']);
      /* The row grows by 300 under the flood, as it holds: the farthest corner is now hypot(794 - 227, 696 - 128) = 802.6, so 803 + 2. */
      tick(BEATS.hitAt + BEATS.floodMs);
      grow(696);
      expect(opening().frames.map((f) => f.clipPath)).toEqual(['circle(0px at 227px 128px)', 'circle(805px at 227px 128px)']);
      /* Drawn again in place, not thrown and started over: its timing is the run's. */
      expect(opening().cancel).not.toHaveBeenCalled();
      /* It holds its last frame (`fill: 'both'`) until the fall, so the circle drawn again is the one that stays. */
      expect(opening().options).toMatchObject({ duration: BEATS.floodMs, delay: BEATS.hitAt, fill: 'both' });
    });

    test('the seam falls to the grown row\'s foot, whether the row grows before the fall or during it', () => {
      const { store } = mount([post('p1')]);
      const { grow } = sized('p1');
      frame('p1');
      arrive(store, [play('x1')]);
      grow(500);
      tick(BEATS.openAt);
      const seam = () => animations.find((a) => a.el.classList.contains('kb-landing-seam'))!;
      expect(seam().frames).toEqual([{ transform: 'translateY(0)' }, { transform: 'translateY(500px)' }]);
      grow(560);
      expect(seam().frames).toEqual([{ transform: 'translateY(0)' }, { transform: 'translateY(560px)' }]);
      expect(seam().cancel).not.toHaveBeenCalled();
    });

    test('a resize that leaves the farthest corner where it was draws nothing again', () => {
      const { store } = mount([post('p1')]);
      const { grow } = sized('p1');
      frame('p1');
      arrive(store, [play('x1')]);
      grow(396);
      expect(opening().reframed).toBe(0);
      /* And once the seam is falling, a resize that keeps the row's height leaves its fall as it was. */
      tick(BEATS.openAt);
      grow(396);
      expect(animations.find((a) => a.el.classList.contains('kb-landing-seam'))!.reframed).toBe(0);
    });

    test('the row is no longer watched once the landing is over', () => {
      const { store } = mount([post('p1')]);
      const { row } = sized('p1');
      frame('p1');
      arrive(store, [play('x1')]);
      expect(observers.some((o) => o.targets.includes(row))).toBe(true);
      tick(BEATS.openAt + BEATS.fallMs + 100);
      expect(layers()).toBe(0);
      expect(observers.some((o) => o.targets.includes(row))).toBe(false);
    });

    test('a row that shrinks takes the circle in to its new farthest corner too', () => {
      const { store } = mount([post('p1')]);
      const { grow } = sized('p1');
      frame('p1');
      arrive(store, [play('x1')]);
      /* hypot(794 - 227, 300 - 128) = 592.5, so 593 + 2. */
      grow(300);
      expect(opening().frames.at(-1)!.clipPath).toBe('circle(595px at 227px 128px)');
    });

    test('a press that ends the run stops watching the row, and so does unmounting the post', () => {
      const first = mount([post('p1')]);
      const { row } = sized('p1');
      frame('p1');
      arrive(first.store, [play('x1')]);
      act(() => { row.dispatchEvent(new Event('pointerdown')); });
      expect(observers.some((o) => o.targets.includes(row))).toBe(false);
      cleanup();
      const second = mount([post('p1')]);
      const again = sized('p1');
      frame('p1');
      arrive(second.store, [play('x2')]);
      expect(observers.some((o) => o.targets.includes(again.row))).toBe(true);
      second.unmount();
      expect(observers.some((o) => o.targets.includes(again.row))).toBe(false);
    });

    test('a card with no flood draws nothing again when its row is resized', () => {
      const { store } = mount([post('p1')]);
      const { grow } = sized('p1');
      frame('p1');
      arrive(store, [play('x1', 'tapper')]);
      grow(696);
      expect(animations.every((a) => a.reframed === 0)).toBe(true);
    });
  });

  /* The owner's answer on #1816, design question 1: the shake comes back, with no guard. */
  test('the content area shakes by the translate property where the lead hits, and never by transform', () => {
    const { store } = mount([post('p1')]);
    measured('p1');
    frame('p1');
    arrive(store, [play('x1')]);
    const shake = animations.filter((a) => a.frames.some((f) => f.translate !== undefined));
    expect(shake).toHaveLength(1);
    expect(shake[0]!.frames.map((f) => f.translate)).toEqual(['0 0', '-5px 4px', '4px -3px', '-2px 2px', '0 0']);
    expect(shake[0]!.frames.every((f) => f.transform === undefined)).toBe(true);
    expect(shake[0]!.options).toMatchObject({ duration: 220, delay: BEATS.hitAt, easing: 'linear', fill: 'none' });
  });

  test.each(['onfinish', 'oncancel'] as const)('the marks\' reach over the area is measured again as the shake ends (%s), and a strip that has gone is not (#2514, K3)', (end) => {
    const { store } = mount([post('p1')]);
    const { area } = measured('p1');
    /* The marks' strip stands still; the area is 5px to the left while it shakes. */
    let shaken = 0;
    const strip = document.createElement('div');
    area.before(strip);
    const right = area.clientLeft + area.clientWidth;
    strip.getBoundingClientRect = () => rect(right - 80, 0, 80, 20);
    area.getBoundingClientRect = () => rect(-shaken, 20, right, 80);
    const reach = () => area.style.getPropertyValue('--kb-marks-reach');
    frame('p1');
    arrive(store, [play('x1')]);
    shaken = 5;
    const leave = watchReach(strip, area);
    expect(reach()).toBe('75px');
    shaken = 0;
    const shake = animations.find((a) => a.frames.some((f) => f.translate !== undefined))!.animation;
    act(() => { shake[end]?.(new Event('end') as AnimationPlaybackEvent); });
    expect(reach()).toBe('80px');
    leave();
    act(() => { shake[end]?.(new Event('end') as AnimationPlaybackEvent); });
    expect(reach()).toBe('');
  });

  test('the throw ends upright at full size and opacity', () => {
    const { store } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    const thrown = animations.find((a) => a.el.classList.contains('kb-landing-card') && a.options.duration === BEATS.throwMs)!;
    expect(thrown.frames.at(-1)).toEqual({ opacity: 1, transform: 'scale(1) rotate(-5deg)' });
  });

  test('a press and a key are heard in the capture phase and never block the page', () => {
    const { store } = mount([post('p1')]);
    const row = document.querySelector('[data-testid="row-p1"]')!;
    const listen = vi.spyOn(row, 'addEventListener');
    frame('p1');
    arrive(store, [play('x1')]);
    expect(listen).toHaveBeenCalledWith('pointerdown', expect.any(Function), { capture: true, passive: true });
    expect(listen).toHaveBeenCalledWith('keydown', expect.any(Function), { capture: true, passive: true });
  });

  test('a face-down play draws the back even where the instance has a card under the back\'s own key', () => {
    instanceCards.push(rules(CARD_BACK));
    try {
      const { store } = mount([post('p1')]);
      frame('p1');
      arrive(store, [setFaceDown('x1')]);
      expect(document.querySelector('.kb-landing-layer .kb-postcard-back')).not.toBeNull();
      expect(document.querySelector('.kb-landing-layer .kb-postcard:not(.kb-postcard-back)')).toBeNull();
    } finally {
      instanceCards.pop();
    }
  });
});

describe('the sounds', () => {
  test('a lead throws at the start and hits at hitAt, in the landing group with two voices, the throw uncaptioned', () => {
    const { store } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    expect(sound.play).toHaveBeenCalledTimes(1);
    expect(sound.play).toHaveBeenLastCalledWith('throw-sweet', expect.objectContaining({ group: 'landing', voices: 2, rate: 1, caption: null }));
    tick(BEATS.hitAt - 1);
    expect(sound.play).toHaveBeenCalledTimes(1);
    tick(1);
    expect(sound.play).toHaveBeenLastCalledWith('hit-sweet', expect.objectContaining({ group: 'landing', voices: 2 }));
  });

  test('a flavor with no throw sound throws nothing, and its hit still sounds', () => {
    const kept = landingUi.throws.sweet;
    delete (landingUi.throws as Partial<typeof landingUi.throws>).sweet;
    try {
      const { store } = mount([post('p1')]);
      frame('p1');
      arrive(store, [play('x1')]);
      expect(sound.play).not.toHaveBeenCalled();
      tick(BEATS.hitAt);
      expect(sound.play).toHaveBeenCalledTimes(1);
      expect(sound.play).toHaveBeenLastCalledWith('hit-sweet', expect.anything());
    } finally {
      landingUi.throws.sweet = kept;
    }
  });

  test('a landing that is not the lead is silent', () => {
    const { store } = mount([post('p1', '2026-10-29T12:00:00.000Z'), post('p2', '2026-10-29T12:00:05.000Z')]);
    frame('p1');
    frame('p2');
    arrive(store, [threadPlay('t-play')]);
    expect(sound.play.mock.calls.filter((c) => (c as unknown as [string])[0] === 'throw-sweet')).toHaveLength(1);
    tick(BEATS.endsAt + 200);
    expect(sound.play.mock.calls.map((c) => (c as unknown as [string])[0]).sort()).toEqual(['hit-sweet', 'throw-sweet']);
  });

  test('warms every sound the instance names', () => {
    mount([post('p1')]);
    expect(sound.warm).toHaveBeenCalledWith([...Object.values(landingUi.throws), ...Object.values(landingUi.hits)]);
  });
});

describe('at rest', () => {
  test('motion reduced: shut, open and done in the same tick, nothing drawn, the lead hits at 0.6', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    expect(landings.state('p1').run).toBeNull();
    expect(landings.state('p1').withheld.size).toBe(0);
    expect(layers()).toBe(0);
    expect(animations).toHaveLength(0);
    expect(sound.play).toHaveBeenCalledTimes(1);
    expect(sound.play).toHaveBeenCalledWith('hit-sweet', expect.objectContaining({ gain: 0.6 }));
  });

  test('the Off feel (motion not reduced) is at rest too: over in the tick, nothing drawn, one soft hit', () => {
    feelOff.on = true;
    const { store, landings } = mount([post('p1')]);
    frame('p1');
    arrive(store, [play('x1')]);
    expect(landings.state('p1').run).toBeNull();
    expect(landings.state('p1').withheld.size).toBe(0);
    expect(layers()).toBe(0);
    expect(animations).toHaveLength(0);
    expect(sound.play).toHaveBeenCalledTimes(1);
    expect(sound.play).toHaveBeenCalledWith('hit-sweet', expect.objectContaining({ gain: 0.6 }));
  });

  test('a run at rest on a post that is not the lead plays no sound', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { store, landings } = mount([post('p1', '2026-10-29T12:00:00.000Z'), post('p2', '2026-10-29T12:00:05.000Z')]);
    frame('p1');
    frame('p2');
    arrive(store, [threadPlay('t-play')]);
    expect(landings.state('p1').run).toBeNull();
    expect(landings.state('p2').run).toBeNull();
    expect(animations).toHaveLength(0);
    expect(sound.play.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual(['hit-sweet']);
  });
});
