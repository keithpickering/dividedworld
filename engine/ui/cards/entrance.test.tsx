/**
 * A card that draws its own arrival (`CardUi.entrance`, Task 6 of the play-landing plan): its effect is given `EffectProps.landing` while the post's run is one of
 * its plays and the phase is `covered` or `opened`, and `holdLandings` keeps a landing from starting on the post while it holds. The landing's host has its own
 * tests (cards/Landing.test.tsx); here none joins, and the store of landings is driven by hand. The cards are the engine's own test cards, never an instance's.
 */
import { act, cleanup, render } from '@testing-library/react';
import { useRef, type ReactNode } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { Act, PlayMoment } from '../data/api.ts';
import { PlayerProvider } from '../player.tsx';
import { useRowFolding } from '../thread/fold.tsx';
import { buildWorld, testGlass, testInstance } from '../test-world.tsx';
import { MomentEffects, PostEffects } from './Effects.tsx';
import { CoveredCtx } from '../thread/cover.tsx';
import { CueProvider } from './Cue.tsx';
import { landingsOf } from './landings.ts';
import { LensProvider } from './Lens.tsx';
import { createPlays, type Plays } from './plays.ts';
import type { CardUi, EffectProps } from './types.ts';

vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

const rules = (key: string): CardRules => ({
  key, name: key, alignment: 'sweet', rarity: 'common', reaches: ['post'], stack: 3, playPrice: () => 0, validateConfig: (c: unknown) => ok(c), lasts: { unit: 'day', count: 1 },
  canApply: (t, e, _config, now) => landsOn({ key, reaches: ['post'] }, t, e, now),
});
const instance: Instance = { ...testInstance, cards: [rules('entering'), rules('plain'), rules('foldenter')] };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const look = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, ...extra });

/** What each effect was last given, by card, and the `holdLandings` it was given. */
const given: Record<string, EffectProps | undefined> = {};
/** Every distinct `landing` an effect was given, in order (undefined included). */
const seen: Record<string, (string | undefined)[]> = {};
const Records = (key: string) => (props: EffectProps): ReactNode => { given[key] = props; const l = props.landing ? `${props.landing.play}:${props.landing.phase}` : undefined; const h = (seen[key] ??= []); if (h[h.length - 1] !== l || h.length === 0) h.push(l); return <div>{props.children}</div>; };
const cards = [
  look('entering', { Effect: Records('entering'), entrance: true }),
  look('plain', { Effect: Records('plain') }),
  look('foldenter', { Effect: Records('foldenter'), foldsRow: true, entrance: true }),
];

const T0 = '2026-10-29T12:00:00.000Z';
const post: Act = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: T0, payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null };
const play = (id: string, card: string): Act => ({ id, character: 'c9', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: '2026-10-29T12:00:01.000Z', payload: { card, layer: 1, message: '', config: {} }, currentPayload: {}, editedAt: null, shownEditedAt: null });

afterEach(() => { cleanup(); for (const k of Object.keys(given)) delete given[k]; for (const k of Object.keys(seen)) delete seen[k]; });

const kayfa = (): Kayfa => ({ api: buildWorld({}, instance), instance, ui: { cards, glass: testGlass }, settings: {} } as unknown as Kayfa);

function setup() {
  const store = createPlays();
  const landings = landingsOf(store);
  landings.join('p1', { homes: [], rank: 0 });
  store.add([post]);
  const view = render(
    <KayfaProvider value={kayfa()}><PlayerProvider api={kayfa().api}><LensProvider>
      <PostEffects plays={store} post={post} place="thread" nameOf={() => 'x'}><span>words</span></PostEffects>
    </LensProvider></PlayerProvider></KayfaProvider>,
  );
  return { store, landings, view };
}
/** The play arrives live and its landing reaches `covered`. */
const cover = (w: ReturnType<typeof setup>, id: string, card: string) => {
  act(() => { w.store.add([play(id, card)], { arrived: true }); });
  act(() => { w.landings.framed('p1', true); });
  act(() => { w.landings.shut('p1'); });
};

describe('EffectProps.landing', () => {
  test('is given at covered and opened and not before or after', () => {
    const w = setup();
    act(() => { w.store.add([play('a', 'entering')], { arrived: true }); });
    expect(given['entering']).toBeUndefined();
    act(() => { w.landings.framed('p1', true); });
    expect(w.landings.state('p1').run?.phase).toBe('flying');
    act(() => { w.landings.shut('p1'); });
    expect(given['entering']?.landing).toEqual({ play: 'a', phase: 'covered' });
    act(() => { w.landings.open('p1'); });
    expect(given['entering']?.landing).toEqual({ play: 'a', phase: 'opened' });
    act(() => { w.landings.done('p1'); });
    expect(given['entering']?.landing).toBeUndefined();
  });

  test('is the same object while the run stands where it was, so an effect may depend on it', () => {
    const w = setup();
    cover(w, 'a', 'entering');
    const first = given['entering']!.landing;
    expect(first).toEqual({ play: 'a', phase: 'covered' });
    /* A second play of the same card re-renders the effect without remounting it (another card's play would change the nesting). */
    act(() => { w.store.add([play('c', 'entering')]); });
    expect(given['entering']!.plays).toHaveLength(2);
    expect(given['entering']!.landing).toBe(first);
  });

  test('is never given to a card without entrance', () => {
    const w = setup();
    cover(w, 'a', 'plain');
    expect(given['plain']).toBeDefined();
    expect(given['plain']!.landing).toBeUndefined();
    act(() => { w.landings.open('p1'); });
    expect(given['plain']!.landing).toBeUndefined();
  });

  test('is not given for another card\'s play', () => {
    const w = setup();
    act(() => { w.store.add([play('a', 'entering')]); });
    cover(w, 'b', 'plain');
    expect(given['entering']!.landing).toBeUndefined();
  });
});

describe('EffectProps.holdLandings', () => {
  test('true stops a landing from starting on the post, false lets it', () => {
    const w = setup();
    act(() => { w.store.add([play('a', 'entering')]); });
    act(() => { given['entering']!.holdLandings(true); });
    act(() => { w.landings.framed('p1', true); });
    act(() => { w.store.add([play('b', 'plain')], { arrived: true }); });
    expect(w.landings.state('p1').run).toBeNull();
    act(() => { given['entering']!.holdLandings(false); });
    expect(w.landings.state('p1').run?.play).toBe('b');
  });

  test('is the same function from one render to the next', () => {
    const w = setup();
    act(() => { w.store.add([play('a', 'entering')]); });
    const first = given['entering']!.holdLandings;
    act(() => { w.store.add([play('b', 'entering')]); });
    expect(given['entering']!.plays).toHaveLength(2);
    expect(given['entering']!.holdLandings).toBe(first);
  });

  test('an unmount releases the hold', () => {
    const w = setup();
    act(() => { w.store.add([play('a', 'entering')]); });
    act(() => { given['entering']!.holdLandings(true); });
    act(() => { w.landings.framed('p1', true); });
    act(() => { w.store.add([play('b', 'plain')], { arrived: true }); });
    expect(w.landings.state('p1').run).toBeNull();
    act(() => { w.view.unmount(); });
    // The host was left by the unmount of nothing here (it joined by hand), so the store itself says the hold is gone.
    expect(w.landings.state('p1').run?.play).toBe('b');
  });

  test('in a moment it does nothing', () => {
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    landings.framed('p1', true);
    const moment: PlayMoment = { version: post, layers: [{ act: play('a', 'entering'), state: null }], above: [], recorded: true, at: '2026-10-29T12:00:01.000Z' };
    render(<KayfaProvider value={kayfa()}><CueProvider memory={null}><MomentEffects moment={moment} place="thread" nameOf={() => 'x'} onView={() => {}}><span>words</span></MomentEffects></CueProvider></KayfaProvider>);
    expect(given['entering']).toBeDefined();
    act(() => { given['entering']!.holdLandings(true); });
    act(() => { store.add([play('b', 'plain')], { arrived: true }); });
    expect(landings.state('p1').run?.play).toBe('b');
    expect(given['entering']!.landing).toBeUndefined();
  });
});

describe('a folding card with entrance', () => {
  function Row({ store, on }: { readonly store: Plays; readonly on: (open: boolean | undefined) => void }) {
    const article = useRef<HTMLElement>(null);
    const fold = useRowFolding({ plays: store, actId: 'p1', eligible: true, now: Date.parse(T0) + 60_000, cards, article });
    on(fold.rowFold?.open);
    return <article ref={article} />;
  }
  test('has fold.open true at covered and false at opened', () => {
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    let open: boolean | undefined;
    render(<KayfaProvider value={kayfa()}><Row store={store} on={(o) => { open = o; }} /></KayfaProvider>);
    act(() => { store.add([play('a', 'foldenter')], { arrived: true }); });
    /* Withheld, the play still has its row open and its bar drawn, so a moment's row never loses its bar for its first frames (its marks unmounting closes the Lens). */
    expect(open).toBe(true);
    act(() => { landings.framed('p1', true); });
    act(() => { landings.shut('p1'); });
    expect(open).toBe(true);
    act(() => { landings.open('p1'); });
    expect(open).toBe(false);
  });
  test('a card with foldsRow alone is shut at covered', () => {
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    let open: boolean | undefined;
    const alone = [look('foldenter', { foldsRow: true })];
    function R() { const article = useRef<HTMLElement>(null); open = useRowFolding({ plays: store, actId: 'p1', eligible: true, now: Date.parse(T0) + 60_000, cards: alone, article }).rowFold?.open; return <article ref={article} />; }
    render(<KayfaProvider value={kayfa()}><R /></KayfaProvider>);
    act(() => { store.add([play('a', 'foldenter')], { arrived: true }); });
    act(() => { landings.framed('p1', true); });
    act(() => { landings.shut('p1'); });
    expect(open).toBe(false);
  });
});

describe('an entrance behind a cover is owed', () => {
  /** The post is drawn under a cover that `setCovered` shuts and opens. */
  function covered(start: boolean) {
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    store.add([post]);
    const tree = (c: boolean) => (
      <KayfaProvider value={kayfa()}><PlayerProvider api={kayfa().api}><LensProvider><CoveredCtx.Provider value={c}>
        <PostEffects plays={store} post={post} place="thread" nameOf={() => 'x'}><span>words</span></PostEffects>
      </CoveredCtx.Provider></LensProvider></PlayerProvider></KayfaProvider>
    );
    const view = render(tree(start));
    const setCovered = (c: boolean) => { act(() => { view.rerender(tree(c)); }); };
    return { store, landings, setCovered };
  }
  /** One frame, where the effect's `frame` event comes from the animation frame or its fallback timer. */
  const frames = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 150)); }); };
  /** A live play whose run goes on to `opened`. */
  const reachOpened = (w: ReturnType<typeof covered>, id: string, card: string) => {
    act(() => { w.store.add([play(id, card)], { arrived: true }); });
    act(() => { w.landings.framed('p1', true); });
    act(() => { w.landings.shut('p1'); });
    act(() => { w.landings.open('p1'); });
  };

  test('a run that reaches opened while the post is covered gives no landing', () => {
    const w = covered(true);
    reachOpened(w, 'a', 'entering');
    expect(given['entering']!.landing).toBeUndefined();
  });

  test('with nothing owed it asks for no frame, so a post at rest wakes nothing', () => {
    const asked = vi.spyOn(window, 'requestAnimationFrame');
    const w = covered(false);
    act(() => { w.store.add([play('a', 'entering')]); });
    expect(given['entering'], 'the effect is drawn').toBeDefined();
    expect(asked).not.toHaveBeenCalled();
    asked.mockRestore();
  });

  test('opening the cover gives the owed play opened', () => {
    const w = covered(true);
    reachOpened(w, 'a', 'entering');
    w.setCovered(false);
    expect(given['entering']!.landing).toEqual({ play: 'a', phase: 'opened' });
  });

  test('two owed plays are given one after the other, oldest first', async () => {
    const w = covered(true);
    reachOpened(w, 'a', 'entering');
    act(() => { w.landings.done('p1'); });
    reachOpened(w, 'b', 'entering');
    act(() => { w.landings.done('p1'); });
    w.setCovered(false);
    expect(given['entering']!.landing).toEqual({ play: 'a', phase: 'opened' });
    await frames();
    await frames();
    await frames();
    expect(seen['entering']!.filter((l) => l?.endsWith(':opened'))).toEqual(['a:opened', 'b:opened']);
    expect(given['entering']!.landing).toBeUndefined();
  });

  test('a play gone before the cover opens is never given', async () => {
    const w = covered(true);
    reachOpened(w, 'a', 'entering');
    act(() => { w.landings.done('p1'); });
    reachOpened(w, 'b', 'entering');
    act(() => { w.landings.done('p1'); });
    act(() => { w.store.setEnded(['a']); });
    expect(given['entering']!.plays.map((p) => p.id)).toEqual(['b']);
    w.setCovered(false);
    await frames();
    await frames();
    expect(seen['entering']!.filter((l) => l?.endsWith(':opened'))).toEqual(['b:opened']);
  });

  test('an effect that holds on seeing an owed opened keeps the next owed play waiting until it lets go', async () => {
    const w = covered(true);
    reachOpened(w, 'a', 'entering');
    act(() => { w.landings.done('p1'); });
    reachOpened(w, 'b', 'entering');
    act(() => { w.landings.done('p1'); });
    w.setCovered(false);
    expect(given['entering']!.landing).toEqual({ play: 'a', phase: 'opened' });
    act(() => { given['entering']!.holdLandings(true); });
    await frames();
    await frames();
    expect(seen['entering']!.filter((l) => l?.endsWith(':opened'))).toEqual(['a:opened']);
    act(() => { given['entering']!.holdLandings(false); });
    expect(given['entering']!.landing).toEqual({ play: 'b', phase: 'opened' });
    await frames();
    await frames();
    expect(seen['entering']!.filter((l) => l?.endsWith(':opened'))).toEqual(['a:opened', 'b:opened']);
  });

  test('a live run that reaches opened while an owed play is being given is owed behind it, never lost', async () => {
    const w = covered(true);
    reachOpened(w, 'a', 'entering');
    act(() => { w.landings.done('p1'); });
    w.setCovered(false);
    expect(given['entering']!.landing).toEqual({ play: 'a', phase: 'opened' });
    /* B opens uncovered while A is still being given, and its run is over before A's frame ends. */
    reachOpened(w, 'b', 'entering');
    act(() => { w.landings.done('p1'); });
    await frames();
    await frames();
    await frames();
    expect(seen['entering']!.filter((l) => l?.endsWith(':opened'))).toEqual(['a:opened', 'b:opened']);
  });

  test('a live run given opened uncovered is not owed again when the cover shuts while it is still opened', async () => {
    const w = covered(false);
    reachOpened(w, 'a', 'entering');
    expect(given['entering']!.landing).toEqual({ play: 'a', phase: 'opened' });
    w.setCovered(true);
    w.setCovered(false);
    act(() => { w.landings.done('p1'); });
    await frames();
    await frames();
    expect(seen['entering']!.filter((l) => l?.endsWith(':opened'))).toEqual(['a:opened']);
  });

  test('an owed play whose run is still at opened when it has been given is not given again by the live run', async () => {
    const w = covered(true);
    reachOpened(w, 'a', 'entering');
    w.setCovered(false);
    await frames();
    await frames();
    expect(seen['entering']!.filter((l) => l?.endsWith(':opened'))).toEqual(['a:opened']);
    /* Its beat was given for its frame and is over, though the run still stands at opened. */
    expect(given['entering']!.landing).toBeUndefined();
  });

  test('a foldsRow entrance card under a shut cover is given opened at once', () => {
    const w = covered(true);
    reachOpened(w, 'a', 'foldenter');
    expect(given['foldenter']!.landing).toEqual({ play: 'a', phase: 'opened' });
  });
});
