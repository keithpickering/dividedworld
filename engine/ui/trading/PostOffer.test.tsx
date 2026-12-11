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
    expect(gives.queryByText('Tall Hat')).toBeNull();
    const band = gives.getByRole('spinbutton', { name: 'Headband' });
    expect(band).toHaveAttribute('max', '2');
    expect(band).toHaveAccessibleDescription('2 free, 1 worn');
    expect(gives.getByRole('link', { name: 'Dress-up page' })).toHaveAttribute('href', '/wardrobe');
  });

  test('a sealed pack is offered one at a time, by its kind and the month it was bought', async () => {
    const p = players();
    expect((await p.fake.createCharacter('Zed', 'face')).ok).toBe(true);
    compose(p);
    const d = await dialog();
    const month = (await p.fake.sealedPacks())[0]!.at.slice(0, 7);
    const [y, m] = month.split('-');
    const box = await within(d).findByRole('checkbox', { name: new RegExp(`^Starter Pack \\(${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]} ${y}\\)`, 'u') });
    await userEvent.click(box);
    expect(box).toBeChecked();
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
    expect(post(d)).toHaveAccessibleDescription('Add at least one thing to give.');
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
