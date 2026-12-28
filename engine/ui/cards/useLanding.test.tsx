/**
 * What a post draws while a play of it is withheld (`useLanding.ts`): `drawnNow` keeps the plays' identity when nothing is withheld, and `PostEffects`,
 * the post's marks and its row's fold leave a withheld play out until its landing has shut. The cards are the engine's own test cards, never an instance's.
 */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useRef } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { Act } from '../data/api.ts';
import { PlayerProvider } from '../player.tsx';
import { createMine } from '../reactions/mine.ts';
import { useRowFolding } from '../thread/fold.tsx';
import { createTallies } from '../thread/tallies.ts';
import { buildWorld, testInstance } from '../test-world.tsx';
import { PostEffects } from './Effects.tsx';
import { LensProvider } from './Lens.tsx';
import { PostMarks } from './Marks.tsx';
import { createPlays, type Plays } from './plays.ts';
import { landingsOf } from './landings.ts';
import type { CardUi, EffectProps } from './types.ts';
import { drawnNow, usePostLanding } from './useLanding.ts';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once, as the store of landings says of a post with no host (landings.ts): this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

const rules = (key: string): CardRules => ({
  key, name: key, alignment: 'sweet', rarity: 'common', reaches: ['post'], stack: 3, playPrice: () => 0, validateConfig: (c: unknown) => ok(c), lasts: { unit: 'day', count: 1 },
  canApply: (t, e, _config, now) => landsOn({ key, reaches: ['post'] }, t, e, now),
});
const instance: Instance = { ...testInstance, cards: [rules('fab'), rules('folder'), rules('curtain'), rules('arrival'), rules('signed')] };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const look = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, ...extra });
const wrap = ({ children }: EffectProps): ReactNode => <div data-kb-wrap="fab">{children}</div>;
const cards = [look('fab', { Effect: wrap }), look('folder', { foldsRow: true }), look('curtain', { foldsRow: true, entrance: true }), look('arrival', { entrance: true }), look('signed', { Effect: ({ plays, children }) => <div data-handed={plays[0]!.handedOut ?? 0}>{children}</div> })];

const T0 = '2026-10-29T12:00:00.000Z';
const post: Act = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: T0, payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null };
const play = (id: string, card = 'fab'): Act => ({ id, character: 'c9', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: '2026-10-29T12:00:01.000Z', payload: { card, layer: 1, message: '', config: {} }, currentPayload: {}, editedAt: null, shownEditedAt: null });

afterEach(cleanup);

describe('drawnNow', () => {
  const plays = (ids: string[]) => ids.map((id) => ({ id })) as never;
  test('is its argument itself when nothing is withheld, or none of the plays is', () => {
    const list = plays(['a', 'b']);
    expect(drawnNow(list, new Set())).toBe(list);
    expect(drawnNow(list, new Set(['z']))).toBe(list);
  });
  test('leaves out the withheld plays', () => {
    expect(drawnNow(plays(['a', 'b']), new Set(['a'])).map((p) => p.id)).toEqual(['b']);
  });
});

describe('usePostLanding', () => {
  test('is the post\'s state, and the same object until the post changes', () => {
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    const { result } = renderHook(() => usePostLanding(store, 'p1'));
    const first = result.current;
    expect(first.withheld.size).toBe(0);
    act(() => { landings.arrive({ play: 'x', home: 'p1', beyond: false }); });
    expect(result.current.withheld.has('x')).toBe(true);
    expect(result.current).not.toBe(first);
  });
});

/** The post drawn over a store whose host is joined by hand and not framed, so what arrives live is withheld. */
function setup(extra?: (store: Plays) => ReactNode) {
  const fake = buildWorld({}, instance);
  const kayfa = { api: fake, instance, ui: { cards, glass: {} }, settings: {} } as unknown as Kayfa;
  const store = createPlays();
  const landings = landingsOf(store);
  landings.join('p1', { homes: [], rank: 0 });
  store.add([post]);
  const shown = render(
    <KayfaProvider value={kayfa}><PlayerProvider api={fake}><LensProvider>
      <PostEffects plays={store} post={post} place="thread" nameOf={() => 'x'}><span>words</span></PostEffects>
      {extra?.(store)}
    </LensProvider></PlayerProvider></KayfaProvider>,
  );
  return { store, landings, wrapped: () => shown.container.querySelector('[data-kb-wrap="fab"]') !== null };
}

describe('a post with a withheld play', () => {
  test('PostEffects draws the words without the play\'s effect, and with it after shut', () => {
    const w = setup();
    expect(w.wrapped()).toBe(false);
    act(() => { w.store.add([play('a')], { arrived: true }); });
    expect(w.landings.state('p1').withheld.has('a')).toBe(true);
    expect(w.wrapped()).toBe(false);
    act(() => { w.landings.framed('p1', true); w.landings.shut('p1'); });
    expect(w.wrapped()).toBe(true);
  });

  test('a card that hands casts back counts one once it has landed, and not as it arrives', () => {
    const w = setup();
    const handed = () => document.querySelector('[data-handed]')?.getAttribute('data-handed');
    act(() => { w.store.add([play('s', 'signed')]); });
    expect(handed()).toBe('0');
    const cast = play('a');
    act(() => { w.store.add([{ ...cast, payload: { ...cast.payload, handedBack: { by: 's', card: 'signed' } } }], { arrived: true }); });
    expect(handed()).toBe('0');
    act(() => { w.landings.framed('p1', true); w.landings.shut('p1'); });
    expect(handed()).toBe('1');
  });

  test('a play that was read is drawn at once', () => {
    const w = setup();
    act(() => { w.store.add([play('a')]); });
    expect(w.wrapped()).toBe(true);
  });

  test('the post\'s marks leave the play out until shut', () => {
    const w = setup((store) => <PostMarks post="p1" plays={store} to={null} nameOf={() => 'x'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} onSpin={() => {}} />);
    const marks = () => document.querySelectorAll('.kb-mark').length;
    act(() => { w.store.add([play('a')], { arrived: true }); });
    expect(marks()).toBe(0);
    act(() => { w.landings.framed('p1', true); w.landings.shut('p1'); });
    expect(marks()).toBeGreaterThan(0);
  });
});

describe('a row with a withheld play', () => {
  function Row({ store, on, onFolded }: { readonly store: Plays; readonly on: (folding: boolean) => void; readonly onFolded?: (folded: boolean) => void }) {
    const article = useRef<HTMLElement>(null);
    const row = useRowFolding({ plays: store, actId: 'p1', eligible: true, now: Date.parse(T0) + 60_000, cards, article });
    on(row.folding);
    onFolded?.(row.folded);
    return <article ref={article} />;
  }
  test('a fold waits for shut', () => {
    const fake = buildWorld({}, instance);
    const kayfa = { api: fake, instance, ui: { cards, glass: {} }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    let folding = false;
    render(<KayfaProvider value={kayfa}><Row store={store} on={(f) => { folding = f; }} /></KayfaProvider>);
    act(() => { store.add([play('a', 'folder')], { arrived: true }); });
    expect(folding).toBe(false);
    act(() => { landings.framed('p1', true); landings.shut('p1'); });
    expect(folding).toBe(true);
  });
  /* The moment's row replays a landing, and its play is withheld for a frame or two; a bar that dropped and came back would unmount its MarkStrip, whose cleanup closes the Lens and the moment with it (fold.spec.ts, "As it landed"). */
  test('a card that folds the row and draws its own entrance counts while withheld, so its bar is there before shut', () => {
    const fake = buildWorld({}, instance);
    const kayfa = { api: fake, instance, ui: { cards, glass: {} }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    let folding = false;
    render(<KayfaProvider value={kayfa}><Row store={store} on={(f) => { folding = f; }} /></KayfaProvider>);
    act(() => { store.add([play('a', 'curtain')], { arrived: true }); });
    expect([...landings.state('p1').withheld]).toEqual(['a']);
    expect(folding).toBe(true);
  });
  test('a card with its own entrance that does not fold the row leaves the row neither folding nor held while withheld', () => {
    const fake = buildWorld({}, instance);
    const kayfa = { api: fake, instance, ui: { cards, glass: {} }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    let folding = true;
    let folded = true;
    render(<KayfaProvider value={kayfa}><Row store={store} on={(f) => { folding = f; }} onFolded={(f) => { folded = f; }} /></KayfaProvider>);
    act(() => { store.add([play('a', 'arrival')], { arrived: true }); });
    expect([...landings.state('p1').withheld]).toEqual(['a']);
    expect(folding).toBe(false);
    expect(folded).toBe(false);
  });
  test('a card that folds the row without an entrance still does not fold while withheld', () => {
    const fake = buildWorld({}, instance);
    const kayfa = { api: fake, instance, ui: { cards, glass: {} }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    const landings = landingsOf(store);
    landings.join('p1', { homes: [], rank: 0 });
    let folding = false;
    render(<KayfaProvider value={kayfa}><Row store={store} on={(f) => { folding = f; }} /></KayfaProvider>);
    act(() => { store.add([play('a', 'folder')], { arrived: true }); });
    expect([...landings.state('p1').withheld]).toEqual(['a']);
    expect(folding).toBe(false);
  });
});
