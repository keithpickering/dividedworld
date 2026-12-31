/**
 * How a post's effects nest (`PostEffects`): each card's wraps the ones played before it, so the latest is outermost, except a card that
 * writes, which is innermost of all (its tail is the words' next sibling), a card with `CardUi.beneath`, which nests inside every card without
 * it, and a takeover, which is outermost. The cards are the engine's own
 * test cards, never an instance's.
 */
import { act, render, waitFor } from '@testing-library/react';
import { BbCode } from '../bbcode/render.tsx';
import { RouterProvider } from '../router.tsx';
import { lazy, useEffect, useState, type ReactNode } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { fakeSound } from '../audio/test-sound.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import type { SoundSlot } from '../audio/types.ts';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { Act, PlayMoment, Rewind } from '../data/api.ts';
import { PlayerProvider } from '../player.tsx';
import { buildWorld, renderIn, testGlass, testInstance } from '../test-world.tsx';
import { createClaims } from './claims.ts';
import { useCovers } from './obscure.ts';
import { MomentEffects, nestOrder, PostEffects, VersionEffects } from './Effects.tsx';
import { CueProvider } from './Cue.tsx';
import { LensProvider, useLensStore } from './Lens.tsx';
import { CoveredCtx, RowCoverCtx, type RowCover } from '../thread/cover.tsx';
import { RowFoldCtx } from '../thread/fold.tsx';
import { RowFillCtx } from '../thread/fill.tsx';
import { PlayProvider, usePlay, type PlayTarget } from './play.tsx';
import { createPlays, hydrate, playOf } from './plays.ts';
import { createTallies, type Tallies } from '../thread/tallies.ts';
import type { CardUi, EffectProps, Obscured, Written } from './types.ts';

/* Every rank a post's registry hands an effect, as `claims.at(key, rank)` is called: the rank an effect really receives. */
const handed = vi.hoisted(() => ({ ranks: new Map<string, number>() }));
vi.mock('./claims.ts', async (original) => {
  const real = await original<typeof import('./claims.ts')>();
  return { ...real, createClaims: () => { const claims = real.createClaims(); return { at: (key: string, rank: number) => { handed.ranks.set(key, rank); return claims.at(key, rank); } }; } };
});

const rules = (key: string, extra: Partial<CardRules> = {}): CardRules => ({
  key, name: key, alignment: 'pepperoni', rarity: 'common', reaches: ['post'], playPrice: () => 0, validateConfig: (c: unknown) => ok(c),
  canApply: (t, e, _config, now) => landsOn({ key, reaches: ['post'] }, t, e, now),
  ...extra,
});
const KEYS = ['one', 'two', 'three'];
/* A card that writes: its rules have `writes`, and its effect draws a tail after the words. */
const WRITES: CardRules['writes'] = { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] }) };
const WRITERS = ['scribe', 'typer'];
const instance: Instance = {
  ...testInstance,
  cards: [...KEYS.map((k) => rules(k)), ...WRITERS.map((k) => rules(k, { writes: WRITES, stack: 2 })), rules('beacon', { reaches: ['thread'] }), rules('comp'), rules('folder', { reaches: ['post', 'thread'] })],
};
const at = '2026-10-29T12:00:00.000Z';
/** A play, its layer and time ordering it after the ones before in `played`. */
const play = (card: string, n: number): Act => ({
  id: `play-${card}`, character: 'c9', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: `2026-10-29T12:00:0${n}.000Z`,
  payload: { card, message: '', config: {}, layer: n }, currentPayload: {}, editedAt: null, shownEditedAt: null,
});
const words: Act = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: at, payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null };
const wrap = (key: string) => ({ children }: EffectProps): ReactNode => <div data-kb-wrap={key}>{children}</div>;
const ui = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect: wrap(key), ...extra });

const tails = (key: string) => ({ children }: EffectProps): ReactNode => <>{children}<span data-kb-tail={key} /></>;
const writer = (key: string, extra: Partial<CardUi> = {}): CardUi => ui(key, { Effect: tails(key), ...extra });

/** The cards' wraps from the outside in, as the page nests them. */
function nesting(cards: CardUi[], played: string[], rowOrder?: readonly string[]): string[] {
  const kayfa = { api: buildWorld({}, instance), instance, ui: { cards, glass: {}, ...(rowOrder ? { rowOrder } : {}) }, settings: {} } as unknown as Kayfa;
  const store = createPlays();
  store.add(played.map((c, i) => play(c, i + 1)));
  const { container } = render(<KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></PlayerProvider></KayfaProvider>);
  const out: string[] = [];
  for (let el = container.querySelector('[data-kb-wrap]'); el; el = el.querySelector(':scope > [data-kb-wrap]')) out.push(el.getAttribute('data-kb-wrap')!);
  return out;
}

describe('how effects nest', () => {
  test('in play order, the latest outermost, where no card is beneath', () => {
    expect(nesting([ui('one'), ui('two')], ['one', 'two'])).toEqual(['two', 'one']);
  });

  test('a beneath card nests inside a later card without it', () => {
    expect(nesting([ui('one', { beneath: true }), ui('two')], ['one', 'two'])).toEqual(['two', 'one']);
  });

  test('a beneath card played last is still innermost', () => {
    expect(nesting([ui('one'), ui('two', { beneath: true })], ['one', 'two'])).toEqual(['one', 'two']);
  });

  test('among several beneath cards, play order holds, under every card without it', () => {
    expect(nesting([ui('one', { beneath: true }), ui('two'), ui('three', { beneath: true })], ['one', 'two', 'three'])).toEqual(['two', 'three', 'one']);
  });

  /*
   * A card that draws the post's reactions stands in for the reactions row, which the engine draws outside every effect's words: nested inside another card, its reactions would be
   * inside that card's words, and a card that makes its words inert while they are covered (Whoops!'s ink) would leave reactions drawn over the ink that take no press.
   */
  test('a card that draws the reactions is outside every other card of the rest, whatever the play order', () => {
    const cards = [ui('loose', { drawsReactions: true }), ui('two'), ui('three', { beneath: true })];
    expect(nesting(cards, ['loose', 'two', 'three'])).toEqual(['loose', 'two', 'three']);
    expect(nesting(cards, ['two', 'loose', 'three'])).toEqual(['loose', 'two', 'three']);
  });

  test('a card that draws the reactions is still inside a takeover and a card that covers the row', () => {
    const cards = [ui('loose', { drawsReactions: true }), ui('two'), ui('over', { takeover: true }), ui('cover', { coversRow: true })];
    expect(nesting(cards, ['over', 'cover', 'two', 'loose'])).toEqual(['cover', 'over', 'loose', 'two']);
  });

  test('a takeover is outermost whatever else is beneath it', () => {
    expect(nesting([ui('one', { takeover: true }), ui('two', { beneath: true }), ui('three')], ['one', 'two', 'three'])).toEqual(['one', 'three', 'two']);
  });

  test('a card that covers the row is outside a takeover and outside a card played after it', () => {
    expect(nesting([ui('one', { coversRow: true }), ui('two'), ui('three', { takeover: true })], ['one', 'two', 'three'])).toEqual(['one', 'three', 'two']);
  });
});

describe('the row\'s layers nest in the instance\'s order (InstanceUi.rowOrder)', () => {
  /* Ranked outermost first: a cover, a fill, a cover inside it. */
  const layers = [ui('one', { coversRow: true }), ui('two', { fillsRow: true }), ui('three', { coversRow: true }), ui('plain')];
  const order = ['one', 'two', 'three'];
  const KEY = new Set<string>();

  test('nestOrder returns them by rank (innermost first, as they are wrapped), however they were played', () => {
    const played = [{ key: 'two' }, { key: 'three' }, { key: 'plain' }, { key: 'one' }];
    expect(nestOrder(played, layers, KEY, order).covers.map((c) => c.key)).toEqual(['three', 'two', 'one']);
    expect(nestOrder([...played].reverse(), layers, KEY, order).covers.map((c) => c.key)).toEqual(['three', 'two', 'one']);
  });

  test('a fill is a row layer whatever else it is: neither the rest nor the takeovers hold it', () => {
    const got = nestOrder([{ key: 'two' }, { key: 'plain' }], [ui('two', { fillsRow: true, takeover: true }), ui('plain')], KEY, ['two']);
    expect(got.covers.map((c) => c.key)).toEqual(['two']);
    expect(got.takeovers).toEqual([]);
    expect(got.rest.map((c) => c.key)).toEqual(['plain']);
  });

  test('two plays of one cover stay latest outermost', () => {
    const plays = [{ key: 'one', n: 1 }, { key: 'three', n: 1 }, { key: 'one', n: 2 }];
    expect(nestOrder(plays, layers, KEY, order).covers.map((c) => `${c.key}${c.n}`)).toEqual(['three1', 'one1', 'one2']);
  });

  test('a card the order does not list is outermost, as a latest play was before the order', () => {
    expect(nestOrder([{ key: 'one' }, { key: 'three' }], layers, KEY, ['three']).covers.map((c) => c.key)).toEqual(['three', 'one']);
    expect(nestOrder([{ key: 'three' }, { key: 'one' }], layers, KEY, ['three']).covers.map((c) => c.key)).toEqual(['three', 'one']);
  });

  test('the page nests them by rank where a post has no row: a fill wraps the words as any effect does', () => {
    expect(nesting(layers, ['two', 'three', 'plain', 'one'], order)).toEqual(['one', 'two', 'three', 'plain']);
  });
});

/* ---------------------------------------------------------------------------- a card that writes ---- */

const later = new Date(Date.now() + 3_600_000).toISOString();
/** A play above the post (a thread's), as reach.test.tsx lays one. */
const above = (card: string): Act => ({
  id: `play-${card}`, character: 'c9', kind: 'card', thread: 't1', targetActId: 'p0', seq: null, createdAt: at,
  payload: { card, message: '', config: {}, reach: 'thread', thread: 't1', ends: later }, currentPayload: {}, editedAt: null, shownEditedAt: null,
});
const kayfaOf = (cards: CardUi[]) => ({ api: buildWorld({}, instance), instance, ui: { cards, glass: testGlass }, settings: {} } as unknown as Kayfa);
/** The wraps from an element outward (innermost first). */
const outward = (from: Element | null): string[] => {
  const out: string[] = [];
  for (let el = from; el; el = el.parentElement) if (el.getAttribute('data-kb-wrap')) out.push(el.getAttribute('data-kb-wrap')!);
  return out;
};
/** The `data-kb-tail` keys that follow the words as siblings, in order. */
const tailsAfter = (words: Element): string[] => {
  const out: string[] = [];
  for (let el = words.nextElementSibling; el && el.hasAttribute('data-kb-tail'); el = el.nextElementSibling) out.push(el.getAttribute('data-kb-tail')!);
  return out;
};
function drawn(cards: CardUi[], played: (string | Act)[], more?: ReactNode, fold: { open: boolean; toggle: () => void; moves: boolean } | null = null) {
  const kayfa = kayfaOf(cards);
  const store = createPlays();
  store.add(played.map((c, i) => (typeof c === 'string' ? play(c, i + 1) : c)));
  const view = render(<KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PlayProvider><RowFoldCtx.Provider value={fold}><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></RowFoldCtx.Provider>{more}</PlayProvider></PlayerProvider></KayfaProvider>);
  return { ...view, words: view.container.querySelector('[data-kb-words]')! };
}

describe('a card that redraws the words nests innermost (CardUi.redraws)', () => {
  const cards = [ui('one', { beneath: true }), ui('two'), ui('three', { takeover: true }), writer('scribe'), ui('typist', { redraws: true })];
  const names = (list: readonly { readonly key: string }[]) => list.map((c) => c.key);
  test('nestOrder holds it in a group of its own, first or last in play order, apart from every other group', () => {
    for (const order of [['typist', 'one', 'two', 'scribe', 'three'], ['one', 'two', 'scribe', 'three', 'typist']]) {
      const got = nestOrder(order.map((key) => ({ key })), cards, new Set(['scribe']));
      expect(names(got.redraws)).toEqual(['typist']);
      expect(names(got.writing)).toEqual(['scribe']);
      expect(names(got.rest)).toEqual(['one', 'two']);
      expect(names(got.takeovers)).toEqual(['three']);
    }
  });
  test('only on the post\'s own reach: a character-reach play of it is no redrawer', () => {
    const got = nestOrder([{ key: 'typist', reach: 'character' as const }], cards, new Set(['scribe']));
    expect(got.redraws).toEqual([]);
    expect(names(got.rest)).toEqual(['typist']);
  });
  test('two redrawing cards nest in play order', () => {
    const two = [ui('a', { redraws: true }), ui('b', { redraws: true })];
    expect(names(nestOrder([{ key: 'b' }, { key: 'a' }], two, new Set()).redraws)).toEqual(['b', 'a']);
  });
  test('mounted, the typist is the words\' innermost wrap, inside the writing card\'s tail and every other card', () => {
    const { words } = drawn(cards, ['typist', 'one', 'two', 'scribe']);
    expect(tailsAfter(words.parentElement!)).toEqual(['scribe']);
    expect(outward(words)).toEqual(['typist', 'one', 'two']);
  });
});

describe('an effect is given redrawn while a redrawer holds the post (EffectProps.redrawn)', () => {
  const seen: Record<string, boolean | undefined> = {};
  const Spy = (key: string) => function Spy({ children, redrawn }: EffectProps): ReactNode { seen[key] = redrawn; return <div data-kb-wrap={key}>{children}</div>; };
  const cards = [ui('typist', { redraws: true, Effect: Spy('typist') }), ui('two', { Effect: Spy('two') })];
  const mount = (store: ReturnType<typeof createPlays>) => {
    const kayfa = kayfaOf(cards);
    return <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></PlayerProvider></KayfaProvider>;
  };
  test('the other card has it until the play is released, and the redrawer never does', () => {
    for (const k of Object.keys(seen)) delete seen[k];
    const store = createPlays();
    store.add([play('typist', 1), play('two', 2)]);
    const view = render(mount(store));
    expect(seen['two']).toBe(true);
    expect(seen['typist']).toBeUndefined();
    act(() => { store.setReleased(['play-typist']); });
    view.rerender(mount(store));
    expect(seen['two']).toBeUndefined();
    expect(seen['typist']).toBeUndefined();
  });
  test('with no redrawing play on the post it is never given', () => {
    for (const k of Object.keys(seen)) delete seen[k];
    const store = createPlays();
    store.add([play('two', 1)]);
    render(mount(store));
    expect(seen['two']).toBeUndefined();
  });
  test('a redrawing play on the character\'s reach holds no post: the other card is not given it', () => {
    for (const k of Object.keys(seen)) delete seen[k];
    const store = createPlays();
    store.add([above('typist'), play('two', 2)]);
    render(mount(store));
    expect(seen['two']).toBeUndefined();
  });
  test('a moment releases nothing, so the redrawer\'s play in it gives the other card redrawn and never the redrawer', () => {
    for (const k of Object.keys(seen)) delete seen[k];
    const kayfa = kayfaOf(cards);
    const moment: PlayMoment = { version: words, layers: [{ act: play('typist', 1), state: null }, { act: play('two', 2), state: null }], above: [], recorded: true, at: play('two', 2).createdAt };
    render(<KayfaProvider value={kayfa}><CueProvider memory={null}><MomentEffects moment={moment} place="thread" nameOf={() => 'x'} onView={() => {}}><span data-kb-words>hi</span></MomentEffects></CueProvider></KayfaProvider>);
    expect(seen['two']).toBe(true);
    expect(seen['typist']).toBeUndefined();
  });
});

describe('a card names the sounds its effect may play', () => {
  afterEach(() => { resetSound(); });
  const slot = (key: string): SoundSlot => ({ key, src: `/${key}.mp3`, bus: 'game', caption: key, captionKind: 'incidental' });
  const setup = (sounds?: readonly string[]) => {
    const { fetched } = fakeSound();
    setSoundPreference({ gameSound: 'on', gameVolume: 100, interfaceSound: 'off', interfaceVolume: 100, captions: 'important' });
    let open!: () => void;
    const gate = new Promise<void>((resolve) => { open = resolve; });
    const Effect = lazy(async () => { await gate; return { default: wrap('late') }; });
    const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('one', { Effect, ...(sounds ? { sounds } : {}) })], glass: testGlass, sounds: { slots: [slot('x.one'), slot('x.two')] } }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    store.add([play('one', 1)]);
    const view = render(<KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></PlayerProvider></KayfaProvider>);
    return { fetched, open, view };
  };

  test('a post wearing the card fetches its sounds before the effect\'s code has loaded, and no others', async () => {
    const { fetched, open, view } = setup(['x.one']);
    expect(view.container.querySelector('[data-kb-wrap="late"]')).toBeNull();
    expect(fetched.mock.calls.map((c) => c[0])).toEqual(['/x.one.mp3']);
    await act(async () => { open(); await Promise.resolve(); });
    await waitFor(() => expect(view.container.querySelector('[data-kb-wrap="late"]')).not.toBeNull());
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  test('a card that names no sounds fetches none', async () => {
    const { fetched, open } = setup();
    await act(async () => { open(); await Promise.resolve(); });
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('a card that writes nests innermost', () => {
  test('played last, it is innermost: the tail is the words\' next sibling', () => {
    const { words } = drawn([ui('one'), writer('scribe')], ['one', 'scribe']);
    expect(tailsAfter(words)).toEqual(['scribe']);
    expect(outward(words)).toEqual(['one']);
  });

  test('it is inside a beneath card played before it and one played after it', () => {
    const { words } = drawn([ui('one', { beneath: true }), writer('scribe'), ui('two', { beneath: true })], ['one', 'scribe', 'two']);
    expect(tailsAfter(words)).toEqual(['scribe']);
    expect(outward(words)).toEqual(['one', 'two']);
  });

  test('a takeover is outside it', () => {
    const { words } = drawn([ui('one'), writer('scribe'), ui('three', { takeover: true })], ['one', 'scribe', 'three']);
    expect(tailsAfter(words)).toEqual(['scribe']);
    expect(outward(words)).toEqual(['one', 'three']);
    expect(words.parentElement!.closest('[data-kb-wrap="three"]')).not.toBeNull();
  });

  test('a card that writes and takes over is a takeover: outermost, around the cards without it', () => {
    const { words } = drawn([writer('scribe', { takeover: true }), ui('one')], ['scribe', 'one']);
    expect(outward(words)).toEqual(['one']);
    expect(tailsAfter(words)).toEqual([]);
    expect(words.closest('[data-kb-wrap="one"]')!.nextElementSibling?.getAttribute('data-kb-tail')).toBe('scribe');
  });

  test('two cards that write keep their play order, both inside every other card', () => {
    const { words } = drawn([writer('scribe'), ui('one'), writer('typer')], ['scribe', 'one', 'typer']);
    expect(tailsAfter(words)).toEqual(['scribe', 'typer']);
    expect(outward(words)).toEqual(['one']);
  });

  test('it is inside the effect of a play above the post (a thread\'s)', () => {
    const { words } = drawn([ui('beacon'), writer('scribe')], [above('beacon'), 'scribe']);
    expect(tailsAfter(words)).toEqual(['scribe']);
    expect(outward(words)).toEqual(['beacon']);
  });

  test('the ranks the effects are given ascend from the innermost out, in the new order', () => {
    const claimed: Record<string, EffectProps['ink']> = {};
    const Claimer = (key: string, tail: boolean) => function Claimer({ ink, children }: EffectProps): ReactNode {
      useEffect(() => ink.claim(() => true), [ink]);
      claimed[key] = ink;
      return tail ? <>{children}<span data-kb-tail={key} /></> : <div data-kb-wrap={key}>{children}</div>;
    };
    handed.ranks.clear();
    /* Played one, scribe, two, three; from the innermost out the order is scribe (it writes), two (beneath), one (plain), three (a takeover). */
    drawn([ui('one', { Effect: Claimer('one', false) }), ui('scribe', { Effect: Claimer('scribe', true) }), ui('two', { beneath: true, Effect: Claimer('two', false) }), ui('three', { takeover: true, Effect: Claimer('three', false) })], ['one', 'scribe', 'two', 'three']);
    /* The ranks each effect is given: consecutive from 0, ascending from the innermost out. */
    expect(Object.fromEntries(handed.ranks)).toEqual({ 'post:scribe': 0, 'post:two': 1, 'post:one': 2, 'post:three': 3 });
    /* An all-claiming hit test is on top only for the outermost, whose rank is the highest. */
    expect(Object.entries(claimed).filter(([, ink]) => ink.topAt(0, 0)).map(([key]) => key)).toEqual(['three']);
  });

  test('with a compose open on the post, the tail is inside the compose\'s body, next to the words, and the other cards are outside it', async () => {
    const Open = ({ target }: { readonly target: PlayTarget }) => {
      const p = usePlay();
      useEffect(() => { p?.openCompose('comp', target); }, []);
      return null;
    };
    const target: PlayTarget = { post: words, title: 't', author: 'a', to: '/x', plays: createPlays(), know: async () => {} };
    const comp = ui('comp', { Compose: ({ children }) => <div data-kb-compose-fake>{children}</div> });
    const { words: w, container } = drawn([ui('one'), writer('scribe'), comp], ['one', 'scribe'], <Open target={target} />);
    await vi.waitFor(() => expect(container.querySelector('.kb-compose-body')).not.toBeNull());
    const body = container.querySelector('.kb-compose-body')!;
    expect(body.contains(w)).toBe(true);
    expect(tailsAfter(w)).toEqual(['scribe']);
    expect(w.nextElementSibling!.closest('.kb-compose-body')).toBe(body);
    expect(body.closest('[data-kb-wrap="one"]')).not.toBeNull();
    expect(body.querySelector('[data-kb-wrap="one"]')).toBeNull();
  });
});

describe('the words box (data-kb-words-box)', () => {
  test('holds the words and a writing card\'s wrap, and the other card\'s wrap holds the box', () => {
    const { words } = drawn([ui('one'), writer('scribe')], ['one', 'scribe']);
    const box = words.closest('[data-kb-words-box]')!;
    expect(box).not.toBeNull();
    expect(tailsAfter(words)).toEqual(['scribe']);
    expect(box.contains(words.nextElementSibling)).toBe(true);
    expect(box.closest('[data-kb-wrap="one"]')).not.toBeNull();
    expect(box.querySelector('[data-kb-wrap]')).toBeNull();
  });

  test('a post with no plays has the box', () => {
    const { words } = drawn([ui('one')], []);
    expect(words.parentElement!.hasAttribute('data-kb-words-box')).toBe(true);
  });

  test('with a compose open, the compose\'s body element is the box, one element', async () => {
    const Open = ({ target }: { readonly target: PlayTarget }) => {
      const p = usePlay();
      useEffect(() => { p?.openCompose('comp', target); }, []);
      return null;
    };
    const target: PlayTarget = { post: words, title: 't', author: 'a', to: '/x', plays: createPlays(), know: async () => {} };
    const comp = ui('comp', { Compose: ({ children }) => <div data-kb-compose-fake>{children}</div> });
    const { words: w, container } = drawn([ui('one'), comp], ['one'], <Open target={target} />);
    await vi.waitFor(() => expect(container.querySelector('.kb-compose-body')).not.toBeNull());
    expect(container.querySelectorAll('[data-kb-words-box]')).toHaveLength(1);
    expect(w.parentElement!.hasAttribute('data-kb-words-box')).toBe(true);
    expect(container.querySelector('.kb-compose-body')!.contains(w.parentElement)).toBe(true);
  });
});

describe('a post\'s history version nests the same way', () => {
  const version = (cards: CardUi[], played: string[]) => {
    const kayfa = kayfaOf(cards);
    const plays = played.map((c, i) => playOf(play(c, i + 1))!);
    const written = new Map<string, Written>(plays.map((p) => [p.id, { text: 'x' }]));
    const view = render(<KayfaProvider value={kayfa}><VersionEffects post={words} version="v1" plays={plays} written={written}><span data-kb-words>hi</span></VersionEffects></KayfaProvider>);
    return view.container.querySelector('[data-kb-words]')!;
  };

  test('a card that writes is innermost whatever the play order', () => {
    const w = version([ui('one'), writer('scribe')], ['one', 'scribe']);
    expect(tailsAfter(w)).toEqual(['scribe']);
    expect(outward(w)).toEqual(['one']);
  });

  test('a beneath card is inside a card without it', () => {
    expect(outward(version([ui('one'), ui('two', { beneath: true })], ['one', 'two']))).toEqual(['two', 'one']);
  });

  test('it still gives a writing card still: true and moment: null', () => {
    let got: EffectProps | null = null;
    version([ui('one', { Effect: (props: EffectProps) => { got = props; return <>{props.children}</>; } })], ['one']);
    expect(got).not.toBeNull();
    expect(got!.still).toBe(true);
    expect(got!.moment).toBeNull();
  });

  test('it gives a card with a surface a wall that was never read: nothing covered and no acts', () => {
    const [rules] = testInstance.cards;
    const kayfa = kayfaOf([ui('one', { Effect: (props: EffectProps) => { got = props; return <>{props.children}</>; } })]);
    let got: EffectProps | null = null;
    const slab = { ...rules!, key: 'one', surface: { limitKey: 'one.limit', mostLive: 10, coats: { line: 20, most: 40 } } } as unknown as (typeof testInstance.cards)[number];
    const plays = [playOf(play('one', 1))!];
    render(<KayfaProvider value={{ ...kayfa, instance: { ...kayfa.instance, cards: [slab], settings: { ...testInstance.settings, cardSettings: { ...testInstance.settings.cardSettings, 'one.limit': 100 } } } }}><VersionEffects post={words} version="v1" plays={plays} written={new Map<string, Written>(plays.map((p) => [p.id, { text: 'x' }]))}><span data-kb-words>hi</span></VersionEffects></KayfaProvider>);
    expect(got!.surface).toMatchObject({ covered: 0, acts: null });
  });
});

describe('a history version whose card code is still loading', () => {
  test('says its content area is loading (not merely busy) until the effect lands, then clears it', async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => { open = resolve; });
    const Effect = lazy(async () => { await gate; return { default: wrap('late') }; });
    const kayfa = kayfaOf([ui('one', { Effect })]);
    const plays = [playOf(play('one', 1))!];
    const written = new Map<string, Written>(plays.map((p) => [p.id, { text: 'x' }]));
    const view = render(<KayfaProvider value={kayfa}><div data-kb-content-area><VersionEffects post={words} version="v1" plays={plays} written={written}><span data-kb-words>hi</span></VersionEffects></div></KayfaProvider>);
    const area = view.container.querySelector('[data-kb-content-area]')!;
    expect(area.hasAttribute('data-kb-settling')).toBe(true);
    expect(area.hasAttribute('data-kb-loading')).toBe(true);
    await act(async () => { open(); await Promise.resolve(); });
    await waitFor(() => expect(view.container.querySelector('[data-kb-wrap="late"]')).not.toBeNull());
    await waitFor(() => expect(area.hasAttribute('data-kb-loading')).toBe(false));
  });
});

describe('a history version whose card code did not load (issue #2772)', () => {
  const Gone = lazy<(p: EffectProps) => null>(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://x.test/a.js')));
  const said = (of: string) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const kayfa = kayfaOf([ui('covers', { Effect: Gone, coversWords: true }), ui('plain', { Effect: Gone })]);
    const plays = [playOf(play(of, 1))!];
    const written = new Map<string, Written>(plays.map((p) => [p.id, { text: 'x' }]));
    return render(<KayfaProvider value={kayfa}><div data-kb-content-area><VersionEffects post={words} version="v1" plays={plays} written={written}><span data-kb-words>hi</span></VersionEffects></div></KayfaProvider>);
  };
  afterEach(() => { vi.restoreAllMocks(); });

  test('a card that covers the words covers the version, by its own entry and no other card\'s', async () => {
    expect(await said('covers').findByText("A card on this post didn't load. Reload the page to see the post.")).toBeInTheDocument();
  });

  test('a card that covers nothing leaves the version\'s words', async () => {
    const view = said('plain');
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    expect(view.getByText('hi')).toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Reload' })).toBeNull();
  });
});

describe('a moment whose card code is still loading', () => {
  test('says its content area is loading (not merely busy) until the effect lands, then clears it', async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => { open = resolve; });
    const Effect = lazy(async () => { await gate; return { default: wrap('late-moment') }; });
    const kayfa = kayfaOf([ui('one', { Effect })]);
    const moment: PlayMoment = { version: words, layers: [{ act: play('one', 1), state: null }], above: [], recorded: true, at: play('one', 1).createdAt };
    const view = render(<KayfaProvider value={kayfa}><CueProvider memory={null}><div data-kb-content-area><MomentEffects moment={moment} place="thread" nameOf={() => 'x'} onView={() => {}}><span data-kb-words>hi</span></MomentEffects></div></CueProvider></KayfaProvider>);
    const area = view.container.querySelector('[data-kb-content-area]')!;
    expect(area.hasAttribute('data-kb-settling')).toBe(true);
    expect(area.hasAttribute('data-kb-loading')).toBe(true);
    await act(async () => { open(); await Promise.resolve(); });
    await waitFor(() => expect(view.container.querySelector('[data-kb-wrap="late-moment"]')).not.toBeNull());
    await waitFor(() => expect(area.hasAttribute('data-kb-loading')).toBe(false));
  });
});

describe('a play is handed how many casts name it (the refund outcome)', () => {
  test('an Effect on a post with a sign play and two casts naming it is given the sign\'s play with handedOut: 2', () => {
    const seen = new Map<string, number | undefined>();
    const Spy = ({ plays, children }: EffectProps): ReactNode => { for (const p of plays) seen.set(p.id, p.handedOut); return <>{children}</>; };
    const named = (id: string, n: number): Act => ({ ...play('two', n), id, payload: { card: 'two', message: '', config: {}, layer: n, handedBack: { by: 'play-one', card: 'one' } } });
    drawn([ui('one', { Effect: Spy }), ui('two', { Effect: Spy })], ['one', named('cast-a', 2), named('cast-b', 3)]);
    expect(seen.get('play-one')).toBe(2);
    expect(seen.get('cast-a')).toBeUndefined();
    expect(seen.get('cast-b')).toBeUndefined();
  });
});

describe('a card that folds the row is given the row\'s fold (CardUi.foldsRow)', () => {
  /* Records the `fold` each draw of the effect is given. */
  const seen: (EffectProps['fold'] | 'none')[] = [];
  const Spy = ({ children, fold }: EffectProps): ReactNode => { seen.push(fold ?? 'none'); return <>{children}</>; };
  const folder = (extra: Partial<CardUi> = {}) => ui('folder', { Effect: Spy, foldsRow: true, ...extra });
  const inRow = (cards: CardUi[], played: (string | Act)[], value: { open: boolean; toggle: () => void; moves: boolean } | null) => {
    seen.length = 0;
    return drawn(cards, played, undefined, value);
  };

  test('inside a row it is given the reader\'s state and the press that changes it', () => {
    const toggle = vi.fn();
    inRow([folder()], ['folder'], { open: false, toggle, moves: false });
    expect(seen.at(-1)).toEqual({ open: false, toggle, moves: false });
  });

  test('outside a row it is given none', () => {
    inRow([folder()], ['folder'], null);
    expect(seen.at(-1)).toBe('none');
  });

  test('a card without foldsRow is never given it', () => {
    inRow([folder({ foldsRow: undefined })], ['folder'], { open: true, toggle: vi.fn(), moves: false });
    expect(seen.at(-1)).toBe('none');
  });

  test('a play on the thread\'s reach is never given it', () => {
    inRow([folder()], [above('folder')], { open: true, toggle: vi.fn(), moves: false });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((f) => f === 'none')).toBe(true);
  });
});

describe('a card that covers the row is given the row\'s cover (CardUi.coversRow)', () => {
  const seen: { cover: EffectProps['cover'] | 'none'; covered: boolean }[] = [];
  const Spy = ({ children, cover, covered }: EffectProps): ReactNode => { seen.push({ cover: cover ?? 'none', covered }); return <>{children}</>; };
  const coverer = (extra: Partial<CardUi> = {}) => ui('folder', { Effect: Spy, coversRow: true, ...extra });
  const value: RowCover = { shut: 1, total: 1, open: vi.fn(), encore: vi.fn() };
  const inRow = (cards: CardUi[], played: (string | Act)[], cover: RowCover | null, covered = false) => {
    seen.length = 0;
    const kayfa = kayfaOf(cards);
    const store = createPlays();
    store.add(played.map((c, i) => (typeof c === 'string' ? play(c, i + 1) : c)));
    render(<KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PlayProvider><RowCoverCtx.Provider value={cover}><CoveredCtx.Provider value={covered}><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></CoveredCtx.Provider></RowCoverCtx.Provider></PlayProvider></PlayerProvider></KayfaProvider>);
  };

  test('inside a row it is given the reader\'s cover', () => {
    inRow([coverer()], ['folder'], value);
    expect(seen.at(-1)?.cover).toBe(value);
  });

  test('outside a row it is given none', () => {
    inRow([coverer()], ['folder'], null);
    expect(seen.at(-1)?.cover).toBe('none');
  });

  test('a card without coversRow is never given it, and a play on the thread\'s reach is not', () => {
    inRow([coverer({ coversRow: undefined })], ['folder'], value);
    expect(seen.at(-1)?.cover).toBe('none');
    inRow([coverer()], [above('folder')], value);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s.cover === 'none')).toBe(true);
  });

  test('every effect is given whether the post is covered', () => {
    inRow([coverer({ coversRow: undefined })], ['folder'], null, true);
    expect(seen.at(-1)?.covered).toBe(true);
    inRow([coverer({ coversRow: undefined })], ['folder'], null, false);
    expect(seen.at(-1)?.covered).toBe(false);
  });
});

describe('a rewind\'s present frames the post with the redrawer innermost', () => {
  const clock = rules('clock', { rarity: 'rare', rewind: { upTo: 'rare' }, lasts: { unit: 'day', count: 1 } });
  const own: Instance = { ...testInstance, cards: [rules('typist'), rules('two'), clock] };
  const soon = new Date(Date.now() + 3_600_000).toISOString();
  const T = (m: number) => `2026-10-29T12:0${m}:00.000Z`;
  const old: Act = { ...words, currentPayload: { body: 'old' } };
  const rewind: Rewind = { play: 'play-clock', post: 'p1', at: T(0), version: old, picture: null, standIn: null };
  const rewinding: Act = { ...play('clock', 3), payload: { card: 'clock', message: '', config: {}, layer: 1, ends: soon } };
  const Show = () => { const lens = useLensStore(); useEffect(() => { lens.showPresent('play-clock'); }, [lens]); return null; };
  const frame = () => {
    const api = buildWorld({}, own);
    const kayfa = { api, instance: own, ui: { cards: [ui('typist', { redraws: true }), ui('two'), ui('clock')], glass: testGlass }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    hydrate(store, [play('typist', 1), play('two', 2), rewinding], {}, [], {}, {}, [], [], [rewind]);
    const body = (v: Act) => <span data-kb-words>{String(v.currentPayload.body)}</span>;
    const view = render(<KayfaProvider value={kayfa}><PlayerProvider api={api}><PlayProvider><LensProvider><Show /><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'} bodyOf={body}>{body(words)}</PostEffects></LensProvider></PlayProvider></PlayerProvider></KayfaProvider>);
    return view.container;
  };
  test('the words sit inside the typist, then the other card, then the present\'s frame', async () => {
    const container = frame();
    await waitFor(() => expect(container.querySelector('.kb-moment')).not.toBeNull());
    const w = container.querySelector('[data-kb-words]')!;
    expect(outward(w)).toEqual(['typist', 'two']);
    expect(w.closest('[data-kb-wrap="typist"]')!.closest('[data-kb-wrap="two"]')!.closest('.kb-moment')).not.toBeNull();
    expect(w.closest('.kb-moment')!.querySelector(':scope [data-kb-wrap="two"]')).not.toBeNull();
  });
});

describe('a card that fills the row is drawn in the row\'s layer wherever a row gives one', () => {
  test('in an ORIGIN box row (place="origin") the effect mounts in the layer and not around the words', () => {
    const cards = [ui('one', { fillsRow: true, Effect: ({ children }: EffectProps): ReactNode => <div data-kb-fill="one">{children}</div> })];
    const kayfa = kayfaOf(cards);
    const layer = document.createElement('div');
    document.body.append(layer);
    const store = createPlays();
    store.add([play('one', 1)]);
    const { container } = render(<KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PlayProvider><RowFillCtx.Provider value={{ host: () => layer, covered: () => false }}><PostEffects plays={store} post={words} place="origin" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></RowFillCtx.Provider></PlayProvider></PlayerProvider></KayfaProvider>);
    expect(layer.querySelector('[data-kb-fill="one"]')).not.toBeNull();
    expect(container.querySelector('[data-kb-fill]')).toBeNull();
    layer.remove();
  });
});

describe('a card says what it covers of the words (EffectProps.obscure)', () => {
  const cover: Obscured = { at: () => true, version: 1 };
  const Coverer = ({ children, obscure }: EffectProps): ReactNode => { useEffect(() => { obscure(cover); }, [obscure]); return <>{children}</>; };
  const Probe = ({ seen }: { readonly seen: { covers: readonly Obscured[]; version: number }[] }): ReactNode => { seen.push(useCovers()); return <span data-kb-words>hi</span>; };
  const mount = (seen: { covers: readonly Obscured[]; version: number }[]) => {
    const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('one', { Effect: Coverer }), ui('two')], glass: {} }, settings: {} } as unknown as Kayfa;
    const el = (names: string[]) => { const own = createPlays(); own.add(names.map((c, i) => play(c, i + 1))); return <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PostEffects plays={own} post={words} place="thread" nameOf={() => 'x'}><Probe seen={seen} /></PostEffects></PlayerProvider></KayfaProvider>; };
    return { el };
  };

  test('useCovers inside the words sees the cover, and it is gone when the card unmounts', () => {
    const seen: { covers: readonly Obscured[]; version: number }[] = [];
    const { el } = mount(seen);
    const { rerender } = render(el(['one']));
    expect(seen.at(-1)?.covers).toEqual([cover]);
    const versionWith = seen.at(-1)!.version;
    rerender(el([]));
    expect(seen.at(-1)?.covers).toEqual([]);
    expect(seen.at(-1)?.version).not.toBe(versionWith);
  });

  test('every effect is given the same obscure on each render', () => {
    const fns = new Set<EffectProps['obscure']>();
    let count = 0;
    const Spy = ({ children, obscure }: EffectProps): ReactNode => { count += 1; fns.add(obscure); return <>{children}</>; };
    const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('one', { Effect: Spy })], glass: {} }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    store.add([play('one', 1)]);
    /* A fresh element each time, so React renders the effect again rather than bailing out on an identical one. */
    const el = (text: string): ReactNode => <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>{text}</span></PostEffects></PlayerProvider></KayfaProvider>;
    const { rerender } = render(el('hi'));
    rerender(el('hi again'));
    expect(count).toBeGreaterThan(1);
    expect(fns.size).toBe(1);
    expect(typeof [...fns][0]).toBe('function');
  });
});

/*
 * Heads Will Roll under Whoops! ink, under the cover contract ("An obstacle blocks only what it sits on"): the card that draws the post's reactions nests outside every other card (#1362), so its
 * heads lie outside the post's words box, where the press gate (press-gate.ts) and `reachable` (judge.ts) work, and the heads' layer is lifted over the ink (`data-kb-over-ink`). A press on a head
 * at a point the ink covers reaches the head, and Tab still reaches it. The poison: the same head drawn inside the words, not lifted, is the gate's, and its press does nothing.
 */
describe('a card that draws the reactions, under a card that covers the words', () => {
  const press = (target: Element) => {
    const init = { bubbles: true, cancelable: true, clientX: 10, clientY: 10 };
    for (const [type, detail] of [['pointerdown', 0], ['mousedown', 1], ['pointerup', 0], ['mouseup', 1], ['click', 1]] as const) target.dispatchEvent(new MouseEvent(type, { ...init, detail }));
  };
  const Ink = ({ children, obscure }: EffectProps): ReactNode => { useEffect(() => { obscure({ at: () => true, version: 1 }); }, [obscure]); return <div data-kb-wrap="ink">{children}</div>; };
  const mount = (heads: (onHead: () => void) => { outside: ReactNode; inside: ReactNode }, onHead: () => void) => {
    const { outside, inside } = heads(onHead);
    const Loose = ({ children }: EffectProps): ReactNode => <div data-kb-wrap="loose">{children}{outside}</div>;
    const kayfa = kayfaOf([ui('loose', { Effect: Loose, drawsReactions: true }), ui('ink', { Effect: Ink })]);
    const store = createPlays();
    /* Whoops! played after the heads, as in e2e/season-two-cards.spec.ts. */
    store.add([play('loose', 1), play('ink', 2)]);
    return render(<KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PlayProvider><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi{inside}</span></PostEffects></PlayProvider></PlayerProvider></KayfaProvider>);
  };

  test('a press on a head at a covered point reaches the head, and the head stays in the Tab order', async () => {
    const onHead = vi.fn();
    const { container } = mount((on) => ({ outside: <div className="heads" data-kb-over-ink=""><button type="button" data-head="" onClick={on}>head</button></div>, inside: null }), onHead);
    const head = container.querySelector('[data-head]')!;
    await waitFor(() => expect(container.querySelector('[data-kb-words-box]')).not.toBeNull());
    expect(container.querySelector('[data-kb-words-box]')!.contains(head), 'the heads lie outside the words box').toBe(false);
    expect(head.closest('[data-kb-wrap="ink"]'), 'the ink\'s card is inside the heads\' card').toBeNull();
    press(head);
    expect(onHead).toHaveBeenCalledTimes(1);
    expect(head.hasAttribute('tabindex')).toBe(false);
  });

  test('the poison: a head drawn inside the words, not lifted over the ink, is the gate\'s, and its press does nothing', async () => {
    const onHead = vi.fn();
    const { container } = mount((on) => ({ outside: null, inside: <button type="button" data-head="" onClick={on}>head</button> }), onHead);
    const head = container.querySelector('[data-head]')!;
    expect(container.querySelector('[data-kb-words-box]')!.contains(head)).toBe(true);
    press(head);
    expect(onHead).not.toHaveBeenCalled();
  });
});

describe('the engine judges the words a cover hides (useJudgedWords)', () => {
  /* Jsdom has no layout: every word of the post's words box gets a box 100px wide at its place in the text, one line high. */
  const POST = 'open shut words [url=/x]link phrase[/url] more';
  const originals = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
  let measured: Element[] = [];
  afterEach(() => {
    if (originals) Object.defineProperty(Range.prototype, 'getClientRects', originals); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
    measured = [];
  });
  const stub = () => {
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(this: Range) {
        const box = (this.commonAncestorContainer instanceof Element ? this.commonAncestorContainer : this.commonAncestorContainer.parentElement)!.closest('[data-kb-words-box]')!;
        measured.push(box);
        const order: string[] = (box.textContent ?? '').match(/\S+/g) ?? [];
        const at = order.indexOf(this.toString());
        return [{ left: at * 100, right: at * 100 + 100, top: 0, bottom: 10, width: 100, height: 10 }];
      },
    });
  };
  /* The cover: covered where x is in [100, 300) while `shut`, which is "shut", "words" and the link's two words; no cover at all while open. */
  let setShut: (shut: boolean) => void = () => {};
  const Hider = ({ children, obscure }: EffectProps): ReactNode => {
    const [shut, set] = useState(false);
    setShut = set;
    useEffect(() => { obscure(shut ? { at: (x) => x >= 100 && x < 500, version: 1 } : null); }, [obscure, shut]);
    return <>{children}</>;
  };
  const mount = (name = 'one') => {
    const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui(name, { Effect: Hider })], glass: {} }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    store.add([play(name, 1)]);
    return render(
      <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
        <article className="kb-act">
          <button type="button" className="kb-mark" data-kb-card={name}>mark</button>
          <PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><BbCode text={POST} /></PostEffects>
        </article>
      </RouterProvider></PlayerProvider></KayfaProvider>,
    );
  };

  test('the covered words are drawn covered, and a link whose words are all covered leaves the tab order', () => {
    stub();
    const { container } = mount();
    expect(container.querySelector('[data-kb-covered]')).toBeNull();
    act(() => setShut(true));
    expect([...container.querySelectorAll('[data-kb-covered]')].map((e) => e.textContent)).toEqual(['shut words', 'link phrase']);
    expect(container.querySelector('a')!.getAttribute('tabindex')).toBe('-1');
    expect(container.querySelector('a')!.getAttribute('aria-hidden')).toBe('true');
    act(() => setShut(false));
    expect(container.querySelector('[data-kb-covered]')).toBeNull();
    expect(container.querySelector('a')!.hasAttribute('tabindex')).toBe(false);
  });

  test('a post no cover has ever been on is never searched for focusables', () => {
    stub();
    const seen = vi.spyOn(Element.prototype, 'querySelectorAll');
    const { container } = mount();
    const searched = () => seen.mock.calls.filter(([q], i) => String(q).includes('a[href]') && (seen.mock.contexts[i] as Element).hasAttribute('data-kb-words-box')).length;
    expect(searched()).toBe(0);
    act(() => setShut(true));
    expect(searched()).toBeGreaterThan(0);
    act(() => setShut(false));
    expect(container.querySelector('a')!.hasAttribute('tabindex')).toBe(false);
    seen.mockRestore();
  });

  test('focus on a link that becomes covered moves to the mark of the card that covered it', () => {
    stub();
    const { container } = mount();
    const link = container.querySelector<HTMLElement>('a')!;
    link.focus();
    expect(document.activeElement).toBe(link);
    act(() => setShut(true));
    expect(document.activeElement).toBe(container.querySelector('.kb-mark[data-kb-card="one"]'));
  });

  test('in a row a fold is turning, focus moves to the mark of the card over the link as it lies with the row flat (#2437)', () => {
    stub();
    const flat = () => document.querySelector<HTMLElement>('[data-kb-post-row]')!.style.transform === 'none';
    /* "above" covers the words where the link is drawn while the row is turned, "over" where it lies once the row is flat. */
    const switches: ((on: boolean) => void)[] = [];
    const effect = (from: number, to: number) => function Cover({ children, obscure }: EffectProps): ReactNode {
      const [on, set] = useState(false);
      useEffect(() => { switches.push(set); }, []);
      useEffect(() => { obscure(on ? { at: (x) => x >= from && x < to, version: 1 } : null); }, [obscure, on]);
      return <>{children}</>;
    };
    const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('above', { Effect: effect(0, 100) }), ui('over', { Effect: effect(300, 500) })], glass: {} }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    store.add([play('above', 1), play('over', 2)]);
    const { container } = render(
      <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
        <article className="kb-act" data-kb-post-row="" style={{ transform: 'rotateX(-86deg)' }}>
          <button type="button" className="kb-mark" data-kb-card="above">mark</button><button type="button" className="kb-mark" data-kb-card="over">mark</button>
          <PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><BbCode text={POST} /></PostEffects>
        </article>
      </RouterProvider></PlayerProvider></KayfaProvider>,
    );
    const link = container.querySelector<HTMLElement>('a')!;
    link.getBoundingClientRect = () => ({ left: flat() ? 300 : 0, width: 100, top: 0, height: 10 }) as DOMRect;
    link.focus();
    act(() => { for (const set of switches) set(true); });
    expect(link.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(container.querySelector('.kb-mark[data-kb-card="over"]'));
  });

  test('focus on a link that stays open is not moved', () => {
    stub();
    const { container } = mount();
    act(() => setShut(true));
    const mark = container.querySelector<HTMLElement>('.kb-mark')!;
    mark.focus();
    act(() => setShut(false));
    expect(document.activeElement).toBe(mark);
  });

  test('a browser that cannot measure a range finds every word covered while a cover is registered', () => {
    const { container } = mount();
    act(() => setShut(true));
    expect([...container.querySelectorAll('[data-kb-covered]')].map((e) => e.textContent).join('')).toBe('open shut words link phrase more');
    expect(container.querySelector('a')!.getAttribute('tabindex')).toBe('-1');
  });

  test('judging settles: nothing measures again until the covers, the size or the words change', async () => {
    stub();
    const { container } = mount();
    act(() => setShut(true));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const settled = measured.length;
    expect(settled).toBeGreaterThan(0);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(measured.length).toBe(settled);
    expect(container.querySelector('[data-kb-covered]')).not.toBeNull();
  });

  test('a picture loading (or failing to) inside the words judges them again while a cover is registered, since it changes no text and may change no size', async () => {
    stub();
    const { container } = mount();
    const box = container.querySelector<HTMLElement>('[data-kb-words-box]')!;
    const img = document.createElement('img');
    box.append(img);
    /* No cover: a load measures nothing. */
    act(() => { img.dispatchEvent(new Event('load')); });
    expect(measured).toEqual([]);
    act(() => setShut(true));
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    const settled = measured.length;
    expect(settled).toBeGreaterThan(0);
    /* A load does not bubble: the words box hears it in capture. */
    act(() => { img.dispatchEvent(new Event('load')); });
    expect(measured.length).toBeGreaterThan(settled);
    const loaded = measured.length;
    act(() => { img.dispatchEvent(new Event('error')); });
    expect(measured.length).toBeGreaterThan(loaded);
  });

  test('the words changing under a standing cover judge them again, though the box keeps its size', async () => {
    stub();
    const { container } = mount();
    act(() => setShut(true));
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    const settled = measured.length;
    expect(settled).toBeGreaterThan(0);
    const text = document.createTreeWalker(container.querySelector<HTMLElement>('[data-kb-words-box]')!, NodeFilter.SHOW_TEXT).nextNode() as Text;
    await act(async () => { text.data = `${text.data}!`; await Promise.resolve(); });
    expect(measured.length).toBeGreaterThan(settled);
  });

  test('a post with no cover is never measured', () => {
    stub();
    mount();
    expect(measured).toEqual([]);
  });

  /*
   * A cover with its own `reading` (Hot Box's): Tab and a screen reader are judged by `reading`, a selection (like a press) by `at`, and a press judges `at` again with its own timeStamp.
   * `reading` covers every word; `at` covers "shut" and "words" (x in [100, 300)), or, once a press's stamp is given, what `moved.to` says.
   */
  describe('a cover that has its own reading', () => {
    const moved = { to: [100, 300] as [number, number] };
    const Hot = ({ children, obscure }: EffectProps): ReactNode => {
      useEffect(() => {
        obscure({ at: (x, _y, press) => { const [lo, hi] = press === undefined ? [100, 300] : moved.to; return x >= lo && x < hi; }, reading: () => true, version: 1 });
      }, [obscure]);
      return <>{children}</>;
    };
    const Plain = ({ children, obscure }: EffectProps): ReactNode => {
      useEffect(() => { obscure({ at: (x) => x >= 100 && x < 300, version: 1 }); }, [obscure]);
      return <>{children}</>;
    };
    const TEXT = 'open shut words more';
    const mountWith = (Effect: (p: EffectProps) => ReactNode, text = TEXT) => {
      const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('hot', { Effect })], glass: {} }, settings: {} } as unknown as Kayfa;
      const store = createPlays();
      store.add([play('hot', 1)]);
      return render(
        <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
          <article className="kb-act">
            <button type="button" className="kb-mark" data-kb-card="hot">mark</button>
            <PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><BbCode text={text} /></PostEffects>
          </article>
        </RouterProvider></PlayerProvider></KayfaProvider>,
      );
    };
    const texts = (container: HTMLElement, sel: string) => [...container.querySelectorAll(sel)].map((e) => e.textContent);
    const press = (container: HTMLElement) => {
      const box = container.querySelector('[data-kb-words-box]')!;
      const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 0, clientY: 5 });
      box.dispatchEvent(down);
      return down;
    };

    test('words open by `at` are selectable and still hidden from Tab and a screen reader; words covered by `at` are not selectable', async () => {
      stub();
      moved.to = [100, 300];
      const { container } = mountWith(Hot);
      await waitFor(() => expect(container.querySelector('[data-kb-unread]')).not.toBeNull());
      expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
      expect(texts(container, '[data-kb-unread]').join('').replace(/\s+/g, ' ').trim()).toBe('open shut words more');
      const open = container.querySelector('[data-kb-at="0"]')!;
      expect(open.hasAttribute('data-kb-covered')).toBe(false);
      expect(open.getAttribute('aria-hidden')).toBe('true');
      expect(open.getAttribute('data-kb-quotable')).toBe('shown');
      expect(container.querySelector('[data-kb-covered]')!.getAttribute('data-kb-quotable')).toBe('hidden');
    });

    test('a press judges `at` again with its own timeStamp, and the words are drawn before the press goes on', async () => {
      stub();
      moved.to = [100, 300];
      const { container } = mountWith(Hot);
      await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
      moved.to = [300, 400];
      const down = press(container);
      expect(down.defaultPrevented).toBe(false);
      expect(texts(container, '[data-kb-covered]')).toEqual(['more']);
    });

    test('a drag sends no pointerdown, so nothing re-judges `at` mid-drag', async () => {
      stub();
      moved.to = [100, 300];
      const { container } = mountWith(Hot);
      await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
      moved.to = [300, 400];
      container.querySelector('[data-kb-words-box]')!.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: 5 }));
      expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
    });

    /* A cover whose `at` is whatever `range.at` says now (the press's stamp is ignored unless `range.press` is set), and whose `reading` covers everything; `bump` says it again as a new version. */
    const range = { at: [400, 500] as [number, number], press: null as [number, number] | null, reading: null as [number, number] | null };
    let bump: () => void = () => {};
    const Moving = ({ children, obscure }: EffectProps): ReactNode => {
      const [version, set] = useState(1);
      bump = () => set((v) => v + 1);
      useEffect(() => {
        obscure({ at: (x, _y, press) => { const [lo, hi] = press !== undefined && range.press ? range.press : range.at; return x >= lo && x < hi; }, reading: (x) => (range.reading ? x >= range.reading[0] && x < range.reading[1] : true), version });
      }, [obscure, version]);
      return <>{children}</>;
    };
    /* "open" 0-100, the link's "link" 100-200 and "phrase" 200-300, "more" 300-400, "shut" 400-500. */
    const LINKED = 'open [url=/x]link phrase[/url] more shut';
    const mountLinked = () => {
      const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('hot', { Effect: Moving })], glass: {} }, settings: {} } as unknown as Kayfa;
      const store = createPlays();
      store.add([play('hot', 1)]);
      return render(
        <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
          <article className="kb-act">
            <button type="button" className="kb-mark" data-kb-card="hot">mark</button>
            <PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><BbCode text={LINKED} /></PostEffects>
          </article>
        </RouterProvider></PlayerProvider></KayfaProvider>,
      );
    };
    const link = (container: HTMLElement) => container.querySelector('a')!;

    test('a link wholly unread but open by `at` leaves Tab and a screen reader, yet is selectable and quotable', async () => {
      stub();
      range.at = [400, 500]; range.press = null; range.reading = null;
      const { container } = mountLinked();
      await waitFor(() => expect(link(container).getAttribute('aria-hidden')).toBe('true'));
      expect(link(container).getAttribute('tabindex')).toBe('-1');
      expect(link(container).hasAttribute('data-kb-unread')).toBe(true);
      expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
      expect(link(container).getAttribute('data-kb-quotable')).toBe('shown');
    });

    test('a link wholly covered by `at` as well is hidden in every way', async () => {
      stub();
      range.at = [100, 300]; range.press = null;
      const { container } = mountLinked();
      await waitFor(() => expect(link(container).hasAttribute('data-kb-covered')).toBe(true));
      expect(link(container).getAttribute('data-kb-quotable')).toBe('hidden');
      expect(link(container).getAttribute('aria-hidden')).toBe('true');
    });

    test('a press judges a link\'s selection again with its own timeStamp, and gives it back when it is open', async () => {
      stub();
      range.at = [400, 500]; range.press = [100, 300];
      const { container } = mountLinked();
      await waitFor(() => expect(link(container).getAttribute('data-kb-quotable')).toBe('shown'));
      press(container);
      expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
      expect(link(container).getAttribute('data-kb-quotable')).toBe('hidden');
      range.press = [400, 500];
      press(container);
      expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
      expect(link(container).getAttribute('data-kb-quotable')).toBe('shown');
      expect(link(container).getAttribute('aria-hidden')).toBe('true');
    });

    test('a version while a press is down judges a link\'s selection side with the press\'s stamp too, and the next after it is up without', async () => {
      stub();
      range.at = [400, 500]; range.press = [100, 300]; range.reading = null;
      const { container } = mountLinked();
      await waitFor(() => expect(link(container).getAttribute('data-kb-quotable')).toBe('shown'));
      press(container);
      expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
      act(() => bump());
      expect(link(container).hasAttribute('data-kb-covered'), 'still as the press leaves the cover').toBe(true);
      act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
      act(() => bump());
      expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
      range.press = null;
    });

    /* The judgment is held for a drag: redrawing replaces the text nodes a selection lives on (design 2026-11-29, section 2.3). */
    describe('the judgment is held while a press is down or a selection lies in the words', () => {
      const select = (container: HTMLElement) => {
        const text = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(text, 0, text, 2);
      };
      const release = () => { window.getSelection()!.removeAllRanges(); act(() => { document.dispatchEvent(new Event('selectionchange')); }); };
      afterEach(() => { window.getSelection()?.removeAllRanges(); });

      /* The link's own words: the selection lies on its first text node. */
      const selectLink = (container: HTMLElement) => {
        const text = link(container).firstChild!;
        window.getSelection()!.setBaseAndExtent(text, 0, text, 2);
      };

      test('a link the selection lies on keeps its selection side while a version bump draws the pieces clear of the selection at once; letting go draws it', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        selectLink(container);
        range.at = [100, 300];
        act(() => bump());
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual([]);
        expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
        release();
        expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
      });

      test('a link the selection does not lie on has its selection side written at once', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        select(container);
        range.at = [100, 300];
        act(() => bump());
        expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
        expect(link(container).getAttribute('data-kb-quotable')).toBe('hidden');
      });

      test('a link a version bump newly covers leaves Tab and a screen reader at once, though its selection side waits while the selection lies on it', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null; range.reading = [400, 500];
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        expect(link(container).hasAttribute('tabindex')).toBe(false);
        selectLink(container);
        range.at = [100, 300]; range.reading = [100, 300];
        act(() => bump());
        expect(link(container).getAttribute('tabindex')).toBe('-1');
        expect(link(container).getAttribute('aria-hidden')).toBe('true');
        expect(link(container).hasAttribute('data-kb-unread')).toBe(true);
        expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
        release();
        expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
        expect(link(container).getAttribute('data-kb-quotable')).toBe('hidden');
        range.reading = null;
      });

      /* Beside a cover that does not split the post, a split cover still holds: one split cover is enough. */
      test('a link the selection lies on is held on a post whose other cover does not split it', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const Never = ({ children, obscure }: EffectProps): ReactNode => {
          useEffect(() => { obscure({ at: () => false, version: 1 }); }, [obscure]);
          return <>{children}</>;
        };
        const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('hot', { Effect: Moving }), ui('never', { Effect: Never })], glass: {} }, settings: {} } as unknown as Kayfa;
        const store = createPlays();
        store.add([play('hot', 1), play('never', 2)]);
        const { container } = render(
          <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
            <article className="kb-act"><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><BbCode text={LINKED} /></PostEffects></article>
          </RouterProvider></PlayerProvider></KayfaProvider>,
        );
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        selectLink(container);
        range.at = [100, 300];
        act(() => bump());
        expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
      });

      test('a selection outside the words box holds nothing', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        const mark = container.querySelector('.kb-mark')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(mark, 0, mark, 2);
        range.at = [300, 400];
        act(() => bump());
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
      });

      /* A press down with its caret (a drag's anchor) in the first piece: that piece waits until the press is up, and the rest is drawn at once. */
      const caretFirst = (container: HTMLElement) => {
        const text = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(text, 1, text, 1);
      };

      test('a version bump while a press is down holds the caret\'s piece until pointerup', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        press(container);
        caretFirst(container);
        range.at = [0, 100];
        act(() => bump());
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual([]);
        act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['open']);
      });

      test('a press that is cancelled lets the judgment go too', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        press(container);
        caretFirst(container);
        range.at = [0, 100];
        act(() => bump());
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual([]);
        act(() => { document.dispatchEvent(new Event('pointercancel', { bubbles: true })); });
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['open']);
      });

      test('a press with shift extends a selection: it does not judge again, and holds nothing', async () => {
        stub();
        range.at = [400, 500]; range.press = [100, 300];
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        container.querySelector('[data-kb-words-box]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, shiftKey: true, clientX: 0, clientY: 5 }));
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']);
        range.at = [300, 400];
        act(() => bump());
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
      });
    });

    /*
     * Only the words the selection lies on wait (#1949, 3): a re-cut replaces the text nodes of the pieces it changes, so the pieces the selection touches keep their cuts and their marks, and every other piece is drawn at once.
     * "alpha" 0-100, "beta" 100-200, "gamma" 200-300, "delta" 300-400. `at` and `reading` each cover the words whose x is in one of their intervals.
     */
    describe('only the words the selection lies on wait', () => {
      const FOUR = 'alpha beta gamma delta';
      const cover = { at: [[100, 200]] as [number, number][], reading: [[100, 200]] as [number, number][] };
      let bumpFour: () => void = () => {};
      const within = (list: [number, number][], x: number) => list.some(([lo, hi]) => x >= lo && x < hi);
      const Four = ({ children, obscure }: EffectProps): ReactNode => {
        const [version, set] = useState(1);
        bumpFour = () => set((v) => v + 1);
        useEffect(() => { obscure({ at: (x) => within(cover.at, x), reading: (x) => within(cover.reading, x), version }); }, [obscure, version]);
        return <>{children}</>;
      };
      const mountFour = () => mountWith(Four, FOUR);
      const box = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-kb-words-box]')!;
      /* Each piece's words and how it is drawn: c for a selection's cover, u for unread (with aria-hidden). */
      const drawn = (container: HTMLElement) => [...box(container).querySelectorAll('[data-kb-at]')].map((e) =>
        `${e.textContent}${e.hasAttribute('data-kb-covered') ? ':c' : ''}${e.hasAttribute('data-kb-unread') && e.getAttribute('aria-hidden') === 'true' ? ':u' : ''}`);
      const release = () => { window.getSelection()!.removeAllRanges(); act(() => { document.dispatchEvent(new Event('selectionchange')); }); };
      const settle = async (container: HTMLElement) => { await waitFor(() => expect(drawn(container)).toEqual(['alpha ', 'beta:c:u', ' gamma delta'])); };
      afterEach(() => { window.getSelection()?.removeAllRanges(); act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); }); cover.at = [[100, 200]]; cover.reading = [[100, 200]]; });

      test('a version bump during a selection draws every piece clear of it at once, and keeps the pieces it lies on as they were', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        const anchor = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(anchor, 1, anchor, 4);
        const said = window.getSelection()!.toString();
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha ', 'beta ', 'gamma:u', ' ', 'delta:c']);
        /* The selection's own text node was never replaced. */
        expect(box(container).contains(anchor)).toBe(true);
        expect(window.getSelection()!.anchorNode).toBe(anchor);
        expect(window.getSelection()!.toString()).toBe(said);
      });

      test('once the selection is let go, the pieces it lay on catch up', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        const anchor = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(anchor, 1, anchor, 4);
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]];
        act(() => bumpFour());
        release();
        expect(drawn(container)).toEqual(['alpha:c:u', ' beta ', 'gamma:u', ' ', 'delta:c']);
      });

      /* A piece edge inside a held stretch never moves while it is held: a stretch that grows over an edge only `cuts` kept keeps that edge. */
      test('a held stretch that grows across an edge only a cut kept keeps that edge', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        const anchor = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(anchor, 1, anchor, 4);
        cover.at = []; cover.reading = [];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha ', 'beta gamma delta']);
        const next = container.querySelector('[data-kb-at="6"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(anchor, 1, next, 2);
        act(() => { document.dispatchEvent(new Event('selectionchange')); });
        expect(drawn(container)).toEqual(['alpha ', 'beta gamma delta']);
        expect(window.getSelection()!.anchorNode).toBe(anchor);
      });

      /* A press with another button (a right click for the menu's Copy, a middle click) replaces no selection: the selection's stretch stays held. */
      test('a press with another button than the primary keeps the selection\'s pieces held', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        const anchor = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(anchor, 1, anchor, 4);
        cover.at = [[0, 100], [300, 400]];
        box(container).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, buttons: 2, clientX: 0, clientY: 5 }));
        expect(drawn(container)).toEqual(['alpha ', 'beta:u', ' gamma ', 'delta:c']);
        expect(window.getSelection()!.anchorNode).toBe(anchor);
        act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 2 })); });
      });

      /* A press whose pointerup was lost (let go outside the window): a move with no button down ends it, so its caret no longer holds. */
      /* A press elsewhere ends a press whose pointerup was lost, even one whose own listeners stop it there: it is heard first, in capture. */
      test('a press elsewhere that stops its own propagation still ends a press whose pointerup was lost', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        press(container);
        const caret = container.querySelector('[data-kb-at="6"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(caret, 1, caret, 1);
        const other = document.createElement('div');
        other.addEventListener('pointerdown', (e) => e.stopPropagation());
        document.body.append(other);
        act(() => { other.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, buttons: 1 })); });
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha:c:u', ' beta ', 'gamma:u', ' ', 'delta:c']);
        other.remove();
      });

      /* The watch for a lost pointerup is heard only while a press is down: it goes when the press ends, and with the post. */
      describe('the watch for a lost pointerup goes', () => {
        const watched = () => {
          const added = vi.spyOn(document, 'addEventListener');
          const removed = vi.spyOn(document, 'removeEventListener');
          const listener = () => added.mock.calls.find(([type]) => type === 'pointermove')?.[1];
          const gone = () => { const l = listener(); return l !== undefined && removed.mock.calls.some(([type, fn, opt]) => type === 'pointermove' && fn === l && opt === true); };
          return { listener, gone, restore: () => { added.mockRestore(); removed.mockRestore(); } };
        };

        test('when the press is up', async () => {
          stub();
          const { container } = mountFour();
          await settle(container);
          const w = watched();
          press(container);
          expect(w.listener()).toBeDefined();
          act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
          expect(w.gone()).toBe(true);
          w.restore();
        });

        test('with the post', async () => {
          stub();
          const { container, unmount } = mountFour();
          await settle(container);
          const w = watched();
          press(container);
          unmount();
          expect(w.gone()).toBe(true);
          w.restore();
        });
      });

      /* Cuts a held stretch left are given back once nothing is held, though the ranges came out the same as the latest. */
      test('the cuts of a held stretch go once the selection is let go, though no range changed', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        const anchor = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(anchor, 1, anchor, 4);
        cover.at = []; cover.reading = [];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha ', 'beta gamma delta']);
        release();
        expect(drawn(container)).toEqual(['alpha beta gamma delta']);
      });

      /* A keyboard start's caret holds only while the selection is still that caret: once it has moved (to another node, another offset, or out into a range), it holds nothing, even if it comes back. */
      describe('a keyboard start\'s caret stops holding once the selection is not that caret', () => {
        const LATEST = ['alpha:c:u', ' beta ', 'gamma:u', ' ', 'delta:c'];
        const start = (container: HTMLElement) => {
          const caret = container.querySelector('[data-kb-at="0"]')!.firstChild!;
          window.getSelection()!.setBaseAndExtent(caret, 1, caret, 1);
          act(() => { caret.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
          return caret;
        };
        const moved = () => act(() => { document.dispatchEvent(new Event('selectionchange')); });
        const change = () => { cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]]; act(() => bumpFour()); };

        test('a caret that stays holds its piece', async () => {
          stub();
          const { container } = mountFour();
          await settle(container);
          start(container);
          moved();
          change();
          expect(drawn(container)[0]).toBe('alpha ');
        });

        test('moved to another offset of the same node', async () => {
          stub();
          const { container } = mountFour();
          await settle(container);
          const caret = start(container);
          window.getSelection()!.setBaseAndExtent(caret, 3, caret, 3);
          moved();
          change();
          expect(drawn(container)).toEqual(LATEST);
        });

        test('moved to another node at the same offset', async () => {
          stub();
          const { container } = mountFour();
          await settle(container);
          start(container);
          const other = container.querySelector('[data-kb-at="10"]')!.firstChild!;
          window.getSelection()!.setBaseAndExtent(other, 1, other, 1);
          moved();
          change();
          expect(drawn(container)).toEqual(LATEST);
        });

        test('extended into a range and back', async () => {
          stub();
          const { container } = mountFour();
          await settle(container);
          const caret = start(container);
          window.getSelection()!.setBaseAndExtent(caret, 1, caret, 4);
          moved();
          window.getSelection()!.setBaseAndExtent(caret, 1, caret, 1);
          moved();
          change();
          expect(drawn(container)).toEqual(LATEST);
        });
      });

      test('a move with no button down ends a press whose pointerup was lost', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        press(container);
        const caret = container.querySelector('[data-kb-at="6"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(caret, 1, caret, 1);
        act(() => { document.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, buttons: 0 })); });
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha:c:u', ' beta ', 'gamma:u', ' ', 'delta:c']);
      });

      test('a selection that runs on past the box holds from its first piece to the end', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        const last = container.querySelector('[data-kb-at="10"]')!.firstChild!;
        const after = document.createElement('p');
        after.textContent = 'after the post';
        document.body.append(after);
        window.getSelection()!.setBaseAndExtent(last, 2, after.firstChild!, 2);
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100]];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha:c:u', ' beta', ' gamma delta']);
        after.remove();
      });

      test('a select-all holds the whole post, which is the whole of what it selects', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        window.getSelection()!.selectAllChildren(document.body);
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha ', 'beta:c:u', ' gamma delta']);
        release();
        expect(drawn(container)).toEqual(['alpha:c:u', ' beta ', 'gamma:u', ' ', 'delta:c']);
      });

      test('a press down with a caret holds only the caret\'s piece', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        press(container);
        const caret = container.querySelector('[data-kb-at="6"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(caret, 1, caret, 1);
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha:c:u', ' ', 'beta:c:u', ' ', 'gamma:u', ' ', 'delta:c']);
        expect(box(container).contains(caret)).toBe(true);
        act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
        expect(drawn(container)).toEqual(['alpha:c:u', ' beta ', 'gamma:u', ' ', 'delta:c']);
      });

      /* A keyboard start from a caret left in the box (Shift with an arrow): judged again like any start, but the caret's own piece keeps its node, since the selection extends from it. */
      test('a selectstart aimed inside the box from a caret in it redraws every piece but the caret\'s, and the caret keeps its node', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        const caret = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(caret, 1, caret, 1);
        cover.at = [[0, 100], [300, 400]];
        const e = new Event('selectstart', { bubbles: true, cancelable: true });
        caret.dispatchEvent(e);
        expect(drawn(container)).toEqual(['alpha ', 'beta:u', ' gamma ', 'delta:c']);
        expect(box(container).contains(caret)).toBe(true);
        expect(window.getSelection()!.anchorNode).toBe(caret);
      });

      test('a caret with no press down holds nothing', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        const caret = container.querySelector('[data-kb-at="6"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(caret, 1, caret, 1);
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]];
        act(() => bumpFour());
        expect(drawn(container)).toEqual(['alpha:c:u', ' beta ', 'gamma:u', ' ', 'delta:c']);
      });

      test('the selection\'s changes measure nothing, whether a judgment is owed or not', async () => {
        stub();
        const { container } = mountFour();
        await settle(container);
        await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
        const anchor = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(anchor, 1, anchor, 4);
        let before = measured.length;
        act(() => { document.dispatchEvent(new Event('selectionchange')); });
        expect(measured.length).toBe(before);
        cover.at = [[0, 100], [300, 400]]; cover.reading = [[0, 100], [200, 300]];
        act(() => bumpFour());
        before = measured.length;
        window.getSelection()!.setBaseAndExtent(anchor, 1, anchor, 5);
        act(() => { document.dispatchEvent(new Event('selectionchange')); });
        release();
        expect(drawn(container)).toEqual(['alpha:c:u', ' beta ', 'gamma:u', ' ', 'delta:c']);
        expect(measured.length).toBe(before);
      });
    });

    /* A selection begun any way at all (a drag from another post, a select-all, the keyboard) is judged against the cover as it stands, not as it stood at this post's last press or version. */
    describe('a selection that starts judges the selection side again', () => {
      const selectstart = (target: EventTarget = document.body) => {
        const e = new Event('selectstart', { bubbles: true, cancelable: true });
        target.dispatchEvent(e);
        return e;
      };
      afterEach(() => { window.getSelection()?.removeAllRanges(); act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); }); });

      test('a selectstart anywhere in the document draws `covered` by plain `at` before the selection forms', async () => {
        stub();
        range.at = [400, 500]; range.press = [100, 300]; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        range.at = [300, 400];
        const e = selectstart(container.querySelector('.kb-mark')!);
        expect(e.defaultPrevented).toBe(false);
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
        range.at = [100, 300];
        selectstart();
        expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
        expect(link(container).getAttribute('data-kb-quotable')).toBe('hidden');
      });

      /* A link's words are not in the pieces: where the pieces' ranges stay the same nothing is drawn again, and the selectstart judges the link's selection side itself. */
      test('a selectstart judges a link\'s selection side again where the pieces do not change', async () => {
        stub();
        range.at = [300, 400]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']));
        expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
        range.at = [100, 400];
        selectstart();
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
        expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
        expect(link(container).getAttribute('data-kb-quotable')).toBe('hidden');
      });

      test('the selectstart of a press this box already judged, still down, judges nothing again', async () => {
        stub();
        range.at = [400, 500]; range.press = [300, 400]; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        press(container);
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
        const before = measured.length;
        selectstart(container.querySelector('[data-kb-at="0"]')!);
        expect(measured.length).toBe(before);
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
      });

      test('a selectstart aimed outside the box, with a caret inside it, judges again', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        const text = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(text, 1, text, 1);
        range.at = [300, 400];
        selectstart(document.body);
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
      });

      /* A keyboard start from a caret in a link: the link's selection side is held as the caret's piece is, through the redraw it causes, and is judged once the caret has gone. */
      test('a keyboard start from a caret in a link holds the link while another piece is redrawn, and lets it go after', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        const caret = link(container).firstChild!;
        window.getSelection()!.setBaseAndExtent(caret, 2, caret, 2);
        range.at = [100, 500];
        act(() => { caret.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
        expect(texts(container, '[data-kb-covered]:not(a)').join('').trim()).toBe('more shut');
        expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
        window.getSelection()!.removeAllRanges();
        act(() => { document.dispatchEvent(new Event('selectionchange')); });
        expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
      });

      /* A selection inside a form control or an editable cannot reach a post's words: its start is not judged. */
      /* A document with no selection to give (its `getSelection` is null) still judges a start. */
      test('a selectstart where the document gives no selection still judges', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        const none = vi.spyOn(document, 'getSelection').mockReturnValue(null);
        range.at = [300, 400];
        act(() => { document.body.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
        none.mockRestore();
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
      });

      test('a selectstart inside a text field or an editable judges nothing', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
        const field = document.createElement('textarea');
        const editable = document.createElement('div');
        editable.setAttribute('contenteditable', 'true');
        editable.innerHTML = '<b>words</b>';
        document.body.append(field, editable);
        range.at = [300, 400];
        const before = measured.length;
        field.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true }));
        editable.querySelector('b')!.firstChild!.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true }));
        expect(measured.length).toBe(before);
        expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']);
        field.remove(); editable.remove();
      });

      test('a post that is not split hears no selectstart', async () => {
        stub();
        const { container } = mountWith(Plain);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
        const before = measured.length;
        selectstart();
        expect(measured.length).toBe(before);
      });

      test('the listener goes with the post', async () => {
        stub();
        range.at = [400, 500]; range.press = null; range.reading = null;
        const { container, unmount } = mountLinked();
        await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
        unmount();
        const before = measured.length;
        selectstart();
        expect(measured.length).toBe(before);
      });
    });

    test('a collapsed selection inside the words holds nothing: a version bump redraws at once', async () => {
      stub();
      range.at = [400, 500]; range.press = null; range.reading = null;
      const { container } = mountLinked();
      await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
      const text = container.querySelector('[data-kb-at="0"]')!.firstChild!;
      window.getSelection()!.setBaseAndExtent(text, 1, text, 1);
      expect(window.getSelection()!.isCollapsed).toBe(true);
      range.at = [300, 400];
      act(() => bump());
      expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
      window.getSelection()!.removeAllRanges();
    });

    test('a press re-judges by every cover registered: a word covered by `at` of only one of them is covered after the press', async () => {
      stub();
      const Hot2 = ({ children, obscure }: EffectProps): ReactNode => {
        useEffect(() => { obscure({ at: (x, _y, press) => { const [lo, hi] = press === undefined ? [400, 500] : [300, 400]; return x >= lo && x < hi; }, reading: () => true, version: 1 }); }, [obscure]);
        return <>{children}</>;
      };
      const Never = ({ children, obscure }: EffectProps): ReactNode => {
        useEffect(() => { obscure({ at: () => false, version: 1 }); }, [obscure]);
        return <>{children}</>;
      };
      const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('hot', { Effect: Hot2 }), ui('never', { Effect: Never })], glass: {} }, settings: {} } as unknown as Kayfa;
      const store = createPlays();
      store.add([play('hot', 1), play('never', 2)]);
      const { container } = render(
        <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
          <article className="kb-act"><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><BbCode text={LINKED} /></PostEffects></article>
        </RouterProvider></PlayerProvider></KayfaProvider>,
      );
      await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
      press(container);
      expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['more']);
    });

    test('once the covers stop being split, a press no longer re-judges: the press listener is gone', async () => {
      stub();
      const mode = { split: true };
      let flipSplit: () => void = () => {};
      const Splitting = ({ children, obscure }: EffectProps): ReactNode => {
        const [version, set] = useState(1);
        flipSplit = () => set((v) => v + 1);
        useEffect(() => {
          obscure({ at: (x, _y, stamp) => { return stamp !== undefined ? x >= 100 && x < 300 : x >= 400 && x < 500; }, ...(mode.split ? { reading: () => true } : null), version });
        }, [obscure, version]);
        return <>{children}</>;
      };
      const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('hot', { Effect: Splitting })], glass: {} }, settings: {} } as unknown as Kayfa;
      const store = createPlays();
      store.add([play('hot', 1)]);
      const { container } = render(
        <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
          <article className="kb-act"><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><BbCode text={LINKED} /></PostEffects></article>
        </RouterProvider></PlayerProvider></KayfaProvider>,
      );
      await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
      expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
      press(container);
      expect(link(container).hasAttribute('data-kb-covered')).toBe(true);
      act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
      mode.split = false;
      act(() => flipSplit());
      await waitFor(() => expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']));
      press(container);
      expect(texts(container, '[data-kb-covered]:not(a)')).toEqual(['shut']);
      expect(link(container).hasAttribute('data-kb-covered')).toBe(false);
    });

    test('a cover with no reading is judged once, and a press measures nothing', async () => {
      stub();
      const { container } = mountWith(Plain);
      await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
      expect(texts(container, '[data-kb-unread]')).toEqual(['shut words']);
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      const settled = measured.length;
      press(container);
      expect(measured.length).toBe(settled);
    });

    /* A cover with no `reading` is not held: a version bump redraws the ranges at once, with a selection in the box or a press down, as before the hold existed. */
    describe('a cover with no reading is never held', () => {
      const where = { at: [100, 300] as [number, number], split: false };
      let flip: () => void = () => {};
      const Shifting = ({ children, obscure }: EffectProps): ReactNode => {
        const [version, set] = useState(1);
        flip = () => set((v) => v + 1);
        useEffect(() => {
          const [lo, hi] = where.at;
          obscure({ at: (x) => x >= lo && x < hi, ...(where.split ? { reading: () => true } : null), version });
        }, [obscure, version]);
        return <>{children}</>;
      };
      const select = (container: HTMLElement) => {
        const text = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(text, 0, text, 2);
      };
      afterEach(() => { window.getSelection()?.removeAllRanges(); where.at = [100, 300]; where.split = false; });

      test('a version bump while a selection lies in the box redraws the ranges at once', async () => {
        stub();
        const { container } = mountWith(Shifting);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        select(container);
        where.at = [300, 400];
        act(() => flip());
        expect(texts(container, '[data-kb-covered]')).toEqual(['more']);
      });

      /*
       * The owner's answer on #1949: a post that stops being split keeps the stretch the selection lies on, as a split post does, until the selection leaves it; then it settles to its one judgment.
       * The words of "open" are selected; the cover stops having a reading and now covers "open": they wait, and the rest is drawn at once.
       */
      test('a cover that stops having a reading mid-hold keeps the selection\'s stretch until the selection leaves it', async () => {
        stub();
        where.split = true;
        const { container } = mountWith(Shifting);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        select(container);
        where.split = false; where.at = [0, 100];
        act(() => flip());
        expect(texts(container, '[data-kb-covered]')).toEqual([]);
        window.getSelection()!.removeAllRanges();
        act(() => { document.dispatchEvent(new Event('selectionchange')); });
        expect(texts(container, '[data-kb-covered]')).toEqual(['open']);
        expect(texts(container, '[data-kb-unread]')).toEqual(['open']);
      });
    });

    /*
     * A cover whose `reading` is a faster `at` only some of the time (Hot Box's: the same answer while nothing a pointer opened is open, issue #1949). The post is split while the two differ and not while they agree.
     * `t.at` is its `at` with no press, `t.press` its `at` for the press stamped `t.stamp`, `t.reading` its `reading`; `t.faster` says `readingIsFasterAt`. `toggle` says it again as a new version.
     */
    describe('a cover whose reading is a faster at only some of the time', () => {
      const t = { at: [100, 300] as [number, number], press: [100, 300] as [number, number], reading: [100, 300] as [number, number], faster: true, stamp: -1, gone: false };
      let toggle: () => void = () => {};
      const Toggling = ({ children, obscure }: EffectProps): ReactNode => {
        const [version, set] = useState(1);
        toggle = () => set((v) => v + 1);
        useEffect(() => {
          const inside = ([lo, hi]: readonly [number, number], x: number) => x >= lo && x < hi;
          obscure(t.gone ? null : { at: (x, _y, press) => inside(press !== undefined && press === t.stamp ? t.press : t.at, x), reading: (x) => inside(t.reading, x), ...(t.faster ? { readingIsFasterAt: true as const } : null), version });
        }, [obscure, version]);
        return <>{children}</>;
      };
      const select = (container: HTMLElement, piece = 0) => {
        const text = container.querySelectorAll('[data-kb-at]')[piece]!.firstChild!;
        window.getSelection()!.setBaseAndExtent(text, 0, text, 2);
      };
      const release = () => { window.getSelection()!.removeAllRanges(); act(() => { document.dispatchEvent(new Event('selectionchange')); }); };
      const up = () => act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
      afterEach(() => {
        window.getSelection()?.removeAllRanges();
        Object.assign(t, { at: [100, 300], press: [100, 300], reading: [100, 300], faster: true, stamp: -1, gone: false });
      });

      /* Harm 1: words selected in a clearing ("open", open to `at` while the cover differs) stay selected when the clearing closes and the two agree again, covering "open". */
      test('a selection made while the post was split survives the post becoming unsplit, and the hold ends when the selection leaves', async () => {
        stub();
        t.faster = false; t.at = [100, 300]; t.reading = [0, 400];
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        select(container);
        const node = container.querySelector('[data-kb-at="0"]')!.firstChild;
        t.faster = true; t.at = [0, 100]; t.reading = [0, 100];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'the selected piece waits; the rest is drawn').toEqual([]);
        expect(container.querySelector('[data-kb-at="0"]')!.firstChild, 'the selection\'s text node is kept').toBe(node);
        expect(window.getSelection()!.anchorNode).toBe(node);
        release();
        expect(texts(container, '[data-kb-covered]')).toEqual(['open']);
        /* Settled: an unsplit post holds nothing again, and a selection in it does not hold the next judgment. */
        select(container, 1);
        t.at = [300, 400]; t.reading = [300, 400];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['more']);
      });

      /* Harm 2: a press on an unsplit post opens a clearing ("shut") that the cover's `at` with the press's own stamp leaves out; the post becomes split partway through the press. */
      test('a post that becomes split partway through a press judges it with that press\'s stamp, and the press\'s selectstart is its own', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        const down = press(container);
        t.stamp = down.timeStamp; t.faster = false; t.at = [200, 300]; t.press = [100, 300];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'as the cover stood just before the press').toEqual(['shut words']);
        act(() => { document.body.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
        expect(texts(container, '[data-kb-covered]'), 'the press\'s own selectstart is not judged again').toEqual(['shut words']);
        up();
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'once the press is up, its clearing counts').toEqual(['words']);
      });

      const cancel = () => act(() => { document.dispatchEvent(new Event('pointercancel', { bubbles: true })); });
      const buttonless = () => act(() => { document.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, buttons: 0 })); });
      const elsewhere = () => act(() => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
      const selectstart = (from: Element = document.body) => act(() => { from.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
      /* A selectstart from inside the words box, as the browser's selection taking a long-press over sends it. */
      const inBox = (container: HTMLElement) => container.querySelector('[data-kb-at="0"]')!;

      test('a press that ended before the post becomes split is not judged with its stamp: by its pointerup, a move with no button down, a press elsewhere, or its cancel and then either of those', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        const ends: (() => void)[] = [
          up,
          buttonless,
          elsewhere,
          () => { cancel(); buttonless(); },
          () => { cancel(); elsewhere(); },
        ];
        for (const end of ends) {
          t.faster = true; t.at = [100, 300]; t.reading = [100, 300];
          act(() => toggle());
          await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
          const down = press(container);
          end();
          t.stamp = down.timeStamp; t.faster = false; t.at = [200, 300]; t.press = [100, 300];
          act(() => toggle());
          expect(texts(container, '[data-kb-covered]')).toEqual(['words']);
        }
      });

      /*
       * Android's long-press: the browser's selection takes the gesture over and sends its pointercancel before that selection's selectstart. The press ends (it holds nothing), but its stamp is kept for the selection side, so its
       * own clearing stays out of the selection it starts; the gesture's selectstart is its own, and drops the stamp.
       */
      test('a press cancelled before its selectstart keeps its stamp for the selection side: its selectstart is its own, and the next judgment after it has none', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        const down = press(container);
        t.stamp = down.timeStamp; t.faster = false; t.at = [200, 300]; t.press = [100, 300];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
        cancel();
        selectstart(inBox(container));
        expect(texts(container, '[data-kb-covered]'), 'the press\'s own clearing stays out of its selection').toEqual(['shut words']);
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'the stamp went with its selectstart').toEqual(['words']);
      });

      test('a judgment between a press\'s cancel and its selectstart is made with the kept stamp', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        const down = press(container);
        cancel();
        t.stamp = down.timeStamp; t.faster = false; t.at = [200, 300]; t.press = [100, 300];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
        selectstart(inBox(container));
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['words']);
      });

      /* A selectstart from outside the box (a select-all, a drag begun elsewhere) is not the cancelled press's own: it is judged on this post as any is, with the kept stamp, which errs toward covered, and the stamp stays. */
      test('after a press\'s cancel, a selectstart from outside the box is judged on this post, with the kept stamp, and keeps it', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        const down = press(container);
        t.stamp = down.timeStamp; t.faster = false; t.at = [200, 300]; t.press = [100, 300];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
        cancel();
        /* What the cover says has changed with no version: only a judgment shows it. */
        t.press = [300, 400];
        selectstart();
        expect(texts(container, '[data-kb-covered]'), 'judged, with the kept stamp').toEqual(['more']);
        t.press = [100, 300];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'the stamp is still kept').toEqual(['shut words']);
        selectstart(inBox(container));
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'the press\'s own selectstart drops it').toEqual(['words']);
      });

      test('a press still down with a button held does not end at a move', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        const down = press(container);
        act(() => { document.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, buttons: 1 })); });
        act(() => { container.querySelector('[data-kb-words-box]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 })); });
        t.stamp = down.timeStamp; t.faster = false; t.at = [200, 300]; t.press = [100, 300];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
        up();
      });

      /*
       * A post split from the start: its press is judged with its stamp at the press, and a version while it is down (here the cover's press-born clearing, "shut", newly said) is judged with the same stamp, so the clearing
       * the press opened stays covered for the selection it starts. Once the press is up, the next judgment has no stamp.
       */
      test('on a post split from the start, a version while the press is down is judged with its stamp, and the next after it is up without', async () => {
        stub();
        t.faster = false; t.at = [100, 300]; t.reading = [0, 400];
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        const down = press(container);
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
        t.stamp = down.timeStamp; t.at = [200, 300]; t.press = [100, 300];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'the press\'s own clearing stays covered').toEqual(['shut words']);
        up();
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['words']);
      });

      test('a primary press on a post that only holds a stretch it was split in draws it free at once', async () => {
        stub();
        t.faster = false; t.at = [100, 300]; t.reading = [0, 400];
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        select(container);
        t.faster = true; t.at = [0, 100]; t.reading = [0, 100];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual([]);
        press(container);
        expect(texts(container, '[data-kb-covered]'), 'the press replaces the selection: nothing waits').toEqual(['open']);
        up();
      });

      /* The listeners on the document and the words box, as a set of what is added and not yet removed (a listener is the same one only with the same type, function and capture). */
      test('a post that is never split listens for no selection, and every listener a press and a hold add is removed with them', async () => {
        stub();
        type Entry = { target: EventTarget; type: string; fn: unknown; capture: boolean };
        const live: Entry[] = [];
        const capture = (o: unknown) => (typeof o === 'boolean' ? o : !!(o as { capture?: boolean } | undefined)?.capture);
        const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
        EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, fn: unknown, o?: unknown) {
          if (!live.some((e) => e.target === this && e.type === type && e.fn === fn && e.capture === capture(o))) live.push({ target: this, type, fn, capture: capture(o) });
          return add.call(this, type, fn as EventListener, o as AddEventListenerOptions);
        } as typeof add;
        EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, fn: unknown, o?: unknown) {
          const i = live.findIndex((e) => e.target === this && e.type === type && e.fn === fn && e.capture === capture(o));
          if (i >= 0) live.splice(i, 1);
          return remove.call(this, type, fn as EventListener, o as EventListenerOptions);
        } as typeof remove;
        try {
          const { container, unmount } = mountWith(Toggling);
          await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
          const box = container.querySelector('[data-kb-words-box]')!;
          const on = () => live.filter((e) => e.target === document || e.target === box);
          const kinds = () => on().filter((e) => e.target === document).map((e) => e.type);
          const shape = () => on().map((e) => `${e.target === document ? 'document' : 'box'} ${e.type}${e.capture ? ' capture' : ''}`).sort();
          const before = shape();
          expect(kinds(), 'unsplit: no selection listener').not.toContain('selectstart');
          press(container);
          up();
          expect(shape(), 'a press on an unsplit post leaves nothing behind').toEqual(before);
          /* A cancelled press keeps only what drops its stamp (a press elsewhere, a move with no button down), and that goes with the stamp. */
          press(container);
          cancel();
          expect(shape(), 'a cancel leaves only what drops the kept stamp').toEqual([...before, 'document pointerdown capture', 'document pointermove capture'].sort());
          buttonless();
          expect(shape()).toEqual(before);
          /* Split, a selection held across the split ending, a press and its end, the selection let go. */
          t.faster = false; t.at = [100, 300]; t.reading = [0, 400];
          act(() => toggle());
          expect(kinds()).toContain('selectstart');
          select(container);
          /* A press is let through where it lands (x 0): the press gate adds nothing of its own. */
          t.faster = true; t.at = [300, 400]; t.reading = [300, 400];
          act(() => toggle());
          press(container);
          up();
          release();
          expect(kinds(), 'settled: no selection listener').not.toContain('selectstart');
          expect(shape(), 'nothing is left of the press or the hold').toEqual(before);
          unmount();
          expect(on(), 'and nothing of the post once it is gone').toEqual([]);
        } finally {
          EventTarget.prototype.addEventListener = add;
          EventTarget.prototype.removeEventListener = remove;
        }
      });

      /* The stamp is for the whole press: a second version while the same press is down (a picture loading, a resize, any cover's version) is judged with it too, and the first after the press is up without. */
      test('a post that became split mid-press judges every version while the press is down with its stamp', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        const down = press(container);
        t.stamp = down.timeStamp; t.faster = false; t.at = [200, 300]; t.press = [100, 300];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'the press\'s own clearing stays covered').toEqual(['shut words']);
        up();
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'once the press is up, its clearing counts').toEqual(['words']);
      });

      /* A select-all holds the whole post with no cut; where the judgment drawn already equals the post's one judgment once it is unsplit, nothing is owed when the selection goes, and the hold must still end. */
      test('a select-all that leaves a post that turned unsplit under it ends the hold, though nothing was owed', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        /* Split with the same answers: the ranges drawn stay the ones drawn before, one array for both. */
        t.faster = false;
        act(() => toggle());
        window.getSelection()!.selectAllChildren(document.body);
        t.faster = true;
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']);
        release();
        /* Settled: a selection in the post holds the next judgment no more (here on "more", which the next judgment covers). */
        select(container, container.querySelectorAll('[data-kb-at]').length - 1);
        t.at = [300, 400]; t.reading = [300, 400];
        act(() => toggle());
        expect(texts(container, '[data-kb-covered]'), 'drawn at once: nothing lingers').toEqual(['more']);
      });

      /* The press is noted only while a cover is on: a cover going forgets it, so a selection started once a cover is back is judged as it starts, not taken for that press's own. */
      test('a press down as the last cover goes is forgotten: a selection started once a cover is back is judged', async () => {
        stub();
        t.faster = false; t.at = [100, 300]; t.reading = [0, 400];
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        press(container);
        t.gone = true;
        act(() => toggle());
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual([]));
        t.gone = false; t.at = [200, 300];
        act(() => toggle());
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['words']));
        t.at = [300, 400];
        act(() => { document.body.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
        expect(texts(container, '[data-kb-covered]')).toEqual(['more']);
        up();
      });

      test('an unsplit post judges nothing for a press: it is only noted', async () => {
        stub();
        const { container } = mountWith(Toggling);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
        const before = measured.length;
        press(container);
        act(() => { document.body.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
        up();
        expect(measured.length).toBe(before);
      });
    });

    /*
     * A cover whose `reading` is only a faster `at` (`readingIsFasterAt`, Whoops!'s `coversReading`): one judgment, by `reading`, for a selection and a screen reader alike, as before the two judgments existed.
     * Its `reading` covers what `fast.reading` says; its `at` covers nothing and counts the points it is asked, so a judgment that asks it shows.
     */
    describe('a cover whose reading is only a faster at', () => {
      const fast = { reading: [100, 300] as [number, number], asked: 0, stamped: 0 };
      let bumpFast: () => void = () => {};
      const Faster = ({ children, obscure }: EffectProps): ReactNode => {
        const [version, set] = useState(1);
        bumpFast = () => set((v) => v + 1);
        useEffect(() => {
          const [lo, hi] = fast.reading;
          obscure({ at: (_x, _y, press) => { fast.asked++; if (press !== undefined) fast.stamped++; return false; }, reading: (x) => x >= lo && x < hi, readingIsFasterAt: true, version });
        }, [obscure, version]);
        return <>{children}</>;
      };
      const reset = () => { fast.reading = [100, 300]; fast.asked = 0; fast.stamped = 0; };
      afterEach(() => { window.getSelection()?.removeAllRanges(); reset(); });

      test('a selection follows its reading: one judgment, drawn for a selection and a screen reader alike', async () => {
        stub();
        reset();
        const { container } = mountWith(Faster);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        expect(texts(container, '[data-kb-unread]')).toEqual(['shut words']);
        expect(fast.asked).toBe(0);
      });

      test('each judgment measures every word once', async () => {
        stub();
        reset();
        const { container } = mountWith(Faster);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
        const before = measured.length;
        fast.reading = [300, 400];
        act(() => bumpFast());
        expect(texts(container, '[data-kb-covered]')).toEqual(['more']);
        /* "open", "shut", "words", "more": four words, each measured once. */
        expect(measured.length - before).toBe(4);
      });

      /* The press gate still asks `at` the one point the press lands on (press-gate.ts); what is not made is a judgment of the words. */
      test('a press does not judge the words again: it measures nothing', async () => {
        stub();
        reset();
        const { container } = mountWith(Faster);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
        const before = measured.length;
        press(container);
        expect(measured.length).toBe(before);
      });

      test('nothing is held: a version bump with a press down and a selection in the box redraws at once', async () => {
        stub();
        reset();
        const { container } = mountWith(Faster);
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut words']));
        press(container);
        const text = container.querySelector('[data-kb-at="0"]')!.firstChild!;
        window.getSelection()!.setBaseAndExtent(text, 0, text, 2);
        fast.reading = [300, 400];
        act(() => bumpFast());
        expect(texts(container, '[data-kb-covered]')).toEqual(['more']);
        expect(texts(container, '[data-kb-unread]')).toEqual(['more']);
        act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
      });

      /* With a cover whose `reading` is a different judgment on the same post (Hot Box's, beside Whoops!'s), the post is split; the faster cover's selection side still asks its `reading`, and a press asks its `at`. */
      test('beside a cover with a different reading the post is split, and the faster cover is asked its reading for a selection and its at for a press', async () => {
        stub();
        reset();
        fast.reading = [300, 400];
        const Other = ({ children, obscure }: EffectProps): ReactNode => {
          useEffect(() => { obscure({ at: (x) => x >= 100 && x < 200, reading: () => true, version: 1 }); }, [obscure]);
          return <>{children}</>;
        };
        const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [ui('hot', { Effect: Other }), ui('fast', { Effect: Faster })], glass: {} }, settings: {} } as unknown as Kayfa;
        const store = createPlays();
        store.add([play('hot', 1), play('fast', 2)]);
        const { container } = render(
          <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
            <article className="kb-act"><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><BbCode text={TEXT} /></PostEffects></article>
          </RouterProvider></PlayerProvider></KayfaProvider>,
        );
        await waitFor(() => expect(texts(container, '[data-kb-covered]')).toEqual(['shut', 'more']));
        expect(texts(container, '[data-kb-unread]').join('').replace(/\s+/g, ' ').trim()).toBe('open shut words more');
        expect(fast.asked).toBe(0);
        press(container);
        expect(fast.stamped).toBeGreaterThan(0);
        expect(texts(container, '[data-kb-covered]')).toEqual(['shut']);
        act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
      });
    });
  });
});

describe('an effect is given the post\'s counts (EffectProps.tally)', () => {
  const FAR = '2099-01-02T15:30:00.000Z';
  const blinded: Instance = { ...instance, cards: [...instance.cards, rules('blind', { veil: 'totals' }), rules('react', { reaction: true, stack: 3 }), rules('quiet')] };
  const seen: { tally: EffectProps['tally'] | undefined; kinds: EffectProps['localKinds']; renders: number; quiet: number; quietTally: EffectProps['tally'] | undefined; quietKinds: EffectProps['localKinds'] } = { tally: undefined, kinds: undefined, renders: 0, quiet: 0, quietTally: undefined, quietKinds: undefined };
  const Spy = ({ children, tally, localKinds }: EffectProps): ReactNode => { seen.tally = tally; seen.kinds = localKinds; seen.renders++; return <>{children}</>; };
  /* A card that does not read the counts: it is never woken by them and is given none. */
  const Quiet = ({ children, tally, localKinds }: EffectProps): ReactNode => { seen.quiet++; seen.quietTally = tally; seen.quietKinds = localKinds; return <>{children}</>; };
  const cards = [ui('one', { Effect: Spy, readsTally: true }), ui('quiet', { Effect: Quiet }), ui('react', { Effect: wrap('react') }), ui('blind', { Effect: wrap('blind') })];
  const blindPlay = (): Act => ({ ...play('blind', 2), payload: { card: 'blind', message: '', config: {}, layer: 2, ends: FAR } });
  const mount = (store: ReturnType<typeof createPlays>, tallies?: Tallies, world = buildWorld({}, blinded)) => {
    const kayfa = { api: world, instance: blinded, ui: { cards, glass: testGlass }, settings: {} } as unknown as Kayfa;
    return <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'} {...(tallies ? { tallies } : {})}><span data-kb-words>hi</span></PostEffects></PlayerProvider></KayfaProvider>;
  };
  const reset = () => { seen.tally = undefined; seen.kinds = undefined; seen.renders = 0; seen.quiet = 0; seen.quietTally = undefined; seen.quietKinds = undefined; };

  test('equal to the store\'s counts for the post, and a merge re-renders it with the new counts', () => {
    reset();
    const store = createPlays(); store.add([play('one', 1)]);
    const tallies = createTallies(); tallies.merge('p1', { fire: 2 }); tallies.merge('other', { fire: 9 });
    render(mount(store, tallies));
    expect(seen.tally).toEqual({ fire: 2 });
    act(() => { tallies.merge('p1', { fire: 3, tea: 1 }); });
    expect(seen.tally).toEqual({ fire: 3, tea: 1 });
  });

  test('a merge for another post does not re-render the effect', () => {
    reset();
    const store = createPlays(); store.add([play('one', 1)]);
    const tallies = createTallies(); tallies.merge('p1', { fire: 2 });
    render(mount(store, tallies));
    const before = seen.renders;
    act(() => { tallies.merge('other', { fire: 9 }); });
    expect(seen.renders).toBe(before);
  });

  test('an effect whose card does not read the counts is given none and is not re-rendered by a merge on its own post', () => {
    reset();
    const store = createPlays(); store.add([play('quiet', 1), play('one', 2)]);
    const tallies = createTallies(); tallies.merge('p1', { fire: 2 });
    render(mount(store, tallies));
    expect(seen.quietTally).toBeNull();
    const before = { quiet: seen.quiet, reading: seen.renders };
    act(() => { tallies.merge('p1', { fire: 5 }); });
    expect(seen.tally).toEqual({ fire: 5 });
    expect(seen.renders).toBeGreaterThan(before.reading);
    expect(seen.quiet).toBe(before.quiet);
  });

  test('an effect that reads the counts is given the post\'s local kinds, from every card\'s plays; one that does not is given none', () => {
    reset();
    const store = createPlays();
    const skull = { ...play('react', 1), id: 'play-skull', payload: { card: 'react', message: '', config: { emoji: '\u{1F480}', quadrant: 'excitedPositive' }, layer: 1 } };
    store.add([skull, play('one', 2), play('quiet', 3)]);
    render(mount(store, createTallies()));
    expect(seen.kinds).toEqual([expect.objectContaining({ emoji: '\u{1F480}', quadrant: 'excitedPositive', play: 'play-skull' })]);
    expect(seen.quiet).toBeGreaterThan(0);
    expect(seen.quietKinds ?? []).toEqual([]);
  });

  test('null with no store', () => {
    reset();
    const store = createPlays(); store.add([play('one', 1)]);
    render(mount(store));
    expect(seen.tally).toBeNull();
  });

  test('null under a live blind play for a stranger, though the store holds counts', () => {
    reset();
    const store = createPlays(); store.add([play('one', 1), blindPlay()]);
    const tallies = createTallies(); tallies.merge('p1', { fire: 2 });
    render(mount(store, tallies));
    expect(seen.tally).toBeNull();
  });

  test('the counts under a live blind play for the post\'s author\'s player', async () => {
    reset();
    const world = buildWorld({}, blinded);
    const me = world.seed.account('me');
    const mask = world.seed.character(me, 'Mask', 'face');
    world.signInAs(me);
    const store = createPlays(); store.add([play('one', 1), blindPlay()]);
    const tallies = createTallies(); tallies.merge('p1', { fire: 2 });
    const mine: Act = { ...words, character: mask };
    renderIn(world, <PostEffects plays={store} post={mine} place="thread" nameOf={() => 'x'} tallies={tallies}><span data-kb-words>hi</span></PostEffects>, { instance: blinded, cards });
    await waitFor(() => expect(seen.tally).toEqual({ fire: 2 }));
  });

  test('the counts under a live blind play for the reader who cast it, and null for a stranger beside them', async () => {
    reset();
    const world = buildWorld({}, blinded);
    const me = world.seed.account('me');
    const mask = world.seed.character(me, 'Caster', 'face');
    world.signInAs(me);
    const store = createPlays(); store.add([play('one', 1), { ...blindPlay(), character: mask }]);
    const tallies = createTallies(); tallies.merge('p1', { fire: 2 });
    /* The post is by someone else (`c1`), so the reader is the caster and not the author. */
    const view = renderIn(world, <PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'} tallies={tallies}><span data-kb-words>hi</span></PostEffects>, { instance: blinded, cards });
    await waitFor(() => expect(seen.tally).toEqual({ fire: 2 }));
    view.unmount();
    reset();
    render(mount(store, tallies));
    expect(seen.tally).toBeNull();
  });

  test('a blind play whose end passes while the post is on screen: the effect goes from null to the counts', () => {
    reset();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const world = buildWorld({}, blinded);
      const store = createPlays();
      store.add([play('one', 1), { ...blindPlay(), payload: { card: 'blind', message: '', config: {}, layer: 2, ends: new Date(world.now() + 60_000).toISOString() } }]);
      const tallies = createTallies(); tallies.merge('p1', { fire: 2 });
      render(mount(store, tallies, world));
      expect(seen.tally).toBeNull();
      act(() => { world.clock.advance(61_000); vi.advanceTimersByTime(61_000); });
      expect(seen.tally).toEqual({ fire: 2 });
    } finally { vi.useRealTimers(); }
  });

  test('a moment and a History version are given null', () => {
    reset();
    const kayfa = kayfaOf([ui('one', { Effect: Spy, readsTally: true })]);
    const moment: PlayMoment = { version: words, layers: [{ act: play('one', 1), state: null }], above: [], recorded: true, at: play('one', 1).createdAt };
    render(<KayfaProvider value={kayfa}><CueProvider memory={null}><MomentEffects moment={moment} place="thread" nameOf={() => 'x'} onView={() => {}}><span data-kb-words>hi</span></MomentEffects></CueProvider></KayfaProvider>);
    expect(seen.renders).toBeGreaterThan(0);
    expect(seen.tally).toBeNull();
    reset();
    const plays = [playOf(play('one', 1))!];
    render(<KayfaProvider value={kayfa}><VersionEffects post={words} version="v1" plays={plays} written={new Map([[plays[0]!.id, { text: 'x' }]])}><span data-kb-words>hi</span></VersionEffects></KayfaProvider>);
    expect(seen.renders).toBeGreaterThan(0);
    expect(seen.tally).toBeNull();
  });
});

/*
 * An effect says when it has settled (EffectProps.settling; settling.ts): while any card on a post is busy its content area carries `data-kb-settling`, set from the store's subscription,
 * so a busy change re-renders no effect. The cards are the engine's own test cards.
 */
describe('settling marks the content area', () => {
  type Say = (busy: boolean) => void;
  const said: Record<string, Say> = {};
  const renders: Record<string, number> = {};
  const seenSettling: Record<string, Set<unknown>> = {};
  /* An effect that hands its `settling` to the test, and counts its renders. */
  const busyCard = (key: string): CardUi => ui(key, {
    Effect: ({ settling, children }: EffectProps) => {
      renders[key] = (renders[key] ?? 0) + 1;
      (seenSettling[key] ??= new Set()).add(settling);
      said[key] = settling;
      return <div data-kb-wrap={key}>{children}</div>;
    },
  });
  const reset = () => { for (const o of [said, renders, seenSettling] as Record<string, unknown>[]) for (const k of Object.keys(o)) delete o[k]; };
  const area = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-kb-content-area]')!;
  const live = (cards: CardUi[], played: string[]) => {
    reset();
    const kayfa = kayfaOf(cards);
    const store = createPlays();
    store.add(played.map((c, i) => play(c, i + 1)));
    const mount = (_list: string[]) => {
      return <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><div className="kb-act-main" data-kb-content-area><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></div></PlayerProvider></KayfaProvider>;
    };
    return { view: render(mount(played)), store, kayfa, mount };
  };

  test('no card busy: no mark', () => {
    const { view } = live([busyCard('one')], ['one']);
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
  });

  test('one busy marks the area, on the bordered content area\'s own element and not the words\' box', () => {
    const { view } = live([busyCard('one')], ['one']);
    act(() => said['one']!(true));
    expect(area(view.container)).toHaveAttribute('data-kb-settling');
    expect(area(view.container).classList.contains('kb-act-main')).toBe(true);
    expect(view.container.querySelector('[data-kb-words-box]')).not.toHaveAttribute('data-kb-settling');
    expect(view.container.querySelectorAll('[data-kb-settling]')).toHaveLength(1);
    act(() => said['one']!(false));
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
  });

  test('two busy then one done keeps it marked', () => {
    const { view } = live([busyCard('one'), busyCard('two')], ['one', 'two']);
    act(() => { said['one']!(true); said['two']!(true); });
    act(() => said['one']!(false));
    expect(area(view.container)).toHaveAttribute('data-kb-settling');
    act(() => said['two']!(false));
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
  });

  test('an effect that unmounts while busy clears its mark', () => {
    reset();
    const kayfa = kayfaOf([busyCard('one')]);
    const store = createPlays();
    store.add([play('one', 1)]);
    const tree = (shown: boolean) => <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><div data-kb-content-area>{shown && <PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects>}</div></PlayerProvider></KayfaProvider>;
    const view = render(tree(true));
    act(() => said['one']!(true));
    expect(area(view.container)).toHaveAttribute('data-kb-settling');
    view.rerender(tree(false));
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
  });

  test('a busy card whose play leaves clears its own busy answer while the area stays mounted', () => {
    reset();
    const kayfa = kayfaOf([busyCard('one'), busyCard('two')]);
    const having = (...cards: string[]) => { const st = createPlays(); st.add(cards.map((c, i) => play(c, i + 1))); return st; };
    const tree = (st: ReturnType<typeof createPlays>) => <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><div data-kb-content-area><PostEffects plays={st} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></div></PlayerProvider></KayfaProvider>;
    const view = render(tree(having('one', 'two')));
    const hold = area(view.container);
    act(() => { said['one']!(true); said['two']!(true); });
    expect(hold).toHaveAttribute('data-kb-settling');
    /* The inner card's play leaves: the outer, still busy, keeps the area marked. */
    view.rerender(tree(having('two')));
    expect(area(view.container)).toBe(hold);
    expect(hold).toHaveAttribute('data-kb-settling');
    /* The last busy card's play leaves: nothing is busy, and the area (still mounted) is clear. */
    view.rerender(tree(having()));
    expect(area(view.container)).toBe(hold);
    expect(hold).not.toHaveAttribute('data-kb-settling');
  });

  test('with a compose open the words stand in the compose\'s body, and the area is still marked while a card is busy', async () => {
    reset();
    const Open = ({ target }: { readonly target: PlayTarget }) => {
      const p = usePlay();
      useEffect(() => { p?.openCompose('comp', target); }, []);
      return null;
    };
    const target: PlayTarget = { post: words, title: 't', author: 'a', to: '/x', plays: createPlays(), know: async () => {} };
    const comp = ui('comp', { Compose: ({ children }) => <div data-kb-compose-fake>{children}</div> });
    const kayfa = kayfaOf([busyCard('one'), comp]);
    const store = createPlays();
    store.add([play('one', 1)]);
    const view = render(<KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><PlayProvider><div className="kb-act-main" data-kb-content-area><PostEffects plays={store} post={words} place="thread" nameOf={() => 'x'}><span data-kb-words>hi</span></PostEffects></div><Open target={target} /></PlayProvider></PlayerProvider></KayfaProvider>);
    await vi.waitFor(() => expect(view.container.querySelector('.kb-compose-body')).not.toBeNull());
    act(() => said['one']!(true));
    expect(area(view.container)).toHaveAttribute('data-kb-settling');
    expect(view.container.querySelectorAll('[data-kb-settling]')).toHaveLength(1);
    act(() => said['one']!(false));
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
  });

  test('settling is the same function across renders for the same post and card', () => {
    const { view, mount } = live([busyCard('one')], ['one']);
    view.rerender(mount(['one']));
    view.rerender(mount(['one']));
    expect(seenSettling['one']!.size).toBe(1);
  });

  test('a busy change re-renders no effect', () => {
    const { view } = live([busyCard('one'), busyCard('two')], ['one', 'two']);
    const before = { ...renders };
    act(() => { said['one']!(true); said['two']!(true); });
    act(() => { said['one']!(false); said['two']!(false); });
    expect(renders).toEqual(before);
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
  });

  test('in a moment it works as it does live', () => {
    reset();
    const kayfa = kayfaOf([busyCard('one')]);
    const moment: PlayMoment = { version: words, layers: [{ act: play('one', 1), state: null }], above: [], recorded: true, at: play('one', 1).createdAt };
    const view = render(<KayfaProvider value={kayfa}><CueProvider memory={null}><div data-kb-content-area><MomentEffects moment={moment} place="thread" nameOf={() => 'x'} onView={() => {}}><span data-kb-words>hi</span></MomentEffects></div></CueProvider></KayfaProvider>);
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
    act(() => said['one']!(true));
    expect(area(view.container)).toHaveAttribute('data-kb-settling');
    const before = renders['one'];
    act(() => said['one']!(false));
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
    expect(renders['one']).toBe(before);
    view.unmount();
  });

  test('in a History version it works as it does live', () => {
    reset();
    const kayfa = kayfaOf([busyCard('one')]);
    const plays = [playOf(play('one', 1))!];
    const view = render(<KayfaProvider value={kayfa}><div data-kb-content-area><VersionEffects post={words} version="v1" plays={plays} written={new Map([[plays[0]!.id, { text: 'x' }]])}><span data-kb-words>hi</span></VersionEffects></div></KayfaProvider>);
    act(() => said['one']!(true));
    expect(area(view.container)).toHaveAttribute('data-kb-settling');
    act(() => said['one']!(false));
    expect(area(view.container)).not.toHaveAttribute('data-kb-settling');
  });
});
