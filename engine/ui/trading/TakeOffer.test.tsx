/**
 * The Take dialog (the Trading Post plan, Task 7; its design, sections 6 and 7; the look plan, Task 5): the lines prefilled with the greedy fill, a group's picks changed among what the reader holds with a stepper each, an exact
 * line shown as itself with its tally, what is missing named in words and by a short tally, and Take held off until `picksProblem` is null.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { TradeOffer } from '../data/api.ts';
import { SAFE_AGAIN } from '../once-words.ts';
import { renderIn } from '../test-world.tsx';
import { card1, FACES, PACKS, players, post, wantAny, wantCard, type Players } from './test-trading.tsx';
import { TakeOffer } from './TakeOffer.tsx';
import type { WantLine } from '../../rules/trades.ts';

beforeEach(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
afterEach(() => { cleanup(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

/** An offer by bo giving 12 Whoops! for `want`, read as the reader sees it; the reader is signed in again after. */
async function offered(p: Players, want: readonly WantLine[]): Promise<TradeOffer> {
  await post(p, 'bo', [card1('whoops', 12)], want);
  p.as('ana');
  return (await p.fake.tradingPage('open', null, false, null)).rows[0]!;
}
function take(p: Players, offer: TradeOffer, on: { readonly onTaken?: () => void; readonly onGone?: () => void } = {}) {
  return renderIn(p.fake, <TakeOffer offer={offer} onClose={() => {}} onTaken={on.onTaken ?? (() => {})} onGone={on.onGone ?? (() => {})} />, { instance: p.instance, cards: FACES, packs: PACKS as never });
}
const dialog = () => screen.findByRole('dialog', { name: 'Take this offer' });
const takeButton = (d: HTMLElement) => within(d).getByRole('button', { name: 'Take' });
/** A line once the hand is in: until then it is drawn outside the reading part, and is drawn again inside it. */
const lineOf = async (d: HTMLElement, name: string | RegExp) => {
  await waitFor(() => expect(d.querySelector('.kb-reading .kb-take-line')).not.toBeNull());
  return within(within(d).getByRole('group', { name }));
};

describe('the prefill', () => {
  test('is the greedy fill: a group takes from the largest stack, and says what the offer gives and what it asks', async () => {
    const p = players({ ana: { whoops: 1, stick: 4, hush: 2 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantAny('sweet', 3)]);
    take(p, offer);
    const d = await dialog();
    expect(within(d).getByRole('heading', { name: 'You get' })).toBeInTheDocument();
    expect(within(within(d).getByRole('list', { name: 'You get' })).getByRole('listitem')).toHaveTextContent('12 Whoops!');
    expect(within(d).getByRole('heading', { name: 'You give' })).toBeInTheDocument();
    const line = await lineOf(d, 'Line 1: Any 3 Sweet cards');
    await waitFor(() => expect(line.getByRole('textbox', { name: 'Stick Around' })).toHaveValue('3'));
    expect(line.getByRole('textbox', { name: 'Hush' })).toHaveValue('0');
    expect(line.getByText('4 in hand')).toBeInTheDocument();
    expect(line.getByText('3 of 3 picked')).toHaveAttribute('data-kb-tally', 'met');
    expect(line.getByRole('textbox', { name: 'Stick Around' })).toHaveAccessibleDescription('4 in hand');
    expect(line.getByRole('button', { name: 'One fewer Hush' })).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(takeButton(d)).not.toHaveAttribute('aria-disabled', 'true'));
  });

  test('a pick swapped among the matching cards is what Take sends', async () => {
    const p = players({ ana: { whoops: 1, stick: 4, hush: 2 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantAny('sweet', 3)]);
    const taken = vi.spyOn(p.fake, 'takeOffer');
    const done = vi.fn();
    take(p, offer, { onTaken: done });
    const d = await dialog();
    const line = await lineOf(d, 'Line 1: Any 3 Sweet cards');
    const stick = await line.findByRole('textbox', { name: 'Stick Around' });
    await waitFor(() => expect(stick).toHaveValue('3'));
    await userEvent.click(line.getByRole('button', { name: 'One fewer Stick Around' }));
    await userEvent.click(line.getByRole('button', { name: 'One fewer Stick Around' }));
    expect(takeButton(d)).toHaveAttribute('aria-disabled', 'true');
    const hush = line.getByRole('textbox', { name: 'Hush' });
    await userEvent.clear(hush);
    await userEvent.type(hush, '2');
    expect(takeButton(d)).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(takeButton(d));
    await waitFor(() => expect(taken).toHaveBeenCalledTimes(1));
    const [id, picks] = taken.mock.calls[0]!;
    expect(id).toBe(offer.id);
    expect(picks).toHaveLength(1);
    expect(picks[0]).toHaveLength(2);
    expect(picks[0]).toEqual(expect.arrayContaining([{ item: 'card', card: 'stick', n: 1 }, { item: 'card', card: 'hush', n: 2 }]));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect((await p.fake.myCards()).find((c) => c.card === 'whoops')?.held).toBe(13);
  });

  test('an exact line is read as it is: the card, its tally and how many are held, with no stepper', async () => {
    const p = players({ ana: { whoops: 6, stick: 4 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantCard('stick', 2)]);
    take(p, offer);
    const line = await lineOf(await dialog(), 'Line 1: 2 Stick Around');
    expect(await line.findByText('4 in hand')).toBeInTheDocument();
    expect(line.getByText('2 of 2')).toHaveAttribute('data-kb-tally', 'met');
    expect(line.queryByRole('textbox')).toBeNull();
    expect(line.queryByRole('button')).toBeNull();
  });
});

describe('the picks', () => {
  test('can be changed and taken with the keyboard alone: Arrow Up and Down in a pick\'s field, then Take', async () => {
    const p = players({ ana: { whoops: 1, stick: 4, hush: 2 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantAny('sweet', 3)]);
    const taken = vi.spyOn(p.fake, 'takeOffer');
    take(p, offer);
    const d = await dialog();
    const line = await lineOf(d, 'Line 1: Any 3 Sweet cards');
    const stick = await line.findByRole('textbox', { name: 'Stick Around' });
    await waitFor(() => expect(stick).toHaveValue('3'));
    stick.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(stick).toHaveValue('2');
    expect(line.getByText('2 of 3 picked')).toHaveAttribute('data-kb-tally', 'short');
    line.getByRole('textbox', { name: 'Hush' }).focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(line.getByText('3 of 3 picked')).toHaveAttribute('data-kb-tally', 'met');
    takeButton(d).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(taken).toHaveBeenCalledTimes(1));
    expect(taken.mock.calls[0]![1][0]).toEqual(expect.arrayContaining([{ item: 'card', card: 'stick', n: 2 }, { item: 'card', card: 'hush', n: 1 }]));
  });
});

describe('a count that is not a whole number from 0 to what is held', () => {
  test.each([['1.5', 'Stick Around', 'For Stick Around, counts are whole numbers from 0; you typed 1.5.'], ['abc', 'Stick Around', 'For Stick Around, counts are whole numbers from 0; you typed abc.'], ['-1', 'Stick Around', 'For Stick Around, counts are whole numbers from 0; you typed -1.'], ['9', 'Hush', 'You hold 2 of "Hush"; this picks 9.']] as const)('%s is told in words, left as typed, and Take stays off with nothing sent', async (typedText, who, said) => {
    const p = players({ ana: { whoops: 1, stick: 4, hush: 2 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantAny('sweet', 3)]);
    const taken = vi.spyOn(p.fake, 'takeOffer');
    take(p, offer);
    const d = await dialog();
    const line = await lineOf(d, 'Line 1: Any 3 Sweet cards');
    const field = await line.findByRole('textbox', { name: who });
    await waitFor(() => expect(line.getByRole('textbox', { name: 'Stick Around' })).toHaveValue('3'));
    await userEvent.clear(field);
    await userEvent.type(field, typedText);
    expect(field).toHaveValue(typedText);
    expect(takeButton(d)).toHaveAttribute('aria-disabled', 'true');
    expect(takeButton(d)).toHaveAccessibleDescription(said);
    await userEvent.click(takeButton(d));
    expect(taken).not.toHaveBeenCalled();
  });
});

describe('a hand that could not be read', () => {
  test('is said first in Take\'s reason, not "You are missing"', async () => {
    const p = players({ ana: { whoops: 1, stick: 4 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantCard('stick', 1)]);
    vi.spyOn(p.fake, 'wardrobe').mockResolvedValue({ ok: false, error: 'no' });
    take(p, offer);
    const d = await dialog();
    await waitFor(() => expect(takeButton(d)).toHaveAccessibleDescription('What you hold could not be read.'));
  });
});

describe('what is missing', () => {
  test('is named in words on its line and in the reason beside Take, and Take is off until nothing is missing', async () => {
    const p = players({ ana: { whoops: 6, stick: 1 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantAny('sweet', 3), wantCard('whoops', 40)]);
    const taken = vi.spyOn(p.fake, 'takeOffer');
    take(p, offer);
    const d = await dialog();
    const sweet = await lineOf(d, 'Line 1: Any 3 Sweet cards');
    const exact = await lineOf(d, 'Line 2: 40 Whoops!');
    expect(await exact.findByText('6 in hand')).toBeInTheDocument();
    expect(exact.getByText('6 of 40')).toHaveAttribute('data-kb-tally', 'short');
    expect(sweet.getByText('1 of 3 picked')).toHaveAttribute('data-kb-tally', 'short');
    expect(takeButton(d)).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(takeButton(d)).toHaveAccessibleDescription('You are missing: any 2 Sweet cards and 34 Whoops!'));
    await userEvent.click(takeButton(d));
    expect(taken).not.toHaveBeenCalled();
    /* Marked in the line itself, and said once, in words, under the lines: never twice, never by color alone. */
    expect(screen.getByRole('group', { name: 'Line 1: Any 3 Sweet cards' })).toHaveAttribute('data-kb-short');
    expect(sweet).toBeDefined();
    expect(within(d).queryAllByText(/missing/iu)).toHaveLength(1);
  });

  test('too many chosen marks the line like a short one', async () => {
    const p = players({ ana: { whoops: 1, stick: 4 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantAny('sweet', 2)]);
    take(p, offer);
    const d = await dialog();
    const stick = await (await lineOf(d, 'Line 1: Any 2 Sweet cards')).findByRole('textbox', { name: 'Stick Around' });
    await waitFor(() => expect(stick).toHaveValue('2'));
    await userEvent.clear(stick);
    await userEvent.type(stick, '4');
    expect(screen.getByRole('group', { name: 'Line 1: Any 2 Sweet cards' })).toHaveAttribute('data-kb-short');
  });

  test('too many chosen is said too, and Take stays off', async () => {
    const p = players({ ana: { whoops: 1, stick: 4 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantAny('sweet', 2)]);
    take(p, offer);
    const d = await dialog();
    const line = await lineOf(d, 'Line 1: Any 2 Sweet cards');
    const stick = await line.findByRole('textbox', { name: 'Stick Around' });
    await waitFor(() => expect(stick).toHaveValue('2'));
    await userEvent.clear(stick);
    await userEvent.type(stick, '4');
    expect(await line.findByText('Choose 2 fewer.')).toBeInTheDocument();
    expect(takeButton(d)).toHaveAttribute('aria-disabled', 'true');
  });
});

test('picks that are right are told to choose no fewer', async () => {
  const p = players({ ana: { whoops: 1, stick: 4 }, bo: { whoops: 12 } });
  const offer = await offered(p, [wantAny('sweet', 2)]);
  take(p, offer);
  const d = await dialog();
  const line = await lineOf(d, 'Line 1: Any 2 Sweet cards');
  await waitFor(() => expect(line.getByText('2 of 2 picked')).toBeInTheDocument());
  expect(line.queryByText(/Choose .* fewer\./u)).toBeNull();
});

describe('a sealed pack asked for by its kind', () => {
  test('is picked from the packs held of that kind, prefilled', async () => {
    const p = players({ bo: { whoops: 12 } });
    expect((await p.fake.createCharacter('Zed', 'face')).ok).toBe(true);
    const sealed = (await p.fake.sealedPacks())[0]!;
    const offer = await offered(p, [{ exact: { item: 'pack', kind: 'starter' }, n: 1 }]);
    const taken = vi.spyOn(p.fake, 'takeOffer');
    take(p, offer);
    const d = await dialog();
    const line = await lineOf(d, 'Line 1: 1 Starter Pack');
    const box = await line.findByRole('checkbox', { name: /^Starter Pack, bought [A-Z][a-z]{2} \d+$/u });
    await waitFor(() => expect(box).toBeChecked());
    await userEvent.click(takeButton(d));
    await waitFor(() => expect(taken).toHaveBeenCalledWith(offer.id, [[{ item: 'pack', pack: sealed.pack, n: 1 }]]));
  });
});

describe('the answers', () => {
  test('"no longer open" hands the dialog back to the page, which closes it and reloads', async () => {
    const p = players({ ana: { whoops: 1, stick: 4 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantCard('stick', 1)]);
    const gone = vi.fn();
    take(p, offer, { onGone: gone });
    const d = await dialog();
    await lineOf(d, 'Line 1: 1 Stick Around');
    await within(d).findByText('4 in hand');
    /* In one batch, so the dialog never sees the other account, which would be a sign-out of this one. */
    await act(async () => {
      p.as('bo');
      const withdrawn = p.fake.withdrawOffer(offer.id);
      p.as('ana');
      expect((await withdrawn).ok).toBe(true);
    });
    await userEvent.click(takeButton(d));
    await waitFor(() => expect(gone).toHaveBeenCalledTimes(1));
  });

  test('another refusal is said in the dialog, which stays open', async () => {
    const p = players({ ana: { whoops: 1, stick: 4 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantCard('stick', 1)]);
    vi.spyOn(p.fake, 'takeOffer').mockResolvedValueOnce({ ok: false, error: 'You hold 0 of "Stick Around"; this picks 1.' });
    take(p, offer);
    const d = await dialog();
    await lineOf(d, 'Line 1: 1 Stick Around');
    await within(d).findByText('4 in hand');
    await userEvent.click(takeButton(d));
    expect(await within(d).findByRole('alert')).toHaveTextContent('You hold 0 of "Stick Around"; this picks 1.');
  });

  test('a lost answer says that trying again is safe, and the dialog stays', async () => {
    const p = players({ ana: { whoops: 1, stick: 4 }, bo: { whoops: 12 } });
    const offer = await offered(p, [wantCard('stick', 1)]);
    const taken = vi.fn();
    take(p, offer, { onTaken: taken });
    const d = await dialog();
    await lineOf(d, 'Line 1: 1 Stick Around');
    await within(d).findByText('4 in hand');
    p.fake.seed.loseNextAnswer(false);
    await userEvent.click(takeButton(d));
    expect(await within(d).findByRole('alert')).toHaveTextContent(SAFE_AGAIN);
    expect(taken).not.toHaveBeenCalled();
  });
});
