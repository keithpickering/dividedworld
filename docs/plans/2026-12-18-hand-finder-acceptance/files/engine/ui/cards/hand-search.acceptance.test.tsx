/**
 * Typing to find a card in the hand (Task 3): on the Main board, a key typed on a card opens a floating search box with the
 * focus in it, and the hand draws only the cards that match, in the hand's order. Rendered alone, open, with `onPick` a spy.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Hand } from './Hand.tsx';
import type { CardFace } from './faces.ts';

type Flavor = 'sweet' | 'salty';
/* Faces of the test's own: nothing here is any instance's card. Summaries and taglines are empty, so a search reads only what each case names. */
const face = (key: string, name: string, alignment: Flavor, play: CardFace['play'], kind: string, effect?: string): CardFace => ({
  key, name, alignment, tag: alignment === 'sweet' ? 'Sweet' : 'Salty', extra: 0, stack: 1, art: { color: 'var(--kb-glass-neon)', ink: 'var(--kb-glass-ink-neon)' },
  tagline: '', summary: '', says: `${name}, in plain words.`, rarity: 'common', play, kind, ...(effect ? { facts: { rows: [], effect } } : {}),
});

/*
 * The hand's order is blot, whoops, stick (Moves), then duck (a Reversal).
 * "w" is in Ink Blot's effect, in Whoops!'s name and in Stick Around's tag (Sweet); Rubber Duck holds no "w".
 * "whoops" is in Ink Blot's effect alone (its words), and in Whoops!'s name.
 */
const blot = face('blot', 'Ink Blot', 'salty', 'cast', 'Move', 'Leaves a whoops of ink on the post.');
const whoops = face('whoops', 'Whoops!', 'salty', 'cast', 'Move');
const stick = face('stick', 'Stick Around', 'sweet', 'cast', 'Move');
const duck = face('duck', 'Rubber Duck', 'salty', 'set', 'Reversal');
const FACES = [blot, whoops, stick, duck];
const HELD = FACES.map((f) => ({ card: f.key, held: 1 }));
const EVERY = ['blot', 'whoops', 'stick', 'duck'];

const BOX = 'Find a card in your hand';
/** The search box, by its name: a searchbox (input type="search"), or a plain textbox. */
const box = (): HTMLInputElement | null =>
  (screen.queryByRole('searchbox', { name: BOX }) ?? screen.queryByRole('textbox', { name: BOX })) as HTMLInputElement | null;
const drawn = () => [...document.querySelectorAll('li.kb-hand-card:not([data-kb-pack])')].map((li) => li.getAttribute('data-kb-card'));
const cardButton = (key: string) => document.querySelector<HTMLElement>(`li[data-kb-card="${key}"] > button`)!;

const hand = (onPick = vi.fn()) => {
  renderIn(buildWorld(), <div role="region" aria-label="Your hand"><Hand held={HELD} faces={FACES} vendingHref="/vending" onClose={() => {}} onPick={onPick} /></div>);
  return onPick;
};
/** Focus a card and type `text` there, as a player who opened the hand and started typing. */
const typeOn = async (key: string, text: string) => {
  cardButton(key).focus();
  await userEvent.keyboard(text);
};

const phone = () => document.documentElement.setAttribute('data-kb-text-size', '150');
afterEach(() => document.documentElement.removeAttribute('data-kb-text-size'));

describe('typing on a card opens the search', () => {
  test('a letter typed on a card opens the search box holding it, with the focus, and only matching cards are drawn', async () => {
    hand();
    expect(box()).toBeNull();
    await typeOn('duck', 'w');
    const input = box();
    expect(input).not.toBeNull();
    expect(input).toHaveValue('w');
    expect(input).toHaveFocus();
    expect(drawn()).toEqual(['blot', 'whoops', 'stick']);
  });

  test('typing on in the box narrows to the cards whose name or words hold the text, in the hand\'s order', async () => {
    hand();
    await typeOn('stick', 'w');
    await userEvent.keyboard('hoops');
    expect(box()).toHaveValue('whoops');
    /* Ink Blot holds "whoops" only in its words and Whoops! in its name; the hand's order stands, not the name match first. */
    expect(drawn()).toEqual(['blot', 'whoops']);
  });

  test('[holds] Space on a card opens no search box and presses the card', async () => {
    const onPick = hand();
    cardButton('whoops').focus();
    await userEvent.keyboard(' ');
    expect(box()).toBeNull();
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(whoops);
  });

  test('[holds] Ctrl+F and Meta+K on a card open no search box', async () => {
    hand();
    cardButton('whoops').focus();
    await userEvent.keyboard('{Control>}f{/Control}');
    expect(box()).toBeNull();
    cardButton('whoops').focus();
    await userEvent.keyboard('{Meta>}k{/Meta}');
    expect(box()).toBeNull();
    expect(drawn()).toEqual(EVERY);
  });

  test('the Find a card button opens the search box, empty and with the focus, and every card is drawn', async () => {
    hand();
    await userEvent.click(screen.getByRole('button', { name: 'Find a card' }));
    const input = box();
    expect(input).not.toBeNull();
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(drawn()).toEqual(EVERY);
  });
});

describe('keys in the search box', () => {
  test('Escape closes the box, draws every card, focuses the first card, and its default is prevented', async () => {
    hand();
    await typeOn('duck', 'whoops');
    expect(drawn()).toEqual(['blot', 'whoops']);
    const notPrevented = fireEvent.keyDown(box()!, { key: 'Escape' });
    expect(notPrevented).toBe(false);
    expect(box()).toBeNull();
    expect(drawn()).toEqual(EVERY);
    expect(cardButton('blot')).toHaveFocus();
  });

  test('Down goes to the first card whose name matches, passing over one that matches by its words alone', async () => {
    hand();
    await typeOn('duck', 'whoops');
    expect(drawn()).toEqual(['blot', 'whoops']);
    await userEvent.keyboard('{ArrowDown}');
    expect(cardButton('whoops')).toHaveFocus();
  });

  test('Enter with exactly one card matching presses it', async () => {
    const onPick = hand();
    await typeOn('stick', 'rubber');
    expect(drawn()).toEqual(['duck']);
    await userEvent.keyboard('{Enter}');
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(duck);
  });

  test('Enter with two cards matching presses none and goes to the name match', async () => {
    const onPick = hand();
    await typeOn('duck', 'whoops');
    expect(drawn()).toEqual(['blot', 'whoops']);
    await userEvent.keyboard('{Enter}');
    expect(onPick).not.toHaveBeenCalled();
    expect(cardButton('whoops')).toHaveFocus();
  });
});

describe('text that matches nothing', () => {
  test('says so, and Show every card clears the text, closes the box and draws every card', async () => {
    hand();
    await typeOn('duck', 'zzz');
    expect(drawn()).toEqual([]);
    expect(screen.getByText('No card in your hand matches.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show every card' }));
    expect(box()).toBeNull();
    expect(drawn()).toEqual(EVERY);
    expect(screen.queryByText('No card in your hand matches.')).toBeNull();
    /* The text is gone, not only hidden: opening the box again finds it empty. */
    await userEvent.click(screen.getByRole('button', { name: 'Find a card' }));
    expect(box()).toHaveValue('');
  });
});

describe('closing the hand', () => {
  /** A hand whose open state the test changes, as the HUD does. */
  const host = () => {
    let set!: (open: boolean) => void;
    const Host = () => {
      const [open, setOpen] = useState(true);
      set = setOpen;
      return <div role="region" aria-label="Your hand"><Hand held={HELD} faces={FACES} vendingHref="/vending" onClose={() => {}} onPick={() => {}} open={open} /></div>;
    };
    renderIn(buildWorld(), <Host />);
    return (open: boolean) => act(() => set(open));
  };

  test('text typed is gone when the hand opens again: no search box, and every card is drawn', async () => {
    const setOpen = host();
    await typeOn('duck', 'whoops');
    expect(drawn()).toEqual(['blot', 'whoops']);
    setOpen(false);
    setOpen(true);
    expect(box()).toBeNull();
    expect(drawn()).toEqual(EVERY);
  });

  test('a chip pressed stays pressed when the text goes', async () => {
    const setOpen = host();
    await userEvent.click(screen.getByRole('button', { name: 'Salty' }));
    await typeOn('blot', 'whoops');
    expect(drawn()).toEqual(['blot', 'whoops']);
    setOpen(false);
    setOpen(true);
    expect(box()).toBeNull();
    expect(screen.getByRole('button', { name: 'Salty' })).toHaveAttribute('aria-pressed', 'true');
    expect(drawn()).toEqual(['blot', 'whoops', 'duck']);
  });
});

describe('the Phone board', () => {
  test('[holds] a letter typed on a card opens no search box, and there is no Find a card button', async () => {
    (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = vi.fn();
    phone();
    try {
      hand();
      await typeOn('whoops', 'w');
      expect(box()).toBeNull();
      expect(screen.queryByRole('button', { name: 'Find a card' })).toBeNull();
      expect(drawn()).toEqual(EVERY);
    } finally { delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo; }
  });
});
