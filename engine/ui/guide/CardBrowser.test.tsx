/**
 * The Cards page's own cases (docs/plans/2026-12-17-card-browser-plan.md, Task 4), beyond the acceptance test's: the phone's row, the grid's
 * lazy faces, the query written with `replace`, the dialog's price line and the page's look.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardRules } from '../../rules/cards.ts';
import { SWIPE_STEP, swipePose } from '../cards/arc.ts';
import { menuEntries, menuPlace } from '../glass/menu.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { CardBrowser } from './CardBrowser.tsx';

/* Every Postcard the page draws is counted, so a render of a card the page did not need to draw again is seen. */
const drawn = vi.hoisted(() => ({ count: 0, keys: new Set<string>() }));
vi.mock('../cards/Postcard.tsx', async (original) => {
  const real = await original<typeof import('../cards/Postcard.tsx')>();
  const Counted = (props: Parameters<typeof real.Postcard>[0]) => { drawn.count++; drawn.keys.add(props.face.key); return <real.Postcard {...props} />; };
  return { ...real, Postcard: Counted };
});

const ok = { ok: true as const, value: undefined };
const rules = (over: Partial<CardRules> & Pick<CardRules, 'key' | 'name' | 'alignment' | 'rarity'>): CardRules => ({
  playPrice: () => 0, canApply: () => ok, validateConfig: (c) => ({ ok: true, value: c }), ...over,
});
const art = { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' };
/* Forty cards a-z in name order ("Card 00" ... "Card 39"), every third one on sale, the last one out of print, and the first held by a pack. */
const many: CardRules[] = Array.from({ length: 40 }, (_, i) => rules({
  key: `c${String(i).padStart(2, '0')}`, name: `Card ${String(i).padStart(2, '0')}`, alignment: (['salty', 'sweet', 'pepperoni'] as const)[i % 3]!, rarity: i % 2 ? 'uncommon' : 'common',
  ...(i === 39 ? { retired: true as const } : {}),
}));
const manyUi = many.map((c) => ({ key: c.key, art: { ...art, canvas: `/art/${c.key}.png` }, summary: `What ${c.name} does.`, lasts: () => 'Until it ends', effect: () => `The words of ${c.name}.` }));
const crowd = {
  ...testInstance, cards: many,
  machine: many.filter((_, i) => i % 3 === 0 && i !== 39).map((c) => ({ item: { card: c.key }, availability: 'onSale' as const, price: 100 })),
  packs: [{ key: 'starter', contents: ['c01'] }],
};
const packsUi = { starter: { name: 'Starter Pack', art: { color: '#fff', ink: '#000', canvas: '', mark: '' } } };

function open(query = '', instance = crowd, prep?: (fake: ReturnType<typeof buildWorld>) => void) {
  const fake = buildWorld(undefined, instance);
  prep?.(fake);
  const account = fake.seed.account('ana');
  fake.seed.character(account, 'Pipewrench', 'heel');
  fake.signInAs(account);
  return renderIn(fake, <CardBrowser />, { instance, cards: manyUi as never, packs: packsUi as never, path: `/guide/cards${query}` });
}
const phone = () => document.documentElement.setAttribute('data-kb-text-size', '150');
const list = () => screen.getByRole('list', { name: 'The cards' });
const says = () => document.querySelector('.kb-cb-says')!;

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-text-size'); });

describe('the grid on the desktop board', () => {
  test('draws every card, and each face\'s picture loads lazily', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    expect(within(list()).getAllByRole('button')).toHaveLength(40);
    const pictures = [...list().querySelectorAll('img.kb-postcard-art')];
    expect(pictures).toHaveLength(40);
    expect(pictures.every((p) => p.getAttribute('loading') === 'lazy')).toBe(true);
  });

  test('draws the grid, not the phone\'s row, and no slider', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    expect(list()).toHaveClass('kb-cb-grid');
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });
});

describe('the finder\'s groups', () => {
  test('the play group is named Type, the word the facts table uses, and no group is named Kind', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    expect(screen.getByRole('group', { name: 'Type' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Kind' })).not.toBeInTheDocument();
  });
});

describe('the query is written in place of the address', () => {
  test('a search of two words is written as the finder writes it, and the history does not grow', async () => {
    open();
    const before = window.history.length;
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Search the cards' }), 'card 1');
    await waitFor(() => expect(window.location.search).toBe('?q=card+1'));
    expect(window.history.length).toBe(before);
  });

  test('a chip pressed after a search keeps the search in the query and the history does not grow', async () => {
    open('?q=card');
    const before = window.history.length;
    await userEvent.click(within(await screen.findByRole('group', { name: 'Flavor' })).getByRole('button', { name: 'Salty' }));
    await waitFor(() => expect(window.location.search).toBe('?q=card&flavor=salty'));
    expect(window.history.length).toBe(before);
  });

  test.each(['Type', 'Rarity'])('a %s chip pressed after a search keeps the search, and a second press lets the chip go', async (group) => {
    open('?q=card');
    const chip = within(await screen.findByRole('group', { name: group })).getAllByRole('button')[0]!;
    await userEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect([...new URLSearchParams(window.location.search).keys()]).toHaveLength(2));
    expect(new URLSearchParams(window.location.search).get('q')).toBe('card');
    await userEvent.click(chip);
    await waitFor(() => expect(window.location.search).toBe('?q=card'));
  });

  test('a query that names a flavor the cards do not have is dropped, and the page shows every card', async () => {
    open('?flavor=nonsense&kind=nope');
    await screen.findByRole('list', { name: 'The cards' });
    expect(within(list()).getAllByRole('button')).toHaveLength(40);
  });
});

describe('On sale while the machine is read', () => {
  const none = () => document.querySelectorAll('.kb-cb-none').length;
  const notes = () => screen.getAllByRole('status').map((n) => n.textContent);

  test('while the machine is being read, the page draws no list, does not say no card matches, and says it is checking', async () => {
    open('?sale=1', crowd, (fake) => { vi.spyOn(fake, 'machine').mockImplementation(() => new Promise(() => {})); });
    await waitFor(() => expect(notes()).toContain('Loading what the machine sells.'));
    expect(document.querySelector('.kb-reading')).toHaveAttribute('aria-busy', 'true');
    expect(document.querySelector('.kb-reading .kb-spinner')).not.toBeNull();
    /* No count is said before the machine has answered: "0 of 40 cards" would be false. */
    expect(notes().join(' ')).not.toMatch(/of \d+ cards/u);
    expect(screen.queryByRole('list', { name: 'The cards' })).not.toBeInTheDocument();
    expect(screen.queryByText('No card matches.')).not.toBeInTheDocument();
    expect(none()).toBe(0);
  });

  test('a slow machine: the list first drawn under On sale is already narrowed to what it sells', async () => {
    open('?sale=1', crowd, (fake) => {
      const real = fake.machine.bind(fake);
      vi.spyOn(fake, 'machine').mockImplementation(async (...args: Parameters<typeof real>) => { await new Promise((r) => setTimeout(r, 50)); return real(...args); });
    });
    await screen.findByRole('list', { name: 'The cards' });
    expect(within(list()).getAllByRole('button')).toHaveLength(13);
    expect(notes().join(' ')).not.toMatch(/machine/u);
  });

  test('when the machine cannot be read, On sale narrows nothing and the page says so', async () => {
    open('?sale=1', crowd, (fake) => { vi.spyOn(fake, 'machine').mockRejectedValue(new Error('down')); });
    await screen.findByRole('list', { name: 'The cards' });
    await waitFor(() => expect(notes()).toContain('The machine can\'t be read right now, so On sale narrows nothing.'));
    expect(within(list()).getAllByRole('button')).toHaveLength(40);
    expect(screen.queryByText('No card matches.')).not.toBeInTheDocument();
    expect(list()).not.toHaveAttribute('aria-busy', 'true');
  });

  test('once the machine answers, On sale narrows to what it sells and the notes are gone', async () => {
    open('?sale=1');
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(13));
    expect(notes().join(' ')).not.toMatch(/machine/u);
  });
});

describe('a keystroke draws only what it changed', () => {
  test('a change of what was typed that leaves the shown cards as they were draws no card again', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(40));
    const input = screen.getByRole('searchbox', { name: 'Search the cards' });
    await userEvent.type(input, ' ');
    const before = drawn.count;
    await userEvent.type(input, ' ');
    expect(input).toHaveValue('  ');
    expect(drawn.count).toBe(before);
  });
});

describe('the open card and the shown list', () => {
  const go = (to: string) => act(() => { window.history.pushState(null, '', to); window.dispatchEvent(new PopStateEvent('popstate')); });

  test('a card left out of the shown list under the open dialog closes it for good, and it does not come back with the list', async () => {
    open();
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: /^Card 00,/u }));
    await screen.findByRole('dialog', { name: 'Card 00' });
    go('/guide/cards?q=zzzz');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    go('/guide/cards');
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(40));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a card opens with focus on Close, not on a control down its info', async () => {
    open();
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: /^Card 00,/u }));
    const dialog = await screen.findByRole('dialog', { name: 'Card 00' });
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }));
  });

  test('and the focus goes to the status line, not to the page\'s top', async () => {
    open();
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: /^Card 00,/u }));
    await screen.findByRole('dialog', { name: 'Card 00' });
    go('/guide/cards?q=zzzz');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.kb-cb-status')));
  });

  test('and that focus does not scroll the page to the status line', async () => {
    open();
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: /^Card 00,/u }));
    await screen.findByRole('dialog', { name: 'Card 00' });
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      go('/guide/cards?q=zzzz');
      await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.kb-cb-status')));
      const status = document.querySelector('.kb-cb-status');
      const calls = focus.mock.calls.filter((_, i) => focus.mock.contexts[i] === status);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.every((c) => (c[0] as FocusOptions | undefined)?.preventScroll === true)).toBe(true);
    } finally { focus.mockRestore(); }
  });
});

describe('the card dialog\'s price line', () => {
  const price = () => document.querySelector('.kb-vending-about-price')!.textContent;
  const openCard = async (name: string) => {
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: new RegExp(`^${name},`, 'u') }));
    return screen.findByRole('dialog', { name });
  };

  test('a card on sale says its price as the machine charges it', async () => {
    open();
    await openCard('Card 00');
    await waitFor(() => expect(price()).toBe('1.00 to buy'));
  });

  test('a card not on sale and held by a pack names the pack', async () => {
    open();
    await openCard('Card 01');
    await waitFor(() => expect(price()).toBe('Not on sale · in the Starter Pack'));
  });

  test('a card not on sale and in no pack says only that', async () => {
    open();
    await openCard('Card 02');
    await waitFor(() => expect(price()).toBe('Not on sale'));
  });

  test('a card out of print says so and names no pack', async () => {
    open();
    await openCard('Card 39');
    await waitFor(() => expect(price()).toBe('Out of print'));
  });

  test('its kicker is the card\'s kind and rarity, and it says where it stands in the shown list', async () => {
    open('?flavor=sweet');
    const dialog = await openCard('Card 01');
    expect(dialog).toHaveTextContent('Cast · Uncommon');
    expect(within(dialog).getByText('1 of 13')).toBeInTheDocument();
  });

  test('the dialog opens with the focus on Close, at the top of the sheet, never on a step button at its foot (which scrolls the face under the bar)', async () => {
    open();
    const dialog = await openCard('Card 00');
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  test('stepping to another card and shutting the dialog returns the focus to the card that opened it', async () => {
    open();
    const dialog = await openCard('Card 00');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next card' }));
    await screen.findByRole('dialog', { name: 'Card 01' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(list()).getByRole('button', { name: /^Card 00,/u })).toHaveFocus();
  });

  test('Close puts focus back on the card\'s button even when the press that opened it did not focus it', async () => {
    open();
    const card = await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: /^Card 00,/u });
    expect(card).not.toHaveFocus();
    fireEvent.click(card);
    const dialog = await screen.findByRole('dialog', { name: 'Card 00' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(card).toHaveFocus());
  });
});

describe('the phone board\'s row', () => {
  beforeEach(() => { phone(); });
  const caption = () => within(says() as HTMLElement).getByRole('heading', { level: 2 }).textContent;

  test('is the hand\'s swipe row: a list of cards that stand one swipe step apart', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    expect(list()).toHaveClass('kb-cb-row');
    expect(list().style.getPropertyValue('--kb-cb-step')).toBe(`${SWIPE_STEP}px`);
    expect(list().querySelectorAll('li')).toHaveLength(40);
  });

  test('draws the cards in view and two beyond, and no more, however many there are', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    const drawn = within(list()).getAllByRole('button');
    expect(drawn.length).toBeGreaterThan(3);
    expect(drawn.length).toBeLessThan(15);
    expect(drawn[0]).toHaveAccessibleName(/^Card 00,/u);
    expect(screen.queryByRole('button', { name: /^Card 30,/u })).not.toBeInTheDocument();
  });

  test('under the row, the middle card\'s name, its kicker and its summary', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    expect(caption()).toBe('Card 00');
    expect(says()).toHaveTextContent('Salty · Cast · Common');
    expect(says()).toHaveTextContent('What Card 00 does.');
  });

  test('the next and previous buttons and the slider turn the row', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    await userEvent.click(screen.getByRole('button', { name: 'Show the next card' }));
    await waitFor(() => expect(caption()).toBe('Card 01'));
    await userEvent.click(screen.getByRole('button', { name: 'Show the previous card' }));
    await waitFor(() => expect(caption()).toBe('Card 00'));
    const slider = screen.getByRole('slider', { name: 'Card in view' });
    expect(slider).toHaveAttribute('max', '39');
    fireEvent.change(slider, { target: { value: '25' } });
    await waitFor(() => expect(caption()).toBe('Card 25'));
    expect(screen.getByRole('button', { name: /^Card 25,/u })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Card 00,/u })).not.toBeInTheDocument();
  });

  test('the first card has no previous and the last no next', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    expect(screen.getByRole('button', { name: 'Show the previous card' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.change(screen.getByRole('slider'), { target: { value: '39' } });
    await waitFor(() => expect(caption()).toBe('Card 39'));
    expect(screen.getByRole('button', { name: 'Show the next card' })).toHaveAttribute('aria-disabled', 'true');
  });

  test('a scroll of the row brings the card it stands at to the middle', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    list().scrollLeft = SWIPE_STEP * 3;
    fireEvent.scroll(list());
    await waitFor(() => expect(caption()).toBe('Card 03'));
  });

  test('a press on a card that is not in the middle only brings it there; a press on the middle opens it', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    await userEvent.click(within(list()).getByRole('button', { name: /^Card 02,/u }));
    await waitFor(() => expect(caption()).toBe('Card 02'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(within(list()).getByRole('button', { name: /^Card 02,/u }));
    expect(await screen.findByRole('dialog', { name: 'Card 02' })).toBeInTheDocument();
  });

  test('Read the whole card opens the card in the middle, and stepping in the dialog turns the row', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    await userEvent.click(screen.getByRole('button', { name: 'Read the whole card' }));
    const dialog = await screen.findByRole('dialog', { name: 'Card 00' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next card' }));
    await screen.findByRole('dialog', { name: 'Card 01' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(caption()).toBe('Card 01');
  });

  test('the arrow keys on a card turn the row by one, and Home and End go to its ends', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    within(list()).getByRole('button', { name: /^Card 00,/u }).focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(caption()).toBe('Card 01'));
    await userEvent.keyboard('{End}');
    await waitFor(() => expect(caption()).toBe('Card 39'));
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(caption()).toBe('Card 38'));
    await userEvent.keyboard('{Home}');
    await waitFor(() => expect(caption()).toBe('Card 00'));
  });

  test('narrowing the list sends the row back to its first card', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    fireEvent.change(screen.getByRole('slider'), { target: { value: '20' } });
    await waitFor(() => expect(caption()).toBe('Card 20'));
    /* "card 2" keeps 13 cards, so the middle that stood at the 21st of 40 would clamp to the last of them, not to the first. */
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search the cards' }), 'card 2');
    await waitFor(() => expect(screen.getByRole('slider')).toHaveAttribute('max', '12'));
    expect(screen.getByRole('slider')).toHaveValue('0');
    expect(caption()).toBe('Card 02');
  });

  test('the cards drawn have their pose written, each at its distance from the middle', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    const at = (i: number) => list().querySelector<HTMLElement>(`li[data-kb-index="${i}"]`)!;
    const first = swipePose(0);
    const third = swipePose(3);
    expect(at(0).style.getPropertyValue('--kb-swipe-x')).toBe(`${first.x}px`);
    expect(at(0).style.getPropertyValue('--kb-swipe-scale')).toBe(String(first.scale));
    expect(at(3).style.getPropertyValue('--kb-swipe-x')).toBe(`${third.x}px`);
    expect(at(3).style.getPropertyValue('--kb-swipe-turn')).toBe(`${third.deg}deg`);
    /* A card that is not drawn is a place and nothing more. */
    expect(at(39).style.getPropertyValue('--kb-swipe-x')).toBe('');
    expect(at(39)).toHaveAttribute('aria-hidden', 'true');
    expect(at(0)).not.toHaveAttribute('aria-hidden');
  });

  test('with no card shown the row holds none and there is no slider, and the page says so', async () => {
    open('?q=zzzz');
    expect(await screen.findByText('No card matches.')).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(within(list()).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('the phone board\'s row, drawn and turned', () => {
  beforeEach(() => { phone(); });
  const caption = () => within(says() as HTMLElement).getByRole('heading', { level: 2 }).textContent;
  const at = (i: number) => list().querySelector<HTMLElement>(`li[data-kb-index="${i}"]`)!;
  const scrollTo = vi.fn();
  const had = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
  beforeEach(() => { scrollTo.mockClear(); Object.defineProperty(HTMLElement.prototype, 'scrollTo', { value: scrollTo, configurable: true, writable: true }); });
  afterEach(() => { if (had) Object.defineProperty(HTMLElement.prototype, 'scrollTo', had); else delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo; });

  test('its first draw is the cards in view, never every card', async () => {
    drawn.keys.clear();
    open();
    await screen.findByRole('list', { name: 'The cards' });
    expect(drawn.keys.has('c00')).toBe(true);
    expect(drawn.keys.has('c39')).toBe(false);
    expect(drawn.keys.size).toBeLessThan(15);
  });

  test('a wider row draws as many more cards as stand in it, measured when it is drawn and when the window resizes', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1320);
    try {
      drawn.keys.clear();
      open();
      await screen.findByRole('list', { name: 'The cards' });
      /* 1320px is 10 steps either side of the middle, and the row draws two beyond: cards 0 to 12. */
      await waitFor(() => expect(drawn.keys.has('c12')).toBe(true));
      expect(drawn.keys.has('c13')).toBe(false);
      width.mockReturnValue(1980);
      act(() => { window.dispatchEvent(new Event('resize')); });
      await waitFor(() => expect(drawn.keys.has('c17')).toBe(true));
      expect(drawn.keys.has('c18')).toBe(false);
    } finally {
      width.mockRestore();
    }
  });

  test('one card is in the middle, the ones before it lean left, the ones after it lean right, and a card not drawn leans neither way', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    expect(list().querySelectorAll('li[data-kb-middle]')).toHaveLength(1);
    expect(at(0)).toHaveAttribute('data-kb-middle');
    expect(at(0)).not.toHaveAttribute('data-kb-side');
    expect(at(1)).toHaveAttribute('data-kb-side', 'right');
    expect(at(1)).not.toHaveAttribute('data-kb-middle');
    fireEvent.change(screen.getByRole('slider'), { target: { value: '5' } });
    await waitFor(() => expect(caption()).toBe('Card 05'));
    expect(list().querySelectorAll('li[data-kb-middle]')).toHaveLength(1);
    expect(at(5)).toHaveAttribute('data-kb-middle');
    expect(at(5)).not.toHaveAttribute('data-kb-side');
    expect(at(4)).toHaveAttribute('data-kb-side', 'left');
    expect(at(6)).toHaveAttribute('data-kb-side', 'right');
    expect(at(39)).not.toHaveAttribute('data-kb-side');
  });

  test('a card that takes the focus (by a key or a reader) comes to the middle', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    act(() => { within(list()).getByRole('button', { name: /^Card 03,/u }).focus(); });
    await waitFor(() => expect(caption()).toBe('Card 03'));
  });

  test('the row is moved to the card a button names: eased for the next card, at once for a far one', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    await userEvent.click(screen.getByRole('button', { name: 'Show the next card' }));
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ left: SWIPE_STEP, behavior: 'smooth' }));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '25' } });
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ left: 25 * SWIPE_STEP, behavior: 'instant' }));
  });

  test('a scroll that stops between cards settles on the nearest one, and one that stops on a card is left alone', () => {
    open();
    return screen.findByRole('list', { name: 'The cards' }).then(() => {
      scrollTo.mockClear();
      list().scrollLeft = SWIPE_STEP * 2.4;
      fireEvent(list(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({ left: 2 * SWIPE_STEP, behavior: 'smooth' });
      scrollTo.mockClear();
      list().scrollLeft = SWIPE_STEP * 3;
      fireEvent(list(), new Event('scrollend'));
      expect(scrollTo).not.toHaveBeenCalled();
    });
  });

  test('a scroll past the last card leaves the middle where it was', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    list().scrollLeft = SWIPE_STEP * 100;
    fireEvent.scroll(list());
    await new Promise((r) => setTimeout(r, 60));
    expect(caption()).toBe('Card 00');
  });
});

describe('where the browser has view timelines, the phone\'s row poses like the hand\'s', () => {
  const made: { el: Element; cancel: ReturnType<typeof vi.fn> }[] = [];
  beforeEach(() => {
    phone();
    made.length = 0;
    (globalThis as { ViewTimeline?: unknown }).ViewTimeline = class { constructor(o: object) { Object.assign(this, o); } };
    (Element.prototype as { animate?: unknown }).animate = function (this: Element) { const a = { el: this, cancel: vi.fn() }; made.push(a); return a; };
  });
  afterEach(() => {
    delete (globalThis as { ViewTimeline?: unknown }).ViewTimeline;
    delete (Element.prototype as { animate?: unknown }).animate;
  });

  test('only the drawn cards are animated, none of the placeholders, and nothing is written as the row scrolls', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    const drawnCount = within(list()).getAllByRole('button').length;
    const live = made.filter((a) => a.cancel.mock.calls.length === 0);
    expect(live).toHaveLength(drawnCount);
    expect(live.length).toBeLessThan(15);
    expect(live.every((a) => (a.el as HTMLElement).dataset.kbIndex !== undefined && (a.el as HTMLElement).querySelector('button'))).toBe(true);
    expect(document.querySelector('[style*="--kb-swipe"]')).toBeNull();
  });

  test('when the drawn range moves the old animations end and the new range is animated', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    const before = [...made];
    fireEvent.change(screen.getByRole('slider'), { target: { value: '25' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /^Card 25,/u })).toBeInTheDocument());
    expect(before.every((a) => a.cancel.mock.calls.length === 1)).toBe(true);
    expect(made.length).toBeGreaterThan(before.length);
    expect(made.slice(before.length).some((a) => (a.el as HTMLElement).dataset.kbIndex === '25')).toBe(true);
  });
});

describe('signed out', () => {
  const visit = (query = '') => renderIn(buildWorld(undefined, crowd), <CardBrowser />, { instance: crowd, cards: manyUi as never, packs: packsUi as never, path: `/guide/cards${query}` });

  test('it is every card, with no sign-in prompt, and the title is the page\'s own', async () => {
    document.title = 'Some other page - Test';
    visit();
    await screen.findByRole('list', { name: 'The cards' });
    expect(within(list()).getAllByRole('button')).toHaveLength(40);
    expect(screen.queryByText(/The board is for players\./u)).toBeNull();
    expect(document.title).toBe('Cards - Test');
  });

  test('On sale narrows by the machine, and a card opens with what it does and its price', async () => {
    visit('?sale=1');
    await screen.findByRole('list', { name: 'The cards' });
    expect(within(list()).getAllByRole('button')).toHaveLength(13);
    await userEvent.click(screen.getByRole('button', { name: /^Card 03,/u }));
    const dialog = await screen.findByRole('dialog', { name: 'Card 03' });
    expect(dialog).toHaveTextContent('The words of Card 03.');
    expect(dialog).toHaveTextContent('1.00');
  });
});

describe('the page\'s place in the menu', () => {
  test('/guide/cards is on the Guide tab, at its second page', () => {
    const entries = menuEntries({ market: 'Market', vending: 'Vending', trading: 'Trading' }, false);
    const at = menuPlace(entries, '/guide/cards');
    expect(entries[at.entry]!.key).toBe('guide');
    expect(at.page).toBe(1);
    expect(menuPlace(entries, '/guide').page).toBe(0);
  });
});

describe('the look', () => {
  const css = readFileSync('engine/ui/guide/card-browser.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  test('the phone\'s row is a scrolling row with its own padding, so the first and the last card can stand in the middle', () => {
    expect(/\.kb-cb-row\s*\{[^}]*overflow-x:\s*auto/u.test(css)).toBe(true);
    expect(/\.kb-cb-row\s*\{[^}]*padding[^;]*50%/u.test(css)).toBe(true);
  });
  test('the row\'s overlap is derived from the step and the card\'s width, as the hand\'s is', () => {
    expect(/\.kb-cb-row > \.kb-cb-card \+ \.kb-cb-card\s*\{[^}]*margin-left:\s*calc\(var\(--kb-cb-step\) - var\(--kb-cb-card\)\)/u.test(css)).toBe(true);
  });
});

test('a dialog closed by a machine still being read gives focus to a line that says something, and no count of what is shown', async () => {
  open('', crowd, (fake) => { vi.spyOn(fake, 'machine').mockImplementation(() => new Promise(() => {})); });
  await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: /^Card 00,/u }));
  await screen.findByRole('dialog', { name: 'Card 00' });
  act(() => { window.history.pushState(null, '', '/guide/cards?sale=1'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.kb-cb-status')));
  expect(document.activeElement).toHaveTextContent('40 cards in all');
});
