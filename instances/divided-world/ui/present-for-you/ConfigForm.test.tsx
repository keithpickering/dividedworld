/**
 * Present For You's settings in the play form (docs/plans/2026-11-27-season-two-cards-plan.md, Task 12; design sections 1.4 and 6): the cards of the hand a present can hold (only a Move
 * the rules let it hold, #1263), the chosen card's own form for this post, and what the giver pays and loses said before anything is paid (#1274). The gift goes to the play form through
 * `wrap.onGift`, which sends it apart from the box's `config`.
 */
import { useState } from 'react';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { axeViolations } from '../../../../engine/ui/a11y.ts';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { Gift } from '../../../../engine/rules/cards.ts';
import type { ConfigFormProps } from '../../../../engine/ui/cards/types.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { cardsUi } from '../cards.ts';
import { ConfigForm } from './ConfigForm.tsx';

const post = { id: 'p', currentPayload: { body: 'Hello there.' } } as unknown as Act;
const rulesOf = (key: string) => instance.cards.find((c) => c.key === key)!;
const HAND = ['whoops', 'force-field', 'glitter-bomb', 'graffiti', 'hot-box', 'you-were-saying', 'present-for-you'].map(rulesOf);

/** The play form's part: it holds the gift the form chooses, as the engine's play form does, and reports each choice. */
function Host({ onGift, hand = HAND, gimmicks, wardrobe = [], heldGear }: { readonly wardrobe?: NonNullable<ConfigFormProps['wrap']>['wardrobe']; readonly heldGear?: boolean; readonly gimmicks?: ConfigFormProps['gimmicks']; readonly onGift: (gift: ConfigFormProps['wrap'] extends infer W ? (W extends { gift: infer G } ? G : never) : never) => void; readonly hand?: typeof HAND }) {
  const [gift, setGift] = useState<Gift | null>(null);
  return <ConfigForm config={undefined} onChange={() => {}} post={post} id="play" faceDown="no" {...(gimmicks ? { gimmicks } : {})} wrap={{ hand, wardrobe, ...(heldGear === undefined ? {} : { heldGear }), gift, onGift: (next) => { setGift(next); onGift(next); } }} />;
}
const form = (onGift = vi.fn(), hand = HAND, gimmicks?: ConfigFormProps['gimmicks'], extra: { wardrobe?: NonNullable<ConfigFormProps['wrap']>['wardrobe']; heldGear?: boolean } = {}) => ({ onGift, ...renderInWorld(<Host onGift={onGift} hand={hand} {...(gimmicks ? { gimmicks } : {})} {...extra} />, { instance, cards: cardsUi }) });
/** A Move's "Play it on the post" option: every card a present can spring can also be given, so each is a two-option group. */
const choice = (name: string) => within(screen.getByRole('group', { name })).getByRole('radio', { name: 'Play it on the post' });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Present For You\'s play form', () => {
  test('lists the hand\'s cards under "From your hand": a Move with both options, a card that can only be given with its words', () => {
    form();
    const group = screen.getByRole('group', { name: 'From your hand' });
    const whoops = within(group).getByRole('group', { name: 'Whoops!' });
    expect(within(whoops).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Play it on the post', 'Give it to the author']);
    const reversal = within(group).getByRole('radio', { name: 'Force Field' });
    expect(reversal).toHaveAccessibleDescription('Given to the author');
    expect(within(group).queryByRole('group', { name: 'Force Field' })).toBeNull();
  });

  test('says "the author" in the give option while the author\'s name is not known', async () => {
    form();
    expect(await screen.findAllByText('Give it to the author')).not.toHaveLength(0);
  });

  test('says what a present is before anything is chosen', () => {
    form();
    expect(screen.getByText("Choose what to wrap: a Move to play on the post when it's opened, a card to give, or a piece of gear. Only the post's author can open it. Until then no other player sees what's inside; once it's opened, everyone can.")).toBeInTheDocument();
  });

  test('a hand and wardrobe with nothing a present can hold say so, and offer no choice', () => {
    form(vi.fn(), []);
    expect(screen.queryByRole('group', { name: 'What to wrap' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('You hold nothing a present can hold.');
  });

  test('lists a free piece of gear under "From your wardrobe" with its free copies, and choosing it gives the gear', () => {
    const { onGift } = form(vi.fn(), HAND, undefined, { wardrobe: [{ gear: 'baseball-cap', free: 2 }] });
    const group = screen.getByRole('group', { name: 'From your wardrobe' });
    const cap = within(group).getByRole('radio', { name: 'Baseball Cap' });
    expect(cap).toHaveAccessibleDescription('2 free');
    fireEvent.click(cap);
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'gear', gear: 'baseball-cap' });
    expect(cap).toBeChecked();
    expect(screen.getByText(/Baseball Cap leaves your wardrobe now/u)).toBeInTheDocument();
  });

  test('the choices are one native radio set in one labelled group, with no radiogroup role over groups', () => {
    form(vi.fn(), HAND, undefined, { wardrobe: [{ gear: 'baseball-cap', free: 1 }] });
    expect(screen.queryByRole('radiogroup')).toBeNull();
    const all = screen.getByRole('group', { name: 'What to wrap' });
    expect(within(all).getByRole('group', { name: 'From your hand' })).toBeInTheDocument();
    expect(within(all).getByRole('group', { name: 'From your wardrobe' })).toBeInTheDocument();
    const radios = within(all).getAllByRole('radio');
    expect(radios.length).toBeGreaterThan(2);
    expect(new Set(radios.map((r) => (r as HTMLInputElement).name))).toEqual(new Set(['play-gift']));
    expect(all.tagName).toBe('FIELDSET');
  });

  test('gear held but all worn is not listed, and the form says why', () => {
    form(vi.fn(), HAND, undefined, { wardrobe: [], heldGear: true });
    expect(screen.queryByRole('group', { name: 'From your wardrobe' })).toBeNull();
    expect(screen.getByText("Gear your masks wear can't be wrapped: take it off on the dress-up page first.")).toBeInTheDocument();
  });

  test('no gear held at all says nothing about worn gear', () => {
    form(vi.fn(), HAND, undefined, { wardrobe: [], heldGear: false });
    expect(screen.queryByText(/take it off on the dress-up page/u)).toBeNull();
  });

  test('while the wardrobe is read it says so, and a read that failed says how to try again; neither says nothing is free', () => {
    const { unmount } = form(vi.fn(), HAND, undefined, { wardrobe: 'reading' });
    expect(screen.getByText('Reading your wardrobe…')).toBeInTheDocument();
    expect(screen.queryByText('You hold nothing a present can hold.')).toBeNull();
    unmount();
    form(vi.fn(), [], undefined, { wardrobe: 'failed' });
    expect(screen.getByText("Your wardrobe couldn't be read. Close this and open it again to try again.")).toBeInTheDocument();
    expect(screen.queryByText('You hold nothing a present can hold.')).toBeNull();
  });

  test('choosing to give a card sends it with how give and no form of its own', () => {
    const { onGift } = form();
    const whoops = screen.getByRole('group', { name: 'Whoops!' });
    fireEvent.click(within(whoops).getByRole('radio', { name: /^Give it to/u }));
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'whoops', config: {}, how: 'give' });
    expect(screen.getByText(/Whoops! leaves your hand now/u)).toBeInTheDocument();
    expect(screen.queryByText(/is paid for now/u)).toBeNull();
  });

  test('choosing a card gives it to the play form with no settings yet, and shows that card\'s own form for the post', () => {
    const { onGift } = form();
    fireEvent.click(choice('Hot Box'));
    expect(onGift).toHaveBeenNthCalledWith(1, { kind: 'card', card: 'hot-box', config: {}, how: 'spring' });
    /* The chosen card's own form then gives its first settings (Hot Box's first swatch), as the gift's. */
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'hot-box', config: { color: expect.stringMatching(/^#[0-9a-f]{6}$/u) }, how: 'spring' });
    expect(choice('Hot Box')).toBeChecked();
    /* Hot Box's form picks the smoke's color. */
    expect(screen.getByRole('group', { name: /color/iu })).toBeInTheDocument();
  });

  test('the chosen card\'s form reports its settings as the gift\'s, and the card stays chosen', () => {
    const { onGift } = form();
    fireEvent.click(choice('Whoops!'));
    const picked = onGift.mock.calls.at(-1)![0];
    expect(picked.card).toBe('whoops');
    expect(typeof picked.config.color === 'string' || Object.keys(picked.config).length === 0).toBe(true);
    expect(choice('Whoops!')).toBeChecked();
  });

  test('says what is paid now and not given back for any gift, and that a writing card\'s words are paid for now too (#1274)', () => {
    form();
    fireEvent.click(choice('Hot Box'));
    expect(screen.getByText("Hot Box is paid for now, with the box. That Aura is not refunded if the box is never opened or an admin ends it. If it is opened and the card can't land, the card comes back and its price is refunded; the box's price is not.")).toBeInTheDocument();
    expect(screen.queryByText(/writes words/u)).toBeNull();
    fireEvent.click(choice('You Were Saying?'));
    expect(screen.getByText("You Were Saying? is paid for now, with the box. That Aura is not refunded if the box is never opened or an admin ends it. If it is opened and the card can't land, the card comes back and its price is refunded; the box's price is not.")).toBeInTheDocument();
    expect(screen.getByText('You Were Saying? writes words when it lands, and you pay for those words now too.')).toBeInTheDocument();
  });

  test('a wrapped Buzzkill is given the Gimmicks the post carries, so it can name what it ends', () => {
    const { onGift } = form(vi.fn(), ['buzzkill', 'whoops'].map(rulesOf), [{ play: '3f1c2a54-8d1e-4b0a-9a56-0c6d1b7e2f10', card: 'force-field', caster: 'c2' }]);
    fireEvent.click(choice('Buzzkill'));
    const ends = screen.getByRole('group', { name: 'The Gimmick it ends' });
    fireEvent.click(within(ends).getAllByRole('radio')[0]!);
    expect(onGift).toHaveBeenLastCalledWith({ kind: 'card', card: 'buzzkill', config: { play: '3f1c2a54-8d1e-4b0a-9a56-0c6d1b7e2f10' }, how: 'spring' });
  });

  test('has no accessibility violations', async () => {
    const { container } = form();
    fireEvent.click(choice('Hot Box'));
    expect(await axeViolations(container)).toEqual([]);
  });

  test('has no accessibility violations with both groups, a free gear chosen', async () => {
    const { container } = form(vi.fn(), HAND, undefined, { wardrobe: [{ gear: 'baseball-cap', free: 1 }], heldGear: true });
    expect(screen.getByRole('group', { name: 'From your wardrobe' })).toBeDefined();
    fireEvent.click(within(screen.getByRole('group', { name: 'From your wardrobe' })).getAllByRole('radio')[0]!);
    expect(await axeViolations(container)).toEqual([]);
  });
});
