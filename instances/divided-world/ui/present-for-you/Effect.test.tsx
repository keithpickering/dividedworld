/**
 * Present For You's box on a post (docs/plans/2026-11-27-season-two-cards-plan.md, Task 12; design sections 1.4, 6 and 9): a wrapped box under the post's words. The post's author sees an
 * Open control and every other reader the line "A present for {author}" and no control; an open the database refuses says why under the button; an answer that never came back is read
 * from the box's open Act (`cardEnds`, #1269); a box that has been opened draws nothing; and in a moment nothing here acts.
 */
import { useState } from 'react';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations } from '../../../../engine/ui/a11y.ts';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { ThreadCtx } from '../../../../engine/ui/thread/context.ts';
import { instance } from '../../index.ts';
import { cardsUi } from '../cards.ts';
import { PresentEffect, UNWRAP_MS } from './Effect.tsx';
import { tintedSheet } from './sheets.ts';

vi.mock('./sheets.ts', () => ({ tintedSheet: vi.fn(async (sheet: string) => `blob:${sheet}`), releaseSheet: vi.fn() }));

const account = { id: 'acct-1' };
vi.mock('../../../../engine/ui/player.tsx', async (original) => {
  const real = await original<typeof import('../../../../engine/ui/player.tsx')>();
  return { ...real, usePlayer: () => { const p = real.usePlayer(); return { ...p, session: { ...p.session, account: account.id } }; } };
});

const post = { id: 'post-1', character: 'author', kind: 'post', thread: 't', payload: { body: 'Hello.' }, currentPayload: { body: 'Hello.' }, targetActId: null, seq: 1, createdAt: '2026-11-27T10:00:00.000Z', editedAt: null, shownEditedAt: null } as unknown as Act;
const box = (over: Partial<CardPlay> = {}): CardPlay => ({ id: 'box1', card: 'present-for-you', layer: 1, caster: 'giver', message: '', config: {}, playedAt: '2026-11-27T11:00:00.000Z', post: post.id, ...over });
const names: Record<string, string> = { author: 'Spritey', giver: 'Wario' };
const opening = { ok: true as const, value: { box: 'box1', did: 'landed' as const, gift: null, why: null } };
const openAct = (over: Record<string, unknown> = {}): Act => ({ id: 'open1', kind: 'open_gift', character: 'author', thread: 't', targetActId: 'box1', seq: null, createdAt: '2026-11-27T12:00:00.000Z', payload: { box: 'box1', did: 'landed', gift: 'gift1', why: null, ...over }, currentPayload: {}, editedAt: null, shownEditedAt: null } as unknown as Act);

interface Setup { readonly plays?: CardPlay[]; readonly author?: boolean; readonly moment?: { at: number } | null; readonly views?: (CardView | null)[]; readonly met?: () => void }
const propsOf = (o: Setup = {}): EffectProps => ({
  post, plays: o.plays ?? [box()], states: {}, released: new Set<string>(), written: new Map(), reader: { author: o.author ?? false, caster: false }, place: 'thread', reach: 'post', still: false, moment: o.moment ?? null,
  show: (v: CardView | null) => { o.views?.push(v); }, met: o.met ?? (() => {}), ink: NO_INK, holdScreen: () => {}, marks: null, save: async () => ({ ok: false as const, error: 'no' }), release: async () => ({ ok: false as const, error: 'no' }),
  nameOf: (c: string | null) => (c ? names[c] ?? 'Someone' : 'Someone'), give: async () => ({ ok: false as const, error: 'no' }), moreGifts: async () => {}, wallet: null, covered: false, children: <p>Hello.</p>,
}) as unknown as EffectProps;

type Fake = Parameters<NonNullable<Parameters<typeof renderInWorld>[1]>['seed'] & {}>[0];
/** The effect in a world whose backend is the test's: `open` and `ends` answer as each test says. */
function draw(o: Setup = {}, fakes: { open?: () => Promise<unknown>; ends?: () => Promise<readonly Act[]> } = {}) {
  let held: Fake | undefined;
  const view = renderInWorld(<PresentEffect {...propsOf(o)} />, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
  const fake = held!;
  const openGift = vi.spyOn(fake, 'openGift').mockImplementation((fakes.open ?? (async () => opening)) as never);
  const cardEnds = vi.spyOn(fake, 'cardEnds').mockImplementation(fakes.ends ?? (async () => []));
  return { ...view, openGift, cardEnds };
}
const openButton = () => screen.queryByRole('button', { name: 'Open' });

beforeEach(() => { vi.useFakeTimers(); document.documentElement.removeAttribute('data-kb-motion'); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = async (name = 'Open') => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); await later(0); };

describe('the box\'s wrapping', () => {
  test('a box played with { paper: grape, ribbon: sky } asks for those colors; a box with none asks for the default', async () => {
    const asked = vi.mocked(tintedSheet);
    asked.mockClear();
    const { container } = draw({ plays: [box({ config: { paper: 'grape', ribbon: 'sky' } })] });
    await later(0);
    expect(asked).toHaveBeenCalledWith('rest', { paper: 'grape', ribbon: 'sky' });
    expect(container.querySelector('.dw-present .dw-present-sprite')).not.toBeNull();
    cleanup();
    asked.mockClear();
    draw({ plays: [box({ config: {} })] });
    await later(0);
    expect(asked).toHaveBeenCalledWith('rest', { paper: 'cherry', ribbon: 'gold' });
  });
});

describe('the box, for the post\'s author', () => {
  test('is under the words, with an Open button, and a press asks the database to open this box', async () => {
    const { openGift } = draw({ author: true });
    expect(screen.getByText('Hello.')).toBeInTheDocument();
    expect(screen.getByText('A present for you')).toBeInTheDocument();
    expect(openButton()).toBeInTheDocument();
    await press();
    expect(openGift).toHaveBeenCalledTimes(1);
    expect(openGift).toHaveBeenCalledWith('box1');
  });

  test('plays a short unwrap, then the box is gone and the words stay', async () => {
    const { container } = draw({ author: true });
    await press();
    expect(container.querySelector('.dw-present')).toHaveClass('is-unwrapping');
    expect(openButton()).toBeDisabled();
    await later(UNWRAP_MS + 50);
    expect(container.querySelector('.dw-present')).toBeNull();
    expect(screen.getByText('Hello.')).toBeInTheDocument();
  });

  test('an effect mounted afresh mid-unwrap (the gift landing nests the post\'s effects anew) loses neither the unwrap nor the open: the box still goes, and does not come back with its Open', async () => {
    let remount: () => void = () => {};
    const Host = () => { const [k, set] = useState(0); remount = () => set((n) => n + 1); return <PresentEffect key={k} {...propsOf({ author: true })} />; };
    let held: Fake | undefined;
    const { container } = renderInWorld(<Host />, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
    vi.spyOn(held!, 'openGift').mockImplementation((async () => opening) as never);
    vi.spyOn(held!, 'cardEnds').mockImplementation(async () => []);
    await press();
    expect(container.querySelector('.dw-present')).toHaveClass('is-unwrapping');
    await later(100);
    act(() => { remount(); });
    expect(container.querySelector('.dw-present')).toHaveClass('is-unwrapping');
    expect(openButton()).toBeDisabled();
    await later(UNWRAP_MS + 50);
    expect(container.querySelector('.dw-present')).toBeNull();
    act(() => { remount(); });
    expect(container.querySelector('.dw-present')).toBeNull();
  });

  describe('what is remembered is kept per box, per post and per account', () => {
    const second = box({ id: 'box2', post: 'post-2' });
    const post2 = { ...post, id: 'post-2' } as Act;
    const world = (fakes: { open?: (id: string) => Promise<unknown> } = {}) => {
      let held: Fake | undefined;
      let again: () => void = () => {};
      const Host = () => { const [, set] = useState(0); again = () => set((n) => n + 1); return (<><section data-testid="one"><PresentEffect {...propsOf({ author: true })} /></section><section data-testid="two"><PresentEffect {...propsOf({ author: true, plays: [second] })} post={post2} /></section></>); };
      const view = renderInWorld(<Host />, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
      vi.spyOn(held!, 'openGift').mockImplementation(((id: string) => (fakes.open ?? (async () => opening))(id)) as never);
      vi.spyOn(held!, 'cardEnds').mockImplementation(async () => []);
      return { ...view, again };
    };
    const one = () => within(screen.getByTestId('one'));
    const two = () => within(screen.getByTestId('two'));
    beforeEach(() => { account.id = 'acct-1'; });

    test('what became of one post\'s box is said under that post alone', async () => {
      world({ open: async () => ({ ok: true as const, value: { box: 'box1', did: 'returned' as const, gift: null, why: 'a ward' } }) });
      await act(async () => { fireEvent.click(one().getByRole('button', { name: 'Open' })); });
      await later(UNWRAP_MS + 50);
      expect(one().getByText(/went back to Wario/u)).toBeInTheDocument();
      expect(two().queryByText(/went back to/u)).toBeNull();
      expect(two().getByRole('button', { name: 'Open' })).toBeInTheDocument();
    });

    test('a box being opened disables its own Open and no other box\'s', async () => {
      world({ open: () => new Promise(() => {}) });
      await act(async () => { fireEvent.click(one().getByRole('button', { name: 'Open' })); });
      expect(one().getByRole('button', { name: 'Open' })).toBeDisabled();
      expect(two().getByRole('button', { name: 'Open' })).toBeEnabled();
    });

    test('a refusal puts focus back on the button of the box it came from', async () => {
      world({ open: async (id) => (id === 'box2' ? { ok: false as const, error: 'a ward holds this post' } : opening) });
      await act(async () => { fireEvent.click(two().getByRole('button', { name: 'Open' })); });
      await later(0);
      expect(two().getByRole('button', { name: 'Open' })).toHaveFocus();
    });

    test('a box the page\'s plays report opened, with no open of this screen\'s own out, is dropped from the memory, so nothing of it is kept', async () => {
      let hear: (opened: boolean) => void = () => {};
      const Host = () => { const [opened, set] = useState(false); hear = set; return <PresentEffect {...propsOf({ author: true, plays: [box(opened ? { opened: true } : {})] })} />; };
      const { container } = renderInWorld(<Host />, { instance, cards: cardsUi });
      expect(openButton()).toBeEnabled();
      act(() => { hear(true); });
      expect(container.querySelector('.dw-present')).toBeNull();
      act(() => { hear(false); });
      expect(openButton()).toBeEnabled();
    });

    test('a box heard opened while this screen\'s own open of it is still out stays drawn, mid-unwrap, until the answer says what became of it', async () => {
      let hear: (opened: boolean) => void = () => {};
      const Host = () => { const [opened, set] = useState(false); hear = set; return <PresentEffect {...propsOf({ author: true, plays: [box(opened ? { opened: true } : {})] })} />; };
      let held: Fake | undefined;
      const { container } = renderInWorld(<Host />, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
      vi.spyOn(held!, 'openGift').mockImplementation((() => new Promise(() => {})) as never);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Open' })); });
      expect(openButton()).toBeDisabled();
      act(() => { hear(true); });
      expect(container.querySelector('.dw-present')).not.toBeNull();
      expect(openButton()).toBeDisabled();
    });

    test('a sign-out and a sign-in as another account on the same backend starts with nothing remembered', async () => {
      const { again } = world({ open: async () => ({ ok: true as const, value: { box: 'box1', did: 'returned' as const, gift: null, why: 'a ward' } }) });
      await act(async () => { fireEvent.click(one().getByRole('button', { name: 'Open' })); });
      await later(UNWRAP_MS + 50);
      expect(one().queryByText(/went back to Wario/u)).not.toBeNull();
      account.id = 'acct-2';
      act(() => { again(); });
      expect(one().queryByText(/went back to Wario/u)).toBeNull();
      expect(one().getByRole('button', { name: 'Open' })).toBeInTheDocument();
    });
  });

  test('under reduced motion there is no unwrap: the box is gone as soon as the answer is', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { container } = draw({ author: true });
    await press();
    expect(container.querySelector('.dw-present')).toBeNull();
  });

  test('a gift that could not land says why and where it went, in plain words', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    draw({ author: true }, { open: async () => ({ ok: true, value: { box: 'box1', did: 'returned', gift: null, why: 'this post is warded' } }) });
    await press();
    expect(screen.getByRole('status')).toHaveTextContent("It could not land: this post is warded. It went back to Wario's hand.");
  });

  test('a gift whose card left the game says so, and never that it went back to the giver', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    draw({ author: true }, { open: async () => ({ ok: true, value: { box: 'box1', did: 'returned', gift: null, why: 'that card has left the game' } }) });
    await press();
    expect(screen.getByRole('status')).toHaveTextContent('It held a card that has left the game.');
    expect(screen.getByRole('status')).not.toHaveTextContent(/went back/u);
  });

  test('the gift the open answered with is added to the thread\'s plays at once, so it shows though the channel dropped', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const add = vi.fn();
    const gift = { id: 'gift1', kind: 'card', character: 'giver', payload: { card: 'whoops', opened: 'open1' } } as unknown as Act;
    let held: Fake | undefined;
    renderInWorld(<ThreadCtx.Provider value={{ plays: { add } } as never}><PresentEffect {...propsOf({ author: true })} /></ThreadCtx.Provider>, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
    vi.spyOn(held!, 'openGift').mockImplementation((async () => ({ ok: true, value: { box: 'box1', did: 'landed', gift, why: null } })) as never);
    await press();
    expect(add).toHaveBeenCalledWith([gift]);
  });

  test('after an open the box is gone and focus goes to the line saying what became of it; after a refusal focus is back on the button', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    draw({ author: true });
    await press();
    expect(screen.getByRole('status')).toHaveTextContent('You opened it, and it landed on this post.');
    expect(document.activeElement).toBe(screen.getByRole('status'));
    cleanup();
    draw({ author: true }, { open: async () => ({ ok: false, error: 'this present was already opened or ended' }) });
    await press();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(document.activeElement).toBe(openButton());
  });

  test('a refusal of the open is said in the database\'s words under the button, and the box stays', async () => {
    const { container } = draw({ author: true }, { open: async () => ({ ok: false, error: 'this present was already opened or ended' }) });
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent('This present was already opened or ended.');
    expect(container.querySelector('.dw-present')).not.toHaveClass('is-unwrapping');
    expect(openButton()).toBeEnabled();
  });

  test('an answer that never came back is read from the box\'s open Act: opened, and the box goes', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { container, cardEnds } = draw({ author: true }, { open: async () => { throw new Error('offline'); }, ends: async () => [openAct()] });
    await press();
    expect(cardEnds).toHaveBeenCalledWith(['box1']);
    expect(container.querySelector('.dw-present')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a lost answer for a gift that went back says so from the open Act', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    draw({ author: true }, { open: async () => ({ ok: false, error: 'no answer', uncertain: true }), ends: async () => [openAct({ did: 'returned', gift: null, why: 'this post is full' })] });
    await press();
    expect(screen.getByRole('status')).toHaveTextContent("It could not land: this post is full. It went back to Wario's hand.");
  });

  test('a lost answer with no open Act yet says the box is still shut and to press Open again', async () => {
    const { container } = draw({ author: true }, { open: async () => { throw new Error('offline'); }, ends: async () => [] });
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent('No answer came back, and the box is still shut. Press Open to try again.');
    expect(container.querySelector('.dw-present')).not.toBeNull();
    expect(openButton()).toBeEnabled();
  });

  test('a lost answer that cannot be checked says so', async () => {
    draw({ author: true }, { open: async () => { throw new Error('offline'); }, ends: async () => { throw new Error('offline'); } });
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent('No answer came back, and the box could not be checked. Press Open to check again.');
  });

  test('says its state to the Lens in a few words, with a way out, and the Lens\'s Open control opens it too', async () => {
    const views: (CardView | null)[] = [];
    const { openGift } = draw({ author: true, views });
    const view = views.at(-1)!;
    expect(view.state).toBe('A present for you');
    expect(view.ends).toBe('Ends when you open it.');
    expect(view.yours).toBe(true);
    expect(viewProblems(view, { holds: false, covers: false } as never)).toEqual([]);
    expect(view.controls.map((c) => c.kind === 'press' && c.label)).toEqual(['Open']);
    await act(async () => { (view.controls[0] as { run: () => void }).run(); });
    expect(openGift).toHaveBeenCalledWith('box1');
  });

  test('has no accessibility violations', async () => {
    vi.useRealTimers();
    const { container } = draw({ author: true });
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('the box, for every other reader', () => {
  test('is the line "A present for {author}", with no button, whatever the reader plays', async () => {
    const { openGift, container } = draw({ author: false });
    expect(screen.getByText('A present for Spritey')).toBeInTheDocument();
    expect(openButton()).toBeNull();
    expect(container.querySelector('.dw-present')).not.toBeNull();
    expect(screen.queryByText(/Wario|wrapped|inside/u)).toBeNull();
    expect(openGift).not.toHaveBeenCalled();
  });

  test('says the author opens it in the Lens, and offers no control', () => {
    const views: (CardView | null)[] = [];
    draw({ author: false, views });
    const view = views.at(-1)!;
    expect(view.state).toBe('A present for Spritey');
    expect(view.ends).toBe('Ends when Spritey opens it, or an admin ends it.');
    expect(view.yours).toBe(false);
    expect(view.controls).toEqual([]);
  });
});

describe('a box that has been opened', () => {
  test('draws nothing but the words, for the author and for everyone, and says no view', () => {
    for (const author of [true, false]) {
      const views: (CardView | null)[] = [];
      const { container, unmount } = draw({ author, plays: [box({ opened: true })], views });
      expect(container.querySelector('.dw-present')).toBeNull();
      expect(container.textContent).toBe('Hello.');
      expect(views.filter((v) => v !== null)).toEqual([]);
      unmount();
    }
  });

  test('an admin\'s ended box draws nothing either', () => {
    const { container } = draw({ author: true, plays: [box({ reversed: true })] });
    expect(container.querySelector('.dw-present')).toBeNull();
  });
});

describe('in a moment', () => {
  test('the box is drawn as it was, with no button that acts and no view controls, even when told the reader is the author', async () => {
    const views: (CardView | null)[] = [];
    const met = vi.fn();
    const { openGift, cardEnds } = draw({ author: true, moment: { at: Date.parse('2026-11-27T11:30:00.000Z') }, views, met });
    expect(screen.getByText('A present for Spritey')).toBeInTheDocument();
    expect(openButton()).toBeNull();
    for (const el of document.querySelectorAll<HTMLElement>('*')) { fireEvent.click(el); fireEvent.keyDown(el, { key: 'Enter' }); }
    await later(2_000);
    expect(openGift).not.toHaveBeenCalled();
    expect(cardEnds).not.toHaveBeenCalled();
    expect(met).not.toHaveBeenCalled();
    expect(views.at(-1)?.controls ?? []).toEqual([]);
  });

  test('on a live post the reader has met it once a box is drawn', () => {
    const met = vi.fn();
    draw({ author: false, met });
    expect(met).toHaveBeenCalled();
  });
});

describe('a box that gives', () => {
  const given = (what: { card: string; became?: string } | { gear: string } | null) => async () => ({ ok: true as const, value: { box: 'box1', did: 'given' as const, gift: null, why: null, inside: what } });
  const inside = (what: Record<string, string>) => async () => [openAct({ did: 'given', gift: null, inside: what })];

  test('the author\'s line says everyone can see what was inside once it is opened', () => {
    draw({ author: true });
    expect(screen.getByText('Once you open it, everyone can see what was inside.')).toBeInTheDocument();
  });

  test('a given card lifts its face out of the box, with the line, and focus goes to the line', async () => {
    const { container } = draw({ author: true }, { open: given({ card: 'whoops' }) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(container.querySelector('.dw-present')).toBeNull();
    const reveal = container.querySelector('.dw-present-reveal');
    expect(reveal).not.toBeNull();
    expect(reveal).toHaveClass('is-lifting');
    expect(reveal!.querySelector('.kb-postcard[data-kb-card="whoops"]')).not.toBeNull();
    const line = screen.getByText("You got Whoops! It's in your hand.");
    expect(line.parentElement!.parentElement).toHaveFocus();
  });

  test('a given piece of gear lifts its default view, and the line names it and says it is in the wardrobe', async () => {
    const { container } = draw({ author: true }, { open: given({ gear: 'band' }) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(container.querySelector('.dw-present-reveal img')).not.toBeNull();
    cleanup();
    draw({ author: true }, { open: given({ gear: 'baseball-cap' }) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(screen.getByText("You got Baseball Cap. It's in your wardrobe.")).toBeInTheDocument();
  });

  test('under reduced motion the item is shown at once, with no lift', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { container } = draw({ author: true }, { open: given({ card: 'whoops' }) });
    await press();
    expect(container.querySelector('.dw-present')).toBeNull();
    expect(container.querySelector('.dw-present-reveal')).not.toBeNull();
    expect(container.querySelector('.is-lifting')).toBeNull();
    expect(screen.getByText("You got Whoops! It's in your hand.")).toBeInTheDocument();
  });

  test('an answer that carries what was inside shows the reveal with no read of the open Act', async () => {
    const { container, cardEnds } = draw({ author: true }, { open: given({ card: 'whoops' }) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(container.querySelector('.dw-present-reveal')).not.toBeNull();
    expect(cardEnds).not.toHaveBeenCalled();
  });

  test('a card given that was renamed lifts the new card, and the line says it is the new card in the hand and what it was when wrapped', async () => {
    const { container } = draw({ author: true }, { open: given({ card: 'trap-card', became: 'card-collector' }) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(container.querySelector('.dw-present-reveal .kb-postcard[data-kb-card="card-collector"]')).not.toBeNull();
    expect(screen.getByText("You got Card Collector. It's in your hand. It was Trap Card when it was wrapped.")).toBeInTheDocument();
  });

  test('a renamed card read back from the open Act (the answer was lost) says the same', async () => {
    draw({ author: true }, { open: async () => ({ ok: false as const, uncertain: true, error: 'no answer' }), ends: inside({ card: 'trap-card', became: 'card-collector' }) });
    await press();
    await later(0);
    expect(screen.getByText("You got Card Collector. It's in your hand. It was Trap Card when it was wrapped.")).toBeInTheDocument();
  });

  test('a card or gear the instance no longer lists is not named by its key', async () => {
    const { container } = draw({ author: true }, { open: given({ card: 'long-gone' }) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(screen.getByText("You opened it, and what was inside is yours: it's in your hand or your wardrobe.")).toBeInTheDocument();
    expect(screen.queryByText(/long-gone/u)).toBeNull();
    expect(container.querySelector('.dw-present-reveal')).toBeNull();
    cleanup();
    draw({ author: true }, { open: given({ gear: 'long-gone' }) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(screen.getByText("You opened it, and what was inside is yours: it's in your hand or your wardrobe.")).toBeInTheDocument();
  });

  test('when the answer says nothing of what was inside the line is plain and the open still stands', async () => {
    const { container } = draw({ author: true }, { open: given(null) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(screen.getByText("You opened it, and what was inside is yours: it's in your hand or your wardrobe.")).toBeInTheDocument();
    expect(container.querySelector('.dw-present-reveal')).toBeNull();
  });

  test('a lost answer is read from the open Act, which says what was inside', async () => {
    const { container } = draw({ author: true }, { open: async () => ({ ok: false, error: 'x', uncertain: true }), ends: inside({ gear: 'band' }) });
    await press();
    await later(UNWRAP_MS + 50);
    expect(container.querySelector('.dw-present-reveal img')).not.toBeNull();
  });

  test('a moment draws no reveal', async () => {
    const { container } = draw({ author: true, moment: { at: Date.parse('2026-11-27T11:30:00.000Z') } });
    expect(container.querySelector('.dw-present-reveal')).toBeNull();
    expect(openButton()).toBeNull();
  });
});
