import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { CardRules } from '../../rules/cards.ts';
import { menuEntries } from '../glass/menu.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { CardBrowser } from './CardBrowser.tsx';
import { Guide } from './Guide.tsx';
import { Vending } from '../vending/Vending.tsx';

/* Cards of the test's own: nothing here is any instance's card. Shown in name order: Drift, Ember, Frost, Gloom. */
const ok = { ok: true as const, value: undefined };
const rules = (over: Partial<CardRules> & Pick<CardRules, 'key' | 'name' | 'alignment' | 'rarity'>): CardRules => ({
  playPrice: () => 0, canApply: () => ok, validateConfig: (c) => ({ ok: true, value: c }), ...over,
});
const cards: CardRules[] = [
  rules({ key: 'ember', name: 'Ember', alignment: 'salty', rarity: 'common' }),
  rules({ key: 'frost', name: 'Frost', alignment: 'sweet', rarity: 'uncommon', play: 'use' }),
  rules({ key: 'gloom', name: 'Gloom', alignment: 'pepperoni', rarity: 'uncommon', play: 'set', retired: true }),
  rules({ key: 'drift', name: 'Drift', alignment: 'sweet', rarity: 'common', play: 'set' }),
];
const art = { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' };
const uis = [
  { key: 'ember', art: { ...art, tagline: 'Burn it.' }, summary: 'Burns a post.', lasts: () => 'Until it ends', effect: () => 'A Salty card. Burns a post to ash.' },
  { key: 'frost', art, summary: 'Chills a post.', lasts: () => 'Until it ends', effect: () => 'A Sweet card. Chills a post for a day.' },
  { key: 'gloom', art, summary: 'Darkens a post.', lasts: () => 'Until it ends', effect: () => 'A Pepperoni card. Darkens a post for good.' },
  { key: 'drift', art, summary: 'Moves a post.', lasts: () => 'Until it ends', effect: () => 'A Sweet card. Moves a post along.' },
];
/* Ember and Frost are on sale; Gloom and Drift have no slot. */
const shop = {
  ...testInstance, cards,
  machine: [{ item: { card: 'ember' }, availability: 'onSale' as const, price: 100 }, { item: { card: 'frost' }, availability: 'onSale' as const, price: 250 }],
};
const noRetired = { ...shop, cards: cards.filter((c) => c.retired !== true) };

/** The name of a card's button on the fan, as the glass says it (the face's name, tag and kind, its tagline, then its rarity). */
const label = (name: string, tag: string, kind: string, rarity: string, tagline?: string) => `${name}, ${tag}, ${kind}${tagline ? `. ${tagline}` : ''}, ${rarity} postcard`;
const EMBER = label('Ember', 'Salty', 'Cast', 'common', 'Burn it.');
const FROST = label('Frost', 'Sweet', 'Use', 'uncommon');
const GLOOM = `${label('Gloom', 'Pepperoni', 'Set', 'uncommon')}, out of print`;
const DRIFT = label('Drift', 'Sweet', 'Set', 'common');

function open(query = '', instance = shop) {
  const fake = buildWorld(undefined, instance);
  const account = fake.seed.account('ana');
  fake.seed.character(account, 'Pipewrench', 'heel');
  fake.signInAs(account);
  return renderIn(fake, <CardBrowser />, { instance, cards: uis, path: `/guide/cards${query}` });
}
const list = () => screen.getByRole('list', { name: 'The cards' });
const search = () => window.location.search;
const pressed = (group: string, name: string) => within(screen.getByRole('group', { name })).getByRole('button', { name: group }).getAttribute('aria-pressed');

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); });

describe('the Cards page', () => {
  test('its heading is Cards', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Cards' })).toBeInTheDocument();
  });

  test('lists one button per card, by name, each named as its fan face says it, out of print said after', async () => {
    open();
    await screen.findByRole('list', { name: 'The cards' });
    const buttons = within(list()).getAllByRole('button');
    expect(buttons).toHaveLength(4);
    for (const [i, want] of [DRIFT, EMBER, FROST, GLOOM].entries()) expect(within(list()).getByRole('button', { name: want })).toBe(buttons[i]);
  });

  test('says how many of the cards are shown', async () => {
    open();
    const status = async (text: string) => waitFor(() => expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain(text));
    await status('4 of 4 cards');
  });

  test('the search box holds the query\'s search, and the list is narrowed by it', async () => {
    open('?q=ember');
    expect(await screen.findByRole('textbox', { name: 'Search the cards' }).catch(() => screen.findByRole('searchbox', { name: 'Search the cards' }))).toHaveValue('ember');
    expect(within(list()).getAllByRole('button')).toHaveLength(1);
    within(list()).getByRole('button', { name: EMBER });
    await waitFor(() => expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain('1 of 4 cards'));
  });

  test('offers a group of buttons for flavor, kind and rarity, named as the faces say them', async () => {
    open();
    const flavor = await screen.findByRole('group', { name: 'Flavor' });
    expect(within(flavor).getAllByRole('button').map((b) => b.textContent).sort()).toEqual(['Pepperoni', 'Salty', 'Sweet']);
    const kind = screen.getByRole('group', { name: 'Type' });
    expect(within(kind).getAllByRole('button').map((b) => b.textContent).sort()).toEqual(['Cast', 'Set', 'Use']);
    const rarity = screen.getByRole('group', { name: 'Rarity' });
    expect(within(rarity).getAllByRole('button').map((b) => b.textContent).sort()).toEqual(['Common', 'Uncommon']);
    for (const b of [...within(flavor).getAllByRole('button'), ...within(kind).getAllByRole('button'), ...within(rarity).getAllByRole('button')]) {
      expect(b).toHaveAttribute('aria-pressed', 'false');
    }
    expect(screen.getByRole('button', { name: 'On sale' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('a group has no button for a flavor, kind or rarity no card has', async () => {
    const two = { ...shop, cards: cards.filter((c) => c.key === 'ember' || c.key === 'frost') };
    open('', two);
    const flavor = await screen.findByRole('group', { name: 'Flavor' });
    expect(within(flavor).getAllByRole('button').map((b) => b.textContent).sort()).toEqual(['Salty', 'Sweet']);
    expect(within(screen.getByRole('group', { name: 'Type' })).getAllByRole('button').map((b) => b.textContent).sort()).toEqual(['Cast', 'Use']);
  });

  test('offers Hide out of print when a card is retired, and not otherwise', async () => {
    const first = open();
    expect(await screen.findByRole('button', { name: 'Hide out of print' })).toHaveAttribute('aria-pressed', 'false');
    first.unmount();
    cleanup();
    open('', noRetired);
    await screen.findByRole('list', { name: 'The cards' });
    expect(screen.queryByRole('button', { name: 'Hide out of print' })).not.toBeInTheDocument();
  });

  test('a page opened at a query shows that finder: its chips are pressed and the list is narrowed', async () => {
    open('?flavor=sweet&kind=set&sale=1');
    await screen.findByRole('list', { name: 'The cards' });
    expect(pressed('Sweet', 'Flavor')).toBe('true');
    expect(pressed('Salty', 'Flavor')).toBe('false');
    expect(pressed('Set', 'Type')).toBe('true');
    expect(screen.getByRole('button', { name: 'On sale' })).toHaveAttribute('aria-pressed', 'true');
    // Sweet + Set + on sale: Drift is sweet and set but is not on sale.
    expect(screen.getByText('No card matches.')).toBeInTheDocument();
  });

  test('a page opened at a query of hidden out of print leaves the retired card out', async () => {
    open('?print=1');
    await screen.findByRole('list', { name: 'The cards' });
    expect(screen.getByRole('button', { name: 'Hide out of print' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(list()).queryByRole('button', { name: GLOOM })).not.toBeInTheDocument();
    expect(within(list()).getAllByRole('button')).toHaveLength(3);
  });

  test('typing in the search box narrows the list and writes the query in place of the address', async () => {
    open();
    const box = await screen.findByRole('textbox', { name: 'Search the cards' }).catch(() => screen.findByRole('searchbox', { name: 'Search the cards' }));
    const before = window.history.length;
    await userEvent.type(box, 'frost');
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(1));
    within(list()).getByRole('button', { name: FROST });
    await waitFor(() => expect(search()).toBe('?q=frost'));
    expect(window.location.pathname).toBe('/guide/cards');
    expect(window.history.length).toBe(before);
  });

  test('pressing a chip narrows the list, presses it and writes the query', async () => {
    open();
    const salty = within(await screen.findByRole('group', { name: 'Flavor' })).getByRole('button', { name: 'Salty' });
    await userEvent.click(salty);
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(1));
    within(list()).getByRole('button', { name: EMBER });
    expect(pressed('Salty', 'Flavor')).toBe('true');
    expect(search()).toBe('?flavor=salty');
    await userEvent.click(within(screen.getByRole('group', { name: 'Flavor' })).getByRole('button', { name: 'Sweet' }));
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(3));
    expect(search()).toBe('?flavor=sweet,salty');
    await userEvent.click(within(screen.getByRole('group', { name: 'Flavor' })).getByRole('button', { name: 'Salty' }));
    await userEvent.click(within(screen.getByRole('group', { name: 'Flavor' })).getByRole('button', { name: 'Sweet' }));
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(4));
    expect(search()).toBe('');
  });

  test('On sale narrows to the cards the machine sells now, and writes sale=1', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'On sale' }));
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(2));
    within(list()).getByRole('button', { name: EMBER });
    within(list()).getByRole('button', { name: FROST });
    expect(search()).toBe('?sale=1');
  });

  test('Hide out of print leaves out the retired card, and writes print=1', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Hide out of print' }));
    await waitFor(() => expect(within(list()).getAllByRole('button')).toHaveLength(3));
    expect(within(list()).queryByRole('button', { name: GLOOM })).not.toBeInTheDocument();
    expect(search()).toBe('?print=1');
  });

  test('says how many are shown of all the cards after a chip narrows them', async () => {
    open('?flavor=sweet');
    await waitFor(() => expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain('2 of 4 cards'));
  });

  test('with no card shown, says so and offers Show every card, which shows every card and empties the query', async () => {
    open('?q=zzzzzz');
    expect(await screen.findByText('No card matches.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show every card' }));
    await waitFor(() => expect(screen.queryByText('No card matches.')).not.toBeInTheDocument());
    expect(within(list()).getAllByRole('button')).toHaveLength(4);
    expect(search()).toBe('');
  });
});

describe('the card dialog on the Cards page', () => {
  test('opens a dialog named by the card, holding its words, when the card is pressed', async () => {
    open();
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: EMBER }));
    const dialog = await screen.findByRole('dialog', { name: 'Ember' });
    expect(dialog).toHaveTextContent('A Salty card. Burns a post to ash.');
  });

  test('Next card and Previous card move to the neighbor in the shown list', async () => {
    open();
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: EMBER }));
    const dialog = await screen.findByRole('dialog', { name: 'Ember' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next card' }));
    expect(await screen.findByRole('dialog', { name: 'Frost' })).toHaveTextContent('A Sweet card. Chills a post for a day.');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Previous card' }));
    expect(await screen.findByRole('dialog', { name: 'Ember' })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Previous card' }));
    expect(await screen.findByRole('dialog', { name: 'Drift' })).toBeInTheDocument();
  });

  test('the neighbor is the next card of the shown list, not of every card', async () => {
    open('?flavor=sweet');
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: DRIFT }));
    const dialog = await screen.findByRole('dialog', { name: 'Drift' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next card' }));
    expect(await screen.findByRole('dialog', { name: 'Frost' })).toBeInTheDocument();
  });

  test('has no way past the ends of the shown list', async () => {
    open();
    await userEvent.click(await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: DRIFT }));
    const first = await screen.findByRole('dialog', { name: 'Drift' });
    const previous = within(first).queryByRole('button', { name: 'Previous card' });
    if (previous) expect(previous).toHaveAttribute('aria-disabled', 'true');
    expect(within(first).getByRole('button', { name: 'Next card' })).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(within(first).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await userEvent.click(within(list()).getByRole('button', { name: GLOOM }));
    const last = await screen.findByRole('dialog', { name: 'Gloom' });
    const next = within(last).queryByRole('button', { name: 'Next card' });
    if (next) expect(next).toHaveAttribute('aria-disabled', 'true');
    expect(within(last).getByRole('button', { name: 'Previous card' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('Escape shuts it, and the focus returns to the card\'s button', async () => {
    open();
    const button = await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: EMBER });
    await userEvent.click(button);
    await screen.findByRole('dialog', { name: 'Ember' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  test('Close shuts it, and the focus returns to the card\'s button', async () => {
    open();
    const button = await within(await screen.findByRole('list', { name: 'The cards' })).findByRole('button', { name: FROST });
    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Frost' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });
});

describe('the menu', () => {
  const names = { market: 'Market', vending: 'Vending', trading: 'Trading' };
  const guide = () => menuEntries(names, false).find((e) => e.key === 'guide')!;

  test('the Guide entry has two pages, the Strategy Guide and the Cards', () => {
    expect(guide().pages).toEqual([{ key: 'guide', label: 'Strategy Guide', to: '/guide' }, { key: 'cards', label: 'Cards', to: '/guide/cards' }]);
  });

  test('[holds] the Guide entry still goes to /guide', () => {
    expect(guide().to).toBe('/guide');
  });
});

describe('the guide\'s door', () => {
  test('the cards marker shows a link to the Cards page, and no table of the cards', async () => {
    const fake = buildWorld(undefined, shop);
    renderIn(fake, <Guide />, { instance: shop, cards: uis, path: '/guide', guide: { markdown: '## Cards\n\n<!-- kayfabb:cards -->', hints: { face: 'f', heel: 'h' } } });
    const link = await screen.findByRole('link', { name: 'Browse the cards' });
    expect(link.getAttribute('href')).toBe('/guide/cards');
    expect(screen.queryByRole('table', { name: 'The cards' })).not.toBeInTheDocument();
  });
});

describe('the Vending Machine\'s link', () => {
  test('links to every card', async () => {
    const fake = buildWorld(undefined, shop);
    const account = fake.seed.account('ana');
    fake.seed.character(account, 'Pipewrench', 'heel');
    fake.seed.wallet(account, 300);
    fake.signInAs(account);
    renderIn(fake, <Vending />, { instance: shop, cards: uis, path: '/vending' });
    const link = await screen.findByRole('link', { name: 'Every card' });
    expect(link.getAttribute('href')).toBe('/guide/cards');
  });
});
