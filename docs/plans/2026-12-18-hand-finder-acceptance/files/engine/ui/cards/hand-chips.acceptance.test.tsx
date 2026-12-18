/**
 * The hand's chips (Task 2): a strip of Type and Flavor toggles over the hand, which leave out the cards that do not match while the
 * arc (and the phone's row) lays the rest. Rendered alone, open, with `held`, `faces`, `vendingHref` and `onClose`.
 */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Hand } from './Hand.tsx';
import type { CardFace } from './faces.ts';

type Flavor = 'sweet' | 'salty' | 'pepperoni';
const TAGS: Record<Flavor, string> = { sweet: 'Sweet', salty: 'Salty', pepperoni: 'Pepperoni' };
/* Faces of the test's own: nothing here is any instance's card. */
const face = (key: string, name: string, alignment: Flavor, play: CardFace['play'], kind: string): CardFace => ({
  key, name, alignment, tag: TAGS[alignment], extra: 0, stack: 1, art: { color: 'var(--kb-glass-neon)', ink: 'var(--kb-glass-ink-neon)' },
  tagline: '', summary: `${name} in a sentence.`, says: `${name}, in plain words.`, rarity: 'common', play, kind,
});

/* Five kinds: three Sweet, two Salty; Casts and Sets. handOrder stands them a, b, d (Casts), then c, e (Sets). */
const a = face('a', 'Apple Pie', 'sweet', 'cast', 'Cast');
const b = face('b', 'Bonbon', 'sweet', 'cast', 'Cast');
const c = face('c', 'Caramel', 'sweet', 'set', 'Set');
const d = face('d', 'Dill', 'salty', 'cast', 'Cast');
const e = face('e', 'Eel', 'salty', 'set', 'Set');
const FIVE = [a, b, c, d, e];
const holdingFive = FIVE.map((f) => ({ card: f.key, held: 1 }));

type Held = readonly { card: string; held: number }[];
type Props = Partial<Parameters<typeof Hand>[0]>;
const hand = (held: Held, faces: readonly CardFace[], props: Props = {}) =>
  renderIn(buildWorld(), <div role="region" aria-label="Your hand"><Hand held={held} faces={faces} vendingHref="/vending" onClose={() => {}} {...props} /></div>);

/** The Phone board's layout, as a player's text size of 150% makes it (useBoard.ts). */
const phone = () => document.documentElement.setAttribute('data-kb-text-size', '150');
afterEach(() => document.documentElement.removeAttribute('data-kb-text-size'));

const finder = () => screen.getByRole('group', { name: 'Filter your hand' });
const typeGroup = () => within(finder()).getByRole('group', { name: 'Type' });
const flavorGroup = () => within(finder()).getByRole('group', { name: 'Flavor' });
const chip = (name: string) => within(finder()).getByRole('button', { name });
const press = async (name: string) => { await userEvent.click(chip(name)); };
/** The keys of the cards drawn, in order (a sealed pack's place is not a card's). */
const drawn = () => [...document.querySelectorAll('li.kb-hand-card:not([data-kb-pack])')].map((li) => li.getAttribute('data-kb-card'));
const cardButton = (key: string) => document.querySelector<HTMLElement>(`li[data-kb-card="${key}"] > button`)!;
/** The status that says how many of the hand's kinds are shown. */
const shownStatus = () => screen.queryAllByRole('status').find((s) => /\bshown\b/u.test(s.textContent ?? ''));

describe('the chips a hand draws', () => {
  test('a hand of Moves and Reversals, Sweet and Salty draws a Type group named by the faces\' kinds and a Flavor group, unpressed, in canonical order', () => {
    /* The faces list Salty before Sweet and the Reversal before the Move: the chips stand in canonical order all the same. */
    const rev = face('rev', 'Rubber Duck', 'salty', 'set', 'Reversal');
    const mov = face('mov', 'Rope Move', 'sweet', 'cast', 'Move');
    hand([{ card: 'rev', held: 1 }, { card: 'mov', held: 2 }], [rev, mov]);
    const types = within(typeGroup()).getAllByRole('button');
    expect(types).toHaveLength(2);
    expect(within(typeGroup()).getByRole('button', { name: 'Move' })).toBe(types[0]);
    expect(within(typeGroup()).getByRole('button', { name: 'Reversal' })).toBe(types[1]);
    const flavors = within(flavorGroup()).getAllByRole('button');
    expect(flavors).toHaveLength(2);
    expect(within(flavorGroup()).getByRole('button', { name: 'Sweet' })).toBe(flavors[0]);
    expect(within(flavorGroup()).getByRole('button', { name: 'Salty' })).toBe(flavors[1]);
    for (const t of [...types, ...flavors]) expect(t).toHaveAttribute('aria-pressed', 'false');
  });

  test('a hand whose cards all share one play draws no Type group, and its Flavor group still stands', () => {
    hand([{ card: 'a', held: 1 }, { card: 'd', held: 1 }], FIVE);
    expect(within(finder()).queryByRole('group', { name: 'Type' })).toBeNull();
    expect(within(flavorGroup()).getByRole('button', { name: 'Sweet' })).toBeInTheDocument();
    expect(within(flavorGroup()).getByRole('button', { name: 'Salty' })).toBeInTheDocument();
  });

  test('[holds] on the Phone board a hand whose cards all share one play and one flavor draws no strip', () => {
    phone();
    (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = vi.fn();
    try {
      hand([{ card: 'a', held: 1 }, { card: 'b', held: 3 }], FIVE);
      expect(drawn()).toEqual(['a', 'b']);
      expect(screen.queryByRole('group', { name: 'Filter your hand' })).toBeNull();
    } finally { delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo; }
  });
});

describe('pressing the chips on the Main board', () => {
  test('Salty pressed: it is pressed, only Salty cards are drawn, and a status says 2 of 5 shown, where none stood before', async () => {
    hand(holdingFive, FIVE);
    expect(drawn()).toEqual(['a', 'b', 'd', 'c', 'e']);
    expect(shownStatus()).toBeUndefined();
    await press('Salty');
    expect(chip('Salty')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Sweet')).toHaveAttribute('aria-pressed', 'false');
    expect(drawn()).toEqual(['d', 'e']);
    expect(shownStatus()).toHaveTextContent(/^2 of 5 shown$/u);
  });

  test('the status counts the kinds held, not the copies', async () => {
    hand(FIVE.map((f) => ({ card: f.key, held: 4 })), FIVE);
    await press('Salty');
    expect(shownStatus()).toHaveTextContent(/^2 of 5 shown$/u);
  });

  test('Salty and then Cast pressed: only Salty cards played by casting are drawn', async () => {
    hand(holdingFive, FIVE);
    await press('Salty');
    await press('Cast');
    expect(chip('Cast')).toHaveAttribute('aria-pressed', 'true');
    expect(drawn()).toEqual(['d']);
    expect(shownStatus()).toHaveTextContent(/^1 of 5 shown$/u);
  });

  test('Sweet and Salty pressed: the cards of either flavor are drawn', async () => {
    hand(holdingFive, FIVE);
    await press('Sweet');
    expect(drawn()).toEqual(['a', 'b', 'c']);
    await press('Salty');
    expect(chip('Sweet')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Salty')).toHaveAttribute('aria-pressed', 'true');
    expect(drawn()).toEqual(['a', 'b', 'd', 'c', 'e']);
  });

  test('a chip pressed again is unpressed, and the hand is drawn as before', async () => {
    hand(holdingFive, FIVE);
    await press('Salty');
    expect(drawn()).toEqual(['d', 'e']);
    await press('Salty');
    expect(chip('Salty')).toHaveAttribute('aria-pressed', 'false');
    expect(drawn()).toEqual(['a', 'b', 'd', 'c', 'e']);
  });

  test('the armed card is still drawn while a filter that would leave it is on', async () => {
    hand(holdingFive, FIVE, { armed: 'a', onPick: () => {} });
    await press('Salty');
    expect(drawn()).toEqual(['a', 'd', 'e']);
    expect(document.querySelector('li[data-kb-card="a"]')).toHaveAttribute('data-armed');
  });

  test('a sealed pack is hidden while a filter is on, and the status says so', async () => {
    hand(holdingFive, FIVE, { sealed: [{ pack: 'p1', kind: 'starter', at: '2026-12-01T00:00:00Z' }] });
    expect(document.querySelectorAll('li[data-kb-pack]')).toHaveLength(1);
    await press('Salty');
    expect(document.querySelectorAll('li[data-kb-pack]')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /sealed: open it$/u })).toBeNull();
    expect(drawn()).toEqual(['d', 'e']);
    expect(shownStatus()).toHaveTextContent(/^2 of 5 shown · 1 sealed pack hidden$/u);
  });

  test('chips that draw no card say so, and Show every card unpresses every chip and draws every card', async () => {
    /* Fries is the only Use, and it is Salty: Sweet and Use together draw nothing. */
    const f = face('f', 'Fries', 'salty', 'use', 'Use');
    hand([...holdingFive, { card: 'f', held: 1 }], [...FIVE, f]);
    await press('Sweet');
    await press('Use');
    expect(drawn()).toEqual([]);
    expect(screen.getByText('No card in your hand matches.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show every card' }));
    for (const name of ['Cast', 'Set', 'Use', 'Sweet', 'Salty']) expect(chip(name)).toHaveAttribute('aria-pressed', 'false');
    expect(drawn()).toEqual(['a', 'b', 'd', 'c', 'e', 'f']);
    expect(screen.queryByText('No card in your hand matches.')).toBeNull();
  });
});

describe('what the chips keep as the hand changes', () => {
  /** A hand whose held cards and open state the test changes, as the HUD does. */
  const host = (held: Held, faces: readonly CardFace[]) => {
    let set!: (v: { held: Held; open: boolean }) => void;
    const Host = () => {
      const [v, setV] = useState({ held, open: true });
      set = setV;
      return <div role="region" aria-label="Your hand"><Hand held={v.held} faces={faces} vendingHref="/vending" onClose={() => {}} open={v.open} /></div>;
    };
    renderIn(buildWorld(), <Host />);
    return (v: { held: Held; open: boolean }) => act(() => set(v));
  };

  test('playing the last Sweet card with Sweet pressed takes Sweet out of the filter, and every card held is drawn', async () => {
    const p = face('p', 'Pizza', 'pepperoni', 'use', 'Use');
    const faces = [a, d, e, p];
    const change = host([{ card: 'a', held: 1 }, { card: 'd', held: 1 }, { card: 'e', held: 1 }, { card: 'p', held: 1 }], faces);
    await press('Sweet');
    expect(drawn()).toEqual(['a']);
    change({ held: [{ card: 'd', held: 1 }, { card: 'e', held: 1 }, { card: 'p', held: 1 }], open: true });
    expect(within(flavorGroup()).queryByRole('button', { name: 'Sweet' })).toBeNull();
    expect(within(flavorGroup()).getByRole('button', { name: 'Salty' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(flavorGroup()).getByRole('button', { name: 'Pepperoni' })).toHaveAttribute('aria-pressed', 'false');
    expect(drawn()).toEqual(['d', 'e', 'p']);
  });

  test('closing and opening the hand again keeps a pressed chip', async () => {
    const change = host(holdingFive, FIVE);
    await press('Salty');
    change({ held: holdingFive, open: false });
    change({ held: holdingFive, open: true });
    expect(chip('Salty')).toHaveAttribute('aria-pressed', 'true');
    expect(drawn()).toEqual(['d', 'e']);
  });
});

describe('the strip in the Main board\'s Tab order', () => {
  test('Tab from the last card goes to the strip\'s first button', async () => {
    hand(holdingFive, FIVE);
    const stripButtons = within(finder()).getAllByRole('button');
    cardButton('e').focus();
    await userEvent.tab();
    expect(stripButtons[0]).toHaveFocus();
  });

  test('Tab from the strip\'s last button goes to the first card\'s button', async () => {
    hand(holdingFive, FIVE);
    const stripButtons = within(finder()).getAllByRole('button');
    stripButtons.at(-1)!.focus();
    await userEvent.tab();
    expect(cardButton('a')).toHaveFocus();
  });
});

describe('the chips on the Phone board', () => {
  const scrollTo = vi.fn();
  beforeEach(() => {
    scrollTo.mockClear();
    (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = scrollTo;
    phone();
  });
  afterEach(() => { delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo; });

  test('Salty pressed: the first Salty card is the row\'s middle', async () => {
    hand(holdingFive, FIVE);
    expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'a');
    await press('Salty');
    expect(drawn()).toEqual(['d', 'e']);
    expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'd');
  });
});
