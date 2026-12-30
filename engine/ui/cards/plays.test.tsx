/**
 * The store of the card plays on the posts on screen: a play read from its card Act, laid over its
 * post in play order, with the post author's newest saved state and the reader's releases, and each
 * change heard by the post it belongs to alone.
 */
import { describe, expect, test, vi } from 'vitest';
import type { Act } from '../data/api.ts';
import type { ActKind } from '../data/api.ts';
import { localKey } from '../../rules/emoji.ts';
import { backoff, REPEAT_TRIES } from './tails.ts';
import { actsOnPost, asThen, authorVeiled, blindPlaysOf, totalsWithheld, CARD_BACK, createPlays, defaultView, effectCards, endedAt, holdsEffects, hydrate, inForce, kindFinished, kindSpent, readSurface, rereadSurfaces, inPlayOrder, isBack, livePlays, localKindsOf, stackPlays, markedPlays, playOf, openingOf, playOver, playsFallingOn, nextEnd, lockoutLive, shownPlays, withHandedOut } from './plays.ts';
import type { CardPlay, CardUi, CardView } from './types.ts';
import { drivesOfPlays } from './drives.ts';
import { effectsOf, landing } from './land.ts';
import { readRewinds, readRewindWalls, rewindStandIn, rewindTotalsVeils, rewoundOf, rewoundPlays, useRewound } from './plays.ts';
import { act, renderHook } from '@testing-library/react';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { testInstance } from '../test-world.tsx';
import type { KayfaApi, Rewind } from '../data/api.ts';
import { endable } from './Lens.tsx';
import { landingsOf } from './landings.ts';

const POST = '11111111-0000-4000-8000-000000000001';
const OTHER = '11111111-0000-4000-8000-000000000002';
let n = 0;
const card = (over: Partial<Act> & { payload?: Record<string, unknown> } = {}): Act => ({
  id: `22222222-0000-4000-8000-${String(++n).padStart(12, '0')}`, character: '33333333-0000-4000-8000-000000000001', kind: 'card', thread: '44444444-0000-4000-8000-000000000001',
  targetActId: POST, seq: null, createdAt: '2026-10-29T21:16:00.000Z', payload: { card: 'whoops', layer: 1, message: 'oops', config: { color: '#ff3d7f', seed: 7 } },
  currentPayload: {}, editedAt: null, shownEditedAt: null, ...over,
});

describe('a play, read from its card Act', () => {
  test('holds the card, its layer (1 where a play written before layers has none), the caster\'s words and the server\'s config', () => {
    const act = card();
    expect(playOf(act)).toEqual({ id: act.id, card: 'whoops', layer: 1, caster: act.character, message: 'oops', config: { color: '#ff3d7f', seed: 7 }, playedAt: act.createdAt, post: POST });
    expect(playOf(card({ payload: { card: 'stick-around' } }))).toMatchObject({ layer: 1, message: '', config: {} });
    expect(playOf(card({ payload: { card: 'whoops', layer: 0 } }))?.layer).toBe(1);
    expect(playOf(card({ payload: { card: 'whoops', config: [1] } }))?.config).toEqual({});
  });

  test('carries the plate the server drew, when the payload has one', () => {
    expect(playOf(card({ payload: { card: 'jimmy-wails', drawn: 'close-up' } }))?.drawn).toBe('close-up');
    expect(playOf(card({ payload: { card: 'jimmy-wails', drawn: 3 } }))).not.toHaveProperty('drawn');
    expect(playOf(card({ payload: { card: 'whoops' } }))).not.toHaveProperty('drawn');
  });
  test('carries the post\'s counts when the play landed, only as an object of non-negative integers', () => {
    expect(playOf(card({ payload: { card: 'kick-me', tally: { boo: 3, up: 0 } } }))?.tallyAt).toEqual({ boo: 3, up: 0 });
    expect(playOf(card({ payload: { card: 'kick-me', tally: {} } }))?.tallyAt).toEqual({});
    for (const tally of [[1], 'boo', 4, null, { boo: -1 }, { boo: 1.5 }, { boo: '2' }]) expect(playOf(card({ payload: { card: 'kick-me', tally } }))).not.toHaveProperty('tallyAt');
    expect(playOf(card({ payload: { card: 'kick-me' } }))).not.toHaveProperty('tallyAt');
  });
  test('is nothing for an Act that is no card, a card with no card in it, or one with no post', () => {
    expect(playOf(card({ kind: 'post' }))).toBeNull();
    expect(playOf(card({ payload: {} }))).toBeNull();
    expect(playOf(card({ targetActId: null }))).toBeNull();
  });
  test('is ordered by layer, then when it was played, then its id', () => {
    const a = playOf(card({ payload: { card: 'whoops', layer: 2 }, createdAt: '2026-10-29T21:00:00.000Z' }))!;
    const b = playOf(card({ payload: { card: 'whoops', layer: 1 }, createdAt: '2026-10-29T22:00:00.000Z' }))!;
    const c = playOf(card({ payload: { card: 'stick-around', layer: 1 }, createdAt: '2026-10-29T21:00:00.000Z' }))!;
    expect([a, b, c].sort(inPlayOrder).map((p) => p.id)).toEqual([c.id, b.id, a.id]);
  });
});

describe('a pierce an Act names (the Cheap Shot)', () => {
  test('playOf carries a well-formed pierce, and drops a malformed one', () => {
    expect(playOf(card({ payload: { card: 'whoops', pierce: { by: 'cs-1', card: 'cheap-shot', ward: 'force-field' } } }))?.pierce).toEqual({ by: 'cs-1', card: 'cheap-shot', ward: 'force-field' });
    expect(playOf(card({ payload: { card: 'whoops', pierce: { by: 'cs-1', card: 'cheap-shot' } } }))?.pierce).toEqual({ by: 'cs-1', card: 'cheap-shot' });
    for (const bad of [null, 'cs-1', [], {}, { by: 'cs-1' }, { card: 'cheap-shot' }, { by: 1, card: 'cheap-shot' }]) {
      expect(playOf(card({ payload: { card: 'whoops', pierce: bad } }))).not.toHaveProperty('pierce');
    }
    expect(playOf(card({ payload: { card: 'whoops', pierce: { by: 'cs-1', card: 'cheap-shot', ward: 3 } } }))?.pierce).toEqual({ by: 'cs-1', card: 'cheap-shot' });
  });

  test('a Move naming a pierce play marks it spent, whether the Move arrives after the play or first', () => {
    const CHAR = '33333333-0000-4000-8000-000000000009';
    const shot = () => card({ targetActId: null, payload: { card: 'cheap-shot', reach: 'character', character: CHAR, ends: '2999-01-01T00:00:00.000Z' } });
    const after = createPlays();
    const a = shot();
    after.add([a]);
    expect(after.get(CHAR).plays[0]).not.toHaveProperty('spent');
    expect(after.add([card({ payload: { card: 'whoops', pierce: { by: a.id, card: 'cheap-shot' } } })])).toBe(true);
    expect(after.get(CHAR).plays[0]!.spent).toBe(true);
    const first = createPlays();
    const b = shot();
    first.add([card({ payload: { card: 'whoops', pierce: { by: b.id, card: 'cheap-shot' } } })]);
    first.add([b]);
    expect(first.get(CHAR).plays[0]!.spent).toBe(true);
    /* A Move that names none leaves a play alone. */
    const alone = createPlays();
    alone.add([shot(), card()]);
    expect(alone.get(CHAR).plays[0]).not.toHaveProperty('spent');
  });
});

describe('a cast that was handed back (the refund outcome)', () => {
  test('playOf carries a well-formed handedBack, and drops a malformed one', () => {
    expect(playOf(card({ payload: { card: 'whoops', handedBack: { by: 'sign-1', card: 'sign' } } }))?.handedBack).toEqual({ by: 'sign-1', card: 'sign' });
    for (const bad of [{ by: 'sign-1' }, { card: 'sign' }, { by: 1, card: 'sign' }, 'sign-1', null, ['sign-1', 'sign']]) {
      expect(playOf(card({ payload: { card: 'whoops', handedBack: bad } }))).not.toHaveProperty('handedBack');
    }
  });
  test('withHandedOut counts the casts naming a play, and leaves a play nobody names without the key', () => {
    const sign = playOf(card({ payload: { card: 'sign' } }))!;
    const quiet = playOf(card({ payload: { card: 'whoops' } }))!;
    const a = playOf(card({ payload: { card: 'whoops', handedBack: { by: sign.id, card: 'sign' } } }))!;
    const b = playOf(card({ payload: { card: 'whoops', handedBack: { by: sign.id, card: 'sign' } } }))!;
    const out = withHandedOut([sign, quiet, a, b]);
    expect(out.find((p) => p.id === sign.id)?.handedOut).toBe(2);
    expect(out.find((p) => p.id === quiet.id)).not.toHaveProperty('handedOut');
    expect(out.find((p) => p.id === a.id)).not.toHaveProperty('handedOut');
    const none = [sign, quiet];
    expect(withHandedOut(none)).toBe(none);
  });
  test('endedAt gives a play its own time once that has passed, and never to one an admin ended', () => {
    const p = playOf(card({ payload: { card: 'whoops' } }))!;
    const at = Date.parse('2026-10-29T13:00:00Z');
    const timed = { ...p, ends: new Date(at).toISOString() };
    expect(endedAt(timed, [timed], at)).toBe(at);
    expect(endedAt(timed, [timed], at - 1)).toBeNull();
    expect(endedAt({ ...timed, reversed: true }, [timed], at)).toBeNull();
  });
  test('withHandedOut leaves every play without the key where a cast names a play not on the post', () => {
    const quiet = playOf(card({ payload: { card: 'whoops' } }))!;
    const orphan = playOf(card({ payload: { card: 'whoops', handedBack: { by: 'gone', card: 'sign' } } }))!;
    for (const p of withHandedOut([quiet, orphan])) expect(p).not.toHaveProperty('handedOut');
  });
});

describe('the store', () => {
  test('keeps each post\'s plays in play order, once each however many times they arrive, and ignores what is no play', () => {
    const plays = createPlays();
    const late = card({ createdAt: '2026-10-29T22:00:00.000Z' });
    const early = card({ payload: { card: 'stick-around' }, createdAt: '2026-10-29T21:00:00.000Z' });
    expect(plays.add([late, early, late, card({ kind: 'post' })])).toBe(true);
    expect(plays.add([late])).toBe(false);
    expect(plays.get(POST).plays.map((p) => p.id)).toEqual([early.id, late.id]);
    expect(plays.get(OTHER).plays).toEqual([]);
  });

  test('wakes only the post a change belongs to, and hands the same snapshot until something changes', () => {
    const plays = createPlays();
    const here = vi.fn();
    const there = vi.fn();
    plays.subscribe(POST, here);
    plays.subscribe(OTHER, there);
    const first = card();
    plays.add([first]);
    expect(here).toHaveBeenCalledTimes(1);
    expect(there).not.toHaveBeenCalled();
    expect(plays.get(POST)).toBe(plays.get(POST));
    const before = plays.get(POST);
    plays.setReleased([first.id]);
    expect(plays.get(POST)).not.toBe(before);
    expect(here).toHaveBeenCalledTimes(2);
    plays.setReleased([first.id]);
    expect(here).toHaveBeenCalledTimes(2);
  });

  test('keeps each play\'s newest saved state, whatever order they arrive in, and one for a play it has not met yet until it does', () => {
    const plays = createPlays();
    const first = card();
    const ahead = '55555555-0000-4000-8000-000000000001';
    plays.add([first]);
    expect(plays.setStates({ [first.id]: { state: { v: 2 }, savedAt: '2026-10-29T21:20:00.000Z' } })).toBe(true);
    expect(plays.setStates({ [first.id]: { state: { v: 1 }, savedAt: '2026-10-29T21:10:00.000Z' } })).toBe(false);
    expect(plays.get(POST).states[first.id]).toEqual({ state: { v: 2 }, savedAt: '2026-10-29T21:20:00.000Z' });
    plays.setStates({ [ahead]: { state: { v: 9 }, savedAt: '2026-10-29T21:20:00.000Z' } });
    plays.add([card({ id: ahead })]);
    expect(plays.get(POST).states[ahead]?.state).toEqual({ v: 9 });
    expect(plays.get(POST).released.size).toBe(0);
  });
});

test('only the cards the instance draws an effect for have a state to read', () => {
  const ui = { cards: [{ key: 'a', Effect: () => null }, { key: 'b' }] } as unknown as Parameters<typeof effectCards>[0];
  expect([...effectCards(ui)]).toEqual(['a']);
});

describe('the kinds of Act that hold a card\'s effect', () => {
  test('are the ones drawn as words: not a card, an unmask, an announcement, a tally, a reveal, a move, the end of one, a Boss keeping one, a card back, a take-back, a spring or an update', () => {
    const kinds: Record<ActKind, boolean> = { post: true, spin: true, edit: true, card: false, unmask: false, announce: false, tally: false, reveal: false, move: false, move_end: false, move_keep: false, set: false, take_back: false, spring: false, update: false, card_end: false, visit: false, visit_join: false, visit_end: false, report: false, report_verdict: false, intercept: false, infraction: false, ban: false, appeal: false, appeal_ruling: false, donation: false, draw: false, wash: false, poll: false, ballot: false, poll_close: false, open_gift: false, give_up: false, reclaim: false, placement: false, seen: false };
    for (const [kind, held] of Object.entries(kinds)) expect(holdsEffects(kind as ActKind), kind).toBe(held);
  });
});

describe('billing, in the store', () => {
  test('a post\'s billing is the order set, kept as it is set, and its plays are given in that order as `billed` while `plays` stays in play order', () => {
    const plays = createPlays();
    const a = card({ createdAt: '2026-10-29T21:00:00.000Z' });
    const b = card({ createdAt: '2026-10-29T21:05:00.000Z' });
    const c = card({ createdAt: '2026-10-29T21:10:00.000Z' });
    plays.add([a, b, c]);
    plays.setBilling(POST, [b.id, c.id, a.id]);
    expect(plays.billing(POST)).toEqual([b.id, c.id, a.id]);
    expect(plays.get(POST).billed.map((p) => p.id)).toEqual([b.id, c.id, a.id]);
    expect(plays.get(POST).plays.map((p) => p.id)).toEqual([a.id, b.id, c.id]);
  });

  test('a play added later is billed last, and a new billing sets the order again', () => {
    const plays = createPlays();
    const a = card({ createdAt: '2026-10-29T21:00:00.000Z' });
    const b = card({ createdAt: '2026-10-29T21:05:00.000Z' });
    plays.add([a, b]);
    plays.setBilling(POST, [b.id, a.id]);
    const early = card({ createdAt: '2026-10-29T20:00:00.000Z' });
    plays.add([early]);
    expect(plays.get(POST).billed.map((p) => p.id)).toEqual([b.id, a.id, early.id]);
    plays.setBilling(POST, [early.id, a.id, b.id]);
    expect(plays.get(POST).billed.map((p) => p.id)).toEqual([early.id, a.id, b.id]);
  });

  test('a billing that leaves a play out keeps it after the ones it names, and one naming no play of the post\'s is ignored', () => {
    const plays = createPlays();
    const a = card({ createdAt: '2026-10-29T21:00:00.000Z' });
    const b = card({ createdAt: '2026-10-29T21:05:00.000Z' });
    plays.add([a, b]);
    plays.setBilling(POST, [b.id, '55555555-0000-4000-8000-000000000009']);
    expect(plays.get(POST).billed.map((p) => p.id)).toEqual([b.id, a.id]);
  });

  test('setting a billing wakes only its post, and each is a new read of it, the same order again included', () => {
    const plays = createPlays();
    const a = card();
    const b = card();
    plays.add([a, b]);
    const here = vi.fn();
    const there = vi.fn();
    plays.subscribe(POST, here);
    plays.subscribe(OTHER, there);
    expect(plays.get(POST).read).toBe(0);
    plays.setBilling(POST, [b.id, a.id]);
    expect(here).toHaveBeenCalledTimes(1);
    expect(plays.get(POST).read).toBe(1);
    plays.setBilling(POST, [b.id, a.id]);
    expect(here).toHaveBeenCalledTimes(2);
    expect(plays.get(POST).read).toBe(2);
    expect(there).not.toHaveBeenCalled();
  });
});

const view = (over: Partial<CardView> = {}): CardView => ({ progress: null, state: '18% washed', yours: false, controls: [], notes: {}, ...over });

describe('views, in the store', () => {
  test('a card\'s view on a post is kept by the post and card, and cleared with null', () => {
    const plays = createPlays();
    expect(plays.view(POST, 'whoops')).toBeNull();
    plays.setView(POST, 'whoops', view());
    expect(plays.view(POST, 'whoops')).toEqual(view());
    expect(plays.view(POST, 'stick-around')).toBeNull();
    plays.setView(POST, 'whoops', null);
    expect(plays.view(POST, 'whoops')).toBeNull();
  });

  test('a view set for one card wakes that post\'s listener and no other post\'s, and leaves the post\'s snapshot as it was', () => {
    const plays = createPlays();
    plays.add([card(), card({ targetActId: OTHER })]);
    const here = vi.fn();
    const there = vi.fn();
    plays.subscribe(POST, here);
    plays.subscribe(OTHER, there);
    const before = plays.get(POST);
    plays.setView(POST, 'whoops', view());
    expect(here).toHaveBeenCalledTimes(1);
    expect(there).not.toHaveBeenCalled();
    expect(plays.get(POST)).toBe(before);
  });

  test('an equal view wakes nothing: its notes by entry, its controls control by control', () => {
    const plays = createPlays();
    const run = () => {};
    plays.setView(POST, 'whoops', view({ notes: { a: 'x' }, controls: [{ kind: 'press', label: 'Go', run }] }));
    const here = vi.fn();
    plays.subscribe(POST, here);
    plays.setView(POST, 'whoops', view({ notes: { a: 'x' }, controls: [{ kind: 'press', label: 'Go', run }] }));
    plays.setView(POST, 'whoops', null);
    expect(here).toHaveBeenCalledTimes(1);
    plays.setView(POST, 'whoops', null);
    expect(here).toHaveBeenCalledTimes(1);
    plays.setView(POST, 'whoops', view({ notes: { a: 'x' } }));
    plays.setView(POST, 'whoops', view({ notes: { a: 'y' } }));
    expect(here).toHaveBeenCalledTimes(3);
  });

  test('a view that differs in any field wakes and replaces the one held, a control by its function as well as its words', () => {
    const plays = createPlays();
    const run = () => {};
    const base = view({ progress: 0.2, ends: 'Ends', yours: false, report: undefined, controls: [{ kind: 'choose', label: 'Tool', value: 'wash', options: [{ value: 'wash', label: 'Wash' }, { value: 'ink', label: 'Ink' }], choose: run }] });
    plays.setView(POST, 'whoops', base);
    const here = vi.fn();
    plays.subscribe(POST, here);
    /* The same options by content, in a fresh array, is the same view. */
    plays.setView(POST, 'whoops', { ...base, controls: [{ kind: 'choose', label: 'Tool', value: 'wash', options: [{ value: 'wash', label: 'Wash' }, { value: 'ink', label: 'Ink' }], choose: run }] });
    expect(here).toHaveBeenCalledTimes(0);
    const changes: Partial<CardView>[] = [
      { progress: 0.3 }, { progress: null }, { ends: 'Never' }, { yours: true }, { report: 'Not saved' }, { state: 'Washed' },
      { controls: [{ kind: 'choose', label: 'Tool', value: 'ink', options: [{ value: 'wash', label: 'Wash' }, { value: 'ink', label: 'Ink' }], choose: run }] },
      { controls: [{ kind: 'choose', label: 'Tool', value: 'wash', options: [{ value: 'wash', label: 'Wash' }, { value: 'ink', label: 'In ink' }], choose: run }] },
      { controls: [{ kind: 'choose', label: 'Tool', value: 'wash', options: [{ value: 'wash', label: 'Wash' }, { value: 'ink', label: 'Ink' }], choose: () => {} }] },
    ];
    for (const [i, change] of changes.entries()) {
      here.mockClear();
      const next = { ...base, ...change };
      plays.setView(POST, 'whoops', next);
      expect(here, `change ${i}`).toHaveBeenCalledTimes(1);
      expect(plays.view(POST, 'whoops')).toBe(next);
      plays.setView(POST, 'whoops', base);
      here.mockClear();
    }
  });

  test('a progress the card could not compute does not wake on every frame', () => {
    const plays = createPlays();
    plays.setView(POST, 'whoops', view({ progress: Number.NaN }));
    const here = vi.fn();
    plays.subscribe(POST, here);
    plays.setView(POST, 'whoops', view({ progress: Number.NaN }));
    expect(here).not.toHaveBeenCalled();
  });

  test('changing one card\'s view leaves another card\'s view, and its notes, on the same post untouched, with no frame in which it is absent', () => {
    const plays = createPlays();
    const stick = view({ state: 'Held', notes: { p1: 'Layer 1 of 1' } });
    plays.setView(POST, 'stick-around', stick);
    plays.setView(POST, 'whoops', view());
    const seen: (CardView | null)[] = [];
    plays.subscribe(POST, () => seen.push(plays.view(POST, 'stick-around')));
    plays.setView(POST, 'whoops', view({ state: '40% washed' }));
    plays.setView(POST, 'whoops', null);
    expect(seen).toHaveLength(2);
    expect(seen.every((v) => v === stick)).toBe(true);
    expect(plays.view(POST, 'stick-around')).toBe(stick);
  });
});

describe('the default view', () => {
  const rules = { name: 'Whoops!' };
  const settings = {} as never;
  test('says the card\'s summary, with no edge, notch or controls', () => {
    expect(defaultView(rules, { summary: 'Splats ink on a post.' }, settings)).toEqual({ progress: null, state: 'Splats ink on a post.', yours: false, controls: [], notes: {} });
  });
  test('a function summary is called with the settings, and with none it is skipped to the card\'s name; describe is never read', () => {
    const ui = { summary: (s: unknown) => `Splats ink for ${(s as { n: number }).n} days.`, lasts: () => 'Until it ends', effect: () => { throw new Error('describe was read'); } };
    expect(defaultView(rules, ui, { n: 7 } as never).state).toBe('Splats ink for 7 days.');
    expect(defaultView(rules, ui).state).toBe('Whoops!');
  });
  test('says the card\'s status in place of its summary, from the plays it has when the status is a function of them', () => {
    expect(defaultView(rules, { status: 'Sparkling every post by that character', summary: 'Cast on a character.' }, settings).state).toBe('Sparkling every post by that character');
    const stacked = { status: (plays: readonly unknown[]) => `${plays.length} of 3 stacked`, summary: 'x' };
    expect(defaultView(rules, stacked, settings, undefined, [{}, {}] as never).state).toBe('2 of 3 stacked');
    expect(defaultView(rules, stacked, settings).state).toBe('0 of 3 stacked');
  });
  test('gives a play that ends on a timer an ends, "Ends Nov 7, 9:14 PM", in the reader\'s zone', () => {
    expect(process.env.TZ).toBe('America/Los_Angeles');
    const view = defaultView(rules, { status: 'Pinned', summary: 'x' }, settings, '2026-11-08T05:14:00.000Z', [], Date.parse('2026-11-01T00:00:00.000Z'));
    expect(view.ends).toMatch(/^Ends Nov 7, 9:14\sPM$/u);
    expect(defaultView(rules, { status: 'Pinned', summary: 'x' }, settings).ends).toBeUndefined();
  });
  test('falls back to the card\'s name where there is nothing to say it with', () => {
    expect(defaultView(rules, undefined).state).toBe('Whoops!');
  });
});

/* The card mechanic's plays (docs/plans/2026-11-01-card-plays-plan.md, Task 7): a card back, a spring that reveals it in place, a
   caught play and a Use's end, as the store keeps them. */
describe('card backs, springs and catches', () => {
  const at = '2026-10-30T10:00:00.000Z';
  const base = (id: string, kind: Act['kind'], payload: Record<string, unknown>, target = 'p1'): Act =>
    ({ id, kind, character: 'c1', thread: 't', targetActId: target, seq: null, createdAt: at, payload, currentPayload: payload, editedAt: null, shownEditedAt: null });

  test('a set Act is a card back: the engine\'s own kind, naming no card', () => {
    const play = playOf(base('s1', 'set', {}))!;
    expect([play.card, play.faceDown, play.revealed]).toEqual([CARD_BACK, true, undefined]);
  });

  test('a spring reveals the back in place: the same play, the same billing, the card it was', () => {
    const plays = createPlays();
    plays.add([base('k1', 'card', { card: 'whoops', layer: 1 }), base('s1', 'set', {})]);
    plays.setBilling('p1', ['s1', 'k1']);
    plays.add([base('sp', 'spring', { card: 'snare', trigger: 'cast', outcome: { do: 'payout' }, set: 's1', by: 'k2', caught: 'k2' })]);
    const got = plays.get('p1');
    expect(got.billed.map((p) => [p.id, p.card, p.revealed?.card])).toEqual([['s1', `${CARD_BACK}:sp`, 'snare'], ['k1', 'whoops', undefined]]);
    expect(got.billed[0]!.revealed?.spring).toBe('sp');
  });

  test('a take-back ends the back in place, and one that arrives before its back keeps it', () => {
    const plays = createPlays();
    plays.add([base('s1', 'set', {})]);
    plays.add([base('tb', 'take_back', { set: 's1' })]);
    expect(plays.get('p1').plays[0]!.takenBack).toEqual({ at });
    expect(plays.get('p1').plays).toHaveLength(1);
    const early = createPlays();
    early.add([base('tb', 'take_back', { set: 's2' })]);
    early.add([base('s2', 'set', {})]);
    expect(early.get('p1').plays[0]!.takenBack).toEqual({ at });
  });

  test('a spring that arrives before its back keeps it, and a back that arrives after is revealed', () => {
    const plays = createPlays();
    plays.add([base('sp', 'spring', { card: 'snare', trigger: 'cast', outcome: { do: 'nullify' }, set: 's1' })]);
    plays.add([base('s1', 'set', {})]);
    expect(plays.get('p1').plays[0]!.revealed?.card).toBe('snare');
  });

  test('a caught play names the set that caught it, and a Use its end', () => {
    expect(playOf(base('k1', 'card', { card: 'whoops', caught: 's1' }))!.caught).toBe('s1');
    expect(playOf(base('u1', 'card', { card: 'shield', layer: 1, ends: '2026-11-06T10:00:00.000Z' }))!.ends).toBe('2026-11-06T10:00:00.000Z');
  });

  test('a cast that rode a ride back names the set, a scored-as play its start, and a ride spring shows its quadrant either side of its back', () => {
    expect(playOf(base('k1', 'card', { card: 'whoops', rode: 's1' }))!.rode).toBe('s1');
    expect(playOf(base('k1', 'card', { card: 'whoops', rode: 7 }))!.rode).toBeUndefined();
    expect(playOf(base('o1', 'card', { card: 'off-day', starts: '2026-11-12T00:00:00.000Z' }))!.starts).toBe('2026-11-12T00:00:00.000Z');
    expect(playOf(base('o1', 'card', { card: 'off-day', starts: 5 }))!.starts).toBeUndefined();
    const spring = { card: 'chess', trigger: 'cast', did: 'rode', quadrant: 'excitedPositive', set: 's1', by: 'k2' };
    const after = createPlays();
    after.add([base('s1', 'set', {}), base('sp', 'spring', spring)]);
    expect(after.get('p1').plays[0]!.revealed).toEqual({ card: 'chess', spring: 'sp', at, quadrant: 'excitedPositive' });
    const before = createPlays();
    before.add([base('sp', 'spring', spring)]);
    before.add([base('s1', 'set', {})]);
    expect(before.get('p1').plays[0]!.revealed?.quadrant).toBe('excitedPositive');
    const numeric = createPlays();
    numeric.add([base('s1', 'set', {}), base('sp', 'spring', { ...spring, quadrant: 7 })]);
    expect(numeric.get('p1').plays[0]!.revealed).toEqual({ card: 'chess', spring: 'sp', at });
    expect(numeric.get('p1').plays[0]!.revealed).not.toHaveProperty('quadrant');
    const caught = createPlays();
    caught.add([base('s1', 'set', {}), base('sp', 'spring', { card: 'snare', trigger: 'cast', did: 'caught', set: 's1', by: 'k2', caught: 'k2' })]);
    expect(caught.get('p1').plays[0]!.revealed).toEqual({ card: 'snare', spring: 'sp', at });
  });

  test('the setter\'s own card is kept for their screen alone, beside the back', () => {
    const plays = createPlays();
    plays.add([base('s1', 'set', {})]);
    plays.setFaces({ s1: 'dud' });
    expect(plays.get('p1').faces).toEqual({ s1: 'dud' });
  });
});

describe('a back that sprang, and a new back set on the same post', () => {
  const at = '2026-10-30T10:00:00.000Z';
  const base = (id: string, kind: Act['kind'], payload: Record<string, unknown>): Act =>
    ({ id, kind, character: 'c1', thread: 't', targetActId: 'p1', seq: null, createdAt: at, payload, currentPayload: payload, editedAt: null, shownEditedAt: null });
  test('are two kinds: the sprung back its own, so the live one is never drawn or named as the card that sprang', () => {
    const plays = createPlays();
    plays.add([base('s1', 'set', {}), base('sp', 'spring', { card: 'snare', trigger: 'cast', outcome: { do: 'nullify' }, set: 's1' }), base('s2', 'set', {})]);
    const kinds = [...new Set(plays.get('p1').billed.map((p) => p.card))];
    expect(kinds).toHaveLength(2);
    expect(kinds.every((k) => isBack(k))).toBe(true);
    expect(plays.get('p1').billed.find((p) => p.id === 's2')!.card).toBe(CARD_BACK);
  });
  test('a back whose time has passed with nothing springing it is no longer shown', () => {
    const backs = [{ ...playOf(base('s1', 'set', {}))!, playedAt: '2020-01-01T00:00:00.000Z', endsAt: '2020-01-08T00:00:00.000Z' }, { ...playOf(base('s2', 'set', {}))!, playedAt: new Date().toISOString(), endsAt: '2999-01-01T00:00:00.000Z' }];
    expect(shownPlays(backs, Date.now()).map((p) => p.id)).toEqual(['s2']);
  });
  test('a back is over at the end the server stored, whatever the setting says', () => {
    const day = 86_400_000;
    const backs = [
      { ...playOf(base('s1', 'set', {}))!, playedAt: new Date(Date.now() - 10 * day).toISOString(), endsAt: new Date(Date.now() + 20 * day).toISOString() },
      { ...playOf(base('s2', 'set', {}))!, playedAt: new Date(Date.now() - 1 * day).toISOString(), endsAt: new Date(Date.now() - day / 2).toISOString() },
    ];
    expect(shownPlays(backs, Date.now()).map((p) => p.id)).toEqual(['s1']);
  });
  test('a set Act carries its end onto its play, and a card Act has none', () => {
    expect(playOf({ ...base('s1', 'set', {}), endsAt: '2026-11-20T00:00:00.000Z' })!.endsAt).toBe('2026-11-20T00:00:00.000Z');
    expect(playOf(base('s1', 'set', {}))!.endsAt).toBeNull();
    expect(playOf(base('c1', 'card', { card: 'blot' }))!.endsAt).toBeUndefined();
  });
  test('a back its setter took back leaves the post: it is not shown', () => {
    const now = new Date().toISOString();
    const backs = [{ ...playOf(base('s1', 'set', {}))!, playedAt: now, takenBack: { at: now } }, { ...playOf(base('s2', 'set', {}))!, playedAt: now }];
    expect(shownPlays(backs, Date.now()).map((p) => p.id)).toEqual(['s2']);
  });
});

/* An admin's end of a play (supabase/migrations/0092_card_end.sql): a card_end Act names its play and marks it reversed, whichever arrives first. */
describe('a play an admin ended', () => {
  const at = '2026-10-30T10:00:00.000Z';
  const act = (id: string, kind: Act['kind'], payload: Record<string, unknown>, target: string | null = 'p1'): Act =>
    ({ id, kind, character: kind === 'card_end' ? null : 'c1', thread: 't', targetActId: target, seq: null, createdAt: at, payload, currentPayload: payload, editedAt: null, shownEditedAt: null });
  const end = (play: string) => act(`end-${play}`, 'card_end', { why: 'reversed', by: 'admin' }, play);

  test('a card_end after its play marks it reversed in place, and waking only its post', () => {
    const plays = createPlays();
    const heard = vi.fn();
    plays.add([act('k1', 'card', { card: 'whoops' }), act('k2', 'card', { card: 'whoops' })]);
    plays.setBilling('p1', ['k2', 'k1']);
    plays.subscribe('p1', heard);
    expect(plays.add([end('k1')])).toBe(true);
    const got = plays.get('p1');
    expect(got.billed.map((p) => [p.id, p.reversed])).toEqual([['k2', undefined], ['k1', true]]);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(livePlays(got.plays, Date.now()).map((p) => p.id)).toEqual(['k2']);
  });

  test('an open_gift ends its box as a card_end does, but as an open and never as an admin\'s end (#1269): the box is not live, is `opened` and not `reversed`, and one that comes first is held', () => {
    const open = (box: string) => act(`open-${box}`, 'open_gift', { box, did: 'landed', gift: 'g1', why: null }, box);
    const plays = createPlays();
    plays.add([act('k1', 'card', { card: 'present' })]);
    expect(plays.add([open('k1')])).toBe(true);
    expect(plays.get('p1').plays.map((p) => [p.reversed, p.opened])).toEqual([[undefined, true]]);
    expect(livePlays(plays.get('p1').plays, Date.now())).toEqual([]);
    expect(playOver(plays.get('p1').plays[0]!, Date.now(), new Set())).toBe(true);
    const early = createPlays();
    early.add([open('k2')]);
    early.add([act('k2', 'card', { card: 'present' })]);
    expect(early.get('p1').plays.map((p) => [p.reversed, p.opened])).toEqual([[undefined, true]]);
    /* A page that lost the box from its list marks it as an admin's end would; the open, once read, takes that back, and a box an open already ended is never marked again. */
    const lost = createPlays();
    lost.add([act('k3', 'card', { card: 'present' })]);
    expect(lost.setEnded(['k3'])).toBe(true);
    expect(lost.get('p1').plays.map((p) => [p.reversed, p.opened])).toEqual([[true, undefined]]);
    expect(lost.setOpened(['k3'])).toBe(true);
    expect(lost.get('p1').plays.map((p) => [p.reversed, p.opened])).toEqual([[undefined, true]]);
    expect(plays.setEnded(['k1'])).toBe(false);
    expect(plays.get('p1').plays.map((p) => [p.reversed, p.opened])).toEqual([[undefined, true]]);
  });

  test('openingOf reads nothing from a malformed open payload', () => {
    const open = (payload: Record<string, unknown>, character: string | null = 'c1') => ({ ...act('o', 'open_gift', payload, 'k1'), character });
    const good = { box: 'k1', did: 'landed', inside: { card: 'present' }, why: null };
    expect(openingOf(open(good))).toMatchObject({ did: 'landed', by: 'c1', inside: { card: 'present' } });
    expect(openingOf(open({ ...good, did: 'given', inside: { card: 'present', became: 'gift' } }))).toMatchObject({ did: 'given', inside: { card: 'present', became: 'gift' } });
    expect(openingOf(open({ ...good, did: 'given', inside: { card: 'present', became: 3 } }))?.inside).toEqual({ card: 'present' });
    expect(openingOf(open({ ...good, inside: null }))).toBeUndefined();
    expect(openingOf(open({ ...good, inside: 'present' }))).toBeUndefined();
    expect(openingOf(open({ ...good, inside: ['present'] }))).toBeUndefined();
    expect(openingOf(open({ ...good, inside: {} }))).toBeUndefined();
    expect(openingOf(open({ ...good, did: 'vanished' }))).toBeUndefined();
    expect(openingOf(open(good, null))).toBeUndefined();
    expect(openingOf(act('x', 'card_end', good))).toBeUndefined();
  });

  test('setOpened backfills an opening in either order: a play held first, then the opening; an open Act before its box', () => {
    const opening = { at: '2026-10-30T10:00:00.000Z', by: 'c2', did: 'given' as const, inside: { gear: 'hat' }, why: null };
    const late = createPlays();
    late.add([act('k1', 'card', { card: 'present' })]);
    expect(late.setOpened(['k1'])).toBe(true);
    expect(late.get('p1').plays[0]!.opening).toBeUndefined();
    expect(late.setOpened(['k1'], { k1: opening })).toBe(true);
    expect(late.get('p1').plays[0]).toMatchObject({ opened: true, opening });
    expect(late.setOpened(['k1'], { k1: opening })).toBe(false);
    const first = createPlays();
    first.add([act('open-k2', 'open_gift', { box: 'k2', did: 'given', inside: { gear: 'hat' }, why: null }, 'k2')]);
    first.add([act('k2', 'card', { card: 'present' })]);
    expect(first.get('p1').plays[0]).toMatchObject({ opened: true, opening: { did: 'given', inside: { gear: 'hat' } } });
  });

  test('a box\'s open is no admin\'s end to any reader of the store: a kind\'s sign counts it as ended, and an admin\'s end of another play is still `reversed`', () => {
    const plays = createPlays();
    plays.add([act('k1', 'card', { card: 'present' }), act('k2', 'card', { card: 'whoops' }), act('open-k1', 'open_gift', { box: 'k1', did: 'landed', gift: 'g1', why: null }, 'k1'), end('k2')]);
    expect(plays.get('p1').plays.map((p) => [p.id, p.reversed === true, p.opened === true])).toEqual([['k1', false, true], ['k2', true, false]]);
    expect(livePlays(plays.get('p1').plays, Date.now())).toEqual([]);
  });

  test('a card_end that arrives before its play is held, and the play arrives reversed', () => {
    const plays = createPlays();
    plays.add([end('k1')]);
    expect(plays.get('p1').plays).toEqual([]);
    plays.add([act('k1', 'card', { card: 'whoops' })]);
    expect(plays.get('p1').plays.map((p) => p.reversed)).toEqual([true]);
    expect(livePlays(plays.get('p1').plays, Date.now())).toEqual([]);
  });

  test('the same end again changes nothing, and an end is no play of its own', () => {
    const plays = createPlays();
    plays.add([act('k1', 'card', { card: 'whoops' }), end('k1')]);
    const before = plays.get('p1');
    expect(plays.add([end('k1')])).toBe(false);
    expect(plays.get('p1')).toBe(before);
    expect(playOf(end('k1'))).toBeNull();
  });

  test('a play beyond a post that was ended is dropped from the marks too; one on a post stays for the Lens to say so', () => {
    const post = playOf(act('k1', 'card', { card: 'whoops' }))!;
    const beyond = playOf(act('k2', 'card', { card: 'sparkly', reach: 'thread', thread: 'th', ends: '2099-01-01T00:00:00.000Z' }, 'p1'))!;
    const ended = [{ ...post, reversed: true as const }, { ...beyond, reversed: true as const }];
    expect(livePlays(ended, Date.now())).toEqual([]);
    expect(markedPlays(ended, Date.now()).map((p) => p.id)).toEqual(['k1']);
  });
});

/* A play above the posts that a later read of its page no longer holds was ended with no `card_end` to say so: the screen ends it by absence. */
describe('a play ended by being absent from a page read again', () => {
  const at = '2026-10-30T10:00:00.000Z';
  const card = (id: string): Act =>
    ({ id, kind: 'card', character: 'c1', thread: 't', targetActId: 'p1', seq: null, createdAt: at, payload: { card: 'whoops' }, currentPayload: { card: 'whoops' }, editedAt: null, shownEditedAt: null });

  test('marks a held play reversed in place, waking only its post, and says so', () => {
    const plays = createPlays();
    const heard = vi.fn();
    plays.add([card('k1'), card('k2')]);
    plays.subscribe('p1', heard);
    expect(plays.setEnded(['k1'])).toBe(true);
    expect(plays.get('p1').billed.map((p) => [p.id, p.reversed])).toEqual([['k1', true], ['k2', undefined]]);
    expect(livePlays(plays.get('p1').plays, Date.now()).map((p) => p.id)).toEqual(['k2']);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  test('remembers a play not held yet, which arrives reversed, as an early card_end does', () => {
    const plays = createPlays();
    expect(plays.setEnded(['k1'])).toBe(true);
    expect(plays.get('p1').plays).toEqual([]);
    plays.add([card('k1')]);
    expect(plays.get('p1').plays.map((p) => p.reversed)).toEqual([true]);
  });

  test('says nothing changed for a play already ended, or for nothing', () => {
    const plays = createPlays();
    plays.add([card('k1')]);
    expect(plays.setEnded(['k1'])).toBe(true);
    const before = plays.get('p1');
    expect(plays.setEnded(['k1'])).toBe(false);
    expect(plays.setEnded([])).toBe(false);
    expect(plays.get('p1')).toBe(before);
  });
});

/* A play whose first generation failed is refunded and over (0149): the read says so (`untaken` on its Act), and the client reads the flag, never works it out. */
describe('a play that did not take', () => {
  const at = '2026-10-30T10:00:00.000Z';
  const act = (id: string, over: Partial<Act> = {}): Act =>
    ({ id, kind: 'card', character: 'c1', thread: 't', targetActId: 'p1', seq: null, createdAt: at, payload: { card: 'whoops' }, currentPayload: { card: 'whoops' }, editedAt: null, shownEditedAt: null, ...over });

  test('the flag on the Act is on the play, and a play without it has none', () => {
    expect(playOf(act('k1', { untaken: true }))?.untaken).toBe(true);
    expect(playOf(act('k2'))).not.toHaveProperty('untaken');
  });

  test('it is not live: left out of what a post carries, though it stays among the post\'s plays and its marks for the Lens to say so', () => {
    const plays = createPlays();
    plays.add([act('k1'), act('k2', { untaken: true }), act('k3')]);
    const got = plays.get('p1');
    expect(got.plays.map((p) => p.id)).toEqual(['k1', 'k2', 'k3']);
    expect(livePlays(got.plays, Date.now()).map((p) => p.id)).toEqual(['k1', 'k3']);
    expect(markedPlays(got.plays, Date.now()).map((p) => p.id)).toEqual(['k1', 'k2', 'k3']);
  });
});

describe('a cast on a post that has a time (card notes, Part 3)', () => {
  const ended = card({ payload: { card: 'whodunnit', layer: 1, message: '', config: {}, ends: '2026-10-30T00:00:00.000Z' } });
  const after = Date.parse('2026-10-31T00:00:00.000Z');

  test('is kept once its time has passed, in force and marked, so its effect is still drawn and reads `ends`', () => {
    const play = playOf(ended)!;
    expect(play.ends).toBe('2026-10-30T00:00:00.000Z');
    expect(livePlays([play], after)).toEqual([play]);
    expect(markedPlays([play], after)).toEqual([play]);
  });

  const cards = [{ key: 'overreaction', reaction: true as const }, { key: 'blind-study', veil: 'totals' as const }, { key: 'whodunnit', veil: 'author' as const }, { key: 'whoops' }];
  const skull = (over: Record<string, unknown> = {}) => playOf(card({ payload: { card: 'overreaction', layer: 1, message: '', config: { emoji: '\u{1F480}', quadrant: 'excitedPositive' }, ...over } }))!;

  test('a reaction card\'s play adds its kind: the key from the emoji, the quadrant, and whether an admin ended it', () => {
    expect(localKindsOf([skull()], cards)).toEqual([{ key: localKey('\u{1F480}'), emoji: '\u{1F480}', quadrant: 'excitedPositive', play: expect.any(String), ended: false }]);
    expect(localKindsOf([{ ...skull(), reversed: true }], cards)[0]!.ended).toBe(true);
  });

  test('a play that was caught, did not take, holds no one emoji or no quadrant, or is of another card adds none; the same emoji twice is one kind', () => {
    expect(localKindsOf([skull({ caught: 'set' }), { ...skull(), untaken: true }, skull({ config: { emoji: 'ab', quadrant: 'excitedPositive' } }), skull({ config: { emoji: '\u{1F480}', quadrant: 'sideways' } })], cards)).toEqual([]);
    expect(localKindsOf([playOf(card())!], cards)).toEqual([]);
    expect(localKindsOf([skull(), skull()], cards)).toHaveLength(1);
  });

  test('a totals veil hides the totals while its time is ahead and it stands; no other card does', () => {
    const blind = playOf(card({ payload: { card: 'blind-study', layer: 1, message: '', config: {}, ends: '2026-10-30T00:00:00.000Z' } }))!;
    const before = Date.parse('2026-10-29T22:00:00.000Z');
    expect(blindPlaysOf([blind], cards, before)).toEqual([{ play: blind.id, caster: blind.caster, ends: '2026-10-30T00:00:00.000Z' }]);
    expect(blindPlaysOf([blind], cards, after)).toEqual([]);
    expect(blindPlaysOf([{ ...blind, reversed: true }], cards, before)).toEqual([]);
    expect(blindPlaysOf([playOf(ended)!], cards, before)).toEqual([]);
  });
});

describe('a veil that hides a post\'s author', () => {
  const veils = [{ key: 'mask', veil: 'author' as const }, { key: 'blind', veil: 'totals' as const }];
  const ends = '2026-10-30T00:00:00.000Z';
  const before = Date.parse(ends) - 1000;
  const masked = playOf(card({ payload: { card: 'mask', layer: 1, message: '', config: {}, ends } }))!;

  test('stands while its time is ahead, and no longer at its end, ended by an admin, or in any other state that takes a play out of force', () => {
    expect(authorVeiled([masked], veils, before)).toBe(true);
    expect(authorVeiled([masked], veils, Date.parse(ends))).toBe(false);
    for (const off of [{ reversed: true }, { opened: true }, { cut: { card: 'x' } }, { gone: true }, { untaken: true }, { caught: 'trap' }, { faceDown: true }, { reach: 'character' }]) {
      expect(authorVeiled([{ ...masked, ...off } as CardPlay], veils, before), JSON.stringify(off)).toBe(false);
    }
  });
  test('is not a totals veil, and not a card with no veil', () => {
    const blind = playOf(card({ payload: { card: 'blind', layer: 1, message: '', config: {}, ends } }))!;
    const other = playOf(card({ payload: { card: 'whoops', layer: 1, message: '', config: {}, ends } }))!;
    expect(authorVeiled([blind, other], veils, before)).toBe(false);
  });
});

/* A surface (0317): what the page's read carries of it is its covered cells and its live Acts' ids; the live Acts' own words are read where a wall is near. */
describe('a surface, in the store', () => {
  const wall = 'k-wall';
  const drawn = (id: string): Act => ({ id, kind: 'draw', character: 'c1', thread: 't', targetActId: wall, seq: null, createdAt: '2026-10-30T10:00:00.000Z', payload: { strokes: [], cells: '0'.repeat(10000) }, currentPayload: {}, editedAt: null, shownEditedAt: null });
  const play = (): Act => card({ id: wall, payload: { card: 'slab', layer: 1, message: '', config: {} } });

  test('hydrate carries the page\'s surfaces: the cells covered and the live ids, with no Acts read yet', () => {
    const plays = createPlays();
    hydrate(plays, [play()], {}, [], {}, { [wall]: { covered: 120, live: ['d1', 'd2'] } });
    expect(plays.get(POST).surfaces).toEqual({ [wall]: { covered: 120, live: ['d1', 'd2'], acts: null } });
  });

  test('a surface for a play not here yet is kept for when it is, and a later page\'s numbers replace the earlier\'s', () => {
    const plays = createPlays();
    plays.setSurfaces({ [wall]: { covered: 5, live: ['d1'] } });
    expect(plays.get(POST).surfaces).toEqual({});
    plays.add([play()]);
    expect(plays.get(POST).surfaces[wall]).toMatchObject({ covered: 5, live: ['d1'] });
    plays.setSurfaces({ [wall]: { covered: 9, live: ['d1', 'd2'] } });
    expect(plays.get(POST).surfaces[wall]).toMatchObject({ covered: 9, live: ['d1', 'd2'] });
  });

  test('a change to a surface wakes its post alone, and the same again wakes none', () => {
    const plays = createPlays();
    plays.add([play()]);
    const here = vi.fn();
    const there = vi.fn();
    plays.subscribe(POST, here);
    plays.subscribe(OTHER, there);
    plays.setSurfaces({ [wall]: { covered: 5, live: [] } });
    expect(here).toHaveBeenCalledTimes(1);
    plays.setSurfaces({ [wall]: { covered: 5, live: [] } });
    expect(here).toHaveBeenCalledTimes(1);
    expect(there).not.toHaveBeenCalled();
  });

  test('a surface\'s Acts are read once when asked for, and again on a change; a play never asked for is never read', async () => {
    const plays = createPlays();
    plays.add([play()]);
    const surfaceActs = vi.fn(async () => ({ covered: 7, acts: [drawn('d1')], older: 0 }));
    const api = { surfaceActs } as never;
    expect(plays.wantSurface(wall)).toBe(true);
    expect(plays.wantSurface(wall)).toBe(false);
    await readSurface(api, plays, wall);
    expect(surfaceActs).toHaveBeenCalledWith(wall);
    expect(plays.get(POST).surfaces[wall]).toMatchObject({ covered: 7, acts: [expect.objectContaining({ id: 'd1' })] });
    expect(plays.wantsSurface(wall)).toBe(true);
    expect(plays.wantsSurface('other-wall')).toBe(false);
  });

  test('a read that fails leaves the surface as it was, keeps the want, and is tried again after the backoff until it lands', async () => {
    vi.useFakeTimers();
    try {
      const plays = createPlays();
      plays.add([play()]);
      expect(plays.wantSurface(wall)).toBe(true);
      const surfaceActs = vi.fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue({ covered: 3, acts: [drawn('d1')], older: 0 });
      await readSurface({ surfaceActs } as never, plays, wall);
      expect(plays.get(POST).surfaces[wall]?.acts ?? null).toBeNull();
      expect(plays.wantsSurface(wall)).toBe(true);
      await vi.advanceTimersByTimeAsync(backoff(0) - 1);
      expect(surfaceActs).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(2);
      expect(surfaceActs).toHaveBeenCalledTimes(2);
      expect(plays.get(POST).surfaces[wall]).toMatchObject({ covered: 3, acts: [expect.objectContaining({ id: 'd1' })] });
    } finally { vi.useRealTimers(); }
  });

  test('a read that keeps failing is tried a bounded number of times, and the want stays so a broadcast reads again', async () => {
    vi.useFakeTimers();
    try {
      const plays = createPlays();
      plays.add([play()]);
      plays.wantSurface(wall);
      const surfaceActs = vi.fn().mockRejectedValue(new Error('offline'));
      await readSurface({ surfaceActs } as never, plays, wall);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(surfaceActs.mock.calls.length).toBe(REPEAT_TRIES);
      expect(plays.wantsSurface(wall)).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  test('an answer that lands after a newer one is dropped', async () => {
    const plays = createPlays();
    plays.add([play()]);
    const later: ((v: unknown) => void)[] = [];
    const surfaceActs = vi.fn(() => new Promise((resolve) => { later.push(resolve); }));
    const first = readSurface({ surfaceActs } as never, plays, wall);
    const second = readSurface({ surfaceActs } as never, plays, wall);
    later[1]!({ covered: 9, acts: [drawn('new')], older: 0 });
    await second;
    later[0]!({ covered: 1, acts: [drawn('old')], older: 0 });
    await first;
    expect(plays.get(POST).surfaces[wall]).toMatchObject({ covered: 9, acts: [expect.objectContaining({ id: 'new' })] });
  });

  test('a read that finds no surface leaves the cells covered as they were', async () => {
    const plays = createPlays();
    plays.add([play()]);
    plays.setSurfaces({ [wall]: { covered: 40, live: ['d1'] } });
    await readSurface({ surfaceActs: async () => null } as never, plays, wall);
    expect(plays.get(POST).surfaces[wall]).toMatchObject({ covered: 40 });
  });

  test('a page read again reads the acts of a wanted wall whose live list changed, and no other', async () => {
    const plays = createPlays();
    const other = 'k-other';
    plays.add([play(), card({ id: other, payload: { card: 'slab', layer: 1, message: '', config: {} } }), card({ id: 'k-third', payload: { card: 'slab', layer: 1, message: '', config: {} } })]);
    plays.setSurfaceActs(wall, 1, [drawn('d1')]);
    plays.setSurfaceActs(other, 1, [drawn('e1')]);
    plays.wantSurface(wall); plays.wantSurface(other);
    const surfaceActs = vi.fn(async () => ({ covered: 2, acts: [drawn('d1'), drawn('d2')], older: 0 }));
    const surfaces = { [wall]: { covered: 2, live: ['d1', 'd2'] }, [other]: { covered: 1, live: ['e1'] }, 'k-third': { covered: 5, live: ['z'] } };
    plays.setSurfaces(surfaces);
    await rereadSurfaces({ surfaceActs } as never, plays, surfaces);
    expect(surfaceActs.mock.calls).toEqual([[wall]]);
  });

  test('a draw or a wash is no card effect and no line of a thread', () => {
    expect(holdsEffects('draw')).toBe(false);
    expect(holdsEffects('wash')).toBe(false);
  });
});

/* A card that keeps (Feelin' Glam): its ended thread play is kept by the marks, for the pages that hold a post it falls on. */
describe('a play of a card that keeps, once its time is up', () => {
  const ENDS = '2026-11-08T12:00:00.000Z';
  const AFTER = Date.parse('2026-11-09T12:00:00.000Z');
  const thread = (id: string, card: string, over: Record<string, unknown> = {}) => playOf(act(id, 'card', { card, reach: 'thread', thread: 'th', ends: ENDS, ...over }, 'p1'))!;
  const keeps = new Set(['keeper']);
  const act = (id: string, kind: Act['kind'], payload: Record<string, unknown>, target: string | null = 'p1'): Act =>
    ({ id, kind, character: 'c1', thread: 't', targetActId: target, seq: null, createdAt: '2026-11-01T12:00:00.000Z', payload, currentPayload: payload, editedAt: null, shownEditedAt: null });

  test('markedPlays keeps an ended keeping play and drops an ended plain one; a reversed keeping play goes, and a live play of either stays', () => {
    const kept = thread('k1', 'keeper');
    const plain = thread('k2', 'sparkly');
    expect(markedPlays([kept, plain], AFTER, keeps).map((p) => p.id)).toEqual(['k1']);
    expect(markedPlays([kept, plain], AFTER).map((p) => p.id), 'no keeping card named: both go, as before').toEqual([]);
    expect(markedPlays([{ ...kept, reversed: true as const }], AFTER, keeps)).toEqual([]);
    expect(markedPlays([kept, plain], Date.parse('2026-11-02T00:00:00.000Z'), keeps).map((p) => p.id)).toEqual(['k1', 'k2']);
  });

  test('playsFallingOn: a live play falls on every post, an ended keeping play only on a post written inside its window, a reversed or untaken play on none', () => {
    const kept = { ...thread('k1', 'keeper'), playedAt: '2026-11-01T12:00:00.000Z' };
    const plain = { ...thread('k2', 'sparkly'), playedAt: '2026-11-01T12:00:00.000Z' };
    const inside = { createdAt: '2026-11-03T00:00:00.000Z' };
    const before = { createdAt: '2026-10-31T00:00:00.000Z' };
    const late = { createdAt: '2026-11-08T12:00:01.000Z' };
    const ids = (post: { createdAt: string }, plays: typeof kept[], now: number) => playsFallingOn(plays, post, keeps, now).map((p) => p.id);
    const live = Date.parse('2026-11-05T00:00:00.000Z');
    expect(ids(before, [kept, plain], live)).toEqual(['k1', 'k2']);
    expect(ids(inside, [kept, plain], AFTER)).toEqual(['k1']);
    expect(ids(before, [kept], AFTER)).toEqual([]);
    expect(ids(late, [kept], AFTER)).toEqual([]);
    expect(ids(inside, [{ ...kept, reversed: true as const }, { ...plain, untaken: true as const }], live)).toEqual([]);
    /* An admin's end of a worn-off keeping play takes its level off the post written inside its window at once. */
    expect(ids(inside, [kept], AFTER)).toEqual(['k1']);
    expect(ids(inside, [{ ...kept, reversed: true as const }], AFTER)).toEqual([]);
  });

  test('markedPlays, given the post\'s date, marks an ended keeping character play only on a post written inside its window; a live one on every post', () => {
    const kept = { ...playOf(act('m1', 'card', { card: 'keeper', reach: 'character', character: 'c1', ends: ENDS }, null))!, playedAt: '2026-11-01T12:00:00.000Z' };
    const plain = { ...playOf(act('m2', 'card', { card: 'sparkly', reach: 'character', character: 'c1', ends: ENDS }, null))!, playedAt: '2026-11-01T12:00:00.000Z' };
    const inside = '2026-11-03T00:00:00.000Z';
    const outside = ['2026-10-31T00:00:00.000Z', '2026-11-08T12:00:01.000Z'];
    expect(markedPlays([kept, plain], AFTER, keeps, inside).map((p) => p.id)).toEqual(['m1']);
    for (const at of outside) expect(markedPlays([kept], AFTER, keeps, at)).toEqual([]);
    const live = Date.parse('2026-11-05T00:00:00.000Z');
    for (const at of [inside, ...outside]) expect(markedPlays([kept, plain], live, keeps, at).map((p) => p.id)).toEqual(['m1', 'm2']);
    expect(markedPlays([{ ...kept, reversed: true as const }], AFTER, keeps, inside)).toEqual([]);
    /* A thread play has no post to be asked of: its mark is the thread head's, whatever date is given. */
    expect(markedPlays([thread('k1', 'keeper')], AFTER, keeps, outside[0]).map((p) => p.id)).toEqual(['k1']);
  });

  test('markedPlays marks a post dated exactly at the play\'s date, and not one dated exactly at its end', () => {
    const kept = { ...playOf(act('m1', 'card', { card: 'keeper', reach: 'character', character: 'c1', ends: ENDS }, null))!, playedAt: '2026-11-01T12:00:00.000Z' };
    expect(markedPlays([kept], AFTER, keeps, kept.playedAt).map((p) => p.id)).toEqual(['m1']);
    expect(markedPlays([kept], AFTER, keeps, ENDS)).toEqual([]);
  });

  test('the Lens says how an ended keeping play ends, in the words of a live one\'s end', () => {
    const live = defaultView({ name: 'Keeper', keeps: true }, undefined, undefined, ENDS, [], Date.parse('2026-11-02T00:00:00.000Z')).ends!;
    expect(live).toMatch(/^Ends /u);
    expect(defaultView({ name: 'Keeper', keeps: true }, undefined, undefined, ENDS, [], AFTER).ends).toBe(`${live.replace(/^Ends /u, 'Ended ')}. Posts written while it was up keep it.`);
    expect(defaultView({ name: 'Keeper', keeps: true }, undefined, undefined, ENDS, [], Date.parse('2026-11-02T00:00:00.000Z')).ends, 'still up: the live words').toBe(live);
    expect(defaultView({ name: 'Plain' }, undefined, undefined, ENDS, [], AFTER).ends, 'a card that does not keep says it ended, and no such thing').toBe(live.replace(/^Ends /u, 'Ended '));
  });
});

/* Card notes, part 5: a heart or an Unban is a play that is over when it lands, a fall is spent by a filing, a watch is an ordinary play on a character. */
describe('the discipline plays', () => {
  const NOW = Date.parse('2026-10-29T21:20:00.000Z');
  const TARGET = '55555555-0000-4000-8000-000000000001';
  const heart = (over: Record<string, unknown> = {}) => card({ payload: { card: 'heart', message: '', config: {}, reach: 'character', character: TARGET, targetName: 'Bo Face', instant: true, took: 2, ...over } });

  test('an instant play is a play on the post it was played from, with no reach and no place beyond the post, and it says what it took', () => {
    const act = heart();
    const play = playOf(act)!;
    expect(play).toMatchObject({ id: act.id, card: 'heart', post: POST, instant: true, took: 2, targetName: 'Bo Face' });
    expect(play).not.toHaveProperty('reach');
    expect(play).not.toHaveProperty('on');
    expect(play).not.toHaveProperty('ends');
  });

  test('an unban play says how many bans it lifted', () => {
    const play = playOf(heart({ took: undefined, lifted: [{ ban: 'b1', until: '2026-11-01T00:00:00.000Z' }, { ban: 'b2', until: '2026-11-02T00:00:00.000Z' }] }))!;
    expect(play).toMatchObject({ instant: true, lifted: 2 });
    expect(play).not.toHaveProperty('took');
  });

  test('an instant play with no post is no play, and a play that is not instant takes no took or lifted', () => {
    expect(playOf(card({ targetActId: null, payload: { card: 'heart', reach: 'character', character: TARGET, instant: true, took: 1 } }))).toBeNull();
    expect(playOf(card({ payload: { card: 'whoops', took: 3, lifted: [{}] } }))).not.toHaveProperty('took');
  });

  test('is marked and not live: the mark and the Lens row stay, and it draws no layer', () => {
    const plays = createPlays();
    const act = heart();
    plays.add([act]);
    const got = plays.get(POST).plays;
    expect(got.map((p) => p.id)).toEqual([act.id]);
    expect(livePlays(got, NOW)).toEqual([]);
    expect(markedPlays(got, NOW).map((p) => p.id)).toEqual([act.id]);
  });

  test('a spent fall stays a mark and is left out of the live plays; one that was not spent stays live', () => {
    const plays = createPlays();
    const fall = card({ payload: { card: 'fall', layer: 1, message: '', config: {} } });
    const waiting = card({ payload: { card: 'fall', layer: 2, message: '', config: {} } });
    plays.add([fall, waiting]);
    expect(plays.setSpent([fall.id])).toBe(true);
    expect(plays.setSpent([fall.id])).toBe(false);
    const got = plays.get(POST).plays;
    expect(got.find((p) => p.id === fall.id)).toMatchObject({ spent: true });
    expect(got.find((p) => p.id === waiting.id)).not.toHaveProperty('spent');
    expect(livePlays(got, NOW).map((p) => p.id)).toEqual([waiting.id]);
    expect(markedPlays(got, NOW).map((p) => p.id)).toEqual([fall.id, waiting.id]);
  });

  test('a spent fall holds its place in the stack, as the server counts it, and an ended fall or an instant play holds none', () => {
    const plays = createPlays();
    const fall = card({ payload: { card: 'fall', layer: 1, message: '', config: {} } });
    const ended = card({ payload: { card: 'fall', layer: 2, message: '', config: {} } });
    const instant = heart();
    plays.add([fall, ended, instant, card({ kind: 'card_end', targetActId: ended.id, payload: { why: 'reversed', by: 'admin' } })]);
    plays.setSpent([fall.id, ended.id]);
    const got = plays.get(POST).plays;
    expect(stackPlays(got, NOW).map((p) => p.id)).toEqual([fall.id]);
    expect(livePlays(got, NOW)).toEqual([]);
  });

  test('a spent mark that is learned before its play arrives is kept for when it does, and a page that carries it hydrates it', () => {
    const plays = createPlays();
    const fall = card({ payload: { card: 'fall', layer: 1, message: '', config: {} } });
    plays.setSpent([fall.id]);
    hydrate(plays, [fall], {}, [], {}, {}, [fall.id]);
    expect(plays.get(POST).plays[0]).toMatchObject({ spent: true });
  });

  test('an admin ending a fall is an ended play, not a spent one', () => {
    const plays = createPlays();
    const fall = card({ payload: { card: 'fall', layer: 1, message: '', config: {} } });
    plays.add([fall, card({ kind: 'card_end', targetActId: fall.id, payload: { why: 'reversed', by: 'admin' } })]);
    expect(plays.get(POST).plays[0]).toMatchObject({ reversed: true });
    expect(plays.get(POST).plays[0]).not.toHaveProperty('spent');
  });

  test('a watch is a character play with a time up, as any is: drawn on its character until it ends, and gone after', () => {
    const watch = card({ payload: { card: 'watch', message: '', config: {}, reach: 'character', character: TARGET, targetName: 'Bo Face', ends: '2026-10-30T21:16:00.000Z' } });
    const play = playOf(watch)!;
    expect(play).toMatchObject({ card: 'watch', reach: 'character', on: TARGET, ends: '2026-10-30T21:16:00.000Z', post: POST });
    expect(play).not.toHaveProperty('instant');
    expect(livePlays([play], NOW)).toHaveLength(1);
    expect(markedPlays([play], NOW)).toHaveLength(1);
    expect(livePlays([play], Date.parse('2026-10-31T00:00:00.000Z'))).toEqual([]);
    expect(markedPlays([play], Date.parse('2026-10-31T00:00:00.000Z'))).toEqual([]);
    const plays = createPlays();
    plays.add([watch]);
    expect(plays.get(TARGET).plays.map((p) => p.id)).toEqual([watch.id]);
  });
});

const NOW_MS = Date.parse('2026-10-30T12:00:00.000Z');
const NO_KEEPS: ReadonlySet<string> = new Set();
const play = (over: Partial<CardPlay> = {}): CardPlay => ({ ...playOf(card({ payload: { card: 'whoops', message: '', config: {} } }))!, ...over });

describe('playOver', () => {
  const at = (ms: number): string => new Date(ms).toISOString();

  test.each<[string, Partial<CardPlay>]>([
    ['caught', { caught: POST }],
    ['reversed', { reversed: true }],
    ['untaken', { untaken: true }],
    ['instant', { instant: true }],
    ['spent', { spent: true }],
    ['revealed', { revealed: { card: 'whoops', spring: POST, at: at(NOW_MS) } }],
  ])('a %s play is over', (_name, over) => {
    expect(playOver(play(over), NOW_MS, NO_KEEPS)).toBe(true);
  });

  test('a play whose ends is one ms ahead is not over, and at its end it is', () => {
    const ends = play({ ends: at(NOW_MS + 1) });
    expect(playOver(ends, NOW_MS, NO_KEEPS)).toBe(false);
    expect(playOver(ends, NOW_MS + 1, NO_KEEPS)).toBe(true);
  });

  test('a play whose ends has passed is not over where its card keeps', () => {
    const kept = play({ card: 'stick-around', ends: at(NOW_MS - 1) });
    expect(playOver(kept, NOW_MS, new Set(['stick-around']))).toBe(false);
    expect(playOver(play({ card: 'stick-around', ends: at(NOW_MS - 1) }), NOW_MS, NO_KEEPS)).toBe(true);
  });

  test('a play in then whose ends has passed is not over, but one in then that is caught is', () => {
    const timed = play({ ends: at(NOW_MS - 1) });
    expect(playOver(timed, NOW_MS, NO_KEEPS, new Set([timed.id]))).toBe(false);
    const caught = play({ ends: at(NOW_MS - 1), caught: POST });
    expect(playOver(caught, NOW_MS, NO_KEEPS, new Set([caught.id]))).toBe(true);
  });

  test('a play with only starts ahead is not over', () => {
    const later = playOf(card({ payload: { card: 'whoops', starts: at(NOW_MS + 60_000) } }))!;
    expect(later.starts).toBe(at(NOW_MS + 60_000));
    expect(later.ends).toBeUndefined();
    expect(playOver(later, NOW_MS, NO_KEEPS)).toBe(false);
  });
});

describe('kindSpent', () => {
  test('is false for a kind with no plays', () => {
    expect(kindSpent([], NOW_MS, NO_KEEPS)).toBe(false);
  });

  test('is false for one live play and one caught', () => {
    expect(kindSpent([play(), play({ caught: POST })], NOW_MS, NO_KEEPS)).toBe(false);
  });

  test('is true for two plays that are both over', () => {
    expect(kindSpent([play({ caught: POST }), play({ instant: true })], NOW_MS, NO_KEEPS)).toBe(true);
  });
});

describe('kindFinished', () => {
  const p = play();
  const clean = { [p.id]: { version: 1, state: { clean: true } } } as unknown as Parameters<typeof kindFinished>[3];
  const rule = (drawsEffect?: { cleared?: (state: unknown) => boolean }) => [{ key: p.card, ...(drawsEffect ? { drawsEffect } : {}) }] as unknown as Parameters<typeof kindFinished>[4];

  test('a live play whose card says its saved state clears it is finished; one with nothing saved, or saved and not clear, is not', () => {
    const rules = rule({ cleared: (s) => (s as { clean: boolean }).clean });
    expect(kindFinished([p], NOW_MS, NO_KEEPS, clean, rules)).toBe(true);
    expect(kindFinished([p], NOW_MS, NO_KEEPS, {}, rules)).toBe(false);
    expect(kindFinished([p], NOW_MS, NO_KEEPS, clean, rule({ cleared: () => false }))).toBe(false);
  });

  test('a saved state finishes no play of a card with no rules here, with no effect of its own, or that says nothing of clearing', () => {
    for (const rules of [[], rule(), rule({})]) expect(kindFinished([p], NOW_MS, NO_KEEPS, clean, rules)).toBe(false);
  });

  test('a play shown as it stood is not finished by its end since', () => {
    const over = play({ ends: new Date(NOW_MS - 1).toISOString() });
    expect(kindFinished([over], NOW_MS, NO_KEEPS, {}, [])).toBe(true);
    expect(kindFinished([over], NOW_MS, NO_KEEPS, {}, [], new Set([over.id]))).toBe(false);
  });
});

/* A back that sprang into a lockout (docs/plans/2026-11-22-lockout-in-force-design.md): one rule, read by inForce, playOver and nextEnd. */
describe('a sprung back with a lockout', () => {
  const at = (ms: number): string => new Date(ms).toISOString();
  const sprung = (until: string | undefined, over: Partial<CardPlay> = {}): CardPlay =>
    play({ faceDown: true, card: `${CARD_BACK}:sp`, revealed: { card: 'snare', spring: 'sp', at: at(NOW_MS - 1000), ...(until !== undefined ? { until } : {}) }, ...over });

  test('a live lockout is not over; past its until it is; reversed it is; with no until it is', () => {
    expect(playOver(sprung(at(NOW_MS + 1)), NOW_MS, NO_KEEPS)).toBe(false);
    expect(playOver(sprung(at(NOW_MS)), NOW_MS, NO_KEEPS)).toBe(true);
    expect(playOver(sprung(at(NOW_MS - 1)), NOW_MS, NO_KEEPS)).toBe(true);
    expect(playOver(sprung(at(NOW_MS + 1), { reversed: true }), NOW_MS, NO_KEEPS)).toBe(true);
    expect(playOver(sprung(undefined), NOW_MS, NO_KEEPS)).toBe(true);
  });

  test('kindSpent holds while a lockout is live, and falls when it runs out', () => {
    expect(kindSpent([sprung(at(NOW_MS + 1))], NOW_MS, NO_KEEPS)).toBe(false);
    expect(kindSpent([sprung(at(NOW_MS + 1))], NOW_MS + 1, NO_KEEPS)).toBe(true);
  });

  test('in a moment, a lockout past its until is not over, a sprung back with no until is, and a reversed one is', () => {
    const ran = sprung(at(NOW_MS - 1));
    expect(playOver(ran, NOW_MS, NO_KEEPS, new Set([ran.id]))).toBe(false);
    const none = sprung(undefined);
    expect(playOver(none, NOW_MS, NO_KEEPS, new Set([none.id]))).toBe(true);
    const ended = sprung(at(NOW_MS - 1), { reversed: true });
    expect(playOver(ended, NOW_MS, NO_KEEPS, new Set([ended.id]))).toBe(true);
  });

  test('lockoutLive is true only with an until ahead and no admin end', () => {
    expect(lockoutLive(sprung(at(NOW_MS + 1)), NOW_MS)).toBe(true);
    expect(lockoutLive(sprung(at(NOW_MS)), NOW_MS)).toBe(false);
    expect(lockoutLive(sprung(undefined), NOW_MS)).toBe(false);
    expect(lockoutLive(sprung(at(NOW_MS + 1), { reversed: true }), NOW_MS)).toBe(false);
    expect(lockoutLive(play(), NOW_MS)).toBe(false);
  });

  test('playOver is the opposite of inForce for every sprung back', () => {
    for (const until of [undefined, at(NOW_MS - 5), at(NOW_MS), at(NOW_MS + 5)]) {
      for (const over of [{}, { reversed: true as const }, { caught: POST }]) {
        for (const now of [NOW_MS - 10, NOW_MS, NOW_MS + 10]) {
          const p = sprung(until, over);
          expect(playOver(p, now, NO_KEEPS)).toBe(!inForce(p, now, false));
        }
      }
    }
  });
});

describe('nextEnd wakes at a back\'s or a lockout\'s end', () => {
  const at = (ms: number): string => new Date(ms).toISOString();
  const back = (over: Partial<CardPlay> = {}): CardPlay => play({ faceDown: true, card: CARD_BACK, ...over });
  const sprungTo = (until: string): CardPlay => back({ card: `${CARD_BACK}:sp`, revealed: { card: 'snare', spring: 'sp', at: at(NOW_MS - 1000), until } });

  test('a face-down back\'s endsAt', () => {
    expect(nextEnd([back({ endsAt: at(NOW_MS + 500) })], NOW_MS)).toBe(NOW_MS + 500);
  });
  test('a sprung back\'s until', () => {
    expect(nextEnd([sprungTo(at(NOW_MS + 700))], NOW_MS)).toBe(NOW_MS + 700);
  });
  test('neither of a back taken back, nor a sprung back\'s endsAt, nor a lockout already run out', () => {
    expect(nextEnd([back({ endsAt: at(NOW_MS + 500), takenBack: { at: at(NOW_MS) } })], NOW_MS)).toBeNull();
    expect(nextEnd([back({ endsAt: at(NOW_MS + 500), revealed: { card: 'snare', spring: 'sp', at: at(NOW_MS) } })], NOW_MS)).toBeNull();
    expect(nextEnd([sprungTo(at(NOW_MS - 1))], NOW_MS)).toBeNull();
  });

  test('a back with no endsAt, or one that does not parse, schedules no wake', () => {
    expect(nextEnd([back({ endsAt: null })], NOW_MS)).toBeNull();
    expect(nextEnd([back({ endsAt: 'not a time' })], NOW_MS)).toBeNull();
  });
  test('the soonest of a mix', () => {
    expect(nextEnd([play({ ends: at(NOW_MS + 900) }), back({ endsAt: at(NOW_MS + 300) }), sprungTo(at(NOW_MS + 600))], NOW_MS)).toBe(NOW_MS + 300);
    expect(nextEnd([play({ ends: at(NOW_MS + 900) }), back({ endsAt: at(NOW_MS + 800) }), sprungTo(at(NOW_MS + 600))], NOW_MS)).toBe(NOW_MS + 600);
  });
});

describe('a spring into a lockout that arrives before its back', () => {
  const at = '2026-10-30T10:00:00.000Z';
  const base = (id: string, kind: Act['kind'], payload: Record<string, unknown>, target: string | null = 'p1'): Act =>
    ({ id, kind, character: kind === 'card_end' ? null : 'c1', thread: 't', targetActId: target, seq: null, createdAt: at, payload, currentPayload: payload, editedAt: null, shownEditedAt: null });
  const until = new Date(Date.now() + 86_400_000).toISOString();
  const spring = { card: 'snare', trigger: 'cast', did: 'lockedOut', until, set: 's1', by: 'k2' };

  test('keeps the lockout, and the back is in force', () => {
    const plays = createPlays();
    plays.add([base('sp', 'spring', spring)]);
    plays.add([base('s1', 'set', {})]);
    const got = plays.get('p1').plays[0]!;
    expect(got.revealed?.until).toBe(until);
    expect(inForce(got, Date.now(), false)).toBe(true);
  });

  test('an admin end of the spring read before the back marks it reversed', () => {
    const plays = createPlays();
    plays.add([base('sp', 'spring', spring), base('end-sp', 'card_end', { why: 'reversed', by: 'admin' }, 'sp')]);
    plays.add([base('s1', 'set', {})]);
    const got = plays.get('p1').plays[0]!;
    expect(got.reversed).toBe(true);
    expect(inForce(got, Date.now(), false)).toBe(false);
  });
});

/* The Buzzkill (docs/plans/2026-11-21-buzzkill-design.md, section 3.4): a cutting play names the Gimmick play it ended, which the store marks cut, whichever arrives first. */
describe('a Gimmick a cutting card ended', () => {
  const at = '2026-10-30T10:00:00.000Z';
  const act = (id: string, kind: Act['kind'], payload: Record<string, unknown>, target: string | null = 'p1'): Act =>
    ({ id, kind, character: kind === 'card_end' ? null : 'c1', thread: 't', targetActId: target, seq: null, createdAt: at, payload, currentPayload: payload, editedAt: null, shownEditedAt: null });
  const gimmick = () => act('g1', 'card', { card: 'jimmy-wails' });
  const cutting = () => act('b1', 'card', { card: 'buzzkill', instant: true, cut: { play: 'g1', card: 'jimmy-wails' } });
  const end = (play: string) => act(`end-${play}`, 'card_end', { why: 'reversed', by: 'admin' }, play);

  test('playOf reads a well-formed cut, and drops a malformed one', () => {
    expect(playOf(cutting())).toMatchObject({ instant: true, cuts: { play: 'g1', card: 'jimmy-wails' } });
    for (const bad of [null, 'g1', [], {}, { play: 'g1' }, { card: 'x' }, { play: 1, card: 'x' }, { play: 'g1', card: 2 }]) {
      expect(playOf(act('b2', 'card', { card: 'buzzkill', cut: bad }))).not.toHaveProperty('cuts');
    }
  });

  test('the cutting play arriving after marks the named play cut, in place and waking its post', () => {
    const plays = createPlays();
    const heard = vi.fn();
    plays.add([gimmick()]);
    plays.subscribe('p1', heard);
    expect(plays.add([cutting()])).toBe(true);
    const got = plays.get('p1');
    expect(got.plays.find((p) => p.id === 'g1')?.cut).toEqual({ by: 'b1', card: 'buzzkill' });
    expect(heard).toHaveBeenCalled();
    expect(got.plays.find((p) => p.id === 'b1')).not.toHaveProperty('cut');
  });

  test('the cutting play arriving first is held, and the Gimmick arrives cut', () => {
    const plays = createPlays();
    plays.add([cutting()]);
    plays.add([gimmick()]);
    expect(plays.get('p1').plays.find((p) => p.id === 'g1')?.cut).toEqual({ by: 'b1', card: 'buzzkill' });
  });

  test('stackPlays and livePlays leave a cut play out, and markedPlays keeps it', () => {
    const plays = createPlays();
    plays.add([gimmick(), cutting()]);
    const all = plays.get('p1').plays;
    expect(livePlays(all, Date.now()).map((p) => p.id)).toEqual([]);
    expect(stackPlays(all, Date.now()).map((p) => p.id)).toEqual([]);
    expect(markedPlays(all, Date.now()).map((p) => p.id).sort()).toEqual(['b1', 'g1']);
  });

  test('a card_end on the cutting play clears the cut, and the Gimmick is back', () => {
    const plays = createPlays();
    plays.add([gimmick(), cutting()]);
    expect(plays.add([end('b1')])).toBe(true);
    const got = plays.get('p1');
    expect(got.plays.find((p) => p.id === 'g1')).not.toHaveProperty('cut');
    expect(got.plays.find((p) => p.id === 'b1')?.reversed).toBe(true);
    expect(livePlays(got.plays, Date.now()).map((p) => p.id)).toEqual(['g1']);
  });

  test('an end that came before the cutting play, or setEnded after it, leaves no cut', () => {
    const early = createPlays();
    early.add([end('b1'), gimmick(), cutting()]);
    expect(early.get('p1').plays.find((p) => p.id === 'g1')).not.toHaveProperty('cut');
    const late = createPlays();
    late.add([cutting()]);
    late.setEnded(['b1']);
    late.add([gimmick()]);
    expect(late.get('p1').plays.find((p) => p.id === 'g1')).not.toHaveProperty('cut');
    const held = createPlays();
    held.add([gimmick(), cutting()]);
    held.setEnded(['b1']);
    expect(held.get('p1').plays.find((p) => p.id === 'g1')).not.toHaveProperty('cut');
  });

  test('two cutters of one Gimmick: the first un-reversed cutter marks it, held or in place, and a later one marks it once the first is ended', () => {
    const second = () => act('b2', 'card', { card: 'buzzkill', instant: true, cut: { play: 'g1', card: 'jimmy-wails' } });
    const held = createPlays();
    held.add([cutting(), second()]);
    held.add([gimmick()]);
    expect(held.get('p1').plays.find((p) => p.id === 'g1')?.cut?.by).toBe('b1');
    const placed = createPlays();
    placed.add([gimmick(), cutting(), second()]);
    expect(placed.get('p1').plays.find((p) => p.id === 'g1')?.cut?.by).toBe('b1');
    placed.add([end('b1')]);
    expect(placed.get('p1').plays.find((p) => p.id === 'g1')?.cut?.by).toBe('b2');
    const early = createPlays();
    early.add([cutting(), second(), end('b1')]);
    early.add([gimmick()]);
    expect(early.get('p1').plays.find((p) => p.id === 'g1')?.cut?.by).toBe('b2');
  });

  test('two cutters ended out of order: ending the second while the first still marks leaves it cut', () => {
    const second = () => act('b2', 'card', { card: 'buzzkill', instant: true, cut: { play: 'g1', card: 'jimmy-wails' } });
    const plays = createPlays();
    plays.add([gimmick(), cutting(), second()]);
    plays.add([end('b2')]);
    expect(plays.get('p1').plays.find((p) => p.id === 'g1')?.cut?.by).toBe('b1');
    plays.add([end('b1')]);
    expect(plays.get('p1').plays.find((p) => p.id === 'g1')).not.toHaveProperty('cut');
  });

  test('asThen strips the cut of a play stood in a moment, and keeps the array where nothing changes', () => {
    const base = { id: 'g', card: 'k', layer: 1, caster: 'c', message: '', config: {}, playedAt: '2026-10-01T00:00:00Z', post: 'p' };
    const plays = [{ ...base, cut: { by: 'b', card: 'x' } }] as CardPlay[];
    expect(asThen(plays, new Set(['g']))[0]).not.toHaveProperty('cut');
    expect(asThen(plays, new Set(['other']))).toBe(plays);
  });

  test('markedPlays drops a cut play beyond a post, as it drops a reversed one, and keeps one on a post', () => {
    const base = { id: 'g', card: 'k', layer: 1, caster: 'c', message: '', config: {}, playedAt: '2026-10-01T00:00:00Z', post: 'p', cut: { by: 'b', card: 'x' } };
    const far = { ...base, reach: 'character' as const, on: 'ch', ends: '2099-01-01T00:00:00Z' } as CardPlay;
    expect(markedPlays([far], Date.now())).toEqual([]);
    expect(markedPlays([base as CardPlay], Date.now())).toHaveLength(1);
  });
});

describe('the count of each kind on a post (post plays, section 1)', () => {
  const at = '2026-10-30T10:00:00.000Z';
  const act = (id: string, over: Partial<Act> = {}, payload: Record<string, unknown> = { card: 'whoops' }): Act =>
    ({ id, kind: 'card', character: 'c1', thread: 't', targetActId: 'p1', seq: null, createdAt: at, payload, currentPayload: payload, editedAt: null, shownEditedAt: null, ...over });
  const set = (id: string): Act => act(id, { kind: 'set' }, {});
  const spring = (id: string, of: string): Act => act(id, { kind: 'spring' }, { card: 'snare', trigger: 'cast', outcome: { do: 'payout' }, set: of });

  test('setCounts holds each kind\'s count on its post, the back kind under CARD_BACK, and wakes the post', () => {
    const plays = createPlays();
    const woke = vi.fn();
    plays.subscribe('p1', woke);
    plays.setCounts([{ post: 'p1', card: 'whoops', all: 45, took: 44 }, { post: 'p1', card: null, all: 3, took: 3 }]);
    expect(woke).toHaveBeenCalledTimes(1);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 45, took: 44 });
    expect(plays.get('p1').counts.get(CARD_BACK)).toEqual({ all: 3, took: 3 });
    expect(plays.get('p2').counts.size).toBe(0);
  });

  test('a kind with no count from the server counts its held plays', () => {
    const plays = createPlays();
    plays.add([act('k1'), act('k2', { untaken: true }), act('k3', {}, { card: 'stick-around' })]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 2, took: 1 });
    expect(plays.get('p1').counts.get('stick-around')).toEqual({ all: 1, took: 1 });
  });

  test('a new live play raises its kind\'s count once; the same play again does not', () => {
    const plays = createPlays();
    plays.setCounts([{ post: 'p1', card: 'whoops', all: 30, took: 30 }]);
    plays.add([act('k1')]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 31, took: 31 });
    plays.add([act('k1')]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 31, took: 31 });
  });

  test('a new live play that did not take raises all and not took; a late untaken for a held play lowers took', () => {
    const plays = createPlays();
    plays.setCounts([{ post: 'p1', card: 'whoops', all: 5, took: 5 }]);
    plays.add([act('k1', { untaken: true }), act('k2')]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 7, took: 6 });
    plays.add([act('k2', { untaken: true })]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 7, took: 5 });
    plays.add([act('k2', { untaken: true })]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 7, took: 5 });
  });

  test('a set counts under the back kind only when its spring arrives, once', () => {
    const plays = createPlays();
    plays.setCounts([{ post: 'p1', card: null, all: 2, took: 2 }]);
    plays.add([set('s1')]);
    expect(plays.get('p1').counts.get(CARD_BACK)).toEqual({ all: 2, took: 2 });
    plays.add([spring('sp', 's1')]);
    expect(plays.get('p1').counts.get(CARD_BACK)).toEqual({ all: 3, took: 3 });
    plays.add([spring('sp', 's1')]);
    expect(plays.get('p1').counts.get(CARD_BACK)).toEqual({ all: 3, took: 3 });
  });

  test('a set whose spring came first counts once, when it arrives', () => {
    const plays = createPlays();
    plays.setCounts([{ post: 'p1', card: null, all: 0, took: 0 }]);
    plays.add([spring('sp', 's1')]);
    expect(plays.get('p1').counts.get(CARD_BACK)).toEqual({ all: 0, took: 0 });
    plays.add([set('s1')]);
    expect(plays.get('p1').counts.get(CARD_BACK)).toEqual({ all: 1, took: 1 });
  });

  test('a set never sprung counts for no kind among held plays', () => {
    const plays = createPlays();
    plays.add([set('s1')]);
    expect(plays.get('p1').counts.has(CARD_BACK)).toBe(false);
  });

  test('a count older than the plays the store holds is no lower than they are (a play heard while a read was out)', () => {
    const plays = createPlays();
    plays.add([act('k1'), act('k2'), act('k3', { untaken: true }), act('k4')]);
    plays.setCounts([{ post: 'p1', card: 'whoops', all: 3, took: 2 }]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 4, took: 3 });
    plays.setCounts([{ post: 'p1', card: 'whoops', all: 45, took: 44 }]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 45, took: 44 });
  });

  test('hydrate takes the counts, after the plays', () => {
    const plays = createPlays();
    hydrate(plays, [act('k1')], {}, [], {}, {}, [], [{ post: 'p1', card: 'whoops', all: 9, took: 9 }]);
    expect(plays.get('p1').counts.get('whoops')).toEqual({ all: 9, took: 9 });
  });
});

describe('inForce, whether a play is up now (what the Lens\'s Who groups by)', () => {
  const now = Date.parse('2026-11-20T00:00:00.000Z');
  const PAST = '2026-11-10T00:00:00.000Z';
  const AHEAD = '2026-11-30T00:00:00.000Z';
  const up = { id: 'k1', card: 'plain', layer: 1, caster: null, message: '', config: {}, playedAt: '2026-11-01T00:00:00.000Z', post: POST } as CardPlay;
  const back = { ...up, card: CARD_BACK, faceDown: true as const, endsAt: AHEAD } as CardPlay;
  const faceUp: Record<string, CardPlay> = {
    plain: up, 'no ends': up, 'ends ahead': { ...up, ends: AHEAD }, 'ends passed': { ...up, ends: PAST }, 'starts ahead': { ...up, starts: AHEAD },
    reversed: { ...up, reversed: true }, cut: { ...up, cut: { by: 'x', card: 'buzzkill' } }, untaken: { ...up, untaken: true }, caught: { ...up, caught: 'trap' },
  };

  test('an admin-ended play is not in force', () => expect(inForce(faceUp.reversed!, now, false)).toBe(false));
  test('an untaken play is not in force', () => expect(inForce(faceUp.untaken!, now, false)).toBe(false));
  test('a caught play is not in force', () => expect(inForce(faceUp.caught!, now, false)).toBe(false));
  test('an instant play is not in force', () => expect(inForce({ ...up, instant: true } as CardPlay, now, false)).toBe(false));
  test('a spent fall is not in force', () => expect(inForce({ ...up, spent: true } as CardPlay, now, false)).toBe(false));
  test('a play past its ends is not in force', () => expect(inForce(faceUp['ends passed']!, now, false)).toBe(false));
  test('the same play with keeps is in force', () => expect(inForce(faceUp['ends passed']!, now, true)).toBe(true));
  test('a play with no ends is in force', () => expect(inForce(up, now, false)).toBe(true));
  test('a play whose ends is ahead is in force', () => expect(inForce(faceUp['ends ahead']!, now, false)).toBe(true));
  test('a play whose starts is ahead is in force', () => expect(inForce(faceUp['starts ahead']!, now, false)).toBe(true));
  test('a live face-down back is in force', () => expect(inForce(back, now, false)).toBe(true));
  test('a sprung back\'s revealed play is not in force', () => {
    expect(inForce({ ...back, revealed: { card: 'trap', spring: 's1', at: '2026-11-15T00:00:00.000Z' } } as CardPlay, now, false)).toBe(false);
  });
  test('a sprung back whose lockout is still live is in force, and over once the lockout ends (the owner, #984)', () => {
    const sprung = { ...back, revealed: { card: 'trap', spring: 's1', at: '2026-11-15T00:00:00.000Z', until: AHEAD } } as CardPlay;
    expect(inForce(sprung, now, false)).toBe(true);
    expect(inForce({ ...sprung, revealed: { ...sprung.revealed!, until: PAST } } as CardPlay, now, false)).toBe(false);
    expect(inForce({ ...sprung, reversed: true } as CardPlay, now, false)).toBe(false);
  });
  test('a taken-back back is not in force', () => expect(inForce({ ...back, takenBack: { at: PAST } } as CardPlay, now, false)).toBe(false));
  test('a back an admin ended, or a trap caught, is not in force', () => {
    expect(inForce({ ...back, reversed: true } as CardPlay, now, false)).toBe(false);
    expect(inForce({ ...back, caught: 'trap' } as CardPlay, now, false)).toBe(false);
  });
  test('a play whose ends is this instant is over', () => expect(inForce({ ...up, ends: new Date(now).toISOString() } as CardPlay, now, false)).toBe(false));
  test('a back past its endsAt is not in force', () => expect(inForce({ ...back, endsAt: PAST } as CardPlay, now, false)).toBe(false));

  test('agrees with endable on every face-up play, for both values of keeps', () => {
    for (const [name, p] of Object.entries(faceUp)) for (const keeps of [false, true]) expect(inForce(p, now, keeps), `${name}, keeps ${keeps}`).toBe(endable(p, now, keeps));
  });
});

/* ------------------------------------------------------------------ a rewound post (Time Machine design, 4.2) ---- */

describe('rewoundPlays', () => {
  const at = (m: number) => `2026-11-14T10:${String(m).padStart(2, '0')}:00.000Z`;
  const played = (m: number, id: string): CardPlay => ({ id, card: 'whoops', layer: 1, caster: 'c', message: '', config: {}, playedAt: at(m), post: POST });
  const POINT = { at: at(10) };
  const REWIND_AT = at(30);

  test('keeps a play played before the point, and one played at it', () => {
    expect(rewoundPlays([played(5, 'a'), played(10, 'b')], POINT, REWIND_AT).map((p) => p.id)).toEqual(['a', 'b']);
  });
  test('drops a play played after the point and before the rewind', () => {
    expect(rewoundPlays([played(5, 'a'), played(20, 'late')], POINT, REWIND_AT).map((p) => p.id)).toEqual(['a']);
  });
  test('keeps the rewind itself, and a play that got through the freeze after it', () => {
    expect(rewoundPlays([played(30, 'rewind'), played(45, 'legendary')], POINT, REWIND_AT).map((p) => p.id)).toEqual(['rewind', 'legendary']);
  });
  test('is the same array where nothing is dropped', () => {
    const all = [played(5, 'a'), played(31, 'b')];
    expect(rewoundPlays(all, POINT, REWIND_AT)).toBe(all);
  });
});

describe('a rewind in the store', () => {
  const NOW = Date.parse('2026-11-14T12:00:00.000Z');
  const rewindPlay = (over: Partial<Act['payload']> = {}) => card({ createdAt: '2026-11-14T11:00:00.000Z', payload: { card: 'time-machine', ends: '2026-11-17T11:00:00.000Z', ...over } });
  const viewOf = (play: Act, over: Partial<Rewind> = {}): Rewind => ({ play: play.id, post: POST, at: '2026-11-14T09:00:00.000Z', version: { ...card({ kind: 'post' }), id: 'v1', currentPayload: { body: 'old words' } }, picture: null, standIn: null, ...over });

  test('is empty until a view is kept, and wakes the post when one is', () => {
    const plays = createPlays();
    const r = rewindPlay();
    plays.add([r]);
    const heard = vi.fn();
    plays.subscribe(POST, heard);
    expect(plays.get(POST).rewinds).toEqual([]);
    expect(plays.setRewinds([viewOf(r)])).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(plays.get(POST).rewinds.map((v) => v.play)).toEqual([r.id]);
    expect(plays.setRewinds([viewOf(r)])).toBe(false);
  });

  test('rewoundOf is the rewind while its play is up, and the hidden plays are those after the point and before the rewind', () => {
    const plays = createPlays();
    const before = card({ createdAt: '2026-11-14T08:00:00.000Z' });
    const between = card({ createdAt: '2026-11-14T10:00:00.000Z' });
    const r = rewindPlay();
    plays.add([before, between, r]);
    plays.setRewinds([viewOf(r)]);
    const got = rewoundOf(plays.get(POST), NOW, new Set(), new Set())!;
    expect(got.rewind.play).toBe(r.id);
    expect(got.shown.map((p) => p.id)).toEqual([before.id, r.id]);
    expect(got.hidden.map((p) => p.id)).toEqual([between.id]);
  });

  test('rewoundOf is null once the rewind\'s time has passed, when an admin ended it, and for a view whose play is not held', () => {
    const plays = createPlays();
    const r = rewindPlay();
    plays.add([r]);
    plays.setRewinds([viewOf(r)]);
    expect(rewoundOf(plays.get(POST), Date.parse('2026-11-17T11:00:00.001Z'), new Set(), new Set())).toBeNull();
    const stray = createPlays();
    stray.setRewinds([viewOf(r)]);
    expect(rewoundOf(stray.get(POST), NOW, new Set(), new Set())).toBeNull();
    plays.setEnded([r.id]);
    expect(rewoundOf(plays.get(POST), NOW, new Set(), new Set())).toBeNull();
  });

  test('where two are live, the latest played is the one drawn', () => {
    const plays = createPlays();
    const lesser = rewindPlay();
    const greater = card({ createdAt: '2026-11-14T11:30:00.000Z', payload: { card: 'time-machine', ends: '2026-11-17T11:30:00.000Z' } });
    plays.add([lesser, greater]);
    plays.setRewinds([viewOf(greater, { at: '2026-11-14T05:00:00.000Z' }), viewOf(lesser)]);
    expect(rewoundOf(plays.get(POST), NOW, new Set(), new Set())!.rewind.play).toBe(greater.id);
  });

  test('a rewind whose time passed since the post was drawn is never drawn, not for one render, when its view comes late', () => {
    const plays = createPlays();
    let clock = NOW;
    const api = { now: () => clock } as unknown as KayfaApi;
    const seen: unknown[] = [];
    const { unmount } = renderHook(() => { seen.push(useRewound(plays, POST)); }, { wrapper: ({ children }) => <KayfaProvider value={{ api, instance: testInstance, ui: {} } as unknown as Kayfa}>{children}</KayfaProvider> });
    clock = Date.parse('2026-11-18T00:00:00.000Z');
    const r = rewindPlay();
    act(() => { plays.add([r]); plays.setRewinds([viewOf(r)]); });
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.every((s) => s === null)).toBe(true);
    unmount();
  });

  test('a rewind still landing is not live: none is drawn, or the lesser one already up is', () => {
    const plays = createPlays();
    const lesser = rewindPlay();
    const greater = card({ createdAt: '2026-11-14T11:30:00.000Z', payload: { card: 'time-machine', ends: '2026-11-17T11:30:00.000Z' } });
    plays.add([greater]);
    plays.setRewinds([viewOf(greater, { at: '2026-11-14T05:00:00.000Z' }), viewOf(lesser)]);
    expect(rewoundOf(plays.get(POST), NOW, new Set(), new Set([greater.id]))).toBeNull();
    plays.add([lesser]);
    expect(rewoundOf(plays.get(POST), NOW, new Set(), new Set([greater.id]))!.rewind.play).toBe(lesser.id);
  });

  test('readRewinds does not read a view the page already delivered, when its play arrives live', async () => {
    const plays = createPlays();
    const r = rewindPlay();
    hydrate(plays, [r], {}, [], {}, {}, [], [], [viewOf(r)]);
    const rewindView = vi.fn(async () => viewOf(r));
    await readRewinds({ rewindView } as unknown as KayfaApi, plays, [r], new Set(['time-machine']));
    expect(rewindView).not.toHaveBeenCalled();
  });

  test('readRewinds reads a rewind card\'s play once, and keeps its view', async () => {
    const plays = createPlays();
    const r = rewindPlay();
    plays.add([r]);
    const rewindView = vi.fn(async () => viewOf(r));
    const api = { rewindView } as unknown as KayfaApi;
    await readRewinds(api, plays, [r, r, card()], new Set(['time-machine']));
    expect(rewindView).toHaveBeenCalledTimes(1);
    expect(plays.get(POST).rewinds).toHaveLength(1);
  });

  describe('a pictured wall the page sent without its strokes', () => {
    const stroke = { ...card(), kind: 'draw' as const, share: 4 };
    const views = () => {
      const r = rewindPlay();
      const wall = card();
      const note = card();
      const view = (acts: readonly unknown[] | null) => viewOf(r, { picture: { version: viewOf(r).version, above: [], recorded: true, at: r.createdAt, layers: [{ act: wall, state: null, past: { covered: 4, older: 0, acts } }, { act: note, state: null }] } } as never);
      return { r, view };
    };
    const pictured = (plays: ReturnType<typeof createPlays>) => plays.get(POST).rewinds[0]!.picture!.layers;
    const held = (plays: ReturnType<typeof createPlays>) => (pictured(plays)[0]!.past as { acts: unknown }).acts;

    test('has them read once, into the view held, which moves nothing else', async () => {
      const plays = createPlays();
      const { r, view } = views();
      plays.setRewinds([view(null)]);
      const note = pictured(plays)[1];
      const rewindView = vi.fn(async () => view([stroke]));
      const api = { rewindView } as unknown as KayfaApi;
      await Promise.all([readRewindWalls(api, plays, POST, r.id), readRewindWalls(api, plays, POST, r.id)]);
      expect(held(plays)).toEqual([stroke]);
      expect(pictured(plays)[1]).toBe(note);
      await readRewindWalls(api, plays, POST, r.id);
      expect(rewindView).toHaveBeenCalledTimes(1);
      expect(rewindView).toHaveBeenCalledWith(r.id);
    });

    test('keeps them when the page is read again without them', async () => {
      const plays = createPlays();
      const { view } = views();
      plays.setRewinds([view([stroke])]);
      expect(plays.setRewinds([view(null)])).toBe(false);
      expect(held(plays)).toEqual([stroke]);
    });

    test('is not read where the view holds them already, or where no view is held', async () => {
      const plays = createPlays();
      const { r, view } = views();
      const rewindView = vi.fn(async () => view([stroke]));
      const api = { rewindView } as unknown as KayfaApi;
      await readRewindWalls(api, plays, POST, r.id);
      plays.setRewinds([view([])]);
      await readRewindWalls(api, plays, POST, r.id);
      expect(rewindView).not.toHaveBeenCalled();
    });

    test('is asked for again after a failed read, a few times, and again when next near', async () => {
      vi.useFakeTimers();
      try {
        const plays = createPlays();
        const { r, view } = views();
        plays.setRewinds([view(null)]);
        const rewindView = vi.fn().mockRejectedValue(new Error('offline'));
        const api = { rewindView } as unknown as KayfaApi;
        await readRewindWalls(api, plays, POST, r.id);
        await readRewindWalls(api, plays, POST, r.id);
        expect(rewindView).toHaveBeenCalledTimes(1);
        await vi.runAllTimersAsync();
        expect(rewindView).toHaveBeenCalledTimes(REPEAT_TRIES);
        rewindView.mockResolvedValue(view([stroke]));
        await readRewindWalls(api, plays, POST, r.id);
        expect(held(plays)).toEqual([stroke]);
      } finally { vi.useRealTimers(); }
    });
  });
});

describe('whether a post\'s totals are withheld from a reader (totalsWithheld)', () => {
  const blind = [{ play: 'p', caster: 'c', ends: '2099-01-01T00:00:00.000Z' }];
  test.each([
    ['no blind play: shown to anyone', [], false, false, false],
    ['blind, the reader is the author: shown', blind, true, false, false],
    ['blind, the reader cast it: shown', blind, false, true, false],
    ['blind, the author who cast it: shown', blind, true, true, false],
    ['blind, a stranger: withheld', blind, false, false, true],
  ] as const)('%s', (_name, plays, isAuthor, isCaster, want) => {
    expect(totalsWithheld(plays, isAuthor, isCaster)).toBe(want);
  });
});

describe('add with arrived tells the landings which plays arrived', () => {
  const hosted = () => {
    const plays = createPlays();
    const landings = landingsOf(plays);
    landings.join(POST, { homes: [], rank: 0 });
    landings.framed(POST, true);
    return { plays, landings };
  };

  test('a card Act that arrived lands: the run is the Act, leading, flying', () => {
    const { plays, landings } = hosted();
    const a = card();
    plays.add([a], { arrived: true });
    expect(landings.state(POST).run).toEqual({ play: a.id, index: 0, lead: true, phase: 'flying' });
  });

  test('older plays, and plays added with no option, land nothing', () => {
    const { plays, landings } = hosted();
    plays.add([card()], { older: true, arrived: true });
    plays.add([card()]);
    expect(landings.state(POST).run).toBeNull();
    expect(landings.state(POST).withheld.size).toBe(0);
  });

  test('a play that arrives already ended does not land', () => {
    const { plays, landings } = hosted();
    const a = card();
    plays.add([card({ kind: 'card_end', targetActId: a.id, payload: { why: 'reversed', by: 'admin' } })], { arrived: true });
    plays.add([a], { arrived: true });
    expect(landings.state(POST).run).toBeNull();
    expect(landings.state(POST).withheld.size).toBe(0);
  });
  test('a box that arrives already opened does not land: its open came first, so it is over', () => {
    const { plays, landings } = hosted();
    const box = card({ payload: { card: 'present' } });
    plays.add([card({ id: 'open-box', kind: 'open_gift', targetActId: box.id, payload: { box: box.id, did: 'landed', gift: 'g1', why: null } })], { arrived: true });
    plays.add([box], { arrived: true });
    expect(landings.state(POST).run).toBeNull();
    expect(landings.state(POST).withheld.size).toBe(0);
  });
});

describe('the caster\'s own answer, after a plain read already drew the play', () => {
  const hostedOn = (framed: boolean) => {
    const plays = createPlays();
    const landings = landingsOf(plays);
    landings.join(POST, { homes: [], rank: 0 });
    landings.framed(POST, framed);
    return { plays, landings };
  };

  test('the play a plain read drew is not thrown again by the answer: nothing is withheld and nothing runs', () => {
    const { plays, landings } = hostedOn(false);
    const a = card();
    plays.add([a]);
    plays.add([a], { arrived: true, own: POST });
    expect(landings.state(POST).run).toBeNull();
    expect(landings.state(POST).withheld.size).toBe(0);
  });

  test('a play the channel brought first and the store still withholds starts at once on the answer', () => {
    const { plays, landings } = hostedOn(false);
    const a = card();
    plays.add([a], { arrived: true });
    expect(landings.state(POST).withheld.has(a.id)).toBe(true);
    plays.add([a], { arrived: true, own: POST });
    expect(landings.state(POST).run?.play).toBe(a.id);
  });
});

describe('a rewind with a picture, in the store', () => {
  const at = (h: number) => `2026-11-14T${String(h).padStart(2, '0')}:00:00.000Z`;
  const NOW = Date.parse(at(12));
  const mud = (h: number, payload: Partial<Act['payload']> = {}) => card({ createdAt: at(h), payload: { card: 'mud', ...payload } });
  const rewindPlay = () => card({ createdAt: at(11), payload: { card: 'time-machine', ends: '2026-11-17T11:00:00.000Z' } });
  const viewOf = (play: Act, layers: readonly Act[] | null, over: Partial<Rewind> = {}): Rewind => {
    const version: Act = { ...card({ kind: 'post' }), id: POST, currentPayload: { body: 'old words' } };
    return {
      play: play.id, post: POST, at: at(9), version, standIn: null,
      picture: layers === null ? null : { version, above: [], recorded: true, at: at(9), layers: layers.map((a) => ({ act: a, state: null })) },
      ...over,
    };
  };
  const got = (plays: ReturnType<typeof createPlays>) => rewoundOf(plays.get(POST), NOW, new Set(), new Set())!;
  const ids = (list: Iterable<{ id: string } | string>) => [...list].map((p) => (typeof p === 'string' ? p : p.id)).sort();

  test('shows the picture, the rewind and what came after it; hides what was played between; a play over by the point is only unseen', () => {
    const plays = createPlays();
    const over = mud(7, { ends: at(8) });
    const pictured = mud(8);
    const between = mud(10);
    const r = rewindPlay();
    const after = mud(12);
    plays.add([over, pictured, between, r, after]);
    plays.setRewinds([viewOf(r, [pictured])]);
    const rewound = got(plays);
    expect(ids(rewound.shown)).toEqual(ids([pictured, r, after]));
    expect(ids(rewound.past)).toEqual([pictured.id]);
    expect(ids(rewound.hidden)).toEqual([between.id]);
    expect(ids(rewound.unseen)).toEqual(ids([over, between]));
  });

  test('keeps a face-down card set at or before the point, which no picture holds', () => {
    const plays = createPlays();
    const back = card({ kind: 'set', createdAt: at(8), payload: {} });
    const r = rewindPlay();
    plays.add([back, r]);
    plays.setRewinds([viewOf(r, [])]);
    expect(ids(got(plays).shown)).toEqual(ids([back, r]));
    expect(got(plays).past.size).toBe(0);
  });

  test('puts a picture’s card the page never held in the store, with no place in the billing and no count of its own', () => {
    const plays = createPlays();
    const worn = mud(8, { ends: at(9) });
    const r = rewindPlay();
    plays.add([r]);
    plays.setCounts([{ post: POST, card: 'mud', all: 3, took: 3 }]);
    plays.setRewinds([viewOf(r, [worn])]);
    expect(ids(plays.get(POST).plays)).toEqual(ids([r, worn]));
    expect(ids(plays.get(POST).billed)).toEqual([r.id]);
    expect(plays.get(POST).counts.get('mud')).toEqual({ all: 3, took: 3 });
    expect(ids(got(plays).past)).toEqual([worn.id]);
  });

  test('a picture’s card the page never sent is over, however it ended, until a page that holds the plays in force sends it', () => {
    const plays = createPlays();
    const cut = mud(8);
    const held = mud(8);
    const r = rewindPlay();
    plays.add([held, r]);
    plays.setRewinds([viewOf(r, [cut, held])]);
    const find = (id: string) => plays.get(POST).plays.find((p) => p.id === id)!;
    /* No time of its own and no end the page told of: that the page left it out is what says it is over. */
    expect(playOver(find(cut.id), NOW, new Set())).toBe(true);
    expect(inForce(find(cut.id), NOW, false)).toBe(false);
    expect(actsOnPost(find(cut.id))).toBe(false);
    expect(ids(livePlays(plays.get(POST).plays, NOW))).toEqual(ids([held, r]));
    expect(actsOnPost(asThen([find(cut.id)], new Set([cut.id]))[0]!)).toBe(true);
    /* The picture says nothing of a card the page did send. */
    expect(playOver(find(held.id), NOW, new Set())).toBe(false);
    plays.setRewinds([viewOf(r, [held, cut])]);
    expect(find(cut.id).gone).toBe(true);
    /* A page of older plays holds only plays that are over. */
    expect(plays.add([cut], { older: true })).toBe(false);
    expect(find(cut.id).gone).toBe(true);
    expect(plays.add([cut])).toBe(true);
    expect(find(cut.id).gone).toBeUndefined();
    plays.setRewinds([viewOf(r, [cut])]);
    expect(find(cut.id).gone).toBeUndefined();
  });

  test('a card only a picture holds stops, hides, wards and drives nothing, and adds no kind that is up', () => {
    /* Each says it runs for days yet: that the page left it out is what ended it. */
    const gone = (key: string, payload: Partial<Act['payload']> = {}) => ({ ...playOf(card({ createdAt: at(8), payload: { card: key, ends: '2026-11-20T08:00:00.000Z', ...payload } }))!, gone: true as const });
    const up = (p: ReturnType<typeof gone>) => { const { gone: _gone, ...rest } = p; return rest; };
    const blind = gone('blind');
    const veils = [{ key: 'blind', veil: 'totals' as const }];
    expect(blindPlaysOf([up(blind)], veils, NOW)).toHaveLength(1);
    expect(blindPlaysOf([blind], veils, NOW)).toEqual([]);
    expect(effectsOf([up(blind)], [])).toHaveLength(1);
    expect(effectsOf([blind], [])).toEqual([]);
    const seen: unknown[] = [];
    landing({ canApply: (_target, effects) => { seen.push(effects.length); return { ok: true, value: undefined }; } }, card({ kind: 'post' }), [up(blind), blind]);
    expect(seen).toEqual([1]);
    const drive = gone('fund');
    const rules = new Map([['fund', { lasts: { unit: 'day' as const, count: 7 } }]]) as unknown as Parameters<typeof drivesOfPlays>[1];
    expect(drivesOfPlays([up(drive)], rules, NOW)).toHaveLength(1);
    expect(drivesOfPlays([drive], rules, NOW)).toEqual([]);
    const kind = gone('kind', { config: { emoji: '\u{1F480}', quadrant: 'excitedPositive' } });
    expect(localKindsOf([kind], [{ key: 'kind', reaction: true }])[0]!.ended).toBe(true);
  });

  test('takes a picture read again, so a card an admin has ended since leaves it, and the end heard live leaves it at once', () => {
    const plays = createPlays();
    const one = mud(7);
    const two = mud(8);
    const r = rewindPlay();
    plays.add([one, two, r]);
    plays.setRewinds([viewOf(r, [one, two])]);
    expect(plays.setRewinds([viewOf(r, [one])])).toBe(true);
    expect(ids(got(plays).past)).toEqual([one.id]);
    expect(plays.setRewinds([viewOf(r, [one], { standIn: 'stand' })])).toBe(true);
    plays.add([card({ kind: 'card_end', targetActId: one.id, payload: {} })]);
    expect(got(plays).past.size).toBe(0);
    expect(ids(got(plays).shown)).toEqual([r.id]);
  });

  test('a view with no picture is as before', () => {
    const plays = createPlays();
    const before = mud(8);
    const between = mud(10);
    const r = rewindPlay();
    plays.add([before, between, r]);
    plays.setRewinds([viewOf(r, null)]);
    expect(ids(got(plays).shown)).toEqual(ids([before, r]));
    expect(ids(got(plays).hidden)).toEqual([between.id]);
    expect(ids(got(plays).unseen)).toEqual([between.id]);
    expect(got(plays).past.size).toBe(0);
    expect(got(plays).picture).toBeNull();
  });
});

describe('a duel play, shown under both its characters', () => {
  const ASH = '33333333-0000-4000-8000-0000000000a5';
  const BIRCH = '33333333-0000-4000-8000-0000000000b1';
  const duels = new Set(['face-off']);
  const ENDS = '2999-01-01T00:00:00.000Z';
  const duel = (over: Partial<Act> = {}) => card({ character: ASH, payload: { card: 'face-off', reach: 'character', character: BIRCH, starts: '2998-01-01T00:00:00.000Z', ends: ENDS }, ...over });
  const both = (plays: ReturnType<typeof createPlays>) => [plays.get(BIRCH).plays, plays.get(ASH).plays];
  const held = () => {
    const plays = createPlays(duels);
    const act = duel();
    const woke = vi.fn();
    plays.add([act]);
    plays.subscribe(ASH, () => woke(ASH));
    plays.subscribe(BIRCH, () => woke(BIRCH));
    return { plays, act, woke };
  };
  const bothWoke = (woke: ReturnType<typeof vi.fn>) => { expect(new Set(woke.mock.calls.map((c) => c[0]))).toEqual(new Set([ASH, BIRCH])); woke.mockClear(); };

  test('is held under each, one play, billed in each', () => {
    const { plays, act } = held();
    const [onBirch, onAsh] = both(plays);
    expect(onBirch!.map((p) => p.id)).toEqual([act.id]);
    expect(onAsh![0]).toBe(onBirch![0]);
    expect([plays.billing(BIRCH), plays.billing(ASH)]).toEqual([[act.id], [act.id]]);
    expect(plays.get(ASH).billed.map((p) => p.id)).toEqual([act.id]);
  });

  test('another card, and a duel card the store was not told of, keep their one home', () => {
    const plays = createPlays(duels);
    plays.add([duel({ payload: { card: 'whoops', reach: 'character', character: BIRCH, ends: ENDS } })]);
    expect(plays.get(ASH).plays).toEqual([]);
    const none = createPlays();
    none.add([duel()]);
    expect(none.get(ASH).plays).toEqual([]);
  });

  test('an admin\'s end reaches and wakes both, told by its card_end or by a page read again', () => {
    const one = held();
    one.plays.add([card({ kind: 'card_end', targetActId: one.act.id, payload: {} })]);
    expect(both(one.plays).map((l) => l[0]!.reversed)).toEqual([true, true]);
    bothWoke(one.woke);
    const two = held();
    expect(two.plays.setEnded([two.act.id])).toBe(true);
    expect(both(two.plays).map((l) => l[0]!.reversed)).toEqual([true, true]);
    bothWoke(two.woke);
  });

  test('a card_end that comes before its play marks it under both', () => {
    const plays = createPlays(duels);
    const act = duel();
    plays.add([card({ kind: 'card_end', targetActId: act.id, payload: {} })]);
    plays.add([act]);
    expect(both(plays).map((l) => l[0]!.reversed)).toEqual([true, true]);
  });

  test('a state, a release, a face and a surface reach and wake both', () => {
    const { plays, act, woke } = held();
    plays.setStates({ [act.id]: { state: { x: 1 }, savedAt: '2026-11-01T00:00:00.000Z' } as never });
    expect([plays.get(BIRCH).states[act.id], plays.get(ASH).states[act.id]].every(Boolean)).toBe(true);
    bothWoke(woke);
    plays.setReleased([act.id]);
    expect([plays.get(BIRCH).released.has(act.id), plays.get(ASH).released.has(act.id)]).toEqual([true, true]);
    bothWoke(woke);
    plays.setFaces({ [act.id]: 'whoops' });
    expect([plays.get(BIRCH).faces[act.id], plays.get(ASH).faces[act.id]]).toEqual(['whoops', 'whoops']);
    bothWoke(woke);
    plays.setSurfaces({ [act.id]: { covered: 3 } });
    bothWoke(woke);
    plays.setSurfaceActs(act.id, 4, []);
    bothWoke(woke);
  });

  test('a spent mark, a cut and its undoing, and an untaken copy reach both', () => {
    const spent = held();
    spent.plays.setSpent([spent.act.id]);
    expect(both(spent.plays).map((l) => l[0]!.spent)).toEqual([true, true]);
    bothWoke(spent.woke);

    const cut = held();
    const cutter = card({ payload: { card: 'buzz', cut: { play: cut.act.id, card: 'face-off' } } });
    cut.plays.add([cutter]);
    expect(both(cut.plays).map((l) => l[0]!.cut?.by)).toEqual([cutter.id, cutter.id]);
    bothWoke(cut.woke);
    cut.plays.add([card({ kind: 'card_end', targetActId: cutter.id, payload: {} })]);
    expect(both(cut.plays).map((l) => l[0]!.cut)).toEqual([undefined, undefined]);
    bothWoke(cut.woke);

    const untaken = held();
    untaken.plays.add([{ ...untaken.act, untaken: true }]);
    expect(both(untaken.plays).map((l) => l[0]!.untaken)).toEqual([true, true]);
    bothWoke(untaken.woke);
  });

  test('a play pictured as over, and then read in force, is in force under both', () => {
    const plays = createPlays(duels);
    const act = duel();
    plays.add([act], { pictured: true });
    expect(both(plays).map((l) => l[0]!.gone)).toEqual([true, true]);
    plays.add([act]);
    expect(both(plays).map((l) => l[0]!.gone)).toEqual([undefined, undefined]);
  });

  test('lands once, on the character it landed on: the caster\'s posts are not held and it never lands there', () => {
    const plays = createPlays(duels);
    const landings = landingsOf(plays);
    landings.join('postByBirch', { homes: [BIRCH], rank: 0 });
    landings.join('postByAsh', { homes: [ASH], rank: 1 });
    landings.framed('postByBirch', true);
    landings.framed('postByAsh', true);
    const act = duel();
    plays.add([act], { arrived: true });
    expect(landings.state('postByBirch').run?.play).toBe(act.id);
    expect(landings.state('postByAsh')).toEqual({ withheld: new Set(), run: null });
    landings.shut('postByBirch');
    landings.done('postByBirch');
    plays.add([act], { arrived: true });
    expect([landings.state('postByBirch').run, landings.state('postByAsh').run]).toEqual([null, null]);
  });
});

describe('the veils of a rewound post\'s picture', () => {
  const rules = [{ key: 'mask', veil: 'author' as const }, { key: 'blind', veil: 'totals' as const }, { key: 'paper' }];
  const held = (id: string, card: string): CardPlay => ({ id, card, caster: 'c2', playedAt: '2026-11-01T00:00:00Z', layer: 1, message: '', config: {}, post: 'p1' });
  const rewound = (past: readonly string[], shown = [held('m', 'mask'), held('b', 'blind'), held('p', 'paper')]) =>
    ({ rewind: { standIn: 's1' }, shown, past: new Set(past) }) as unknown as Parameters<typeof rewindStandIn>[0];

  test('the stand-in signs only while the picture still holds an author veil', () => {
    expect(rewindStandIn(rewound(['m', 'p']), rules)).toBe('s1');
    expect(rewindStandIn(rewound(['b', 'p']), rules)).toBeNull();
    /* Shown, and no part of the picture: a veil played after the rewind. */
    expect(rewindStandIn(rewound([]), rules)).toBeNull();
  });

  test('the totals veils are the picture\'s alone', () => {
    expect(rewindTotalsVeils(rewound(['m', 'b', 'p']), rules).map((p) => p.id)).toEqual(['b']);
    expect(rewindTotalsVeils(rewound(['m', 'p']), rules)).toEqual([]);
  });
});
