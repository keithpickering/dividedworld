/**
 * The composer's and the Take dialog's read of the hand (the glass-loading plan, Task 8; its design, section 2.6): the wait is the meter
 * with its words for a screen reader, nothing is claimed of what is held before the read lands, and a failed read offers Try again.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { TradeOffer } from '../data/api.ts';
import { usePlayer } from '../player.tsx';
import { WAIT_SHOW_MS } from '../wait.ts';
import { renderIn } from '../test-world.tsx';
import { PostOffer } from './PostOffer.tsx';
import { TakeOffer } from './TakeOffer.tsx';
import { FACES, PACKS, players, post, type Players } from './test-trading.tsx';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const never = () => new Promise<never>(() => {});
const options = (p: Players) => ({ instance: p.instance, cards: FACES, packs: PACKS as never });
const composer = (p: Players) => renderIn(p.fake, <PostOffer open={0} openMost={5} onClose={() => {}} onPosted={() => {}} />, options(p));
async function taking(p: Players, arrange: () => void) {
  await post(p, 'bo', [{ item: 'card', card: 'whoops', n: 1 }], [{ exact: { item: 'gear', gear: 'band' }, n: 1 }]);
  p.as('ana');
  const offer = (await p.fake.tradingPage('open', null, false, null)).rows[0]! as TradeOffer;
  arrange();
  renderIn(p.fake, <TakeOffer offer={offer} onClose={() => {}} onTaken={() => {}} onGone={() => {}} />, options(p));
}
const loading = (d: HTMLElement) => waitFor(() => expect(within(d).queryAllByRole('status').map((s) => s.textContent)).toContain('Loading what you hold.'));

describe.each([
  ['the composer', 'Post an offer', async (p: Players, arrange: () => void) => { arrange(); composer(p); }],
  ['the Take dialog', 'Take this offer', taking],
] as const)('%s', (_, title, draw) => {
  test('a wait says "Loading what you hold." with the meter, and claims nothing of what is held', async () => {
    const p = players({ ana: { whoops: 1 }, bo: { whoops: 12 } });
    await draw(p, () => { vi.spyOn(p.fake, 'sealedPacks').mockImplementation(never); });
    const d = await screen.findByRole('dialog', { name: title });
    await loading(d);
    expect(d.querySelector('.kb-reading .kb-spinner')).not.toBeNull();
    expect(d.querySelector('p[aria-busy]')).toBeNull();
    expect(d.textContent).not.toMatch(/You hold nothing/u);
  });

  test('a failed read offers Try again, which reads again and hands on focus', async () => {
    const p = players({ ana: { whoops: 1 }, bo: { whoops: 12 } });
    let down = true;
    let read!: ReturnType<typeof vi.spyOn>;
    await draw(p, () => {
      const real = p.fake.wardrobe.bind(p.fake);
      read = vi.spyOn(p.fake, 'wardrobe').mockImplementation(() => (down ? Promise.reject(new Error('down')) : real()));
    });
    const d = await screen.findByRole('dialog', { name: title });
    const again = await within(d).findByRole('button', { name: 'Try again' });
    expect(within(d).getByRole('alert')).toHaveTextContent('What you hold could not be read.');
    expect(within(d).getByRole('alert').textContent).not.toMatch(/Close this/u);
    expect(d.textContent).not.toMatch(/You hold nothing/u);
    again.focus();
    const calls = read.mock.calls.length;
    down = false;
    fireEvent.click(again);
    await waitFor(() => expect(within(d).queryByRole('alert')).toBeNull());
    await waitFor(() => expect(within(d).queryByRole('button', { name: 'Try again' })).toBeNull());
    expect(read.mock.calls.length).toBeGreaterThan(calls);
    expect(document.activeElement).toHaveClass('kb-reading');
  });
});

test('the Take dialog: a hand that fails twice is read again on the second Try again, and lands', async () => {
  const p = players({ ana: { whoops: 1 }, bo: { whoops: 12 } });
  let down = true;
  let read!: ReturnType<typeof vi.spyOn>;
  await taking(p, () => {
    const real = p.fake.wardrobe.bind(p.fake);
    read = vi.spyOn(p.fake, 'wardrobe').mockImplementation(() => (down ? Promise.reject(new Error('down')) : real()));
  });
  const d = await screen.findByRole('dialog', { name: 'Take this offer' });
  const first = await within(d).findByRole('button', { name: 'Try again' });
  const before = read.mock.calls.length;
  fireEvent.click(first);
  await waitFor(() => expect(read.mock.calls.length).toBeGreaterThan(before));
  await within(d).findByText('What you hold could not be read.', { selector: '[role="alert"]' });
  down = false;
  fireEvent.click(within(d).getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(within(d).queryByRole('button', { name: 'Try again' })).toBeNull());
  expect(within(d).queryByRole('alert')).toBeNull();
});

test('the Take dialog says what each line asks while the hand is read and after it failed, with one meter and one Try again', async () => {
  const p = players({ ana: { whoops: 1 }, bo: { whoops: 12 } });
  await post(p, 'bo', [{ item: 'card', card: 'whoops', n: 1 }], [{ exact: { item: 'gear', gear: 'band' }, n: 1 }, { group: { item: 'card', alignment: 'sweet' }, n: 2 }]);
  p.as('ana');
  const offer = (await p.fake.tradingPage('open', null, false, null)).rows[0]! as TradeOffer;
  let fail!: () => void;
  vi.spyOn(p.fake, 'wardrobe').mockImplementation(() => new Promise((_, no) => { fail = () => no(new Error('down')); }));
  renderIn(p.fake, <TakeOffer offer={offer} onClose={() => {}} onTaken={() => {}} onGone={() => {}} />, options(p));
  const d = await screen.findByRole('dialog', { name: 'Take this offer' });
  const asked = () => {
    expect(within(d).queryByRole('group', { name: 'Line 1: 1 Headband' })).toHaveTextContent('0 of 1');
    expect(within(d).queryByRole('group', { name: 'Line 2: Any 2 Sweet cards' })).toHaveTextContent('0 of 2 picked');
    expect(d.textContent).not.toMatch(/You hold nothing|in hand/u);
  };
  await loading(d);
  asked();
  expect(d.querySelectorAll('.kb-reading')).toHaveLength(1);
  await waitFor(() => expect(d.querySelectorAll('.kb-reading .kb-spinner')).toHaveLength(1));
  fail();
  await within(d).findByRole('button', { name: 'Try again' });
  expect(within(d).getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  asked();
});

/* The page's Read again stands for whatever reads the hand's cards again while a dialog is open: the gear and the packs are read with them. */
function ReadAgain() {
  const { refresh } = usePlayer();
  return <button type="button" onClick={() => void refresh()}>Read the cards again</button>;
}
test.each(['the composer', 'the Take dialog'] as const)('%s: a live read of the hand never blanks the picks already on show', async (which) => {
  const p = players({ ana: { whoops: 3 }, bo: { whoops: 12 } });
  await post(p, 'bo', [{ item: 'card', card: 'stick', n: 1 }], [{ group: { item: 'card', alignment: 'salty' }, n: 1 }]).catch(() => {});
  p.fake.seed.cards(p.bo, { stick: 1 });
  await post(p, 'bo', [{ item: 'card', card: 'stick', n: 1 }], [{ group: { item: 'card', alignment: 'salty' }, n: 1 }]);
  p.as('ana');
  const offer = (await p.fake.tradingPage('open', null, false, null)).rows[0]! as TradeOffer;
  const dialog = which === 'the composer'
    ? <PostOffer open={0} openMost={5} onClose={() => {}} onPosted={() => {}} />
    : <TakeOffer offer={offer} onClose={() => {}} onTaken={() => {}} onGone={() => {}} />;
  renderIn(p.fake, <><ReadAgain />{dialog}</>, options(p));
  const d = await screen.findByRole('dialog');
  const pick = () => within(d).queryByRole('button', { name: 'One more Whoops!' });
  await waitFor(() => expect(pick()).not.toBeNull());
  await waitFor(() => expect(d.querySelector('.kb-reading')).not.toHaveAttribute('data-kb-held'));
  const read = vi.spyOn(p.fake, 'wardrobe').mockImplementation(never);
  fireEvent.click(screen.getByText('Read the cards again'));
  await waitFor(() => expect(read).toHaveBeenCalled());
  await act(() => new Promise((r) => setTimeout(r, WAIT_SHOW_MS + 50)));
  expect(pick()).not.toBeNull();
  expect(d.querySelector('.kb-reading')).not.toHaveAttribute('data-kb-held');
  expect(d.querySelector('.kb-reading .kb-spinner')).toBeNull();
  expect(d.textContent).not.toContain('Loading what you hold.');
});
