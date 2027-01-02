/**
 * The play form of a card that wraps another (docs/plans/2026-11-27-season-two-cards-design.md, section 1.4; plan Task 12): the card's own form is given the cards of the player's hand and
 * the means to choose the gift, the gift's play price on the post is added to what is paid now and named in the cost, a box with no gift chosen (or one the rules refuse) waits, and the gift
 * goes to `playCard` as its own argument, never inside the box's configuration.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { gearNotFreeWords, giftChoices, landsOn, ok, refuse, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey } from '../player.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { LoadedThread } from '../loaded.tsx';
import type { CardUi, ConfigFormProps } from './types.ts';
import { Reading } from '../glass/Reading.tsx';
import { attrs, BUSY } from '../test-wait.ts';

const base = { playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}) };
/* A Move that costs 0.50 more to play, one that refuses a configuration without a color, and the box (stack 1, nothing more to play). */
const blot: CardRules = { ...base, key: 'blot', name: 'Blot', alignment: 'salty', rarity: 'common', stack: 3, playPrice: () => 50, canApply: (t, e, _c, now) => landsOn({ key: 'blot', stack: 3 }, t, e, now) };
const inky: CardRules = { ...base, key: 'inky', name: 'Inky', alignment: 'salty', rarity: 'common', stack: 3, canApply: (t, e, _c, now) => landsOn({ key: 'inky', stack: 3 }, t, e, now), validateConfig: (c) => ((c as { color?: unknown } | null)?.color === 'red' ? ok(c) : refuse('the ink is red')) };
const shield: CardRules = { ...base, key: 'shield', name: 'Shield', alignment: 'sweet', rarity: 'common', play: 'use', gimmick: { kind: 'ward', upTo: 'uncommon' }, lasts: { unit: 'day', count: 7 }, canApply: (t, e, _c, now) => landsOn({ key: 'shield', stack: 1 }, t, e, now) };
const box: CardRules = { ...base, key: 'box', name: 'Box', alignment: 'pepperoni', rarity: 'uncommon', stack: 1, wraps: true, drawsEffect: {}, canApply: (t, e, _c, now) => landsOn({ key: 'box', stack: 1 }, t, e, now) };
const instance: Instance = { ...testInstance, cards: [blot, inky, shield, box], gear: [{ key: 'hat', name: 'Top Hat', line: 'Tall.', rarity: 'common' }, { key: 'cap', name: 'Flat Cap', line: 'Flat.', rarity: 'common' }] };

/** A box's form, as the instance gives it: a button for each card of the hand a present can hold (`giftChoices`), choosing it with the configuration the button names; none clears it. */
function BoxForm({ wrap }: ConfigFormProps) {
  if (!wrap) return <p>No wrap given.</p>;
  const spring = (key: string, config: Record<string, unknown> = {}) => wrap.onGift({ kind: 'card', card: key, config, how: 'spring' });
  return (
    <div>
      <ul aria-label="Cards to wrap">{giftChoices(box, wrap.hand).filter((c) => c.spring).map((c) => c.card).map((c) => <li key={c.key}><button type="button" onClick={() => spring(c.key, c.key === 'inky' ? { color: 'red' } : {})}>{`Wrap ${c.name}`}</button></li>)}</ul>
      <ul aria-label="Cards to give">{giftChoices(box, wrap.hand).filter((c) => c.give).map((c) => <li key={c.card.key}>{`Give ${c.card.name}`}</li>)}</ul>
      {wrap.wardrobe === 'reading' && <p>Reading your wardrobe.</p>}
      {wrap.wardrobe === 'failed' && <p>Your wardrobe could not be read.</p>}
      {wrap.wardrobe === 'failed' && <button type="button" onClick={wrap.onRetryWardrobe}>Read the wardrobe again</button>}
      <ul aria-label="Gear to wrap">{(Array.isArray(wrap.wardrobe) ? wrap.wardrobe : []).map((w) => <li key={w.gear}><button type="button" onClick={() => wrap.onGift({ kind: 'gear', gear: w.gear })}>{`Give ${w.gear}, ${w.free} free`}</button></li>)}</ul>
      {Array.isArray(wrap.wardrobe) && wrap.wardrobe.length === 0 && <p>No gear is free.</p>}
      {wrap.heldGear === true && <p>Every listed copy is worn.</p>}
      <button type="button" onClick={() => wrap.onGift({ kind: 'gear', gear: 'cap' })}>Give a cap you cannot</button>
      <button type="button" onClick={() => wrap.onGift({ kind: 'card', card: 'blot', config: {}, how: 'give' })}>Give Blot</button>
      <button type="button" onClick={() => spring('inky', { color: 'blue' })}>Wrap Inky badly</button>
      <button type="button" onClick={() => wrap.onGift(null)}>Wrap nothing</button>
      <p data-testid="chosen">{wrap.gift ? `chosen ${wrap.gift.kind === 'card' ? wrap.gift.card : wrap.gift.gear}` : 'none chosen'}</p>
    </div>
  );
}
const art = { color: '#d24a2c', ink: '#0d0301', canvas: '', mark: '', credit: 'Test' };
const cards: CardUi[] = [
  { key: 'blot', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Blots.' }, { key: 'inky', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Inks.' }, { key: 'shield', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Shields.' },
  { key: 'box', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Wraps.', ConfigForm: BoxForm },
];

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }

function world(extra: Record<string, number> = {}) {
  const fake = buildWorld({ postMaxLength: 1000 }, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  fake.seed.cards(me, { box: 1, blot: 1, inky: 1, shield: 1, ...extra });
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  return { fake, thread, me, pipe };
}
async function openForm(w: ReturnType<typeof world>, user: ReturnType<typeof userEvent.setup>, ui: CardUi[] = cards) {
  renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards: ui, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
  await screen.findByRole('article', { name: /^Post 1 /u });
  await user.click(await screen.findByRole('button', { name: /^Hand, \d+ postcards/u }));
  await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: /^Box, Pepperoni/u }));
  await user.click(await screen.findByRole('button', { name: 'Play Box on post 1' }));
  return screen.findByRole('dialog', { name: /Box/u });
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the play form of a card that wraps another', () => {
  test('its own form is given the hand\'s cards that a present can hold, and no Move it cannot (#1263)', async () => {
    const user = userEvent.setup();
    const dialog = await openForm(world(), user);
    const wrapped = within(within(dialog).getByRole('list', { name: 'Cards to wrap' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(wrapped).toEqual(['Wrap Blot', 'Wrap Inky']);
  });

  test('the box\'s own kind is offered as a gift only when a second copy is held, the one being played being no gift (#1323)', async () => {
    const user = userEvent.setup();
    const one = await openForm(world(), user);
    expect(within(within(one).getByRole('list', { name: 'Cards to give' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Give Blot', 'Give Inky', 'Give Shield']);
    cleanup();
    const two = await openForm(world({ box: 2 }), user);
    expect(within(within(two).getByRole('list', { name: 'Cards to give' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Give Box', 'Give Blot', 'Give Inky', 'Give Shield']);
  });

  test('with no gift chosen it waits, and says so', async () => {
    const user = userEvent.setup();
    const dialog = await openForm(world(), user);
    expect(within(dialog).getByTestId('chosen')).toHaveTextContent('none chosen');
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeDisabled();
    expect(within(dialog).getByRole('status', { name: 'Cost' })).toHaveTextContent('Choose what to wrap');
  });

  test('the gift\'s play price is added to what is paid now, and named in the cost beside the box\'s own', async () => {
    const user = userEvent.setup();
    const dialog = await openForm(world(), user);
    expect(within(dialog).getByText('To pay now').nextElementSibling).toHaveTextContent('0.00');
    await user.click(within(dialog).getByRole('button', { name: 'Wrap Blot' }));
    expect(within(dialog).getByText('To pay now').nextElementSibling).toHaveTextContent('0.50');
    expect(within(dialog).getByText('Blot, wrapped inside').nextElementSibling).toHaveTextContent('0.50');
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: 'Wrap nothing' }));
    expect(within(dialog).getByText('To pay now').nextElementSibling).toHaveTextContent('0.00');
  });

  test('a gift whose own configuration the rules refuse waits, in the rules\' words', async () => {
    const user = userEvent.setup();
    const dialog = await openForm(world(), user);
    await user.click(within(dialog).getByRole('button', { name: 'Wrap Inky badly' }));
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeDisabled();
    expect(within(dialog).getByRole('status', { name: 'Cost' })).toHaveTextContent(/ink is red/iu);
  });

  test('playing sends the gift as its own argument and leaves the box\'s configuration without it', async () => {
    const user = userEvent.setup();
    const w = world();
    const play = vi.spyOn(w.fake, 'playCard');
    const dialog = await openForm(w, user);
    await user.click(within(dialog).getByRole('button', { name: 'Wrap Blot' }));
    await user.click(within(dialog).getByRole('button', { name: /^Play as / }));
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    const args = play.mock.calls[0]!;
    expect(args[0]).toBe('box');
    expect(args[3]).toEqual({});
    expect(args[10]).toEqual({ kind: 'card', card: 'blot', config: {}, how: 'spring' });
    expect((await w.fake.wallet()).balance).toBe(412);
  });

  test('a card given and a gear carry no gift price, and go as their own argument', async () => {
    const user = userEvent.setup();
    const w = world();
    w.fake.seed.gear(w.me, { hat: 1 });
    const play = vi.spyOn(w.fake, 'playCard');
    const dialog = await openForm(w, user);
    await user.click(within(dialog).getByRole('button', { name: 'Give Blot' }));
    expect(within(dialog).getByText('To pay now').nextElementSibling).toHaveTextContent('0.00');
    expect(within(dialog).queryByText('Blot, wrapped inside')).toBeNull();
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: 'Give hat, 1 free' }));
    expect(within(dialog).getByText('To pay now').nextElementSibling).toHaveTextContent('0.00');
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: /^Play as / }));
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    expect(play.mock.calls[0]![10]).toEqual({ kind: 'gear', gear: 'hat' });
  });

  test('the form is given only free copies: a copy a mask wears is not offered, and none free says so', async () => {
    const user = userEvent.setup();
    const w = world();
    w.fake.seed.gear(w.me, { hat: 2, cap: 1 });
    expect((await w.fake.setOutfit(w.pipe, [{ gear: 'hat', x: 0, y: 0, w: 1, turn: 0, layer: 0, view: null }, { gear: 'cap', x: 0, y: 0, w: 1, turn: 0, layer: 1, view: null }])).ok).toBe(true);
    const dialog = await openForm(w, user);
    await waitFor(() => expect(within(within(dialog).getByRole('list', { name: 'Gear to wrap' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Give hat, 1 free']));
    expect(within(dialog).queryByText('No gear is free.')).toBeNull();
    /* A copy the form did not list is refused in the words every place says, and the box waits. */
    await user.click(within(dialog).getByRole('button', { name: 'Give a cap you cannot' }));
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeDisabled();
    expect(within(dialog).getByRole('status', { name: 'Cost' })).toHaveTextContent(gearNotFreeWords('Flat Cap'));
  });

  test('the form is told gear is worn only for gear it can list: a held kind the instance no longer lists says nothing', async () => {
    const user = userEvent.setup();
    const unlisted = world();
    /* The server may hold a kind the instance's list no longer carries; the fake seeds only listed gear, so the read says it. */
    vi.spyOn(unlisted.fake, 'wardrobe').mockResolvedValue({ ok: true, value: [{ gear: 'mystery', held: 1, wornBy: ['someone'] }] } as never);
    const dialog = await openForm(unlisted, user);
    await waitFor(() => expect(within(dialog).getByText('No gear is free.')).toBeInTheDocument());
    expect(within(dialog).queryByText('Every listed copy is worn.')).toBeNull();
    cleanup();
    const worn = world();
    worn.fake.seed.gear(worn.me, { hat: 1 });
    expect((await worn.fake.setOutfit(worn.pipe, [{ gear: 'hat', x: 0, y: 0, w: 1, turn: 0, layer: 0, view: null }])).ok).toBe(true);
    const again = await openForm(worn, user);
    await waitFor(() => expect(within(again).getByText('Every listed copy is worn.')).toBeInTheDocument());
  });

  test('with no gear held the form is given an empty wardrobe', async () => {
    const user = userEvent.setup();
    const dialog = await openForm(world(), user);
    await waitFor(() => expect(within(dialog).getByText('No gear is free.')).toBeInTheDocument());
  });

  test('while the wardrobe is being read the form is told so, and a gear chosen then waits without a word about copies', async () => {
    const user = userEvent.setup();
    const w = world();
    w.fake.seed.gear(w.me, { hat: 1 });
    let release: (v: Awaited<ReturnType<typeof w.fake.wardrobe>>) => void = () => {};
    const real = w.fake.wardrobe.bind(w.fake);
    vi.spyOn(w.fake, 'wardrobe').mockImplementation(() => new Promise((r) => { release = r; }));
    const dialog = await openForm(w, user);
    expect(within(dialog).getByText('Reading your wardrobe.')).toBeInTheDocument();
    expect(within(dialog).queryByText('No gear is free.')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Give a cap you cannot' }));
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeDisabled();
    expect(within(dialog).queryByRole('status', { name: 'Cost' })?.textContent ?? '').not.toContain(gearNotFreeWords('Flat Cap'));
    release(await real());
    await waitFor(() => expect(within(dialog).getByRole('status', { name: 'Cost' })).toHaveTextContent(gearNotFreeWords('Flat Cap')));
    expect(within(dialog).queryByText('Reading your wardrobe.')).toBeNull();
  });

  test('a wardrobe read that fails says so, never that no gear is free', async () => {
    const user = userEvent.setup();
    const w = world();
    vi.spyOn(w.fake, 'wardrobe').mockRejectedValue(new Error('offline'));
    const dialog = await openForm(w, user);
    await waitFor(() => expect(within(dialog).getByText('Your wardrobe could not be read.')).toBeInTheDocument());
    expect(within(dialog).queryByText('No gear is free.')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Give a cap you cannot' }));
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeDisabled();
    expect(within(dialog).queryByRole('status', { name: 'Cost' })?.textContent ?? '').not.toContain(gearNotFreeWords('Flat Cap'));
  });

  test('a wardrobe read that failed can be made again from the form', async () => {
    const user = userEvent.setup();
    const w = world();
    const real = w.fake.wardrobe.bind(w.fake);
    vi.spyOn(w.fake, 'wardrobe').mockRejectedValueOnce(new Error('offline')).mockImplementation(real);
    const dialog = await openForm(w, user);
    await user.click(await within(dialog).findByRole('button', { name: 'Read the wardrobe again' }));
    await waitFor(() => expect(within(dialog).getByText('No gear is free.')).toBeInTheDocument());
    expect(within(dialog).queryByText('Your wardrobe could not be read.')).toBeNull();
  });

  test('Try again on the wardrobe is a busy button while its read is out', async () => {
    const user = userEvent.setup();
    const w = world();
    const read = vi.spyOn(w.fake, 'wardrobe').mockRejectedValue(new Error('offline'));
    const waits = ({ wrap }: ConfigFormProps) => <Reading what="your wardrobe" busy={wrap?.wardrobe === 'reading'} failed={wrap?.wardrobe === 'failed' ? 'Your wardrobe could not be read.' : null} onRetry={wrap?.onRetryWardrobe} />;
    const dialog = await openForm(w, user, cards.map((c) => (c.key === 'box' ? { ...c, ConfigForm: waits } : c)));
    const again = await within(dialog).findByRole<HTMLButtonElement>('button', { name: 'Try again' });
    read.mockImplementation(() => new Promise(() => {}));
    await user.click(again);
    expect(within(dialog).queryByText('Your wardrobe could not be read.')).toBeNull();
    expect(attrs(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Try again' }))).toEqual(BUSY);
    expect(again).toHaveFocus();
  });

  test('a present on a staff post is refused before a gift is chosen, in the server\'s words, and a player\'s own post stays allowed', async () => {
    const user = userEvent.setup();
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    w.fake.seed.staffPost(clerk, w.thread, 'the staff\'s post');
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
    await screen.findByRole('article', { name: /^Post 2 /u });
    await user.click(await screen.findByRole('button', { name: /^Hand, 4 postcards/u }));
    await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: /^Box, Pepperoni/u }));
    await user.click(await screen.findByRole('button', { name: 'Play Box on post 2' }));
    const dialog = await screen.findByRole('dialog', { name: /Box/u });
    const words = "A present is left on a player's post, since only its author can open it";
    expect(within(dialog).getByRole('status', { name: 'Cost' })).toHaveTextContent(words);
    await user.click(within(dialog).getByRole('button', { name: 'Wrap Blot' }));
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeDisabled();
    expect(within(dialog).getByRole('status', { name: 'Cost' })).toHaveTextContent(words);
  });

  test('a card that wraps nothing is given no wrap, and plays with no gift', async () => {
    const user = userEvent.setup();
    const w = world();
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards: [...cards.slice(0, 3), { ...cards[3]!, ConfigForm: ({ wrap }: ConfigFormProps) => <p>{wrap ? 'wrap given' : 'no wrap'}</p> }, ], settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
    await screen.findByRole('article', { name: /^Post 1 /u });
    await user.click(await screen.findByRole('button', { name: /^Hand, 4 postcards/u }));
    await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: /^Blot, Salty/u }));
    await user.click(await screen.findByRole('button', { name: 'Play Blot on post 1' }));
    const dialog = await screen.findByRole('dialog', { name: /Blot/u });
    expect(within(dialog).queryByText('wrap given')).toBeNull();
    expect(within(dialog).queryByText(/wrapped inside/u)).toBeNull();
  });
});
