/**
 * The composer (the Trading Post plan, Task 7; its design, section 7; the look plan, Task 5): a tray of tiles of only what can be offered, a worn gear's free count with a way to the dress-up page, the plain sentence with the
 * expiry date, the wants as lines with a stepper each, Post offer held off with its reason (the rules' own words, the cap's), and the offer that goes out.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { shortDate } from '../postbit/dates.ts';
import { renderIn } from '../test-world.tsx';
import { FACES, PACKS, players, type Players } from './test-trading.tsx';
import { packLabels } from './names.tsx';
import { PostOffer } from './PostOffer.tsx';

beforeEach(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
afterEach(() => { cleanup(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

function compose(p: Players, props: { readonly open?: number; readonly openMost?: number | null; readonly onPosted?: () => void; readonly onClose?: () => void } = {}) {
  return renderIn(p.fake, <PostOffer open={props.open ?? 0} openMost={props.openMost === undefined ? 5 : props.openMost} onClose={props.onClose ?? (() => {})} onPosted={props.onPosted ?? (() => {})} />, { instance: p.instance, cards: FACES, packs: PACKS as never });
}
const dialog = () => screen.findByRole('dialog', { name: 'Post an offer' });
const post = (d: HTMLElement) => within(d).getByRole('button', { name: 'Post offer' });
const hand = async (d: HTMLElement) => { await within(d).findByRole('textbox', { name: 'Whoops!' }); return d; };
/** Types a count into a stepper's field, replacing what it holds. */
const typeCount = async (d: HTMLElement, name: string, n: string) => {
  const field = within(d).getByRole('textbox', { name });
  await userEvent.clear(field);
  await userEvent.type(field, n);
  return field;
};
const tile = (d: HTMLElement, name: string) => within(d).getByRole('group', { name }).closest('li')!;

describe('the tray', () => {
  test('lists only what can be offered: a kept card, a card not held and a gear with no free copy are not in it, and each kind is under its own heading', async () => {
    const p = players({ ana: { whoops: 6, stick: 4, keeper: 2 } });
    p.fake.seed.gear(p.ana, { band: 3, tall: 1 });
    const mask = (await p.fake.myCharacters())[0]!.id;
    expect((await p.fake.setOutfit(mask, [
      { gear: 'band', x: 0.5, y: 0.5, w: 1, turn: 0, layer: 0, view: null },
      { gear: 'tall', x: 0.5, y: 0.5, w: 1, turn: 0, layer: 1, view: null },
    ])).ok).toBe(true);
    compose(p);
    const d = await hand(await dialog());
    const gives = within(within(d).getByRole('group', { name: 'You give' }));
    expect(gives.getByRole('heading', { name: 'Cards' })).toBeInTheDocument();
    expect(gives.getByRole('heading', { name: 'Gear' })).toBeInTheDocument();
    expect(gives.queryByRole('heading', { name: 'Sealed packs' })).toBeNull();
    expect(gives.getByText('6 in hand')).toBeInTheDocument();
    expect(gives.getByText('4 in hand')).toBeInTheDocument();
    expect(gives.queryByText('Keeper')).toBeNull();
    expect(gives.queryByText('Hush')).toBeNull();
    /* A gear whose every copy is worn is on a tile with none free, the way to dress-up, and nothing to offer. */
    expect(gives.queryByRole('group', { name: 'Tall Hat' })).toBeNull();
    expect(gives.getByText('Tall Hat')).toBeInTheDocument();
    expect(gives.getAllByText('0 free')).toHaveLength(1);
    expect(gives.getAllByText('1 worn')).toHaveLength(2);
    expect(gives.getByText('2 free')).toBeInTheDocument();
    expect(gives.getByRole('textbox', { name: 'Headband' })).toHaveAccessibleDescription('2 free');
    expect(gives.getByRole('textbox', { name: 'Whoops!' })).toHaveAccessibleDescription('6 in hand');
    expect(gives.getAllByRole('link', { name: 'Dress-up page' })).toHaveLength(2);
    expect(gives.getAllByRole('link', { name: 'Dress-up page' })[0]).toHaveAttribute('href', '/wardrobe');
    /* The most is what is held: the plus is off there, and the field says what was typed. */
    await userEvent.click(gives.getByRole('button', { name: 'One more Headband' }));
    await userEvent.click(gives.getByRole('button', { name: 'One more Headband' }));
    expect(gives.getByRole('textbox', { name: 'Headband' })).toHaveValue('2');
    expect(gives.getByRole('button', { name: 'One more Headband' })).toHaveAttribute('aria-disabled', 'true');
  });

  test('a tile with a count above zero is lit, and the half\'s head repeats what is chosen in words', async () => {
    const p = players({ ana: { whoops: 6, stick: 4 } });
    compose(p);
    const d = await hand(await dialog());
    expect(tile(d, 'Whoops!')).not.toHaveAttribute('data-kb-lit');
    await userEvent.click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    await userEvent.click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    await userEvent.click(within(d).getByRole('button', { name: 'One more Stick Around' }));
    expect(tile(d, 'Whoops!')).toHaveAttribute('data-kb-lit');
    expect(tile(d, 'Stick Around')).toHaveAttribute('data-kb-lit');
    expect(within(d).getByText('2 Whoops!, 1 Stick Around')).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'One fewer Stick Around' }));
    expect(tile(d, 'Stick Around')).not.toHaveAttribute('data-kb-lit');
  });

  test('a sealed pack is a tile with a checkbox in the stepper\'s place, offered one at a time, by its kind and the month it was bought', async () => {
    const p = players();
    expect((await p.fake.createCharacter('Zed', 'face')).ok).toBe(true);
    compose(p);
    const d = await dialog();
    const box = await within(d).findByRole('checkbox', { name: /^Starter Pack, bought [A-Z][a-z]{2} \d+$/u });
    expect(within(d).getByRole('heading', { name: 'Sealed packs' })).toBeInTheDocument();
    expect(box.closest('li')).not.toHaveAttribute('data-kb-lit');
    await userEvent.click(box);
    expect(box).toBeChecked();
    expect(box.closest('li')).toHaveAttribute('data-kb-lit');
  });
});

describe('the tray, in its other states', () => {
  test('"You hold nothing you can offer." is said only when nothing at all is held', async () => {
    const p = players({ ana: {} });
    p.fake.seed.gear(p.ana, { tall: 1 });
    const mask = (await p.fake.myCharacters())[0]!.id;
    expect((await p.fake.setOutfit(mask, [{ gear: 'tall', x: 0.5, y: 0.5, w: 1, turn: 0, layer: 0, view: null }])).ok).toBe(true);
    compose(p);
    const d = await dialog();
    expect(await within(d).findByText('1 worn')).toBeInTheDocument();
    expect(within(d).queryByText('You hold nothing you can offer.')).toBeNull();
  });

  test('two packs of one kind bought on one day are told apart by an ordinal, and a pack of another day by its day alone', () => {
    const labels = packLabels([
      { pack: 'a', kind: 'starter', at: '2026-11-05T09:00:00Z' },
      { pack: 'b', kind: 'starter', at: '2026-11-05T17:00:00Z' },
      { pack: 'c', kind: 'starter', at: '2026-11-06T09:00:00Z' },
    ], () => 'Starter Pack');
    expect(labels.get('a')).toMatch(/^Starter Pack, bought Nov \d+ \(1 of 2\)$/u);
    expect(labels.get('b')).toMatch(/\(2 of 2\)$/u);
    expect(labels.get('c')).toMatch(/^Starter Pack, bought Nov \d+$/u);
  });

  test('a pack received by trade is named by the month it was bought and as from a trade, never as bought by the player on a day (0486)', () => {
    const labels = packLabels([
      { pack: 'a', kind: 'starter', at: '2026-03-01T00:00:00+00:00', traded: true },
      { pack: 'b', kind: 'starter', at: '2026-03-01T00:00:00+00:00', traded: true },
      { pack: 'c', kind: 'starter', at: '2026-03-01T00:00:00+00:00' },
    ], () => 'Starter Pack');
    expect(labels.get('a')).toBe('Starter Pack (Mar 2026), from a trade (1 of 2)');
    expect(labels.get('b')).toBe('Starter Pack (Mar 2026), from a trade (2 of 2)');
    expect(labels.get('c')).toMatch(/^Starter Pack, bought (Feb 28|Mar 1)$/u);
  });

  test('removing a want line moves focus to the next line, or to Add an item where it was the last', async () => {
    const p = players();
    compose(p);
    const d = await hand(await dialog());
    await userEvent.click(within(d).getByRole('button', { name: 'Add an item' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Add an item' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Remove line 1' }));
    await waitFor(() => expect(within(d).getByRole('combobox', { name: 'Item, line 1' })).toHaveFocus());
    await userEvent.click(within(d).getByRole('button', { name: 'Remove line 2' }));
    await waitFor(() => expect(within(d).getByRole('button', { name: 'Add an item' })).toHaveFocus());
  });

  test('a want line is a stepper, a remove button named for the line, and pickers; the half\'s head says how many lines of the most are used', async () => {
    const p = players();
    compose(p);
    const d = await hand(await dialog());
    const wants = within(within(d).getByRole('group', { name: 'You want' }));
    /* Only a line that is made counts toward the head's tally; a blank line is not one yet, though the cap counts it (the ninth is refused below). */
    expect(wants.getByText('0 of 8 lines')).toBeInTheDocument();
    expect(wants.queryByRole('button', { name: 'Remove line 1' })).toBeNull();
    await userEvent.click(wants.getByRole('button', { name: 'Add “any of…”' }));
    expect(wants.getByText('1 of 8 lines')).toBeInTheDocument();
    expect(wants.getByText('the taker picks which')).toBeInTheDocument();
    expect(wants.getByRole('group', { name: 'How many, line 2' })).toBeInTheDocument();
    expect(wants.getByRole('button', { name: 'Remove any 1 card' })).toBeInTheDocument();
    expect(wants.getByRole('combobox', { name: 'Kind of thing, line 2' })).toBeInTheDocument();
    expect(wants.getByRole('combobox', { name: 'Alignment, line 2' })).toBeInTheDocument();
    await userEvent.selectOptions(wants.getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await userEvent.click(wants.getByRole('button', { name: 'One more Stick Around' }));
    expect(wants.getByRole('textbox', { name: 'How many, line 1' })).toHaveValue('2');
    expect(wants.getByText('2 of 8 lines')).toBeInTheDocument();
  });

  test('a line that is made reads as its name, a button that opens its pickers in place; choosing, or Escape, closes them with focus back on the name', async () => {
    const p = players();
    const closed = vi.fn();
    compose(p, { onClose: closed });
    const d = await hand(await dialog());
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(within(d).queryByRole('combobox', { name: 'Item, line 1' })).toBeNull();
    const name = within(d).getByRole('button', { name: /^Stick Around/u });
    await waitFor(() => expect(name).toHaveFocus());
    expect(within(d).getByRole('group', { name: 'How many, line 1' })).toBeInTheDocument();
    await userEvent.click(name);
    const picker = within(d).getByRole('combobox', { name: 'Item, line 1' });
    await waitFor(() => expect(picker).toHaveFocus());
    expect(within(d).getByRole('group', { name: 'How many, line 1' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(closed).not.toHaveBeenCalled();
    expect(within(d).queryByRole('combobox', { name: 'Item, line 1' })).toBeNull();
    await waitFor(() => expect(within(d).getByRole('button', { name: /^Stick Around/u })).toHaveFocus());
    await userEvent.click(within(d).getByRole('button', { name: /^Stick Around/u }));
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Whoops!');
    await waitFor(() => expect(within(d).getByRole('button', { name: /^Whoops!/u })).toHaveFocus());
  });

  test('a group line reads as its words with "the taker picks which" under it, and its pickers close with Done or Escape; a blank item line keeps its picker, and Escape there closes the dialog', async () => {
    const p = players();
    const closed = vi.fn();
    compose(p, { onClose: closed });
    const d = await hand(await dialog());
    await userEvent.click(within(d).getByRole('button', { name: 'Add “any of…”' }));
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Alignment, line 2' }), 'Sweet');
    expect(within(d).getByRole('combobox', { name: 'Alignment, line 2' })).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'Done, line 2' }));
    const name = within(d).getByRole('button', { name: /^Sweet card/u });
    await waitFor(() => expect(name).toHaveFocus());
    expect(within(d).getByText('the taker picks which')).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'One more Sweet card' }));
    expect(within(d).getByRole('button', { name: 'Remove any 2 Sweet cards' })).toBeInTheDocument();
    await userEvent.click(name);
    await waitFor(() => expect(within(d).getByRole('combobox', { name: 'Kind of thing, line 2' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    expect(closed).not.toHaveBeenCalled();
    expect(within(d).queryByRole('combobox', { name: 'Kind of thing, line 2' })).toBeNull();
    within(d).getByRole('combobox', { name: 'Item, line 1' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(closed).toHaveBeenCalledTimes(1);
  });

  test('Escape on a made line\'s closed name is the dialog\'s: it closes', async () => {
    const p = players();
    const closed = vi.fn();
    compose(p, { onClose: closed });
    const d = await hand(await dialog());
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    const name = within(d).getByRole('button', { name: /^Stick Around/u });
    await waitFor(() => expect(name).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    expect(closed).toHaveBeenCalledTimes(1);
  });

  test('a made exact line is removed by its words: "Remove Stick Around"', async () => {
    const p = players();
    compose(p);
    const d = await hand(await dialog());
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await userEvent.click(within(d).getByRole('button', { name: 'Add an item' }));
    expect(within(d).getByRole('button', { name: 'Remove Stick Around' })).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Remove line 2' })).toBeInTheDocument();
  });

  test('while the hand is read, Post offer says why it is off, and a count above what is held is told in words and left as typed', async () => {
    const p = players({ ana: { whoops: 6 } });
    compose(p);
    const d = await dialog();
    expect(post(d)).toHaveAccessibleDescription('Looking at what you hold.');
    await hand(d);
    const field = await typeCount(d, 'Whoops!', '9');
    expect(field).toHaveValue('9');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    expect(post(d)).toHaveAccessibleDescription('You typed 9 Whoops!, but you hold 6.');
  });
});

describe('a count that is not a whole number', () => {
  test('is told in words, left as typed, and Post offer stays off', async () => {
    const p = players({ ana: { whoops: 6 } });
    compose(p);
    const d = await hand(await dialog());
    const field = await typeCount(d, 'Whoops!', '1.5');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(field).toHaveValue('1.5');
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    expect(post(d)).toHaveAccessibleDescription('For Whoops!, counts are whole numbers from 0; you typed 1.5.');
  });
});

describe('a negative count to give', () => {
  test('is told in words, left as typed, and Post offer stays off, never dropped without a word', async () => {
    const p = players({ ana: { whoops: 6 } });
    compose(p);
    const d = await hand(await dialog());
    const field = await typeCount(d, 'Whoops!', '-1');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(field).toHaveValue('-1');
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    expect(post(d)).toHaveAccessibleDescription('For Whoops!, counts are whole numbers from 0; you typed -1.');
  });

  test('to ask for is told from 1, the line\'s least, and Post offer stays off', async () => {
    const p = players({ ana: { whoops: 6 } });
    compose(p);
    const d = await hand(await dialog());
    await typeCount(d, 'Whoops!', '1');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    const field = within(d).getByRole('textbox', { name: 'How many, line 1' });
    await userEvent.clear(field);
    await userEvent.type(field, '-1');
    expect(field).toHaveValue('-1');
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    expect(post(d)).toHaveAccessibleDescription('For line 1, counts are whole numbers from 1; you typed -1.');
  });
});

describe('the plain sentence', () => {
  test('says what leaves the hand, how it comes back, and the date the offer expires', async () => {
    const p = players();
    compose(p);
    const d = await dialog();
    const ends = shortDate(new Date(p.fake.now() + 168 * 3_600_000).toISOString());
    expect(within(d).getByText(`What you give leaves your hand now. It comes back if you withdraw the offer, or when it expires on ${ends}.`)).toBeInTheDocument();
  });
});

describe('Post offer', () => {
  test('is off, with the rules\' reason beside it, until there is something on each side', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    compose(p);
    const d = await hand(await dialog());
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(post(d)).toHaveAccessibleDescription('Add at least one thing to give.'));
    await userEvent.click(post(d));
    expect(posted).not.toHaveBeenCalled();
    await userEvent.click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    await userEvent.click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    expect(post(d)).toHaveAccessibleDescription('Ask for at least one thing.');
  });

  test('an exact item and a count, then Post offer: the offer goes out as the rules shape it, and the composer says it was posted', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    const done = vi.fn();
    compose(p, { onPosted: done });
    const d = await hand(await dialog());
    await typeCount(d, 'Whoops!', '2');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(post(d)).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(post(d));
    await waitFor(() => expect(posted).toHaveBeenCalledTimes(1));
    expect(posted).toHaveBeenCalledWith([{ item: 'card', card: 'whoops', n: 2 }], [{ exact: { item: 'card', card: 'stick' }, n: 1 }]);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect((await p.fake.myCards()).find((c) => c.card === 'whoops')?.held).toBe(4);
  });

  test('a group line: any N of a kind of card, chosen by its alignment, its count stepped', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    compose(p);
    const d = await hand(await dialog());
    await userEvent.click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Add “any of…”' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Remove line 1' }));
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Alignment, line 1' }), 'Sweet');
    await userEvent.click(within(d).getByRole('button', { name: 'One more Sweet card' }));
    await userEvent.click(within(d).getByRole('button', { name: 'One more Sweet card' }));
    expect(within(d).getByRole('textbox', { name: 'How many, line 1' })).toHaveValue('3');
    await userEvent.click(post(d));
    await waitFor(() => expect(posted).toHaveBeenCalledWith([{ item: 'card', card: 'whoops', n: 1 }], [{ group: { item: 'card', alignment: 'sweet' }, n: 3 }]));
  });

  test('at the cap it refuses in words, and asks the database nothing', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    compose(p, { open: 5, openMost: 5 });
    const d = await hand(await dialog());
    await userEvent.click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    expect(post(d)).toHaveAccessibleDescription('You have 5 of 5 offers open. Withdraw one on the Mine tab, or wait for one to end.');
    await userEvent.click(post(d));
    expect(posted).not.toHaveBeenCalled();
  });

  test('a refusal from the database is said where Post offer is, and the composer stays open with what was typed', async () => {
    const p = players();
    vi.spyOn(p.fake, 'postOffer').mockResolvedValueOnce({ ok: false, error: 'You have 5 open offers; withdraw one or wait for one to end.' });
    const done = vi.fn();
    compose(p, { onPosted: done });
    const d = await hand(await dialog());
    await typeCount(d, 'Whoops!', '2');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await userEvent.click(post(d));
    expect(await within(d).findByRole('alert')).toHaveTextContent('You have 5 open offers; withdraw one or wait for one to end.');
    expect(within(d).getByRole('textbox', { name: 'Whoops!' })).toHaveValue('2');
    expect(done).not.toHaveBeenCalled();
  });

  test('a lost answer says the offer may be posted, and to look at Mine before trying again', async () => {
    const p = players();
    vi.spyOn(p.fake, 'postOffer').mockResolvedValueOnce({ ok: false, error: 'no answer came back', uncertain: true });
    compose(p);
    const d = await hand(await dialog());
    await typeCount(d, 'Whoops!', '2');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await userEvent.click(post(d));
    expect(await within(d).findByRole('alert')).toHaveTextContent('No answer came back, so the offer may have been posted. Look at the Mine tab before you try again.');
  });

  test('a ninth line is refused for what the settings hold: both Add buttons are off, with the reason', async () => {
    const p = players();
    compose(p);
    const d = await hand(await dialog());
    const add = () => within(d).getByRole('button', { name: 'Add an item' });
    const any = () => within(d).getByRole('button', { name: 'Add “any of…”' });
    for (let i = 0; i < 7; i++) await userEvent.click(add());
    expect(within(d).getAllByRole('combobox', { name: /^Item, line/u })).toHaveLength(8);
    expect(add()).toHaveAttribute('aria-disabled', 'true');
    expect(any()).toHaveAttribute('aria-disabled', 'true');
    expect(add()).toHaveAccessibleDescription('An offer asks for at most 8 lines.');
    await userEvent.click(any());
    expect(within(d).getAllByRole('combobox', { name: /^Item, line/u })).toHaveLength(8);
    await userEvent.click(within(d).getByRole('button', { name: 'Remove line 8' }));
    expect(add()).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('can be posted with the keyboard alone: a stepper by its arrows, a picker by its keys, then Post offer', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    compose(p);
    const d = await hand(await dialog());
    within(d).getByRole('textbox', { name: 'Whoops!' }).focus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    const item = within(d).getByRole('combobox', { name: 'Item, line 1' });
    item.focus();
    await userEvent.selectOptions(item, 'Stick Around');
    within(d).getByRole('textbox', { name: 'How many, line 1' }).focus();
    await userEvent.keyboard('{ArrowUp}');
    post(d).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(posted).toHaveBeenCalledWith([{ item: 'card', card: 'whoops', n: 2 }], [{ exact: { item: 'card', card: 'stick' }, n: 2 }]));
  });
});

describe('the dialogs\' stylesheet', () => {
  const css = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'trading.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  test('says "N in hand" in the label size, in a tile and in a Take pick', () => {
    expect(css).toMatch(/\.kb-trade-tile \.kb-trade-held[^{]*\.kb-take-pick \.kb-trade-held[^{]*\{[^}]*font-size: var\(--kb-glass-type-label-size\)/u);
  });
  test('draws a dimmed thing at the glass\'s one dim opacity', () => {
    expect(css).toMatch(/\.kb-trade-art\[data-kb-blank\] \{[^}]*opacity: var\(--kb-glass-dim-opacity\)/u);
  });
  test('keeps a short line\'s Salty rule even where it is the last block', () => {
    expect(css).not.toMatch(/\.kb-take-line\[data-kb-short\]:last-child/u);
    expect(css).toMatch(/\.kb-take-line:last-child:not\(\[data-kb-short\]\)/u);
  });
});
