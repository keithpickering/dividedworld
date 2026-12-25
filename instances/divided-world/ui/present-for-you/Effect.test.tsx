/**
 * Present For You's box on a post (docs/plans/2026-11-27-season-two-cards-plan.md, Task 12; design sections 1.4, 6 and 9; docs/plans/2026-12-13-paper-confetti-plan.md, Task 5): a wrapped box under the post's words, one
 * button named "A present" for every reader. The post's author who presses it is asked first (the glass's dialog) and nothing is sent until "Open it"; every other reader's press is denied (a shake, a tooltip, no request);
 * in a moment the box is a picture and no button; an open the database refuses says why under the box; an open with no answer is asked after
 * (`settle`, the one-press design), at once, on the next Open and when the page asks; a box that has been opened draws nothing; and in a moment nothing here acts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useState } from 'react';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations } from '../../../../engine/ui/a11y.ts';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { buildWorld, renderIn, renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { ThreadCtx } from '../../../../engine/ui/thread/context.ts';
import { instance } from '../../index.ts';
import { cardsUi } from '../cards.ts';
import { PresentEffect } from './Effect.tsx';
import { memoryOf } from './memory.ts';
import { presses } from '../../../../engine/ui/data/unanswered.ts';
import { LOST_SHUT, LOST_UNREAD } from './Effect.tsx';
import { ASK, BOX_NAME, DENY_MS, onlyWords } from './press.ts';
import { BURST_AFTER_MS, FADE_MS, HOLD_MS, HUSH_MS, OPEN_FPS, UNWRAP_MS } from './timing.ts';
import manifest from './art/manifest.json';
import { releaseSheet, tintedSheet, warmSheets } from './sheets.ts';
import { throwConfetti } from '../confetti/canvas.ts';
import { colorsOf, confettiThrow, seedOf } from '../confetti/paper.ts';
import { paperOf, ribbonOf } from '../../cards/present-wrapping.ts';

/* What the lid and the puff were mounted with, and the confetti's throws: the effect's job is to mount them right, and each has a test of its own. */
/* What the effect warmed for the open, and the release it got back. */
const warmed = vi.hoisted(() => ({ release: vi.fn() }));
const mounted = vi.hoisted(() => ({ lids: [] as Record<string, unknown>[], puffs: [] as Record<string, unknown>[] }));
vi.mock('./Lid.tsx', () => ({ Lid: (props: Record<string, unknown>) => { mounted.lids.push(props); return <i data-testid="lid" data-play={String(props.play)} />; } }));
vi.mock('../steel-chair/Puff.tsx', () => ({ Puff: (props: Record<string, unknown>) => { mounted.puffs.push(props); return <i data-testid="puff" />; } }));
vi.mock('../confetti/canvas.ts', async (original) => ({ ...(await original<typeof import('../confetti/canvas.ts')>()), throwConfetti: vi.fn() }));
/** Long enough for the whole unwrap (its hush, the open's frames, the hold, the fade under the gift), and anything after. */
const PLAYED = UNWRAP_MS + 500;

/* The page's sound, faked as It's Curtains' tests fake it: what plays and what loops is seen, and nothing sounds. */
const hub = vi.hoisted(() => ({ handle: { setGain: vi.fn(), stop: vi.fn() }, play: vi.fn(async (_key: string, _opts?: unknown) => null), loop: vi.fn() }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => ({ play: hub.play, loop: hub.loop, caption: vi.fn() }) };
});

vi.mock('./sheets.ts', () => ({ decodedSheet: async () => {}, warmSheets: vi.fn(() => warmed.release), tintedSheet: vi.fn(async (sheet: string) => `blob:${sheet}`), releaseSheet: vi.fn() }));

const account = { id: 'acct-1' };
vi.mock('../../../../engine/ui/player.tsx', async (original) => {
  const real = await original<typeof import('../../../../engine/ui/player.tsx')>();
  return { ...real, usePlayer: () => { const p = real.usePlayer(); return { ...p, session: { ...p.session, account: account.id } }; } };
});

const post = { id: 'post-1', character: 'author', kind: 'post', thread: 't', payload: { body: 'Hello.' }, currentPayload: { body: 'Hello.' }, targetActId: null, seq: 1, createdAt: '2026-11-27T10:00:00.000Z', editedAt: null, shownEditedAt: null } as unknown as Act;
const box = (over: Partial<CardPlay> = {}): CardPlay => ({ id: 'box1', card: 'present-for-you', layer: 1, caster: 'giver', message: '', config: {}, playedAt: '2026-11-27T11:00:00.000Z', post: post.id, ...over });
const names: Record<string, string> = { author: 'Spritey', giver: 'Wario' };
const opening = { ok: true as const, value: { box: 'box1', did: 'landed' as const, gift: null, why: null } };

interface Setup { readonly hold?: (held: boolean) => void; readonly plays?: CardPlay[]; readonly author?: boolean; readonly moment?: { at: number } | null; readonly views?: (CardView | null)[]; readonly followed?: () => void; readonly still?: boolean; /** The effect is drawn in a post that carries the engine's marks (Marks.tsx): the present's mark and another card's. */ readonly marked?: boolean; /** The effect is drawn in a content area (a post's body), as in a thread, where the bands' layers are the area's children. */ readonly area?: boolean }
const propsOf = (o: Setup = {}): EffectProps => ({
  post, plays: o.plays ?? [box()], states: {}, released: new Set<string>(), written: new Map(), reader: { author: o.author ?? false, caster: false }, place: 'thread', reach: 'post', still: o.still ?? false, moment: o.moment ?? null,
  show: (v: CardView | null) => { o.views?.push(v); }, followed: o.followed ?? (() => {}), ink: NO_INK, holdScreen: () => {}, holdLandings: o.hold ?? (() => {}), marks: null, save: async () => ({ ok: false as const, error: 'no' }), release: async () => ({ ok: false as const, error: 'no' }),
  nameOf: (c: string | null) => (c ? names[c] ?? 'Someone' : 'Someone'), give: async () => ({ ok: false as const, error: 'no' }), moreGifts: async () => {}, wallet: null, covered: false, children: <p>Hello.</p>,
}) as unknown as EffectProps;

type Fake = Parameters<NonNullable<Parameters<typeof renderInWorld>[1]>['seed'] & {}>[0];
/** An open with no answer, carrying its press as the adapter's does. */
const lostOpen = async () => ({ ok: false as const, error: 'no answer', uncertain: true as const, unanswered: { request: 'r1', action: 'openGift', at: Date.now() } });
/** What the asking answers: the open landed with `value`, or nothing did. */
const came = (value?: Record<string, unknown>) => async () => ({ ok: true as const, value: value === undefined ? { did: 'nothing' as const } : { did: 'landed' as const, value: { box: 'box1', did: 'landed', gift: null, why: null, inside: null, ...value } } });
const unasked = async () => ({ ok: false as const, error: 'no answer', uncertain: true as const });

/** The effect in a world whose backend is the test's: `open` and `settle` answer as each test says. */
function draw(o: Setup = {}, fakes: { open?: () => Promise<unknown>; settle?: () => Promise<unknown> } = {}) {
  let held: Fake | undefined;
  const bare = <PresentEffect {...propsOf(o)} />;
  const effect = o.area ? <div data-kb-content-area="" data-testid="area">{bare}</div> : bare;
  const view = renderInWorld(o.marked ? <article className="kb-act"><button type="button" className="kb-mark" data-kb-card="whoops">Whoops!</button><button type="button" className="kb-mark" data-kb-card="present-for-you">Present For You</button>{effect}</article> : effect, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
  const fake = held!;
  const openGift = vi.spyOn(fake, 'openGift').mockImplementation((fakes.open ?? (async () => opening)) as never);
  const cardEnds = vi.spyOn(fake, 'cardEnds');
  const settle = vi.spyOn(fake, 'settle').mockImplementation((fakes.settle ?? came()) as never);
  return { ...view, openGift, cardEnds, settle, fake };
}
/** The sheet the box's sprite draws now, as its background (the mocked `tintedSheet` answers `blob:<sheet>`). */
const spriteOf = (c: HTMLElement): string => c.querySelector<HTMLElement>('.dw-present-sprite')?.style.backgroundImage ?? '';
/** The box, which is the button: it is drawn alike for every reader, and `aria-disabled` while its open is out. */
const openButton = () => screen.queryByRole('button', { name: BOX_NAME });
const busyNow = (el: HTMLElement | null) => el?.getAttribute('aria-disabled') === 'true';

beforeEach(() => { localStorage.clear(); account.id = 'acct-1'; hub.play.mockClear(); hub.handle.setGain.mockClear(); hub.handle.stop.mockClear(); hub.loop.mockReset().mockImplementation(() => hub.handle); vi.useFakeTimers(); mounted.lids.length = 0; mounted.puffs.length = 0; vi.mocked(throwConfetti).mockClear(); document.documentElement.removeAttribute('data-kb-motion'); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });
/** The keys of the sounds played, in order. */
const playedKeys = (): unknown[] => hub.play.mock.calls.map((c) => c[0]);
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** The author's press: the box, then the question's Open it (nothing is sent before it). */
const pressIn = async (scope: { getByRole: typeof screen.getByRole }) => { await act(async () => { fireEvent.click(scope.getByRole('button', { name: BOX_NAME })); }); await later(0); await act(async () => { fireEvent.click(screen.getByRole('button', { name: ASK.yes })); }); await later(0); };
const press = async () => pressIn(screen);

describe('the box\'s wrapping', () => {
  test('a box played with { paper: grape, ribbon: sky } asks for those colors; a box with none asks for the default', async () => {
    const asked = vi.mocked(tintedSheet);
    asked.mockClear();
    const { container } = draw({ plays: [box({ config: { paper: 'grape', ribbon: 'sky' } })] });
    await later(0);
    expect(asked).toHaveBeenCalledWith('rest', { paper: 'grape', ribbon: 'sky' });
    expect(container.querySelector('.dw-present-face .dw-present-sprite')).not.toBeNull();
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
    expect(screen.queryByText(/A present for/u)).toBeNull();
    expect(openButton()).toBeInTheDocument();
    await press();
    expect(openGift).toHaveBeenCalledTimes(1);
    expect(openGift).toHaveBeenCalledWith('box1');
  });

  test('shakes while the request is out, and the box is gone, the words staying, once it has opened and faded', async () => {
    const answer: { resolve: (v: unknown) => void } = { resolve: () => {} };
    const { container } = draw({ author: true }, { open: () => new Promise((r) => { answer.resolve = r; }) });
    await press();
    expect(spriteOf(container)).toContain('blob:shake');
    expect(busyNow(openButton())).toBe(true);
    await later(PLAYED);
    expect(spriteOf(container)).toContain('blob:shake');
    await act(async () => { answer.resolve(opening); });
    await later(HUSH_MS);
    expect(spriteOf(container)).toContain('blob:open');
    await later(PLAYED);
    expect(container.querySelector('.dw-present')).toBeNull();
    expect(screen.getByText('Hello.')).toBeInTheDocument();
  });

  test('an effect mounted afresh mid-unwrap (the gift landing nests the post\'s effects anew) loses neither the unwrap nor the open: the box still goes, and does not come back with its Open', async () => {
    let remount: () => void = () => {};
    const Host = () => { const [k, set] = useState(0); remount = () => set((n) => n + 1); return <PresentEffect key={k} {...propsOf({ author: true })} />; };
    let held: Fake | undefined;
    const { container } = renderInWorld(<Host />, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
    vi.spyOn(held!, 'openGift').mockImplementation((async () => opening) as never);
    await press();
    await later(100);
    act(() => { remount(); });
    await later(0);
    expect(container.querySelector('.dw-present')).not.toBeNull();
    expect(busyNow(openButton())).toBe(true);
    await later(PLAYED);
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
      return { ...view, again };
    };
    const one = () => within(screen.getByTestId('one'));
    const two = () => within(screen.getByTestId('two'));
    beforeEach(() => { account.id = 'acct-1'; });

    test('what became of one post\'s box is said under that post alone', async () => {
      world({ open: async () => ({ ok: true as const, value: { box: 'box1', did: 'returned' as const, gift: null, why: 'a ward' } }) });
      await pressIn(one());
      await later(PLAYED);
      expect(one().getByText(/went back to Wario/u)).toBeInTheDocument();
      expect(two().queryByText(/went back to/u)).toBeNull();
      expect(two().getByRole('button', { name: BOX_NAME })).toBeInTheDocument();
    });

    test('a box being opened disables its own Open and no other box\'s', async () => {
      world({ open: () => new Promise(() => {}) });
      await pressIn(one());
      expect(busyNow(one().getByRole('button', { name: BOX_NAME }))).toBe(true);
      expect(busyNow(two().getByRole('button', { name: BOX_NAME }))).toBe(false);
    });

    test('a refusal puts focus back on the button of the box it came from', async () => {
      world({ open: async (id) => (id === 'box2' ? { ok: false as const, error: 'a ward holds this post' } : opening) });
      await pressIn(two());
      await later(0);
      expect(two().getByRole('button', { name: BOX_NAME })).toHaveFocus();
    });

    test('a box the page\'s plays report opened, with no open of this screen\'s own out, is dropped from the memory, so nothing of it is kept', async () => {
      let hear: (opened: boolean) => void = () => {};
      const Host = () => { const [opened, set] = useState(false); hear = set; return <PresentEffect {...propsOf({ author: true, plays: [box(opened ? { opened: true } : {})] })} />; };
      const { container } = renderInWorld(<Host />, { instance, cards: cardsUi });
      expect(busyNow(openButton())).toBe(false);
      act(() => { hear(true); });
      expect(container.querySelector('.dw-present')).toBeNull();
      act(() => { hear(false); });
      expect(busyNow(openButton())).toBe(false);
    });

    test('a box heard opened while this screen\'s own open of it is still out stays drawn, mid-unwrap, until the answer says what became of it', async () => {
      let hear: (opened: boolean) => void = () => {};
      const Host = () => { const [opened, set] = useState(false); hear = set; return <PresentEffect {...propsOf({ author: true, plays: [box(opened ? { opened: true } : {})] })} />; };
      let held: Fake | undefined;
      const { container } = renderInWorld(<Host />, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
      vi.spyOn(held!, 'openGift').mockImplementation((() => new Promise(() => {})) as never);
      await pressIn(screen);
      expect(busyNow(openButton())).toBe(true);
      act(() => { hear(true); });
      expect(container.querySelector('.dw-present')).not.toBeNull();
      expect(busyNow(openButton())).toBe(true);
    });

    test('a sign-out and a sign-in as another account on the same backend starts with nothing remembered', async () => {
      const { again } = world({ open: async () => ({ ok: true as const, value: { box: 'box1', did: 'returned' as const, gift: null, why: 'a ward' } }) });
      await pressIn(one());
      await later(PLAYED);
      expect(one().queryByText(/went back to Wario/u)).not.toBeNull();
      account.id = 'acct-2';
      act(() => { again(); });
      expect(one().queryByText(/went back to Wario/u)).toBeNull();
      expect(one().getByRole('button', { name: BOX_NAME })).toBeInTheDocument();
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

  test('the slot keeps its room under the post while it shows a shut box, and while it shows a line', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { container } = draw({ author: true }, { open: async () => ({ ok: true, value: { box: 'box1', did: 'returned', gift: null, why: 'that card has left the game' } }) });
    expect(container.querySelector('.dw-present-slot')).not.toHaveClass('is-quiet');
    await press();
    expect(screen.getByRole('status')).toHaveTextContent('It held a card that has left the game.');
    expect(container.querySelector('.dw-present-slot')).not.toHaveClass('is-quiet');
  });

  test('the gift the open answered with is added to the thread\'s plays at once, so it shows though the channel dropped', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const add = vi.fn();
    const gift = { id: 'gift1', kind: 'card', character: 'giver', payload: { card: 'whoops', opened: 'open1' } } as unknown as Act;
    let held: Fake | undefined;
    renderInWorld(<ThreadCtx.Provider value={{ plays: { add } } as never}><PresentEffect {...propsOf({ author: true })} /></ThreadCtx.Provider>, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
    vi.spyOn(held!, 'openGift').mockImplementation((async () => ({ ok: true, value: { box: 'box1', did: 'landed', gift, why: null } })) as never);
    await press();
    expect(add).toHaveBeenCalledWith([gift], { arrived: true });
  });

  test('after an open that lands on the post the box is gone, no line is drawn and focus goes to where the outcome is said; after a refusal focus is back on the button', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { container } = draw({ author: true });
    await press();
    /* #1829: what landed is told by the post's marks, so the outcome says nothing and draws no empty row. */
    expect(screen.getByRole('status')).toHaveTextContent(/^$/);
    expect(container.querySelector('.dw-present-outcome')).toBeNull();
    /* Nothing is left to show under the post, so the slot takes no room there (present.css). */
    expect(container.querySelector('.dw-present-slot')).toHaveClass('is-quiet');
    /* Drawn outside a post there is no mark to take focus, so it stays at the post on the (empty) status region. */
    expect(document.activeElement).toBe(screen.getByRole('status'));
    cleanup();
    draw({ author: true }, { open: async () => ({ ok: false, error: 'this present was already opened or ended' }) });
    await press();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(document.activeElement).toBe(openButton());
  });

  test('after an open that lands on the post focus goes to the post\'s present mark, not to the empty status region (#1844)', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    draw({ author: true, marked: true });
    await press();
    expect(screen.getByRole('status')).toHaveTextContent(/^$/);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Present For You' }));
  });

  test('after an open that lands on the post under full motion, focus goes to the present mark once the box has faded', async () => {
    draw({ author: true, marked: true });
    await press();
    await later(HUSH_MS);
    await later(UNWRAP_MS);
    expect(document.querySelector('.dw-present')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Present For You' }));
  });

  test('a gift that went back still puts focus on the line that says so, though the post has a present mark', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    draw({ author: true, marked: true }, { open: async () => ({ ok: true, value: { box: 'box1', did: 'returned', gift: null, why: 'this post is warded' } }) });
    await press();
    expect(document.activeElement).toBe(screen.getByRole('status'));
  });

  test('a refusal of the open is said in the database\'s words under the button, and the box stays', async () => {
    const { container } = draw({ author: true }, { open: async () => ({ ok: false, error: 'this present was already opened or ended' }) });
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent('This present was already opened or ended.');
    await later(0);
    expect(spriteOf(container)).toContain('blob:rest');
    expect(busyNow(openButton())).toBe(false);
  });

  test('an open with no answer is asked after at once: it had landed, and the box goes, with no read of the open Act', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { container, cardEnds, settle } = draw({ author: true }, { open: lostOpen, settle: came({}) });
    await press();
    expect(settle).toHaveBeenCalledTimes(1);
    expect(cardEnds).not.toHaveBeenCalled();
    expect(container.querySelector('.dw-present')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a lost answer for a gift that went back says so from what the asking answers', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    draw({ author: true }, { open: lostOpen, settle: came({ did: 'returned', why: 'this post is full' }) });
    await press();
    expect(screen.getByRole('status')).toHaveTextContent("It could not land: this post is full. It went back to Wario's hand.");
  });

  test('a lost answer where nothing landed says the box is still shut and to press Open again, with focus back on the box', async () => {
    const { container } = draw({ author: true }, { open: lostOpen });
    await press();
    await later(0);
    expect(screen.getByRole('alert')).toHaveTextContent(LOST_SHUT);
    expect(container.querySelector('.dw-present')).not.toBeNull();
    expect(busyNow(openButton())).toBe(false);
    expect(openButton()).toHaveFocus();
  });

  test('a lost answer that cannot be asked after says so', async () => {
    draw({ author: true }, { open: lostOpen, settle: unasked });
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent(LOST_UNREAD);
    expect(openButton()).toBeInTheDocument();
  });

  test('says its state to the Lens in a few words, with a way out, and the Lens\'s Open control asks the same question', async () => {
    const views: (CardView | null)[] = [];
    const { openGift } = draw({ author: true, views });
    const view = views.at(-1)!;
    expect(view.state).toBe('A present for you');
    expect(view.ends).toBe('Ends when you open it.');
    expect(view.yours).toBe(true);
    expect(viewProblems(view, { holds: false, covers: false } as never)).toEqual([]);
    expect(view.controls.map((c) => c.kind === 'press' && c.label)).toEqual(['Open']);
    await act(async () => { (view.controls[0] as { run: () => void }).run(); });
    await later(0);
    expect(openGift).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: ASK.title })).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: ASK.yes })); });
    expect(openGift).toHaveBeenCalledWith('box1');
  });

  test('has no accessibility violations', async () => {
    vi.useRealTimers();
    const { container } = draw({ author: true });
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('the box, for every other reader', () => {
  test('is the same button, with no words beside it, whatever the reader plays', async () => {
    const { openGift, container } = draw({ author: false });
    expect(screen.queryByText(/A present for/u)).toBeNull();
    expect(openButton()).not.toBeNull();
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

describe('the looming box: one button for every reader (paper confetti plan, Task 5)', () => {
  const tooltip = () => screen.queryByRole('tooltip');
  const pressBox = async () => { await act(async () => { fireEvent.click(openButton()!); }); await later(0); };

  test('a reader who is not the author presses: no call to the api, the tooltip says whose it is, and the box shakes', async () => {
    const { openGift, cardEnds, container } = draw({ author: false });
    await later(0);
    expect(spriteOf(container)).toContain('blob:rest');
    await pressBox();
    expect(openGift).not.toHaveBeenCalled();
    expect(cardEnds).not.toHaveBeenCalled();
    expect(tooltip()).toHaveTextContent(onlyWords('Spritey'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(spriteOf(container)).toContain('blob:shake');
    await later(DENY_MS + 50);
    expect(spriteOf(container)).toContain('blob:rest');
    expect(hub.loop).toHaveBeenCalledTimes(1);
    expect(hub.handle.stop).toHaveBeenCalledTimes(1);
  });

  test('under reduced motion the same, without the shake', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const { openGift, container } = draw({ author: false });
    await later(0);
    await pressBox();
    expect(openGift).not.toHaveBeenCalled();
    expect(tooltip()).toHaveTextContent(onlyWords('Spritey'));
    expect(spriteOf(container)).not.toContain('blob:shake');
  });

  test('a press while the tooltip stands gives it a fresh 3 seconds and shakes again', async () => {
    const { container } = draw({ author: false });
    await later(0);
    await pressBox();
    await later(DENY_MS + 50);
    await later(2000);
    expect(tooltip()).not.toBeNull();
    await pressBox();
    expect(spriteOf(container)).toContain('blob:shake');
    await later(2000);
    expect(tooltip()).not.toBeNull();
    await later(1500);
    expect(tooltip()).toBeNull();
  });

  test('a press at 300 ms restarts the denial: the box still shakes at 600 ms, rests by 800, and the first press\'s timer does not stop the rattle', async () => {
    const { container } = draw({ author: false });
    await later(0);
    await pressBox();
    await later(300);
    await pressBox();
    await later(300);
    expect(spriteOf(container)).toContain('blob:shake');
    expect(hub.handle.stop).not.toHaveBeenCalled();
    await later(200);
    expect(spriteOf(container)).toContain('blob:rest');
    expect(hub.handle.stop).toHaveBeenCalledTimes(1);
  });

  /** The effect with plays the test sets from outside, so a box can leave while its local state stands. */
  function drawSwitching(o: Setup, first: CardPlay[]) {
    let set: (p: CardPlay[]) => void = () => {};
    const Host = () => { const [plays, setPlays] = useState(first); set = setPlays; return <PresentEffect {...propsOf({ ...o, plays })} />; };
    let held: Fake | undefined;
    renderInWorld(<Host />, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
    const openGift = vi.spyOn(held!, 'openGift').mockImplementation((async () => opening) as never);
    return { openGift, plays: (p: CardPlay[]) => { act(() => { set(p); }); } };
  }

  test('a box that goes while its tooltip stands leaves no tooltip and no rattle, though another box stays', async () => {
    const two = [box(), box({ id: 'box2' })];
    const { plays } = drawSwitching({ author: false }, two);
    await later(0);
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: BOX_NAME })[0]!); });
    await later(0);
    expect(tooltip()).not.toBeNull();
    plays([two[1]!]);
    await later(0);
    expect(tooltip()).toBeNull();
    expect(hub.handle.stop).toHaveBeenCalledTimes(1);
    await later(DENY_MS + 50);
    expect(hub.handle.stop).toHaveBeenCalledTimes(1);
    plays(two);
    await later(0);
    expect(tooltip()).toBeNull();
  });

  test('a box that goes while the dialog stands closes it and sends nothing; the dialog does not come back with the box', async () => {
    const { plays, openGift } = drawSwitching({ author: true }, [box()]);
    await pressBox();
    expect(screen.getByRole('dialog', { name: ASK.title })).toBeInTheDocument();
    plays([]);
    await later(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    plays([box()]);
    await later(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(openGift).not.toHaveBeenCalled();
  });

  test('a denied press on one of two boxes shows the tooltip and the shake on that box only', async () => {
    const { container } = draw({ author: false, plays: [box(), box({ id: 'box2' })] });
    await later(0);
    const [one, two] = screen.getAllByRole('button', { name: BOX_NAME });
    await act(async () => { fireEvent.click(two!); });
    await later(0);
    const sprites = [...container.querySelectorAll<HTMLElement>('.dw-present-sprite')].map((e) => e.style.backgroundImage);
    expect(sprites[0]).toContain('blob:rest');
    expect(sprites[1]).toContain('blob:shake');
    expect(screen.getAllByRole('tooltip')).toHaveLength(1);
    expect(hub.loop).toHaveBeenCalledTimes(1);
    expect(hub.loop.mock.calls[0]![1]).toMatchObject({ id: 'box2' });
    expect(one).toBeDefined();
  });

  test('a click on the box itself while its open is out does nothing: no dialog, no second call', async () => {
    const { openGift } = draw({ author: true }, { open: () => new Promise(() => {}) });
    await press();
    expect(busyNow(openButton())).toBe(true);
    await act(async () => { fireEvent.click(openButton()!); });
    await later(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(openGift).toHaveBeenCalledTimes(1);
  });

  test('a denial leaves nothing of an open in flight: no rattle past its own, the box is not busy, and no other box of the account reads it', async () => {
    const { fake } = draw({ author: false });
    await later(0);
    await pressBox();
    expect(busyNow(openButton())).toBe(false);
    await later(DENY_MS + 50);
    expect(hub.handle.stop).toHaveBeenCalledTimes(1);
    expect(busyNow(openButton())).toBe(false);
    /* The box's shared memory, which another effect reads an entry of as an open in flight, holds no entry at all. */
    expect([...memoryOf(fake, account.id).boxes]).toEqual([]);
  });

  test('(control for the one above) an author\'s open does write the box\'s memory, where the same read finds it in flight', async () => {
    const { fake } = draw({ author: true }, { open: () => new Promise(() => {}) });
    await press();
    expect(memoryOf(fake, account.id).boxes.get('box1')?.unwrapping).toBe(true);
  });

  test('before a press the button is drawn alike for an author and any other reader: the same attributes and the same warmed sheet', async () => {
    const attrs = (el: HTMLElement) => [...el.attributes].map((a) => `${a.name}=${a.value}`).sort();
    const asked = vi.mocked(tintedSheet);
    asked.mockClear();
    draw({ author: true });
    await later(0);
    act(() => { fireEvent.focus(openButton()!); });
    await later(0);
    const mine = attrs(openButton()!);
    const mineAsked = asked.mock.calls.map((c) => JSON.stringify(c));
    cleanup();
    asked.mockClear();
    draw({ author: false });
    await later(0);
    act(() => { fireEvent.focus(openButton()!); });
    await later(0);
    expect(attrs(openButton()!)).toEqual(mine);
    expect(asked.mock.calls.map((c) => JSON.stringify(c))).toEqual(mineAsked);
    expect(mineAsked).toContain(JSON.stringify(['shake', { paper: 'cherry', ribbon: 'gold' }]));
    expect(openButton()).toHaveAttribute('aria-label', BOX_NAME);
    expect(openButton()).not.toHaveAttribute('aria-disabled');
  });

  test('the shake sheet is warmed when a reader points at, focuses or presses a box, and not before', async () => {
    const asked = vi.mocked(tintedSheet);
    draw({ author: false });
    await later(0);
    asked.mockClear();
    expect(asked).not.toHaveBeenCalledWith('shake', expect.anything());
    act(() => { fireEvent.pointerEnter(openButton()!); });
    expect(asked).toHaveBeenCalledWith('shake', { paper: 'cherry', ribbon: 'gold' });
    cleanup();
    asked.mockClear();
    draw({ author: false });
    await later(0);
    asked.mockClear();
    await pressBox();
    expect(asked).toHaveBeenCalledWith('shake', { paper: 'cherry', ribbon: 'gold' });
  });

  test('the author presses and nothing is sent until Open it; Open it sends the open once', async () => {
    const { openGift } = draw({ author: true });
    await pressBox();
    const dialog = screen.getByRole('dialog', { name: ASK.title });
    expect(dialog).toHaveTextContent(ASK.words);
    expect(within(dialog).getByRole('button', { name: ASK.yes })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: ASK.no })).toBeInTheDocument();
    expect(tooltip()).toBeNull();
    await later(1000);
    expect(openGift).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: ASK.yes })); });
    await later(0);
    expect(openGift).toHaveBeenCalledTimes(1);
    expect(openGift).toHaveBeenCalledWith('box1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('Not yet sends nothing and puts focus on the box; so does Esc', async () => {
    const { openGift } = draw({ author: true });
    await pressBox();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: ASK.no })); });
    await later(1000);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(openGift).not.toHaveBeenCalled();
    expect(openButton()).toHaveFocus();
    await pressBox();
    await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    await later(1000);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(openGift).not.toHaveBeenCalled();
    expect(openButton()).toHaveFocus();
  });

  test('a remount in the middle of an open leaves the box busy: a press on the box itself brings no dialog and no second open', async () => {
    let remount: () => void = () => {};
    const Host = () => { const [k, set] = useState(0); remount = () => set((n) => n + 1); return <PresentEffect key={k} {...propsOf({ author: true })} />; };
    let held: Fake | undefined;
    renderInWorld(<Host />, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
    const openGift = vi.spyOn(held!, 'openGift').mockImplementation((() => new Promise(() => {})) as never);
    await press();
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => { remount(); });
    await later(1000);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(busyNow(openButton())).toBe(true);
    /* The box is busy from the memory the remount kept: a press on the box itself brings nothing. */
    await act(async () => { fireEvent.click(openButton()!); });
    await later(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(openGift).toHaveBeenCalledTimes(1);
  });

  test('a moment draws a picture named for the box and no button, and the page says "A present for" nowhere but the Lens', async () => {
    const views: (CardView | null)[] = [];
    const { container } = draw({ author: true, moment: { at: Date.parse('2026-11-27T11:30:00.000Z') }, views });
    expect(screen.getByRole('img', { name: BOX_NAME })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('aside')).not.toHaveAttribute('aria-label');
    expect(container.textContent).not.toContain('A present for');
    expect(views.at(-1)!.state).toBe('A present for Spritey');
    cleanup();
    draw({ author: false, still: true });
    expect(screen.getByRole('img', { name: BOX_NAME })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('has no words but the box\'s name, and the old note and line are gone, for every reader', () => {
    for (const author of [true, false]) {
      const { container, unmount } = draw({ author });
      expect(container.textContent).toBe('Hello.');
      expect(container.querySelector('.dw-present-words, .dw-present-line, .dw-present-note, .dw-present-open')).toBeNull();
      unmount();
    }
  });

  test('has no accessibility violations on the box, the tooltip and the dialog', async () => {
    vi.useRealTimers();
    const { container } = draw({ author: false });
    expect(await axeViolations(container)).toEqual([]);
    await act(async () => { fireEvent.click(openButton()!); });
    await waitFor(() => expect(tooltip()).not.toBeNull());
    expect(await axeViolations(document.body)).toEqual([]);
    cleanup();
    draw({ author: true });
    await act(async () => { fireEvent.click(openButton()!); });
    await waitFor(() => expect(screen.getByRole('dialog', { name: ASK.title })).toBeInTheDocument());
    expect(await axeViolations(document.body)).toEqual([]);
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
    const followed = vi.fn();
    const { openGift, cardEnds, settle } = draw({ author: true, moment: { at: Date.parse('2026-11-27T11:30:00.000Z') }, views, followed });
    expect(screen.queryByText(/A present for/u)).toBeNull();
    expect(screen.getByRole('img', { name: BOX_NAME })).toBeInTheDocument();
    expect(openButton()).toBeNull();
    for (const el of document.querySelectorAll<HTMLElement>('*')) { fireEvent.click(el); fireEvent.keyDown(el, { key: 'Enter' }); }
    await later(2_000);
    expect(openGift).not.toHaveBeenCalled();
    expect(cardEnds).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
    expect(followed).not.toHaveBeenCalled();
    expect(views.at(-1)?.controls ?? []).toEqual([]);
  });

  test('on a live post a box drawn says nothing of a cue: the card has none', () => {
    const followed = vi.fn();
    draw({ author: false, followed });
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('a box that gives', () => {
  const given = (what: { card: string; became?: string } | { gear: string } | null) => async () => ({ ok: true as const, value: { box: 'box1', did: 'given' as const, gift: null, why: null, inside: what } });

  test('the author is asked, in the question\'s words, that everyone can see what was inside once it is opened', async () => {
    draw({ author: true });
    await act(async () => { fireEvent.click(openButton()!); });
    await later(0);
    expect(screen.getByRole('dialog', { name: ASK.title })).toHaveTextContent(ASK.words);
  });

  test('a given card lifts its face out of the box, with the line, and focus goes to the line', async () => {
    const { container } = draw({ author: true }, { open: given({ card: 'whoops' }) });
    await press();
    await later(PLAYED);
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
    await later(PLAYED);
    expect(container.querySelector('.dw-present-reveal img')).not.toBeNull();
    cleanup();
    draw({ author: true }, { open: given({ gear: 'baseball-cap' }) });
    await press();
    await later(PLAYED);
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
    await later(PLAYED);
    expect(container.querySelector('.dw-present-reveal')).not.toBeNull();
    expect(cardEnds).not.toHaveBeenCalled();
  });

  test('a card given that was renamed lifts the new card, and the line says it is the new card in the hand and what it was when wrapped', async () => {
    const { container } = draw({ author: true }, { open: given({ card: 'trap-card', became: 'card-collector' }) });
    await press();
    await later(PLAYED);
    expect(container.querySelector('.dw-present-reveal .kb-postcard[data-kb-card="card-collector"]')).not.toBeNull();
    expect(screen.getByText("You got Card Collector. It's in your hand. It was Trap Card when it was wrapped.")).toBeInTheDocument();
  });

  test('a renamed card the asking answers (the open\'s own answer was lost) says the same', async () => {
    draw({ author: true }, { open: lostOpen, settle: came({ did: 'given', inside: { card: 'trap-card', became: 'card-collector' } }) });
    await press();
    await later(PLAYED);
    expect(screen.getByText("You got Card Collector. It's in your hand. It was Trap Card when it was wrapped.")).toBeInTheDocument();
  });

  test('a card or gear the instance no longer lists is not named by its key', async () => {
    const { container } = draw({ author: true }, { open: given({ card: 'long-gone' }) });
    await press();
    await later(PLAYED);
    expect(screen.getByText("You opened it, and what was inside is yours: it's in your hand or your wardrobe.")).toBeInTheDocument();
    expect(screen.queryByText(/long-gone/u)).toBeNull();
    expect(container.querySelector('.dw-present-reveal')).toBeNull();
    cleanup();
    draw({ author: true }, { open: given({ gear: 'long-gone' }) });
    await press();
    await later(PLAYED);
    expect(screen.getByText("You opened it, and what was inside is yours: it's in your hand or your wardrobe.")).toBeInTheDocument();
  });

  test('when the answer says nothing of what was inside the line is plain and the open still stands', async () => {
    const { container } = draw({ author: true }, { open: given(null) });
    await press();
    await later(PLAYED);
    expect(screen.getByText("You opened it, and what was inside is yours: it's in your hand or your wardrobe.")).toBeInTheDocument();
    expect(container.querySelector('.dw-present-reveal')).toBeNull();
  });

  test('a lost answer that landed lifts what was inside, as an answer does', async () => {
    const { container } = draw({ author: true }, { open: lostOpen, settle: came({ did: 'given', inside: { gear: 'band' } }) });
    await press();
    await later(PLAYED);
    expect(container.querySelector('.dw-present-reveal img')).not.toBeNull();
  });

  test('a moment draws no reveal', async () => {
    const { container } = draw({ author: true, moment: { at: Date.parse('2026-11-27T11:30:00.000Z') } });
    expect(container.querySelector('.dw-present-reveal')).toBeNull();
    expect(openButton()).toBeNull();
  });
});

describe('the unwrap', () => {
  const sprite = { left: 20, top: 200, width: 96 }, slot = { left: 0, top: 100, width: 400, height: 300 };
  const rect = (r: { left: number; top: number; width: number; height?: number }) => ({ ...r, height: r.height ?? 0, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + (r.height ?? 0), toJSON: () => ({}) }) as DOMRect;
  const wrapped = { paper: 'grape', ribbon: 'sky' };
  const withColors = box({ config: wrapped });
  /* Where the box is drawn: a sprite 96 px wide at (20, 200) in a slot 400 by 300 at (0, 100), with no content area above it (so the slot is the area): the box is at (20, 100) in the area. */
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.classList.contains('dw-present-sprite') ? rect({ ...sprite, height: 120 }) : this.classList.contains('dw-present-slot') ? rect(slot) : rect({ left: 0, top: 0, width: 0 });
    });
  });
  const sweet = given({ card: 'good-vibes' }), salty = given({ card: 'hot-box' }), pepperoni = given({ card: 'kick-me' });
  const gearOf = given({ gear: 'band' });
  function given(what: { card: string; became?: string } | { gear: string } | null) { return async () => ({ ok: true as const, value: { box: 'box1', did: 'given' as const, gift: null, why: null, inside: what } }); }
  const back = async () => ({ ok: true as const, value: { box: 'box1', did: 'returned' as const, gift: null, why: 'a ward', inside: { card: 'hot-box' } } });
  const colors = colorsOf([paperOf('grape').hex, ribbonOf('sky').hex]);
  /** Pending until `resolve` is called with the answer. */
  const held = () => { const h: { resolve: (v: unknown) => void; open: () => Promise<unknown> } = { resolve: () => {}, open: () => new Promise((r) => { h.resolve = r; }) }; return h; };

  /* A box can be opened while a fold still swings its row (thread/fold.tsx): where it is drawn is read with the row laid flat, as the area is. */
  test('in a row a fold is turning, the box pops from where it stands at rest', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const high = document.body.style.transform === 'none' ? 1 : 0.05;
      const at = (r: { left: number; top: number; width: number }) => rect({ ...r, top: r.top * high });
      return this.classList.contains('dw-present-sprite') ? at(sprite) : this.classList.contains('dw-present-slot') ? at(slot) : at({ left: 0, top: 0, width: 0 });
    });
    document.body.setAttribute('data-kb-post-row', '');
    document.body.style.transform = 'rotateX(-87deg)';
    try {
      draw({ author: true, plays: [withColors] }, { open: sweet });
      await press();
      await later(HUSH_MS);
      expect(mounted.lids.at(-1)).toMatchObject({ drawn: { left: 20, top: 100, width: 96 } });
    } finally { document.body.removeAttribute('data-kb-post-row'); document.body.style.transform = ''; }
  });

  describe('the shake', () => {
    test('lasts as long as the request is out, and a second press while it is out asks nothing more', async () => {
      const wait = held();
      const views: (CardView | null)[] = [];
      const { container, openGift } = draw({ author: true, views }, { open: wait.open });
      await press();
      await later(PLAYED);
      expect(spriteOf(container)).toContain('blob:shake');
      await act(async () => { (views.at(-1)!.controls[0] as { run: () => void }).run(); });
      expect(openGift).toHaveBeenCalledTimes(1);
      await act(async () => { wait.resolve(opening); });
      await later(0);
      expect(spriteOf(container)).not.toContain('blob:shake');
    });

    test('a refusal returns the box to rest, says the refusal, and puts focus back on Open', async () => {
      const wait = held();
      const { container } = draw({ author: true }, { open: wait.open });
      await press();
      expect(spriteOf(container)).toContain('blob:shake');
      await act(async () => { wait.resolve({ ok: false, error: 'this present was already opened or ended' }); });
      await later(0);
      expect(spriteOf(container)).toContain('blob:rest');
      expect(screen.getByRole('alert')).toHaveTextContent('This present was already opened or ended.');
      expect(openButton()).toHaveFocus();
      expect(mounted.lids).toEqual([]);
    });

    test('an open with no answer shakes until the asking answers: nothing landed returns to rest, a landed one goes on as an answer would, with the inside it names', async () => {
      const { container } = draw({ author: true }, { open: lostOpen });
      await press();
      expect(screen.getByRole('alert')).toHaveTextContent(/still shut/u);
      expect(spriteOf(container)).toContain('blob:rest');
      expect(mounted.lids).toEqual([]);
      cleanup();
      localStorage.clear();
      const read = draw({ author: true }, { open: lostOpen, settle: came({ did: 'given', inside: { card: 'good-vibes' } }) });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      expect(read.container.querySelectorAll('[data-testid="lid"]')).toHaveLength(1);
      expect(throwConfetti).toHaveBeenCalledTimes(1);
    });

    test('a reader who does not act, a moment and a still picture never shake, whatever this screen has out', async () => {
      const wait = held();
      let mode: (m: 'live' | 'moment' | 'still') => void = () => {};
      const Host = () => {
        const [m, set] = useState<'live' | 'moment' | 'still'>('live');
        mode = set;
        return <PresentEffect {...propsOf({ author: true, moment: m === 'moment' ? { at: Date.parse('2026-11-27T11:30:00.000Z') } : null, still: m === 'still' })} />;
      };
      let fake: Fake | undefined;
      const { container } = renderInWorld(<Host />, { instance, cards: cardsUi, seed: (f) => { fake = f; return f; } });
      vi.spyOn(fake!, 'openGift').mockImplementation(wait.open as never);
      await press();
      expect(spriteOf(container)).toContain('blob:shake');
      for (const m of ['moment', 'still'] as const) {
        act(() => { mode(m); });
        await later(0);
        expect(spriteOf(container)).toContain('blob:rest');
      }
      cleanup();
      draw({ author: false });
      await later(0);
      expect(spriteOf(document.body)).toContain('blob:rest');
    });
  });

  test('the open\'s sheets are warmed in the box\'s wrapping once the author\'s box is drawn, the same for every box, never for another reader, and let go once the box is over', async () => {
    vi.mocked(warmSheets).mockClear(); warmed.release.mockClear();
    draw({ author: false, plays: [withColors] });
    expect(warmSheets).not.toHaveBeenCalled();
    cleanup();
    const wait = held();
    draw({ author: true, plays: [withColors] }, { open: wait.open });
    expect(warmSheets).toHaveBeenCalledTimes(1);
    await press();
    expect(warmSheets).toHaveBeenCalledTimes(1);
    expect(warmSheets).toHaveBeenCalledWith(wrapped);
    expect(warmed.release).not.toHaveBeenCalled();
    await act(async () => { wait.resolve(await sweet()); });
    await later(PLAYED);
    expect(warmed.release).toHaveBeenCalledTimes(1);
  });

  describe('the open', () => {
    test('is told in beats: the box settles still, then pops (the open sheet, the lid, the pop), then bursts (the confetti, the ta-da), holds open, and only then fades under the gift rising where it stood', async () => {
      const { container } = draw({ author: true, plays: [withColors] }, { open: sweet });
      await press();
      /* The hush: the shake is over and the box sits shut on its rest frame, with nothing thrown and nothing sounded. */
      expect(spriteOf(container)).toContain('blob:rest');
      expect(container.querySelector('[data-testid="lid"]')).toBeNull();
      expect(playedKeys()).toEqual([]);
      await later(HUSH_MS);
      /* The pop. */
      expect(spriteOf(container)).toContain('blob:open');
      expect(container.querySelectorAll('[data-testid="lid"]')).toHaveLength(1);
      expect(mounted.lids.at(-1)).toMatchObject({ play: 'box1', wrapping: wrapped, area: { width: 400, height: 300 }, drawn: { left: 20, top: 100, width: 96 } });
      expect(playedKeys()).toEqual(['present-for-you.pop']);
      expect(throwConfetti).not.toHaveBeenCalled();
      await later(BURST_AFTER_MS);
      /* The burst. */
      expect(throwConfetti).toHaveBeenCalledTimes(1);
      expect(playedKeys()).toEqual(['present-for-you.pop', 'its-curtains.tada']);
      /* The hold: the box stays open, its frames played, with no gift yet. */
      const frames = Math.ceil((manifest.sheets.open.frames * 1000) / OPEN_FPS);
      await later(frames + HOLD_MS - BURST_AFTER_MS - 50);
      expect(container.querySelector('.dw-present')).not.toHaveClass('is-fading');
      expect(container.querySelector('.dw-present-reveal')).toBeNull();
      await later(100);
      expect(container.querySelector('.dw-present')).toHaveClass('is-fading');
      expect(container.querySelector('.dw-present-slot')).toHaveClass('is-revealing');
      expect(container.querySelector('.dw-present-reveal')).not.toBeNull();
      await later(FADE_MS);
      expect(container.querySelector('.dw-present')).toBeNull();
      expect(container.querySelector('.dw-present-slot')).not.toHaveClass('is-revealing');
      expect(container.querySelector('.dw-present-reveal')).not.toBeNull();
      expect(screen.getByRole('status')).toHaveFocus();
    });

    test('a landed gift\'s box fades in its place, in the slot\'s flow, where a given gift\'s fades laid over the line and the gift that take its place (#1844)', async () => {
      const { container } = draw({ author: true, plays: [withColors] });
      await press();
      const frames = Math.ceil((manifest.sheets.open.frames * 1000) / OPEN_FPS);
      await later(HUSH_MS);
      await later(frames + HOLD_MS + 50);
      expect(container.querySelector('.dw-present')).toHaveClass('is-fading');
      /* Nothing takes a landed gift's place, so its box keeps its room until it is gone, and the slot keeps its margin with it (present.css). */
      expect(container.querySelector('.dw-present')).toHaveClass('is-in-place');
      expect(container.querySelector('.dw-present-slot')).not.toHaveClass('is-quiet');
      await later(FADE_MS);
      expect(container.querySelector('.dw-present')).toBeNull();
      expect(container.querySelector('.dw-present-slot')).toHaveClass('is-quiet');
      cleanup();
      const given = draw({ author: true, plays: [withColors] }, { open: sweet });
      await press();
      await later(HUSH_MS);
      await later(frames + HOLD_MS + 50);
      expect(given.container.querySelector('.dw-present')).toHaveClass('is-fading');
      expect(given.container.querySelector('.dw-present')).not.toHaveClass('is-in-place');
    });

    test('the lid is gone when it says its flight is over', async () => {
      const { container } = draw({ author: true }, { open: sweet });
      await press();
      await later(HUSH_MS);
      expect(container.querySelector('[data-testid="lid"]')).not.toBeNull();
      act(() => { (mounted.lids.at(-1)!.onDone as () => void)(); });
      expect(container.querySelector('[data-testid="lid"]')).toBeNull();
    });

    test('the layer the lid, the confetti and the fizzle are drawn on is aria-hidden, and the fizzle is drawn on it', async () => {
      const { container } = draw({ author: true }, { open: back });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      expect(container.querySelector('.dw-present-layer')).toHaveAttribute('aria-hidden', 'true');
      expect(container.querySelector('.dw-present-layer .dw-present-fizzle')).not.toBeNull();
    });
  });

  describe('the pieces are drawn in the content area\'s bands (docs/plans/2026-12-18-effect-bands-design.md)', () => {
    const bandOf = (el: Element | null): HTMLElement | null => el?.closest<HTMLElement>('[data-kb-band]') ?? null;

    test('the lid that leaves is in a `thrown` slot of the content area, piece `lid`, and the area\'s layer is its child', async () => {
      const { container } = draw({ author: true, area: true }, { open: sweet });
      await press();
      await later(HUSH_MS);
      const lid = container.querySelector('[data-testid="lid"]');
      expect(lid).not.toBeNull();
      const layer = bandOf(lid);
      expect(layer).toHaveAttribute('data-kb-band', 'thrown');
      expect(lid!.closest('[data-kb-band-slot]')).toHaveAttribute('data-kb-piece', 'lid');
      expect(lid!.closest('[data-kb-band-slot]')).toHaveAttribute('data-kb-play', 'box1');
      expect(layer!.parentElement).toBe(screen.getByTestId('area'));
      /* Its coordinates are the area's: the layer it is drawn in is the slot, which fills the area's padding box. */
      expect(lid!.closest('.dw-present-layer')).toHaveAttribute('aria-hidden', 'true');
    });

    test('the lid is in a `thrown` slot in the slot after the words too, where there is no content area', async () => {
      const { container } = draw({ author: true }, { open: sweet });
      await press();
      await later(HUSH_MS);
      expect(bandOf(container.querySelector('[data-testid="lid"]'))).toHaveAttribute('data-kb-band', 'thrown');
      expect(bandOf(container.querySelector('[data-testid="lid"]'))!.parentElement).toBe(container.querySelector('.dw-present-slot'));
    });

    test('the fizzle of a gift that came back is in an `air` slot, piece `fizzle`', async () => {
      const { container } = draw({ author: true, area: true }, { open: back });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      const fizzle = container.querySelector('.dw-present-fizzle');
      expect(bandOf(fizzle)).toHaveAttribute('data-kb-band', 'air');
      expect(fizzle!.closest('[data-kb-band-slot]')).toHaveAttribute('data-kb-piece', 'fizzle');
      expect(bandOf(fizzle)!.parentElement).toBe(screen.getByTestId('area'));
    });

    test('a piece of the box that is opened is drawn in that box\'s wrapping and at its own play\'s place, whichever box stands first', async () => {
      const first = box({ id: 'boxA', config: wrapped, playedAt: '2026-11-27T11:00:00.000Z' });
      const second = box({ id: 'boxB', config: { paper: 'forest', ribbon: 'violet' }, playedAt: '2026-11-27T11:30:00.000Z' });
      const { container } = draw({ author: true, area: true, plays: [first, second] }, { open: async () => ({ ok: true as const, value: { box: 'boxB', did: 'given' as const, gift: null, why: null, inside: { card: 'good-vibes' } } }) });
      await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: BOX_NAME })[1]!); });
      await later(0);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: ASK.yes })); });
      await later(HUSH_MS);
      expect(container.querySelectorAll('[data-testid="lid"]')).toHaveLength(1);
      expect(mounted.lids.at(-1)).toMatchObject({ play: 'boxB', wrapping: { paper: 'forest', ribbon: 'violet' } });
      expect(container.querySelector('[data-testid="lid"]')!.closest('[data-kb-band-slot]')).toHaveAttribute('data-kb-play', 'boxB');
    });

    test('a piece that lies on is not drawn once the reader no longer acts (a still picture), and one whose play has gone from the post does not stop the others', async () => {
      let mode: (m: { still: boolean; plays: CardPlay[] }) => void = () => {};
      const other = box({ id: 'boxC', playedAt: '2026-11-27T11:40:00.000Z' });
      const Host = () => {
        const [m, set] = useState<{ still: boolean; plays: CardPlay[] }>({ still: false, plays: [withColors, other] });
        mode = set;
        return <div data-kb-content-area="" data-testid="area"><PresentEffect {...propsOf({ author: true, plays: m.plays, still: m.still })} /></div>;
      };
      let fake: Fake | undefined;
      const { container } = renderInWorld(<Host />, { instance, cards: cardsUi, seed: (f) => { fake = f; return f; } });
      vi.spyOn(fake!, 'openGift').mockImplementation(sweet as never);
      vi.spyOn(fake!, 'cardEnds').mockImplementation(async () => []);
      await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: BOX_NAME })[0]!); });
      await later(0);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: ASK.yes })); });
      await later(HUSH_MS);
      expect(container.querySelectorAll('[data-testid="lid"]'), 'the lid is in flight').toHaveLength(1);
      act(() => { mode({ still: true, plays: [withColors, other] }); });
      expect(container.querySelectorAll('[data-testid="lid"]'), 'not drawn for a reader who does not act').toHaveLength(0);
      act(() => { mode({ still: false, plays: [withColors, other] }); });
      expect(container.querySelectorAll('[data-testid="lid"]'), 'and drawn again when the reader acts').toHaveLength(1);
      expect(() => { act(() => { mode({ still: false, plays: [other] }); }); }).not.toThrow();
      expect(container.querySelectorAll('[data-testid="lid"]'), 'a piece of a play the post no longer has is not drawn').toHaveLength(0);
    });

    test('the puff of a salty gift is mounted with its `air` slot as its host, in the content area, and the slot goes with the puff', async () => {
      const { container } = draw({ author: true, area: true, plays: [withColors] }, { open: salty });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      const host = mounted.puffs.at(-1)!.host as HTMLElement;
      expect(host).toHaveAttribute('data-kb-band-slot');
      expect(host).toHaveAttribute('data-kb-piece', 'puff');
      expect(bandOf(host)).toHaveAttribute('data-kb-band', 'air');
      expect(bandOf(host)!.parentElement).toBe(screen.getByTestId('area'));
      act(() => { (mounted.puffs.at(-1)!.done as () => void)(); });
      expect(container.querySelector('[data-kb-band="air"]')).toBeNull();
    });

    test('pepperoni draws the puff in `air` and the lid in `thrown` over the box in `surface`: three layers, in band order', async () => {
      const { container } = draw({ author: true, area: true, plays: [withColors] }, { open: pepperoni });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      const area = screen.getByTestId('area');
      const bands = [...area.querySelectorAll(':scope > [data-kb-band]')].map((l) => l.getAttribute('data-kb-band'));
      expect(bands).toEqual(['surface', 'thrown', 'air']);
      expect(container.querySelector('[data-kb-band="thrown"] [data-testid="lid"]')).not.toBeNull();
    });

    test('a shut box draws in the `surface` band alone: one slot for its play, with no piece, in the content area', () => {
      const { container } = draw({ author: true, area: true });
      const area = screen.getByTestId('area');
      expect([...area.querySelectorAll(':scope > [data-kb-band]')].map((l) => l.getAttribute('data-kb-band'))).toEqual(['surface']);
      const button = openButton()!;
      const slot = button.closest('[data-kb-band-slot]')!;
      expect(bandOf(button)).toHaveAttribute('data-kb-band', 'surface');
      expect(bandOf(button)!.parentElement).toBe(area);
      expect(slot).toHaveAttribute('data-kb-play', 'box1');
      expect(slot).not.toHaveAttribute('data-kb-piece');
      expect(container.querySelector('.dw-present-slot')!.contains(button), 'the box is not in the words\' flow').toBe(false);
    });

    test('the box is in a `surface` slot in the slot after the words, where there is no content area', () => {
      const { container } = draw({ author: false });
      expect(bandOf(openButton())).toHaveAttribute('data-kb-band', 'surface');
      expect(bandOf(openButton())!.parentElement).toBe(container.querySelector('.dw-present-slot'));
    });

    test('a picture in a moment is in the `surface` band too', () => {
      draw({ author: true, area: true, moment: { at: 0 } });
      expect(bandOf(screen.getByRole('img', { name: BOX_NAME }))).toHaveAttribute('data-kb-band', 'surface');
    });

    test('a room the box\'s size holds its place in the words\' flow, under the words, and draws nothing', () => {
      const { container } = draw({ author: true, area: true });
      const room = container.querySelector('.dw-present-slot .dw-present .dw-present-room');
      expect(room, 'the room is in the slot after the words').not.toBeNull();
      expect(room).toHaveAttribute('aria-hidden', 'true');
      expect(bandOf(room)).toBeNull();
      expect(room!.childElementCount).toBe(0);
    });

    test('the box is drawn at its room\'s place, measured from its slot (the area\'s padding box) in an area set off from the host, and its room\'s width', () => {
      /* The area's padding box (where its band slots are) at (50, 30); the room 100 px right and 300 px down in it, 96 wide. The host and the words are elsewhere. */
      const at = { room: { left: 150, top: 330, width: 96, height: 120 } };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return this.classList.contains('dw-present-room') ? rect(at.room) : this.hasAttribute('data-kb-band-slot') ? rect({ left: 50, top: 30, width: 600, height: 500 }) : this.classList.contains('dw-present-slot') ? rect({ left: 70, top: 310, width: 560, height: 140 }) : rect({ left: 0, top: 0, width: 0 });
      });
      draw({ author: true, area: true });
      const face = openButton()!.closest<HTMLElement>('.dw-present-face')!;
      expect([face.style.left, face.style.top, face.style.width]).toEqual(['100px', '300px', '96px']);
    });

    test('the box follows its room when the room or the area is resized, and stops watching when it goes', () => {
      const watched: Element[] = [];
      const calls: (() => void)[] = [];
      const gone = vi.fn();
      vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { calls.push(cb); } observe(el: Element) { watched.push(el); } unobserve() {} disconnect() { gone(); } });
      const at = { room: { left: 150, top: 330, width: 96, height: 120 } };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return this.classList.contains('dw-present-room') ? rect(at.room) : this.hasAttribute('data-kb-band-slot') ? rect({ left: 50, top: 30, width: 600, height: 500 }) : rect({ left: 0, top: 0, width: 0 });
      });
      try {
        const { unmount, container } = draw({ author: true, area: true });
        expect(watched).toContain(container.querySelector('.dw-present-room'));
        expect(watched).toContain(screen.getByTestId('area'));
        /* The words above the room, which can grow inside the post's min-height and move the room without resizing it or the area. */
        expect(watched).toContain(screen.getByText('Hello.'));
        at.room = { left: 90, top: 250, width: 80, height: 100 };
        act(() => { for (const c of calls) c(); });
        const face = openButton()!.closest<HTMLElement>('.dw-present-face')!;
        expect([face.style.left, face.style.top, face.style.width]).toEqual(['40px', '220px', '80px']);
        unmount();
        expect(gone).toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    test('a render that moves nothing measures nothing: a press that is denied re-renders the effect and does not read the room again, and the fade, which moves the room, does', async () => {
      let reads = 0;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this.classList.contains('dw-present-room')) reads += 1;
        return this.hasAttribute('data-kb-band-slot') ? rect({ left: 50, top: 30, width: 600, height: 500 }) : rect({ left: 0, top: 0, width: 0 });
      });
      draw({ author: false, area: true });
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      const settled = reads;
      expect(settled).toBeGreaterThan(0);
      await act(async () => { fireEvent.click(openButton()!); });
      expect(screen.getByRole('tooltip')).toBeInTheDocument();
      expect(reads, 'a denied press re-rendered the effect without moving the room').toBe(settled);
      cleanup();
      draw({ author: true, area: true, plays: [withColors] }, { open: sweet });
      await press();
      await later(HUSH_MS);
      const before = reads;
      await later(Math.ceil((manifest.sheets.open.frames * 1000) / OPEN_FPS) + HOLD_MS + 50);
      expect(document.querySelector('.dw-present')).toHaveClass('is-fading');
      expect(reads, 'the fade moves the room, so it is read again').toBeGreaterThan(before);
    });

    test('the box takes presses in a slot that takes none: a reader\'s press is denied, and the author\'s asks and opens as before', async () => {
      draw({ author: false, area: true });
      await act(async () => { fireEvent.click(openButton()!); });
      expect(screen.getByRole('tooltip')).toHaveTextContent(onlyWords('Spritey'));
      cleanup();
      const { openGift } = draw({ author: true, area: true });
      await press();
      expect(openGift).toHaveBeenCalledWith('box1');
      expect(bandOf(openButton())).toHaveAttribute('data-kb-band', 'surface');
    });

    test('a refusal is said under the box, in the flow, and still describes the button, which has focus back', async () => {
      const { container } = draw({ author: true, area: true }, { open: async () => ({ ok: false, error: 'Not now.' }) });
      await press();
      const line = screen.getByText('Not now.');
      expect(container.querySelector('.dw-present-slot .dw-present')!.contains(line)).toBe(true);
      expect(openButton()).toHaveAttribute('aria-describedby', line.id);
      expect(openButton()).toHaveFocus();
    });

    test('the lid is measured from the box where it is drawn now, in its band', async () => {
      draw({ author: true }, { open: sweet });
      await press();
      await later(HUSH_MS);
      /* The sprite measured is the drawn box's, in the surface band; the room has no sprite. */
      expect(mounted.lids.at(-1)).toMatchObject({ drawn: { left: 20, top: 100, width: 96 } });
      expect(document.querySelectorAll('.dw-present-sprite')).toHaveLength(1);
      expect(bandOf(document.querySelector('.dw-present-sprite'))).toHaveAttribute('data-kb-band', 'surface');
    });

    test('the box fades in its band while its room leaves the flow for the gift, and both go together', async () => {
      const { container } = draw({ author: true, area: true, plays: [withColors] }, { open: sweet });
      await press();
      const frames = Math.ceil((manifest.sheets.open.frames * 1000) / OPEN_FPS);
      await later(HUSH_MS);
      await later(frames + HOLD_MS + 50);
      expect(container.querySelector('.dw-present')).toHaveClass('is-fading');
      expect(container.querySelector('.dw-present-face')).toHaveClass('is-fading');
      expect(bandOf(container.querySelector('.dw-present-face'))).toHaveAttribute('data-kb-band', 'surface');
      await later(FADE_MS);
      expect(container.querySelector('.dw-present-face')).toBeNull();
      expect(container.querySelector('.dw-present')).toBeNull();
      expect(container.querySelector('[data-kb-band="surface"]')).toBeNull();
    });
  });

  describe('the burst follows what the open Act says was inside', () => {
    const scale = sprite.width / manifest.frame.w;
    const spout = { x: sprite.left + manifest.mouth.x * scale, y: slot.top === 100 ? 100 + manifest.mouth.y * scale : 0 };

    test('confetti: thrown once, from the content area, in the paper and the ribbon (with white, cream and gold of its own), from the mouth of the box, seeded by the box', async () => {
      for (const open of [sweet, gearOf]) {
        cleanup();
        vi.mocked(throwConfetti).mockClear();
        const { container } = draw({ author: true, plays: [withColors] }, { open });
        await press();
        await later(PLAYED);
        expect(throwConfetti).toHaveBeenCalledTimes(1);
        const [at, thrown] = vi.mocked(throwConfetti).mock.calls[0]!;
        expect(at).toBe(container.querySelector('.dw-present-slot'));
        /* The throw is its own pure function of the seed, the box, the colors and the mouth: the one the card made is the one made here, in every piece it will draw. */
        const same = confettiThrow(seedOf('box1'), { w: 400, h: 300 }, colors, { kind: 'mouth', ...spout });
        thrown.advance(0.5); same.advance(0.5);
        expect(thrown.sheets()).toEqual(same.sheets());
        expect(thrown.ribbons()).toEqual(same.ribbons());
        expect(mounted.puffs).toEqual([]);
      }
    });

    test('smoke: a Puff from the box\'s mouth that clears over 3 s, and no confetti', async () => {
      const { container } = draw({ author: true, plays: [withColors] }, { open: salty });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      expect(throwConfetti).not.toHaveBeenCalled();
      expect(container.querySelectorAll('[data-testid="puff"]')).toHaveLength(1);
      const props = mounted.puffs.at(-1)!;
      expect(props).toMatchObject({ fadeMs: 3000, place: 'thread' });
      /* The puff's host is Present's `air` slot, which is in the slot after the words where there is no content area. */
      expect((props.host as HTMLElement).closest('[data-kb-band="air"]')).not.toBeNull();
      expect((props.host as HTMLElement).closest('.dw-present-slot')).toBe(container.querySelector('.dw-present-slot'));
      expect(props.spout as { x: number; y: number }).toEqual({ x: expect.closeTo(spout.x, 3), y: expect.closeTo(spout.y, 3) });
      act(() => { (props.done as () => void)(); });
      expect(container.querySelector('[data-testid="puff"]')).toBeNull();
    });

    test('pepperoni: both', async () => {
      const { container } = draw({ author: true, plays: [withColors] }, { open: pepperoni });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      expect(throwConfetti).toHaveBeenCalledTimes(1);
      expect(container.querySelectorAll('[data-testid="puff"]')).toHaveLength(1);
    });

    test('a gift that came back: the fizzle at the box\'s mouth, no confetti, no puff, whatever the box held', async () => {
      const { container } = draw({ author: true }, { open: back });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      const fizzle = container.querySelector<HTMLElement>('.dw-present-fizzle');
      expect(fizzle).not.toBeNull();
      expect(parseFloat(fizzle!.style.left)).toBeCloseTo(spout.x, 3);
      expect(parseFloat(fizzle!.style.top)).toBeCloseTo(spout.y, 3);
      expect(throwConfetti).not.toHaveBeenCalled();
      expect(mounted.puffs).toEqual([]);
    });

    test('a card the instance no longer lists, and an open that names nothing, burst with nothing, and the lid still flies', async () => {
      for (const open of [given({ card: 'long-gone' }), given(null)]) {
        cleanup();
        const { container } = draw({ author: true }, { open });
        await press();
        await later(HUSH_MS + BURST_AFTER_MS);
        expect(container.querySelectorAll('[data-testid="lid"]')).toHaveLength(1);
        expect(throwConfetti).not.toHaveBeenCalled();
        expect(mounted.puffs).toEqual([]);
        expect(container.querySelector('.dw-present-fizzle')).toBeNull();
      }
    });

    test('is the same for every box of the same gift, whoever it was given by and however it is wrapped', async () => {
      draw({ author: true, plays: [box({ caster: 'someone-else', config: { paper: 'lime', ribbon: 'cherry' } })] }, { open: salty });
      await press();
      await later(HUSH_MS + BURST_AFTER_MS);
      expect(mounted.puffs).toHaveLength(1);
      expect(throwConfetti).not.toHaveBeenCalled();
    });
  });

  describe('reduced motion', () => {
    test('shows no shake, no lid, no puff, no confetti and no fizzle, and goes straight to the gift and the outcome line', async () => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      for (const open of [sweet, salty, pepperoni, back]) {
        cleanup();
        const wait = held();
        const { container } = draw({ author: true }, { open: wait.open });
        await press();
        expect(spriteOf(container)).not.toContain('blob:shake');
        await act(async () => { wait.resolve(await open()); });
        await later(0);
        expect(container.querySelector('.dw-present')).toBeNull();
        expect(container.querySelector('[data-testid="lid"], [data-testid="puff"], .dw-present-fizzle')).toBeNull();
        expect(mounted.lids).toEqual([]);
        expect(mounted.puffs).toEqual([]);
        expect(throwConfetti).not.toHaveBeenCalled();
        expect(screen.getByRole('status')).toHaveTextContent(/./u);
      }
      cleanup();
      const { container } = draw({ author: true }, { open: sweet });
      await press();
      expect(container.querySelector('.dw-present-reveal')).not.toBeNull();
    });
  });

  describe('reduced motion sounds', () => {
    test('the pop and the answer\'s burst sound at once, with no timers to wait for', async () => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      const cases: [typeof sweet | typeof back, string[]][] = [
        [sweet, ['present-for-you.pop', 'its-curtains.tada']],
        [salty, ['present-for-you.pop', 'steel-chair.extinguisher-hiss']],
        [pepperoni, ['present-for-you.pop', 'its-curtains.tada', 'steel-chair.extinguisher-hiss']],
        [back, ['present-for-you.pop', 'present-for-you.fizzle']],
      ];
      for (const [open, keys] of cases) {
        cleanup(); hub.play.mockClear();
        draw({ author: true }, { open });
        await press();
        await later(0);
        expect(playedKeys()).toEqual(keys);
      }
    });
  });

  describe('the memory outlives the remount the gift\'s landing causes', () => {
    test('with the shake, the open and the lid in flight: the shake goes on, and an open neither throws its confetti again nor gets a second lid', async () => {
      const wait = held();
      let remount: () => void = () => {};
      const Host = () => { const [k, set] = useState(0); remount = () => set((n) => n + 1); return <PresentEffect key={k} {...propsOf({ author: true, plays: [withColors] })} />; };
      let fake: Fake | undefined;
      const { container } = renderInWorld(<Host />, { instance, cards: cardsUi, seed: (f) => { fake = f; return f; } });
      vi.spyOn(fake!, 'openGift').mockImplementation(wait.open as never);
      await press();
      act(() => { remount(); });
      await later(0);
      expect(spriteOf(container)).toContain('blob:shake');
      expect(busyNow(openButton())).toBe(true);
      await act(async () => { wait.resolve(await sweet()); });
      await later(0);
      /* A remount in the hush loses no beat. */
      act(() => { remount(); });
      await later(HUSH_MS + BURST_AFTER_MS);
      expect(spriteOf(container)).toContain('blob:open');
      expect(container.querySelectorAll('[data-testid="lid"]')).toHaveLength(1);
      act(() => { remount(); });
      await later(0);
      expect(spriteOf(container)).toContain('blob:open');
      expect(container.querySelectorAll('[data-testid="lid"]')).toHaveLength(1);
      expect(throwConfetti).toHaveBeenCalledTimes(1);
      await later(PLAYED);
      expect(container.querySelector('.dw-present')).toBeNull();
      expect(container.querySelector('.dw-present-reveal')).not.toBeNull();
      expect(throwConfetti).toHaveBeenCalledTimes(1);
    });
  });
});

/* present.css is what takes the pointer from the layer, the flying lid and the fizzle, and bounds the fizzle's time; jsdom draws no CSS, so the stylesheet is read. */
describe('present.css', () => {
  const css = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'present.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  /** The declarations of every rule outside a media query whose selector list names `selector`. */
  const rulesOf = (selector: string, source = css): string[] => [...source.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1]!.split(',').some((s) => s.trim() === selector)).map((m) => m[2]!);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  const ms = (v: string) => parseFloat(v) * (v.endsWith('ms') ? 1 : 1000);

  test.each(['.dw-present-layer', '.dw-present-flying-lid', '.dw-present-fizzle', '.dw-present-fizzle::before', '.dw-present-fizzle::after'])('%s takes no pointer', (selector) => {
    expect(rulesOf(selector).some((r) => /pointer-events:\s*none/u.test(r))).toBe(true);
  });

  test('the room in the flow is the box\'s size: its width and its sprite\'s frame, so the post keeps the room it kept', () => {
    const room = rulesOf('.dw-present-room').join(';');
    expect(room).toMatch(/width:\s*var\(--dw-present-size\)/u);
    expect(room).toMatch(/aspect-ratio:\s*320\s*\/\s*400/u);
    expect(rulesOf('.dw-present-box').join(';')).toMatch(/width:\s*var\(--dw-present-size\)/u);
    expect(rulesOf('.dw-present-sprite').join(';')).toMatch(/aspect-ratio:\s*320\s*\/\s*400/u);
  });

  test('the box drawn in its band takes presses though its slot takes none, and takes none while it fades', () => {
    expect(rulesOf('.dw-present-face').some((r) => /position:\s*absolute/u.test(r))).toBe(true);
    expect(rulesOf('.dw-present-face .dw-present-box').some((r) => /pointer-events:\s*auto/u.test(r))).toBe(true);
    expect(rulesOf('.dw-present-face.is-fading .dw-present-box').some((r) => /pointer-events:\s*none/u.test(r))).toBe(true);
  });

  test('every part of the fizzle is over by 600 ms, so the host\'s own end is the last', () => {
    const run = (selector: string): number => {
      const all = rulesOf(selector).join(';');
      const shorthand = /animation:\s*[\w-]+\s+(\d+m?s)/u.exec(all);
      const delay = /animation-delay:\s*(\d+m?s)/u.exec(all);
      return ms(shorthand![1]!) + (delay ? ms(delay[1]!) : 0);
    };
    expect(run('.dw-present-fizzle')).toBe(600);
    // the pseudo-elements are in the shared rule too, so read them by what the later rules say over it
    const parts = ['.dw-present-fizzle::before', '.dw-present-fizzle::after'].map((s) => {
      const all = rulesOf(s).join(';');
      const durations = [...all.matchAll(/animation(?:-duration)?:\s*(?:[\w-]+\s+)?(\d+m?s)/gu)].map((m) => ms(m[1]!));
      const delay = /animation-delay:\s*(\d+m?s)/u.exec(all);
      return durations.at(-1)! + (delay ? ms(delay[1]!) : 0);
    });
    for (const total of parts) expect(total).toBeLessThanOrEqual(600);
  });

  test('under reduced motion the fizzle is not drawn at all', () => {
    for (const s of ['.dw-present-fizzle', '.dw-present-fizzle::before', '.dw-present-fizzle::after']) expect(rulesOf(s, reduced).some((r) => /display:\s*none/u.test(r))).toBe(true);
    expect(reduced).not.toMatch(/dw-present-fizzle[^{]*\{[^}]*animation:\s*(?!none)/u);
  });
});

describe('the sounds', () => {
  const sprite = { left: 20, top: 200, width: 96 }, slot = { left: 0, top: 100, width: 400, height: 300 };
  const rect = (r: { left: number; top: number; width: number; height?: number }) => ({ ...r, height: r.height ?? 0, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + (r.height ?? 0), toJSON: () => ({}) }) as DOMRect;
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.classList.contains('dw-present-sprite') ? rect({ ...sprite, height: 120 }) : this.classList.contains('dw-present-slot') ? rect(slot) : rect({ left: 0, top: 0, width: 0 });
    });
  });
  const gave = (inside: { card: string } | { gear: string } | null, did: 'given' | 'returned' = 'given') => async () => ({ ok: true as const, value: { box: 'box1', did, gift: null, why: did === 'returned' ? 'a ward' : null, inside } });
  const held = () => { const h: { resolve: (v: unknown) => void; open: () => Promise<unknown> } = { resolve: () => {}, open: () => new Promise((r) => { h.resolve = r; }) }; return h; };
  const played = () => hub.play.mock.calls.map((c) => c[0]);

  test('the rattle loops from Open to the answer, and stops with the answer', async () => {
    const wait = held();
    draw({ author: true }, { open: wait.open });
    expect(hub.loop).not.toHaveBeenCalled();
    await press();
    expect(hub.loop).toHaveBeenCalledTimes(1);
    expect(hub.loop).toHaveBeenCalledWith('present-for-you.rattle', expect.objectContaining({ group: 'present-for-you' }));
    expect(hub.handle.setGain).toHaveBeenCalledWith(1);
    expect(hub.handle.stop).not.toHaveBeenCalled();
    await act(async () => { wait.resolve(await gave({ card: 'good-vibes' })()); });
    await later(0);
    expect(hub.handle.stop).toHaveBeenCalledTimes(1);
    expect(hub.loop).toHaveBeenCalledTimes(1);
  });

  test('the rattle stops on a refusal, on a lost answer that did not land, on one that cannot be asked after, and on unmount', async () => {
    const cases: [string, Parameters<typeof draw>[1]][] = [
      ['a refusal', { open: async () => ({ ok: false as const, error: 'No.' }) }],
      ['a lost answer that did not land', { open: lostOpen }],
      ['a lost answer that cannot be asked after', { open: lostOpen, settle: unasked }],
    ];
    for (const [, fakes] of cases) {
      cleanup(); localStorage.clear(); hub.loop.mockClear(); hub.handle.stop.mockClear();
      draw({ author: true }, fakes);
      await press();
      await later(0);
      expect(hub.loop).toHaveBeenCalledTimes(1);
      expect(hub.handle.stop).toHaveBeenCalledTimes(1);
      expect(played()).toEqual([]);
    }
    cleanup(); hub.loop.mockClear(); hub.handle.stop.mockClear();
    const wait = held();
    const { unmount } = draw({ author: true }, { open: wait.open });
    await press();
    expect(hub.handle.stop).not.toHaveBeenCalled();
    unmount();
    expect(hub.handle.stop).toHaveBeenCalledTimes(1);
  });

  test('a pop once as the lid leaves, then the ta-da with confetti, the hiss with the puff, both for pepperoni, the fizzle with a fizzle', async () => {
    const cases: [string, ReturnType<typeof gave>, string[]][] = [
      ['sweet', gave({ card: 'good-vibes' }), ['present-for-you.pop', 'its-curtains.tada']],
      ['gear', gave({ gear: 'band' }), ['present-for-you.pop', 'its-curtains.tada']],
      ['salty', gave({ card: 'hot-box' }), ['present-for-you.pop', 'steel-chair.extinguisher-hiss']],
      ['pepperoni', gave({ card: 'kick-me' }), ['present-for-you.pop', 'its-curtains.tada', 'steel-chair.extinguisher-hiss']],
      ['came back', gave({ card: 'hot-box' }, 'returned'), ['present-for-you.pop', 'present-for-you.fizzle']],
      ['nothing', gave(null), ['present-for-you.pop']],
    ];
    for (const [, open, keys] of cases) {
      cleanup(); hub.play.mockClear();
      draw({ author: true }, { open });
      await press();
      await later(PLAYED);
      expect(played()).toEqual(keys);
    }
  });

  test('the answer\'s sounds have room to ring out together: no one-shot fades out another (the ta-da plays its whole length over the pop and under the hiss)', async () => {
    draw({ author: true }, { open: gave({ card: 'kick-me' }) });
    await press();
    await later(PLAYED);
    expect(played()).toEqual(['present-for-you.pop', 'its-curtains.tada', 'steel-chair.extinguisher-hiss']);
    for (const [, opts] of hub.play.mock.calls) expect(opts).toMatchObject({ group: 'present-for-you', voices: 3 });
  });

  test('nothing sounds before the answer, and a remount (the gift\'s landing) neither replays a sound nor leaves the rattle looping', async () => {
    const wait = held();
    let remount: () => void = () => {};
    const Host = () => { const [k, set] = useState(0); remount = () => set((n) => n + 1); return <PresentEffect key={k} {...propsOf({ author: true })} />; };
    let fake: Fake | undefined;
    renderInWorld(<Host />, { instance, cards: cardsUi, seed: (f) => { fake = f; return f; } });
    vi.spyOn(fake!, 'openGift').mockImplementation(wait.open as never);
    await press();
    expect(played()).toEqual([]);
    act(() => { remount(); });
    await later(0);
    const live = () => hub.loop.mock.calls.length - hub.handle.stop.mock.calls.length;
    expect(live()).toBe(1);
    await act(async () => { wait.resolve(await gave({ card: 'kick-me' })()); });
    await later(0);
    expect(live()).toBe(0);
    await later(HUSH_MS + BURST_AFTER_MS);
    const once = [...played()];
    expect(once).toEqual(['present-for-you.pop', 'its-curtains.tada', 'steel-chair.extinguisher-hiss']);
    act(() => { remount(); });
    await later(PLAYED);
    act(() => { remount(); });
    await later(0);
    expect(played()).toEqual(once);
    expect(live()).toBe(0);
  });

  test('reduced motion adds and removes nothing: the rattle and the answer\'s sounds are the game\'s sound settings\' to decide', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const wait = held();
    draw({ author: true }, { open: wait.open });
    await press();
    expect(hub.loop).toHaveBeenCalledTimes(1);
    await act(async () => { wait.resolve(await gave({ card: 'good-vibes' })()); });
    await later(PLAYED);
    expect(hub.handle.stop).toHaveBeenCalledTimes(1);
    expect(played()).toEqual(['present-for-you.pop', 'its-curtains.tada']);
  });
});

describe('what a press leaves behind', () => {
  const DEFAULT = { paper: 'cherry', ribbon: 'gold' };
  /** `tintedSheet` answers the shake sheet only when told. */
  const shakeLater = () => {
    const h: { give: (url: string | null) => void } = { give: () => {} };
    vi.mocked(tintedSheet).mockImplementation((sheet: string) => (sheet === 'shake' ? new Promise((r) => { h.give = r; }) : Promise.resolve(`blob:${sheet}`)) as never);
    return h;
  };
  const shakes = () => vi.mocked(releaseSheet).mock.calls.filter((c) => c[0] === 'shake');
  const refusal = { ok: false as const, error: 'this present was already opened or ended' };

  test('a shake sheet that arrives after the reader has left the post is let go at once, and one that arrives before is let go when they leave', async () => {
    vi.mocked(releaseSheet).mockClear();
    const late = shakeLater();
    draw({ author: false });
    await later(0);
    act(() => { fireEvent.pointerEnter(openButton()!); });
    cleanup();
    await act(async () => { late.give('blob:shake'); });
    expect(shakes()).toEqual([['shake', DEFAULT]]);
    vi.mocked(releaseSheet).mockClear();
    const early = shakeLater();
    draw({ author: false });
    await later(0);
    act(() => { fireEvent.pointerEnter(openButton()!); });
    await act(async () => { early.give('blob:shake'); });
    expect(shakes(), 'held while the reader is on the post').toEqual([]);
    cleanup();
    expect(shakes()).toEqual([['shake', DEFAULT]]);
  });

  test('a shake sheet that could not be made is held and let go by nobody', async () => {
    vi.mocked(releaseSheet).mockClear();
    const none = shakeLater();
    draw({ author: false });
    await later(0);
    act(() => { fireEvent.pointerEnter(openButton()!); });
    await act(async () => { none.give(null); });
    cleanup();
    expect(shakes()).toEqual([]);
  });

  test('the Lens\'s Open does not ask the question while the box\'s open is out', async () => {
    const wait = { resolve: (_v: unknown) => {}, open: () => new Promise((r) => { wait.resolve = r; }) };
    const views: (CardView | null)[] = [];
    draw({ author: true, views }, { open: wait.open });
    await press();
    await act(async () => { (views.at(-1)!.controls[0] as { run: () => void }).run(); });
    await later(0);
    expect(screen.queryByRole('dialog'), 'no question is asked of a box that is already opening').toBeNull();
  });

  test('a refusal under the box is what the box\'s button is described by', async () => {
    draw({ author: true }, { open: async () => refusal });
    await press();
    const line = screen.getByRole('alert');
    expect(line.id).not.toBe('');
    expect(openButton()).toHaveAttribute('aria-describedby', line.id);
  });
});

/*
 * The gift is thrown as the box fades (docs/plans/2026-12-16-play-landing-plan.md, Task 9): the effect holds the post's landings (`holdLandings`) from the answer until the box is gone,
 * so the gift the answer carried lands at the end of the unwrap and not on top of it, and it releases on every path that ends the unwrap.
 */
describe('holding the post\'s landings while the box unwraps', () => {
  const gift = { id: 'gift1', kind: 'card', character: 'giver', payload: { card: 'whoops', opened: 'open1' } } as unknown as Act;
  const given = { ok: true as const, value: { box: 'box1', did: 'landed' as const, gift, why: null } };
  /** Every `holdLandings` call and every `plays.add` call, in order, so the hold can be seen to come before the gift is added. */
  function watch(open: () => Promise<unknown>, extra: Partial<Setup> = {}) {
    const log: string[] = [];
    const add = vi.fn((_acts: unknown, _how?: unknown) => { log.push('add'); });
    const hold = vi.fn((held: boolean) => { log.push(held ? 'hold' : 'release'); });
    let fake: Fake | undefined;
    const view = renderInWorld(<ThreadCtx.Provider value={{ plays: { add } } as never}><PresentEffect {...propsOf({ author: true, hold, ...extra })} /></ThreadCtx.Provider>, { instance, cards: cardsUi, seed: (f) => { fake = f; return f; } });
    vi.spyOn(fake!, 'openGift').mockImplementation(open as never);
    vi.spyOn(fake!, 'cardEnds').mockImplementation((async () => []) as never);
    /** Whether the post's landings are held now: the last call decides. */
    const held = (): boolean => hold.mock.calls.at(-1)?.[0] === true;
    return { ...view, add, hold, log, held };
  }

  test('with motion, it holds from the answer and keeps the hold until the box is gone, then releases; the gift is added with `arrived` after the hold', async () => {
    const w = watch(async () => given);
    await later(0);
    expect(w.hold).not.toHaveBeenCalled();
    await press();
    expect(w.add).toHaveBeenCalledWith([gift], { arrived: true });
    expect(w.log.indexOf('hold')).toBeGreaterThanOrEqual(0);
    expect(w.log.indexOf('hold')).toBeLessThan(w.log.indexOf('add'));
    expect(w.held()).toBe(true);
    await later(HUSH_MS + 1);
    expect(w.held()).toBe(true);
    await later(BURST_AFTER_MS + HOLD_MS);
    expect(w.held()).toBe(true);
    await later(PLAYED);
    expect(document.querySelector('.dw-present')).toBeNull();
    expect(w.held()).toBe(false);
    expect(w.log.at(-1)).toBe('release');
  });

  test('a gift that went back (a refusal the open answered) holds the same and releases when the box is gone', async () => {
    const w = watch(async () => ({ ok: true, value: { box: 'box1', did: 'returned', gift: null, why: 'this post is warded' } }));
    await press();
    expect(w.held()).toBe(true);
    await later(PLAYED);
    expect(w.held()).toBe(false);
  });

  test('an open the database refuses never leaves the post held', async () => {
    const w = watch(async () => ({ ok: false, error: 'this present was already opened or ended' }));
    await press();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(w.held()).toBe(false);
    await later(PLAYED);
    expect(w.held()).toBe(false);
  });

  test('a lost answer with no press to ask after leaves nothing held', async () => {
    const w = watch(async () => { throw new Error('offline'); });
    await press();
    expect(w.held()).toBe(false);
  });

  test('under reduced motion the box goes with the answer and the hold is released at once', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const w = watch(async () => given);
    await press();
    expect(w.add).toHaveBeenCalledWith([gift], { arrived: true });
    expect(w.held()).toBe(false);
    expect(w.log.indexOf('add')).toBeLessThan(w.log.lastIndexOf('release'));
    expect(document.querySelector('.dw-present')).toBeNull();
  });

  test('an open answered after the effect unmounted never takes the hold (nothing is left to release it)', async () => {
    let answer: (v: unknown) => void = () => {};
    const w = watch(() => new Promise((r) => { answer = r; }));
    await press();
    w.unmount();
    await act(async () => { answer(given); });
    await later(PLAYED);
    expect(w.log, 'no hold is taken once unmounted').not.toContain('hold');
    expect(w.held()).toBe(false);
  });

  test('a hold released when the box is gone is released once: unmounting afterwards releases nothing more', async () => {
    const w = watch(async () => given);
    await press();
    await later(PLAYED);
    expect(w.held()).toBe(false);
    w.unmount();
    expect(w.log.filter((x) => x === 'release')).toHaveLength(1);
  });

  test('unmounting mid-unwrap releases the hold', async () => {
    const w = watch(async () => given);
    await press();
    await later(HUSH_MS + 1);
    expect(w.held()).toBe(true);
    w.unmount();
    expect(w.held()).toBe(false);
  });
});

describe('a Present opened on a salty gift, on a post that wears that gift\'s Whoops! (effect bands plan, Task 3)', () => {
  /* jsdom lays nothing out: the area's client size is stubbed so Whoops! has a box to fit its ink to, and no canvas draws. */
  const AREA = { w: 600, h: 400 };
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get(this: HTMLElement) { return this.hasAttribute?.('data-kb-content-area') ? AREA.w : 0; } });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get(this: HTMLElement) { return this.hasAttribute?.('data-kb-content-area') ? AREA.h : 0; } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => null) as never);
  });
  afterEach(() => {
    delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth;
    delete (HTMLElement.prototype as { clientHeight?: unknown }).clientHeight;
  });

  test('the puff\'s slot is in the area\'s `air` layer and the ink in its `surface` layer, so the smoke is drawn over the splat', async () => {
    const splat: CardPlay = { id: 'splat1', card: 'whoops', layer: 2, caster: 'giver', message: '', config: { color: '#ff2bd6', seed: 21 }, playedAt: '2026-11-27T12:00:00.000Z', post: post.id };
    const { Effect: WhoopsEffect } = await import('../../cards/whoops/Effect.tsx');
    const { createClaims } = await import('../../../../engine/ui/cards/claims.ts');
    /* The engine nests a post's effects: the Present's words are the Whoops!'s effect, whose words are the post's. */
    const words = <WhoopsEffect {...propsOf({ author: true })} obscure={() => {}} settling={() => {}} plays={[splat]} ink={createClaims().at('post:whoops', 0)}><p>Hello.</p></WhoopsEffect>;
    let held: Fake | undefined;
    renderInWorld(<div data-kb-content-area="" data-testid="area"><PresentEffect {...propsOf({ author: true, plays: [box()] })}>{words}</PresentEffect></div>, { instance, cards: cardsUi, seed: (fake) => { held = fake; return fake; } });
    vi.spyOn(held!, 'openGift').mockImplementation((async () => ({ ok: true as const, value: { box: 'box1', did: 'given' as const, gift: null, why: null, inside: { card: 'hot-box' } } })) as never);
    await press();
    await later(HUSH_MS + BURST_AFTER_MS);
    const area = screen.getByTestId('area');
    const ink = area.querySelector('canvas.kb-whoops-ink');
    expect(ink, 'the splat is drawn').not.toBeNull();
    /* A band's layer is the parent of a slot (the ink's own canvases carry a `data-kb-band` of their own, the ink's strip). */
    const layerOf = (el: Element) => el.closest('[data-kb-band-slot]')!.parentElement!;
    expect(layerOf(ink!)).toHaveAttribute('data-kb-band', 'surface');
    expect(layerOf(ink!).parentElement).toBe(area);
    const host = mounted.puffs.at(-1)!.host as HTMLElement;
    expect(layerOf(host)).toHaveAttribute('data-kb-band', 'air');
    expect(layerOf(host).parentElement).toBe(area);
    /* The air layer paints over the surface layer: it comes later in the area and carries the higher z-index. */
    const layers = [...area.querySelectorAll<HTMLElement>(':scope > [data-kb-band]')];
    const surface = layers.find((l) => l.getAttribute('data-kb-band') === 'surface')!, air = layers.find((l) => l.getAttribute('data-kb-band') === 'air')!;
    expect(layers.indexOf(air)).toBeGreaterThan(layers.indexOf(surface));
    expect(Number(air.style.zIndex)).toBeGreaterThan(Number(surface.style.zIndex));
  });
});

/*
 * The box's open with no answer (one-press plan, Task 4), on the fake's own gift: its `openGift` hands over a press, `loseNextAnswer` loses the answer
 * having opened or not, and `settle` says which.
 */
describe('an open with no answer', () => {
  type How = 'give' | 'spring';
  /** A world with `n` wrapped posts of the signed-in author's, a Whoops! in each box. */
  async function gifts(how: How, n: number) {
    const fake = buildWorld(undefined, instance);
    const author = fake.seed.account('ana'), giver = fake.seed.account('bo');
    const mine = fake.seed.character(author, 'Spritey', 'face'), theirs = fake.seed.character(giver, 'Wario', 'face');
    fake.seed.cards(giver, { 'present-for-you': n, whoops: n });
    fake.seed.wallet(giver, 1000);
    const posts = Array.from({ length: n }, (_, i) => fake.seed.thread('general', mine, `Hello ${i}`, 'x'.repeat(30)).act);
    fake.signInAs(giver);
    const boxes: { id: string; post: string }[] = [];
    for (const at of posts) {
      const played = await fake.playCard('present-for-you', theirs, at, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'whoops', config: { color: '#ff2bd6', seed: 1 }, how });
      if (!played.ok) throw new Error(played.error);
      boxes.push({ id: played.value.id, post: at });
    }
    fake.signInAs(author);
    return { fake, made: { author, boxes } };
  }
  const add = vi.fn();
  type Drawn = { readonly box: number; readonly over?: Partial<CardPlay> };
  type World = Awaited<ReturnType<typeof gifts>>;
  /** Draw effects on a gift world, a new one or one already made (`again`: the same server, under an api a page loaded anew would hold). */
  async function page(o: { how?: How; boxes?: number; drawn?: Drawn[]; again?: World } = {}) {
    const world = o.again ?? await gifts(o.how ?? 'give', o.boxes ?? 1);
    const { fake, made } = world;
    let remount: () => void = () => {};
    let hide: (h: boolean | readonly number[]) => void = () => {};
    const Host = () => {
      const [k, setK] = useState(0); remount = () => setK((x) => x + 1);
      const [hidden, setHidden] = useState<boolean | readonly number[]>(false); hide = setHidden;
      return <ThreadCtx.Provider value={{ plays: { add } } as never}>{hidden === true ? null : (o.drawn ?? [{ box: 0 }]).map((d, i) => {
        if (hidden !== false && hidden.includes(i)) return null;
        const b = made.boxes[d.box]!;
        return <section key={`${i}-${k}`} data-testid={`s${i}`}><PresentEffect {...propsOf({ author: true, plays: [box({ id: b.id, post: b.post, ...d.over })] })} post={{ ...post, id: b.post } as Act} /></section>;
      })}</ThreadCtx.Provider>;
    };
    account.id = made.author;
    const view = renderIn(fake, <Host />, { instance, cards: cardsUi });
    return { ...view, world, fake, made, remount: () => act(() => { remount(); }), hide: (h: boolean | readonly number[]) => act(() => { hide(h); }) };
  }
  const online = async () => { await act(async () => { window.dispatchEvent(new Event('online')); }); await later(6_000); };
  const hand = async (fake: Fake) => (await fake.myCards()).find((c) => c.card === 'whoops')?.held ?? 0;
  const got = "You got Whoops! It's in your hand.";
  const pops = () => playedKeys().filter((k) => k === 'present-for-you.pop').length;
  const unreachable = (fake: Fake) => vi.spyOn(fake, 'settle').mockResolvedValueOnce({ ok: false, error: 'no answer', uncertain: true });
  /** The settle held until the test lets it through to the fake. */
  const heldSettle = (fake: Fake) => {
    const real = fake.settle.bind(fake);
    let go: () => void = () => {};
    const spy = vi.spyOn(fake, 'settle').mockImplementationOnce((press) => new Promise((r) => { go = () => { void real(press).then(r); }; }));
    return { spy, go: async () => { await act(async () => { go(); }); await later(0); } };
  };
  /** Load the page (the account and its asks), then lose the next open's answer. */
  const lose = async (w: Awaited<ReturnType<typeof page>>, went: boolean) => { await later(0); w.fake.seed.loseNextAnswer(went); await press(); };
  beforeEach(() => { add.mockClear(); });

  test('landed: opens as an answer would, with what was inside, once', async () => {
    const w = await page();
    const opens = vi.spyOn(w.fake, 'openGift'), ends = vi.spyOn(w.fake, 'cardEnds');
    await lose(w, true);
    await later(PLAYED);
    expect(screen.getByText(got)).toBeInTheDocument();
    expect(w.container.querySelector('.dw-present-reveal')).not.toBeNull();
    expect(pops()).toBe(1);
    expect(opens).toHaveBeenCalledTimes(1);
    expect(ends).not.toHaveBeenCalled();
    expect(await hand(w.fake)).toBe(1);
  });

  test('landed with a gift for the post: it is added once', async () => {
    const w = await page({ how: 'spring' });
    await lose(w, true);
    await later(PLAYED);
    expect(add).toHaveBeenCalledTimes(1);
    expect(w.container.querySelector('.dw-present')).toBeNull();
  });

  test('not landed: still shut, and Open opens it, one open in all', async () => {
    const w = await page();
    await lose(w, false);
    expect(screen.getByRole('alert')).toHaveTextContent(LOST_SHUT);
    expect(await hand(w.fake)).toBe(0);
    await press();
    expect(screen.queryByRole('alert')).toBeNull();
    await later(PLAYED);
    expect(screen.getByText(got)).toBeInTheDocument();
    expect(await hand(w.fake)).toBe(1);
  });

  test.each([['landed', true, 1], ['not landed', false, 2]] as const)('the asking lost too, then Open (%s): the first open is asked after first, and it opens once', async (_name, went, calls) => {
    const w = await page();
    const opens = vi.spyOn(w.fake, 'openGift');
    unreachable(w.fake);
    await lose(w, went);
    expect(screen.getByRole('alert')).toHaveTextContent(LOST_UNREAD);
    await press();
    await later(PLAYED);
    expect(screen.getByText(got)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(opens).toHaveBeenCalledTimes(calls);
    expect(await hand(w.fake)).toBe(1);
  });

  test('the asking lost, then Open with no answer to the asking again: nothing new is sent', async () => {
    const w = await page();
    const opens = vi.spyOn(w.fake, 'openGift');
    unreachable(w.fake);
    await lose(w, false);
    unreachable(w.fake);
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent(LOST_UNREAD);
    expect(opens).toHaveBeenCalledTimes(1);
  });

  test('back online with no press, landed: it opens, and focus elsewhere is left where it is', async () => {
    const w = await page();
    unreachable(w.fake);
    await lose(w, true);
    const elsewhere = document.body.appendChild(document.createElement('input'));
    elsewhere.focus();
    await online();
    await later(PLAYED);
    expect(screen.getByText(got)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(elsewhere).toHaveFocus();
    elsewhere.remove();
    expect(pops()).toBe(1);
  });

  test('a box the reader pressed takes the focus to what it says, though the focus moved on while it opened', async () => {
    const w = await page();
    await press();
    const elsewhere = document.body.appendChild(document.createElement('input'));
    elsewhere.focus();
    await later(PLAYED);
    expect(screen.getByText(got)).toBeInTheDocument();
    expect(elsewhere).not.toHaveFocus();
    elsewhere.remove();
    expect(await hand(w.fake)).toBe(1);
  });

  test('back online with no press, not landed: the still-shut words take the place of the unchecked ones, and focus stays', async () => {
    const w = await page();
    const opens = vi.spyOn(w.fake, 'openGift');
    unreachable(w.fake);
    await lose(w, false);
    await later(0);
    const elsewhere = document.body.appendChild(document.createElement('input'));
    elsewhere.focus();
    await online();
    expect(screen.getByRole('alert')).toHaveTextContent(LOST_SHUT);
    expect(elsewhere).toHaveFocus();
    elsewhere.remove();
    expect(opens).toHaveBeenCalledTimes(1);
  });

  test.each([['landed', true], ['not landed', false]] as const)('the page loaded again with an open unanswered (%s) asks with no press', async (_name, went) => {
    const first = await page();
    unreachable(first.fake);
    await lose(first, went);
    cleanup(); vi.mocked(first.fake.settle).mockRestore();
    await page({ again: { fake: { ...first.fake }, made: first.made } });
    await later(0);
    await later(PLAYED);
    if (went) expect(screen.getByText(got)).toBeInTheDocument();
    else expect(screen.getByRole('alert')).toHaveTextContent(LOST_SHUT);
  });

  test('a box the page already draws as opened is dropped silently: nothing is replayed', async () => {
    const first = await page();
    unreachable(first.fake);
    await lose(first, true);
    cleanup(); vi.mocked(first.fake.settle).mockRestore(); hub.play.mockClear(); add.mockClear();
    const again = { ...first.fake };
    const w = await page({ again: { fake: again, made: first.made }, drawn: [{ box: 0, over: { opened: true } }] });
    await later(PLAYED);
    expect(w.container.querySelector('.dw-present, .dw-present-outcome')).toBeNull();
    expect(add).not.toHaveBeenCalled();
    expect(pops()).toBe(0);
    expect(presses(again).unanswered(first.made.author, `openGift:${first.made.boxes[0]!.id}`)).toEqual([]);
    expect(memoryOf(again, first.made.author).boxes.size).toBe(0);
  });

  test.each([['landed', true], ['not landed', false]] as const)('mounted afresh while the asking is out (%s): the new mount shows what came, once', async (_name, went) => {
    const w = await page({ how: 'spring' });
    const asked = heldSettle(w.fake);
    await lose(w, went);
    await w.remount();
    expect(busyNow(openButton())).toBe(true);
    await asked.go();
    await later(PLAYED);
    if (went) {
      expect(w.container.querySelector('.dw-present')).toBeNull();
      expect(add).toHaveBeenCalledTimes(1);
      expect(pops()).toBe(1);
    } else {
      expect(screen.getByRole('alert')).toHaveTextContent(LOST_SHUT);
      expect(busyNow(openButton())).toBe(false);
    }
  });

  test('unmounted while the asking is out, a later mount shows what came of it', async () => {
    const w = await page();
    const asked = heldSettle(w.fake);
    await lose(w, true);
    await w.hide(true);
    await asked.go();
    await later(PLAYED);
    await w.hide(false);
    await later(PLAYED);
    expect(screen.getByText(got)).toBeInTheDocument();
    expect(pops()).toBe(1);
  });

  test('two posts\' effects each hear their own box alone', async () => {
    const w = await page({ how: 'spring', boxes: 2, drawn: [{ box: 0 }, { box: 1 }] });
    await later(0);
    for (const i of [0, 1]) { unreachable(w.fake); w.fake.seed.loseNextAnswer(i === 0); await pressIn(within(screen.getByTestId(`s${i}`))); }
    await online();
    await later(PLAYED);
    expect(screen.getByTestId('s0').querySelector('.dw-present')).toBeNull();
    expect(within(screen.getByTestId('s0')).queryByRole('alert')).toBeNull();
    expect(within(screen.getByTestId('s1')).getByRole('alert')).toHaveTextContent(LOST_SHUT);
    expect(add).toHaveBeenCalledTimes(1);
  });

  test('a press is asked after only while its own box\'s effect is there to say what came of it: another post\'s does not swallow it', async () => {
    const w = await page({ boxes: 2, drawn: [{ box: 0 }, { box: 1 }] });
    await later(0);
    unreachable(w.fake);
    w.fake.seed.loseNextAnswer(true);
    await pressIn(within(screen.getByTestId('s0')));
    await w.hide([0]);
    await online();
    await w.hide([]);
    await later(0);
    await later(PLAYED);
    expect(within(screen.getByTestId('s0')).getByText(got)).toBeInTheDocument();
  });

  test('one box drawn twice (a thread and an ORIGIN box) is finished once', async () => {
    const w = await page({ how: 'spring', drawn: [{ box: 0 }, { box: 0 }] });
    await later(0);
    unreachable(w.fake);
    w.fake.seed.loseNextAnswer(true);
    await pressIn(within(screen.getByTestId('s0')));
    await online();
    await later(PLAYED);
    expect(add).toHaveBeenCalledTimes(1);
    expect(pops()).toBe(1);
  });

  test('another account on the device is told nothing and asks nothing of it', async () => {
    const w = await page();
    unreachable(w.fake);
    await lose(w, false);
    const other = w.fake.seed.account('cy');
    const settle = vi.spyOn(w.fake, 'settle');
    settle.mockClear();
    account.id = other;
    await act(async () => { w.fake.signInAs(other); });
    await w.remount();
    await online();
    expect(settle).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
