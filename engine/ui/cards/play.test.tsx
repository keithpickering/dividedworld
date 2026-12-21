/**
 * Playing a card (the cards plan's Task 3), from the hand: a post offers no "Play card"; arming a card in the hand
 * marks each post it can land on with "Play Whoops! here", wherever the post stands (under a pierce, as a spun thread's
 * opening post), and opens the window; the form opens whole. Its world is test-play.tsx's.
 *
 * Where a later test of play.tsx goes: arming, the marks and what an armed card does on the page (the hand's sounds
 * included) go here; the play form once it is open goes in play-form.test.tsx; a card played on the post
 * (CardUi.Compose) in play-compose.test.tsx; a card that replies in play-reply.test.tsx.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { LensHost } from './Lens.tsx';
import { Frame } from '../frame/Frame.tsx';
import { hudKey } from '../player.tsx';
import { renderIn, renderInWorld } from '../test-world.tsx';
import { KayfaProvider, useKayfa } from '../context.tsx';
import { PlayProvider, usePlay } from './play.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import type { CardUi } from './types.ts';
import { LoadedThread } from '../loaded.tsx';
import { whoopsRules, instance, cards, post, handButton, drawer, here, arm, world, open, resetPlay, restorePlay } from './test-play.tsx';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once, as the store of landings says of a post with no host (landings.ts): this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

/* The sound cases hear what the mixer is asked to play (glass/cue-recorder.ts). */
vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

beforeEach(resetPlay);
afterEach(restorePlay);

/* The owner: "why do we have "Play card" in this row at all anymore? It's a game act so it should be Glass": a card is played from the hand, armed, on the glass tile; no post's row offers it. */
describe('the post offers no "Play card"', () => {
  test('no post has one, with nothing armed or with a card armed, and the hand is reached from the HUD alone', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    expect(screen.queryByRole('button', { name: 'Play card' })).toBeNull();
    await arm(user);
    expect(screen.queryByRole('button', { name: 'Play card' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Play card' })).toBeNull();
    if (handButton().getAttribute('aria-expanded') !== 'true') await user.click(handButton());
    expect(within(drawer()).getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 2 in hand' })).toBeInTheDocument();
    expect(within(drawer()).getByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' })).toBeInTheDocument();
  });
});

/* The posts a card is played on are in the window, so arming from the hand brings it back (window-state.ts: `armed`); putting a card back does not. */
describe('arming and the window', () => {
  const winAttr = () => document.documentElement.getAttribute('data-kb-window');
  const away = async (user: ReturnType<typeof userEvent.setup>, how: 'Minimize' | 'Close') => {
    await user.click(within(screen.getByRole('group', { name: 'Window' })).getByRole('button', { name: how }));
    await waitFor(() => expect(winAttr()).toBe(how === 'Minimize' ? 'minimized' : 'closed'));
  };

  test.each(['Minimize', 'Close'] as const)('arming a card while %s opens the window', async (how) => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await away(user, how);
    await arm(user);
    expect(winAttr()).toBeNull();
  });

  test('putting the armed card back opens nothing', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    await away(user, 'Minimize');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(here(2)).toBeNull());
    expect(winAttr()).toBe('minimized');
  });
});

/* The ghost mark (marks-and-the-lens design, section 1): the armed card's play control is the last mark of the post's strip, in the post's date row, and never in the 2003 body or action row. */
describe('where the ghost mark stands', () => {
  test('on a post with no plays it is a mark of its own in the date row, a dashed "+" in the card\'s color, and in no body', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    expect(here(2)).toBeNull();
    await arm(user);
    const ghost = here(2)!;
    expect(ghost).toHaveClass('kb-ghost-mark', 'kb-glass-lit');
    expect(ghost).toHaveTextContent('+');
    expect(ghost.closest('.kb-act-meta')).not.toBeNull();
    expect(ghost.closest('.kb-act-links, .kb-act-main')).toBeNull();
    expect(ghost.style.getPropertyValue('--kb-mark-color')).toBe('#ff3d7f');
    /* In the card's art as well as its color (the design, section 1), faint under the "+". */
    expect(ghost.querySelector('img.kb-ghost-icon')).toHaveAttribute('src', '/whoops-mark.svg');
  });

  test('on a post with a mark it ends the strip, after the marks', async () => {
    const user = userEvent.setup();
    const w = world();
    w.fake.seed.card(w.gloomba, w.ids[1]!, 'stick-around', { message: 'one', layer: 1, config: {} });
    await open(w);
    await arm(user);
    const strip = post(2).querySelector('.kb-act-meta .kb-marks') as HTMLElement;
    const buttons = within(strip).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName(/^Stick Around, 1 play, /u);
    expect(buttons[1]).toHaveAccessibleName('Play Whoops! on post 2');
  });

  test('a strip a takeover hosts (Stick Around\'s view) has no ghost mark: the play form would open under the view', async () => {
    const user = userEvent.setup();
    const w = world();
    renderIn(w.fake, <Frame><LensHost host={document.createElement('div')}><LoadedThread thread={w.thread} /></LensHost></Frame>, { path: `/t/${w.thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
    await screen.findByRole('article', { name: /^Post 4 /u });
    await screen.findByRole('button', { name: /^Hand, 3 postcards/u });
    await arm(user);
    expect(here(2)).toBeNull();
    expect(document.querySelector('.kb-ghost-mark')).toBeNull();
  });

  test('it opens the play form on its post', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    await user.click(here(2)!);
    expect(await screen.findByRole('dialog', { name: /Whoops!/u })).toBeInTheDocument();
  });
});

/* A Cheap Shot up (the Cheap Shot design, section 3.4): the cast form says the Move uses it up, and the ward it gets past no longer hides the card. */
describe('with a pierce up', () => {
  const shotRules: CardRules = { key: 'cheap-shot', name: 'Cheap Shot', alignment: 'salty', rarity: 'rare', play: 'use', gimmick: { kind: 'pierce', upTo: 'uncommon' }, playPrice: () => 0, canApply: (t, e, _config, now) => landsOn({ key: 'cheap-shot' }, t, e, now), validateConfig: (c) => ok(c) };
  const withShot: Instance = { ...instance, cards: [...instance.cards, shotRules] };
  const asked = async (w: ReturnType<typeof world>, up: boolean) => {
    const real = w.fake.effectsAbove.bind(w.fake);
    const above = vi.spyOn(w.fake, 'effectsAbove').mockImplementation(async (...args) => {
      const read = await real(...args);
      if (!up || !args[0].includes(w.pipe)) return read;
      const act = { id: 'shot-1', character: w.pipe, kind: 'card', thread: w.thread, targetActId: null, seq: null, createdAt: '2026-10-29T21:00:00Z', payload: { card: 'cheap-shot', reach: 'character', character: w.pipe, ends: '2999-01-01T00:00:00.000Z' }, currentPayload: {}, editedAt: null, shownEditedAt: null } as const;
      return [...read, { play: act.id, reach: 'character' as const, target: w.pipe, endsAt: '2999-01-01T00:00:00.000Z', act }];
    });
    const user = userEvent.setup();
    await open(w, cards, withShot);
    await arm(user);
    await waitFor(() => expect(above).toHaveBeenCalled());
    return { user, above };
  };
  test('the form says the Move uses up the Cheap Shot, and not without one', async () => {
    const w = world();
    const { user } = await asked(w, true);
    await user.click(await within(post(2)).findByRole('button', { name: 'Play Whoops! on post 2' }));
    const form = await screen.findByRole('dialog', { name: /Whoops!/u });
    expect(within(form).getByText('This Move uses up your Cheap Shot.')).toBeInTheDocument();
    cleanup();
    const bare = world();
    const next = await asked(bare, false);
    await next.user.click(await within(post(2)).findByRole('button', { name: 'Play Whoops! on post 2' }));
    const plain = await screen.findByRole('dialog', { name: /Whoops!/u });
    expect(within(plain).queryByText(/uses up your/u)).toBeNull();
  });
  test('the form setting a Move face down says nothing of using up the Cheap Shot, and says it again when switched back to playing', async () => {
    const w = world();
    const { user } = await asked(w, true);
    await user.click(await within(post(3)).findByRole('button', { name: 'Play Whoops! on post 3' }));
    const form = await screen.findByRole('dialog', { name: /Whoops!/u });
    expect(within(form).getByText('This Move uses up your Cheap Shot.')).toBeInTheDocument();
    await user.click(within(form).getByRole('radio', { name: 'Set face down' }).closest('label')!);
    expect(within(form).queryByText(/uses up your/u)).toBeNull();
    await user.click(within(form).getByRole('radio', { name: 'Play it now' }).closest('label')!);
    expect(within(form).getByText('This Move uses up your Cheap Shot.')).toBeInTheDocument();
  });
  test('every ghost mark on the page shares one read of the acting character\'s plays', async () => {
    const w = world();
    const { above } = await asked(w, true);
    await screen.findByRole('button', { name: 'Play Whoops! on post 2' });
    expect(above.mock.calls.filter(([chars]) => chars.length === 1 && chars[0] === w.pipe)).toHaveLength(1);
  });
});

/* The pierce the store holds, as the page reads it (pierce.ts): a Move that names it ends it, a ward's refusal turns on it, and a failed read is made again. */
describe('the page\'s pierce', () => {
  const shotRules: CardRules = { key: 'cheap-shot', name: 'Cheap Shot', alignment: 'salty', rarity: 'rare', play: 'use', gimmick: { kind: 'pierce', upTo: 'uncommon' }, playPrice: () => 0, canApply: (t, e, _config, now) => landsOn({ key: 'cheap-shot' }, t, e, now), validateConfig: (c) => ok(c) };
  const shield: CardRules = { key: 'shield', name: 'Shield', alignment: 'sweet', rarity: 'uncommon', play: 'use', gimmick: { kind: 'ward', upTo: 'uncommon' }, playPrice: () => 0, canApply: (t, e, _config, now) => landsOn({ key: 'shield' }, t, e, now), validateConfig: (c) => ok(c) };
  const server: Instance = { ...instance, cards: [...instance.cards, shotRules, shield] };
  /** The thread under a live uncommon Shield on post 2, the acting character holding a Cheap Shot or not, and a Move that names it or not. */
  const draw = async (up: boolean, spends: boolean) => {
    const w = world();
    w.fake.seed.card(w.gloomba, w.ids[1]!, 'shield', { message: 'no', layer: 1, config: {} });
    const real = w.fake.effectsAbove.bind(w.fake);
    vi.spyOn(w.fake, 'effectsAbove').mockImplementation(async (...args) => {
      const read = await real(...args);
      if (!up || !args[0].includes(w.pipe)) return read;
      const shot = { id: 'shot-1', character: w.pipe, kind: 'card', thread: w.thread, targetActId: null, seq: null, createdAt: '2026-10-29T21:00:00Z', payload: { card: 'cheap-shot', reach: 'character', character: w.pipe, ends: '2999-01-01T00:00:00.000Z' }, currentPayload: {}, editedAt: null, shownEditedAt: null } as const;
      const move = { ...shot, id: 'move-1', targetActId: w.ids[1]!, seq: 5, payload: { card: 'whoops', pierce: { by: 'shot-1', card: 'cheap-shot' } } } as const;
      return [...read, { play: shot.id, reach: 'character' as const, target: w.pipe, endsAt: '2999-01-01T00:00:00.000Z', act: shot }, ...(spends ? [{ play: move.id, reach: 'post' as const, target: w.ids[1]!, endsAt: null, act: move }] : [])] as typeof read;
    });
    const user = userEvent.setup();
    await open(w, cards, server);
    await arm(user);
    return { w, user };
  };
  test('a ghost mark is drawn on a post under an uncommon ward with a pierce up', async () => {
    await draw(true, false);
    expect(await within(post(2)).findByRole('button', { name: 'Play Whoops! on post 2' })).toBeInTheDocument();
  });
  test('and none without one', async () => {
    await draw(false, false);
    await within(post(3)).findByRole('button', { name: 'Play Whoops! on post 3' });
    expect(here(2)).toBeNull();
  });
  test('a pierce a Move has named is spent: the ward turns the card away again', async () => {
    await draw(true, true);
    await within(post(3)).findByRole('button', { name: 'Play Whoops! on post 3' });
    await waitFor(() => expect(screen.getByRole('button', { name: /^Hand, 3 postcards/u })).toBeInTheDocument());
    expect(here(2)).toBeNull();
  });
  test('a read of the acting character\'s plays that failed is made again by the next ask', async () => {
    const w = world();
    const real = w.fake.effectsAbove.bind(w.fake);
    const read = vi.spyOn(w.fake, 'effectsAbove').mockRejectedValueOnce(new Error('down'));
    read.mockImplementation(real);
    const mine = () => read.mock.calls.filter(([c]) => c.length === 1 && c[0] === w.pipe).length;
    const user = userEvent.setup();
    await open(w, cards, server);
    await arm(user);
    await waitFor(() => expect(mine()).toBe(1));
    await user.keyboard('{Escape}');
    await arm(user);
    await waitFor(() => expect(mine()).toBe(2));
  });
});

describe('the form opens whole', () => {
  test('the ghost mark is busy while the post is read, nothing opens until it lands, and the form\'s first render holds its content', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    let release!: () => void;
    const real = w.fake.actsById.bind(w.fake);
    const read = vi.spyOn(w.fake, 'actsById').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await user.click(here(2)!);
    expect(here(2)).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('dialog', { name: /Whoops!/u })).toBeNull();
    await user.click(here(2)!);
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => { release(); });
    const form = await screen.findByRole('dialog', { name: /Whoops!/u });
    expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled();
    expect(form.querySelector('[aria-busy="true"]')).toBeNull();
    expect(here(2)).not.toHaveAttribute('aria-busy');
  });

  test('Escape while the read is out cancels it: the mark stops spinning and no form opens', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    vi.spyOn(w.fake, 'actsById').mockImplementation(() => new Promise(() => undefined));
    await user.click(here(2)!);
    expect(here(2)).toHaveAttribute('aria-busy', 'true');
    await user.keyboard('{Escape}');
    expect(document.querySelector('.kb-ghost-mark[aria-busy]')).toBeNull();
    expect(screen.queryByRole('dialog', { name: /Whoops!/u })).toBeNull();
  });

  test('the form opens at once from the answer read before it and reads the post again, so an edit in the gap reaches the price', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    const real = w.fake.actsById.bind(w.fake);
    const read = vi.spyOn(w.fake, 'actsById').mockImplementationOnce(async (...args) => (await real(...args)).map((a) => ({ ...a, currentPayload: { ...a.currentPayload, body: 'short' } })));
    await user.click(here(2)!);
    const form = await screen.findByRole('dialog', { name: /Whoops!/u });
    await waitFor(() => expect(within(form).getByText('To pay now').closest('div')).toHaveTextContent('0.25'));
    expect(read.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  test('Escape during the wait cancels the read and leaves the card armed', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    vi.spyOn(w.fake, 'actsById').mockImplementation(() => new Promise(() => undefined));
    await user.click(here(2)!);
    expect(here(2)).toHaveAttribute('aria-busy', 'true');
    await user.keyboard('{Escape}');
    expect(here(2)).not.toHaveAttribute('aria-busy');
    expect(here(2)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Whoops!/u })).toBeNull();
  });

  test('a read that fails opens nothing and says so plainly', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    vi.spyOn(w.fake, 'actsById').mockRejectedValue(new Error('down'));
    await user.click(here(2)!);
    expect(await screen.findByRole('status', { name: 'Playing a card' })).toHaveTextContent('That didn\u2019t load. Try again.');
    expect(screen.queryByRole('dialog', { name: /Whoops!/u })).toBeNull();
  });
});

describe('arming a card', () => {
  test('each post the card can land on shows its ghost mark, "Play Whoops! on post N", and a post already carrying three shows none', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    expect(here(1)).toBeNull();
    await arm(user);
    expect(here(1)).toBeInTheDocument();
    expect(here(2)).toBeInTheDocument();
    expect(here(3)).toBeInTheDocument();
    expect(here(4)).toBeNull();
    /* Arming put the hand away (the Main board's modal); opened again, the armed card says so in its name and carries its tag, and its name is no longer the plain one. */
    await user.click(handButton());
    const armed = within(drawer()).getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 2 in hand, armed: pick a post' });
    expect(armed.closest('li')).toHaveTextContent('Armed · pick a post');
    expect(within(drawer()).queryByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 2 in hand' })).toBeNull();
  });

  test('the button belongs to its post: its name is the card\'s and the post\'s number', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    expect(here(2)).toHaveAccessibleName('Play Whoops! on post 2');
    expect(here(3)).toHaveAccessibleName('Play Whoops! on post 3');
  });

  test('Esc puts the card back; pressing the armed card in the open hand does the same and leaves the hand open', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    /* Arming put the hand away, so the Esc is the card's own. */
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{Escape}');
    expect(here(2)).toBeNull();
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
    await user.click(handButton());
    expect(within(drawer()).getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 2 in hand' })).toBeInTheDocument();
    /* A second Esc is the hand's own. */
    await user.keyboard('{Escape}');
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
    await arm(user);
    expect(here(2)).toBeInTheDocument();
    await user.click(handButton());
    await user.click(within(drawer()).getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 2 in hand, armed: pick a post' }));
    expect(here(2)).toBeNull();
    expect(handButton()).toHaveAttribute('aria-expanded', 'true');
  });

  test('it is said to a screen reader when a card is armed and when it is put back', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    await arm(user);
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Whoops! is armed. Press Play Whoops! on a post, the dashed + mark beside its date, to play it there, or press the armed card or Esc to put it back.');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Whoops! is put back.');
  });

  test('an instance swapped after mount is the one arming reads: its card sounds in its new flavor and is named by its new name', async () => {
    resetSound();
    setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
    const [first] = instance.cards;
    const swapped: Instance = { ...instance, cards: [{ ...first!, alignment: 'sweet', name: 'Oops!' }] };
    function Swap({ children }: { readonly children: ReactNode }) {
      const k = useKayfa();
      const [now, setNow] = useState(false);
      return <KayfaProvider value={{ ...k, instance: now ? swapped : k.instance }}><button type="button" onClick={() => setNow(true)}>swap</button>{children}</KayfaProvider>;
    }
    function Pad() {
      const play = usePlay();
      return <button type="button" onClick={() => play?.arm('whoops')}>arm it</button>;
    }
    const user = userEvent.setup();
    renderInWorld(<Swap><PlayProvider><Pad /></PlayProvider></Swap>, {
      instance, ...CUE_WORLD,
      seed: (fake) => { const me = fake.seed.account('me'); fake.seed.character(me, 'Pipewrench', 'face'); fake.signInAs(me); },
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    await user.click(screen.getByRole('button', { name: 'swap' }));
    await user.click(screen.getByRole('button', { name: 'arm it' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard().filter((k) => k.startsWith('card.'))).toEqual(['card.arm:sweet']);
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Oops! is armed.');
    resetSound();
  });
});

/*
 * Cards on a spun thread (docs/plans/2026-11-16-cards-on-a-spun-thread-design.md, section 4): the opening post is a post for every card,
 * so it offers what any post offers: the armed card's play mark, the form, a strip of marks with the Lens, and a character's mark on its
 * postbit; and the thread's head offers a thread Gimmick to the character who started it.
 */
describe('cards on a spun thread: the opening post offers what any post does', () => {
  const ward: CardRules = { key: 'ward', name: 'Ward', alignment: 'sweet', rarity: 'common', play: 'use', reaches: ['post'], gimmick: { kind: 'noQuote' }, lasts: { unit: 'day', count: 1 }, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key: 'ward', reaches: ['post'] }, t, e, now) };
  const hallway: CardRules = { key: 'hallway', name: 'Hallway', alignment: 'pepperoni', rarity: 'common', play: 'set', trap: { trigger: { on: 'visit' } }, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: () => ok(undefined) };
  const glint: CardRules = { key: 'glint', name: 'Glint', alignment: 'pepperoni', rarity: 'uncommon', reaches: ['character'], lasts: { unit: 'day', count: 7 }, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key: 'glint', reaches: ['character'] }, t, e, now) };
  const vibes: CardRules = { key: 'good-vibes', name: 'Good Vibes', alignment: 'sweet', rarity: 'uncommon', play: 'use', reaches: ['thread'], gimmick: { kind: 'price', flavors: ['salty'], add: 25 }, lasts: { unit: 'day', count: 1 }, playPrice: () => 0, validateConfig: (c) => ok(c), canApply: (t, e, _c, now) => landsOn({ key: 'good-vibes', reaches: ['thread'] }, t, e, now) };
  const served: Instance = { ...instance, cards: [whoopsRules, ward, hallway, glint, vibes] };
  const faces: CardUi[] = [...cards, ...[ward, hallway, glint, vibes].map((r) => ({ key: r.key, art: { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Test card.' }))];

  /** A thread spun from Gloomba's post by Pipewrench: its opening post is Pipewrench's. Both players hold cards of each kind. */
  async function spunWorld() {
    const w = world(served);
    const spun = await w.fake.spin(w.ids[1]!, w.pipe, 'Spun off', 'Taking this elsewhere.');
    if (!spun.ok) throw new Error(spun.error);
    const thread = spun.value.thread.id;
    const first = spun.value.act.id;
    const held = { whoops: 2, ward: 1, hallway: 1, glint: 1, 'good-vibes': 1 };
    w.fake.seed.cards(w.me, held);
    w.fake.seed.cards(w.other, held);
    w.fake.seed.wallet(w.other, 462);
    return { ...w, thread, first };
  }
  type Spun = Awaited<ReturnType<typeof spunWorld>>;
  async function openSpun(w: Spun) {
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: served, cards: faces, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
    await screen.findByRole('article', { name: /^Post 1 /u });
    await screen.findByRole('button', { name: /^Hand, \d postcards/u });
  }
  const armed = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
    await user.click(handButton());
    await user.click(within(drawer()).getByRole('button', { name }));
  };

  test('an armed post card draws its play mark on the opening post, which opens the form there, and the play lands as a mark in its strip with its Lens', async () => {
    const user = userEvent.setup();
    const w = await spunWorld();
    await openSpun(w);
    await arm(user);
    const ghost = within(post(1)).getByRole('button', { name: 'Play Whoops! on post 1' });
    expect(ghost.closest('.kb-act-meta')).not.toBeNull();
    await user.click(ghost);
    const form = await screen.findByRole('dialog', { name: 'Whoops!' });
    expect(within(form).getByRole('link', { name: /post #1/u })).toHaveAttribute('href', `/t/${w.thread}?page=1#post-1`);
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Whoops!' })).toBeNull());
    expect((await w.fake.postPlays([w.first])).plays.map((a) => a.payload.card)).toEqual(['whoops']);
    const strip = post(1).querySelector('.kb-act-meta .kb-marks') as HTMLElement;
    const mark = await within(strip).findByRole('button', { name: /^Whoops!, 1 play\b/u });
    await user.click(mark);
    expect(await screen.findByRole('dialog', { name: /Cards on this post/u })).toBeInTheDocument();
  });

  test('a Gimmick and a Set are offered on the opening post to its author\'s player alone', async () => {
    const user = userEvent.setup();
    const w = await spunWorld();
    await openSpun(w);
    await armed(user, /^Ward, /u);
    expect(within(post(1)).getByRole('button', { name: 'Use Ward on post 1' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await armed(user, /^Hallway, /u);
    expect(within(post(1)).getByRole('button', { name: 'Set Hallway face down on post 1' })).toBeInTheDocument();
    cleanup();
    w.fake.signInAs(w.other);
    localStorage.clear();
    await openSpun(w);
    await armed(user, /^Ward, /u);
    expect(within(post(1)).queryByRole('button', { name: /^Use Ward/u })).toBeNull();
    await user.keyboard('{Escape}');
    await armed(user, /^Hallway, /u);
    expect(within(post(1)).queryByRole('button', { name: /^Set Hallway/u })).toBeNull();
    expect(within(post(1)).queryByRole('button', { name: /^Play Hallway/u })).toBeNull();
  });

  test('an armed character card draws its mark on the opening post\'s postbit', async () => {
    const user = userEvent.setup();
    const w = await spunWorld();
    await openSpun(w);
    await armed(user, /^Glint, /u);
    const bit = post(1).querySelector('.kb-postbit') as HTMLElement;
    expect(within(bit).getByRole('button', { name: 'Play Glint on Pipewrench' })).toBeInTheDocument();
  });

  test('an armed thread Gimmick draws its mark in the thread\'s head for the character who spun it and for no other', async () => {
    const user = userEvent.setup();
    const w = await spunWorld();
    await openSpun(w);
    const head = () => document.querySelector('.kb-thread-head') as HTMLElement;
    await armed(user, /^Good Vibes, /u);
    expect(within(head()).getByRole('button', { name: /^Use Good Vibes on /u })).toBeInTheDocument();
    cleanup();
    localStorage.setItem(hudKey(w.me), w.hooligan);
    await openSpun(w);
    await armed(user, /^Good Vibes, /u);
    expect(within(head()).queryByRole('button', { name: /^Use Good Vibes on /u })).toBeNull();
  });

  test('the form keeps the opening post\'s live copy: three Whoops! landing while it is open update its words', async () => {
    const user = userEvent.setup();
    const w = await spunWorld();
    await openSpun(w);
    await arm(user);
    await user.click(within(post(1)).getByRole('button', { name: 'Play Whoops! on post 1' }));
    const form = await screen.findByRole('dialog', { name: 'Whoops!' });
    await act(async () => { for (const layer of [1, 2, 3]) w.fake.seed.card(w.gloomba, w.first, 'whoops', { message: `layer ${layer}`, layer, config: { color: '#ff2bd6' }, live: true }); });
    await waitFor(() => expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeDisabled());
    expect(within(form).getByRole('status', { name: 'Cost' })).toHaveTextContent(/already carries 3/u);
  });

  test('the form reads the opening post again and takes what it answers: its words are the price', async () => {
    const user = userEvent.setup();
    const w = await spunWorld();
    await openSpun(w);
    await arm(user);
    const real = w.fake.actsById.bind(w.fake);
    vi.spyOn(w.fake, 'actsById').mockImplementation(async (...args) => (await real(...args)).map((a) => (a.id === w.first ? { ...a, currentPayload: { ...a.currentPayload, body: 'x'.repeat(812) } } : a)));
    await user.click(within(post(1)).getByRole('button', { name: 'Play Whoops! on post 1' }));
    const form = await screen.findByRole('dialog', { name: 'Whoops!' });
    await waitFor(() => expect(within(form).getByText('To pay now').closest('div')).toHaveTextContent('0.25'));
  });
});
