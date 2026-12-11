/**
 * The composer (the Trading Post plan, Task 7; its design, section 7): a tray of only what can be offered, a worn gear's unworn count with a way to the dress-up page, the plain sentence with the expiry date, the
 * wants as lines, Post held off with its reason (the rules' own words, the cap's), and the offer that goes out.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
const post = (d: HTMLElement) => within(d).getByRole('button', { name: 'Post' });
const hand = async (d: HTMLElement) => { await within(d).findByRole('spinbutton', { name: 'Whoops!' }); return d; };

describe('the tray', () => {
  test('lists only what can be offered: a kept card, a card not held and a gear with no free copy are not in it', async () => {
    const p = players({ ana: { whoops: 6, stick: 4, keeper: 2 } });
    p.fake.seed.gear(p.ana, { band: 3, tall: 1 });
    const mask = (await p.fake.myCharacters())[0]!.id;
    expect((await p.fake.setOutfit(mask, [
      { gear: 'band', x: 0.5, y: 0.5, w: 1, turn: 0, layer: 0, view: null },
      { gear: 'tall', x: 0.5, y: 0.5, w: 1, turn: 0, layer: 1, view: null },
    ])).ok).toBe(true);
    compose(p);
    const d = await hand(await dialog());
    const gives = within(within(d).getByRole('group', { name: 'Gives' }));
    expect(gives.getByRole('spinbutton', { name: 'Whoops!' })).toHaveAttribute('max', '6');
    expect(gives.getByRole('spinbutton', { name: 'Stick Around' })).toHaveAttribute('max', '4');
    expect(gives.queryByText('Keeper')).toBeNull();
    expect(gives.queryByText('Hush')).toBeNull();
    /* A gear whose every copy is worn is listed with none free, the way to dress-up, and nothing to offer. */
    expect(gives.queryByRole('spinbutton', { name: 'Tall Hat' })).toBeNull();
    expect(gives.getByText('Tall Hat')).toBeInTheDocument();
    expect(gives.getByText('0 free, 1 worn')).toBeInTheDocument();
    expect(gives.getAllByRole('link', { name: 'Dress-up page' })).toHaveLength(2);
    const band = gives.getByRole('spinbutton', { name: 'Headband' });
    expect(band).toHaveAttribute('max', '2');
    expect(band).toHaveAccessibleDescription('2 free, 1 worn');
    expect(gives.getAllByRole('link', { name: 'Dress-up page' })[0]).toHaveAttribute('href', '/wardrobe');
  });

  test('a sealed pack is offered one at a time, by its kind and the month it was bought', async () => {
    const p = players();
    expect((await p.fake.createCharacter('Zed', 'face')).ok).toBe(true);
    compose(p);
    const d = await dialog();
    const box = await within(d).findByRole('checkbox', { name: /^Starter Pack, bought [A-Z][a-z]{2} \d+$/u });
    await userEvent.click(box);
    expect(box).toBeChecked();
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
    expect(await within(d).findByText('0 free, 1 worn')).toBeInTheDocument();
    expect(within(d).queryByText('You hold nothing you can offer.')).toBeNull();
  });

  test('two packs of one kind bought on one day are told apart by an ordinal, and a pack of another day by its day alone', () => {
    const labels = packLabels([
      { id: 'a', kind: 'starter', boughtAt: '2026-11-05T09:00:00Z' },
      { id: 'b', kind: 'starter', boughtAt: '2026-11-05T17:00:00Z' },
      { id: 'c', kind: 'starter', boughtAt: '2026-11-06T09:00:00Z' },
    ], () => 'Starter Pack');
    expect(labels.get('a')).toMatch(/^Starter Pack, bought Nov \d+ \(1 of 2\)$/u);
    expect(labels.get('b')).toMatch(/\(2 of 2\)$/u);
    expect(labels.get('c')).toMatch(/^Starter Pack, bought Nov \d+$/u);
  });

  test('removing a want line moves focus to the next line, or to Add a line where it was the last', async () => {
    const p = players();
    compose(p);
    const d = await hand(await dialog());
    await userEvent.click(within(d).getByRole('button', { name: 'Add a line' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Add a line' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Remove line 1' }));
    await waitFor(() => expect(within(d).getByRole('combobox', { name: 'Ask for, line 1' })).toHaveFocus());
    await userEvent.click(within(d).getByRole('button', { name: 'Remove line 2' }));
    await waitFor(() => expect(within(d).getByRole('button', { name: 'Add a line' })).toHaveFocus());
  });

  test('while the hand is read, Post says why it is off, and a count above what is held is told in words and left as typed', async () => {
    const p = players({ ana: { whoops: 6 } });
    compose(p);
    const d = await dialog();
    expect(post(d)).toHaveAccessibleDescription('Looking at what you hold.');
    await hand(d);
    const count = within(d).getByRole('spinbutton', { name: 'Whoops!' });
    await userEvent.type(count, '9');
    expect(count).toHaveValue(9);
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    expect(post(d)).toHaveAccessibleDescription('You typed 9 Whoops!, but you hold 6.');
  });
});

describe('a count that is not a whole number', () => {
  test('is told in words, left as typed, and Post stays off', async () => {
    const p = players({ ana: { whoops: 6 } });
    compose(p);
    const d = await hand(await dialog());
    const count = within(d).getByRole('spinbutton', { name: 'Whoops!' });
    await userEvent.type(count, '1.5');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(count).toHaveValue(1.5);
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    expect(post(d)).toHaveAccessibleDescription('For Whoops!, counts are whole numbers; you typed 1.5.');
  });
});

describe('the plain sentence', () => {
  test('says what leaves the hand, how it comes back, and the date the offer expires', async () => {
    const p = players();
    compose(p);
    const d = await dialog();
    const ends = shortDate(new Date(p.fake.now() + 168 * 3_600_000).toISOString());
    expect(within(d).getByText(`These leave your hand now. They come back if you withdraw the offer or it expires on ${ends}.`)).toBeInTheDocument();
  });
});

describe('Post', () => {
  test('is off, with the rules\' reason beside it, until there is something on each side', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    compose(p);
    const d = await hand(await dialog());
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(post(d)).toHaveAccessibleDescription('Add at least one thing to give.'));
    await userEvent.click(post(d));
    expect(posted).not.toHaveBeenCalled();
    await userEvent.type(within(d).getByRole('spinbutton', { name: 'Whoops!' }), '2');
    expect(post(d)).toHaveAccessibleDescription('Ask for at least one thing.');
  });

  test('an exact item and a count, then Post: the offer goes out as the rules shape it, and the composer says it was posted', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    const done = vi.fn();
    compose(p, { onPosted: done });
    const d = await hand(await dialog());
    await userEvent.type(within(d).getByRole('spinbutton', { name: 'Whoops!' }), '2');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(post(d)).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(post(d));
    await waitFor(() => expect(posted).toHaveBeenCalledTimes(1));
    expect(posted).toHaveBeenCalledWith([{ item: 'card', card: 'whoops', n: 2 }], [{ exact: { item: 'card', card: 'stick' }, n: 1 }]);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect((await p.fake.myCards()).find((c) => c.card === 'whoops')?.held).toBe(4);
  });

  test('a group line: any N of a kind of card, chosen by its alignment', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    compose(p);
    const d = await hand(await dialog());
    await userEvent.type(within(d).getByRole('spinbutton', { name: 'Whoops!' }), '1');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Ask for, line 1' }), 'Any of a group');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Alignment, line 1' }), 'Sweet');
    const count = within(d).getByRole('spinbutton', { name: 'How many, line 1' });
    await userEvent.clear(count);
    await userEvent.type(count, '3');
    await userEvent.click(post(d));
    await waitFor(() => expect(posted).toHaveBeenCalledWith([{ item: 'card', card: 'whoops', n: 1 }], [{ group: { item: 'card', alignment: 'sweet' }, n: 3 }]));
  });

  test('at the cap it refuses in words, and asks the database nothing', async () => {
    const p = players();
    const posted = vi.spyOn(p.fake, 'postOffer');
    compose(p, { open: 5, openMost: 5 });
    const d = await hand(await dialog());
    await userEvent.type(within(d).getByRole('spinbutton', { name: 'Whoops!' }), '1');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    expect(post(d)).toHaveAttribute('aria-disabled', 'true');
    expect(post(d)).toHaveAccessibleDescription('You have 5 of 5 offers open. Withdraw one on the Mine tab, or wait for one to end.');
    await userEvent.click(post(d));
    expect(posted).not.toHaveBeenCalled();
  });

  test('a refusal from the database is said where Post is, and the composer stays open with what was typed', async () => {
    const p = players();
    vi.spyOn(p.fake, 'postOffer').mockResolvedValueOnce({ ok: false, error: 'You have 5 open offers; withdraw one or wait for one to end.' });
    const done = vi.fn();
    compose(p, { onPosted: done });
    const d = await hand(await dialog());
    await userEvent.type(within(d).getByRole('spinbutton', { name: 'Whoops!' }), '2');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await userEvent.click(post(d));
    expect(await within(d).findByRole('alert')).toHaveTextContent('You have 5 open offers; withdraw one or wait for one to end.');
    expect(within(d).getByRole('spinbutton', { name: 'Whoops!' })).toHaveValue(2);
    expect(done).not.toHaveBeenCalled();
  });

  test('a lost answer says the offer may be posted, and to look at Mine before trying again', async () => {
    const p = players();
    vi.spyOn(p.fake, 'postOffer').mockResolvedValueOnce({ ok: false, error: 'no answer came back', uncertain: true });
    compose(p);
    const d = await hand(await dialog());
    await userEvent.type(within(d).getByRole('spinbutton', { name: 'Whoops!' }), '2');
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await userEvent.click(post(d));
    expect(await within(d).findByRole('alert')).toHaveTextContent('No answer came back, so the offer may have been posted. Look at the Mine tab before you try again.');
  });

  test('a ninth line is refused for what the settings hold: Add a line is off, with the reason', async () => {
    const p = players();
    compose(p);
    const d = await hand(await dialog());
    const add = () => within(d).getByRole('button', { name: 'Add a line' });
    for (let i = 0; i < 7; i++) await userEvent.click(add());
    expect(within(d).getAllByRole('combobox', { name: /^Ask for, line/u })).toHaveLength(8);
    expect(add()).toHaveAttribute('aria-disabled', 'true');
    expect(add()).toHaveAccessibleDescription('An offer asks for at most 8 lines.');
    await userEvent.click(within(d).getByRole('button', { name: 'Remove line 8' }));
    expect(add()).not.toHaveAttribute('aria-disabled', 'true');
  });
});
