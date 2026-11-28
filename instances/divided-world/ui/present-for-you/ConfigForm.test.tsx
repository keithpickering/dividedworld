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
function Host({ onGift, hand = HAND, gimmicks }: { readonly gimmicks?: ConfigFormProps['gimmicks']; readonly onGift: (gift: ConfigFormProps['wrap'] extends infer W ? (W extends { gift: infer G } ? G : never) : never) => void; readonly hand?: typeof HAND }) {
  const [gift, setGift] = useState<Gift | null>(null);
  return <ConfigForm config={undefined} onChange={() => {}} post={post} id="play" faceDown="no" {...(gimmicks ? { gimmicks } : {})} wrap={{ hand, wardrobe: [], gift, onGift: (next) => { setGift(next); onGift(next); } }} />;
}
const form = (onGift = vi.fn(), hand = HAND, gimmicks?: ConfigFormProps['gimmicks']) => ({ onGift, ...renderInWorld(<Host onGift={onGift} hand={hand} {...(gimmicks ? { gimmicks } : {})} />, { instance, cards: cardsUi }) });
const choice = (name: string) => screen.getByRole('radio', { name });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Present For You\'s play form', () => {
  test('offers only the Moves of the hand that a present can hold, in the hand\'s order', () => {
    form();
    const group = screen.getByRole('radiogroup', { name: 'The card to wrap' });
    expect(within(group).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Whoops!', 'Hot Box', 'You Were Saying?']);
  });

  test('says what a present is before anything is chosen', () => {
    form();
    expect(screen.getByText("Choose a Move from your hand to wrap. Only the post's author can open the box, and no other player sees what is inside.")).toBeInTheDocument();
  });

  test('a hand with nothing to wrap says so, and offers no choice', () => {
    form(vi.fn(), ['force-field', 'glitter-bomb'].map(rulesOf));
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('You hold no Move a present can hold.');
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
});
