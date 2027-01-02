/** Trades' buttons while a close or a read of more offers is out, the flag lit and dark. */
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { TradesScreen } from './Trades.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const A = 'the offer giving 3 Whoops!';
const B = 'the offer giving 4 Whoops!';
const CLOSE_A = `Close ${A}`;
const CLOSE_B = `Close ${B}`;
const CLOSE_IT = `Close it: ${A}`;
const KEEP = `Keep it open: ${A}`;
const MORE = 'Show more offers';
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => userEvent.click(button(name));

/** Two open offers, and a list that says there are more. */
async function open() {
  const fake = buildWorld();
  const root = fake.seed.account('root', { admin: true });
  const ana = fake.seed.account('ana');
  fake.seed.cards(ana, { whoops: 12 });
  fake.signInAs(ana);
  for (const n of [3, 4]) {
    const posted = await fake.postOffer([{ item: 'card', card: 'whoops', n }], [{ exact: { item: 'card', card: 'whoops' }, n: 2 }]);
    if (!posted.ok) throw new Error(posted.error);
  }
  fake.signInAs(root);
  const page = fake.tradingPage.bind(fake);
  vi.spyOn(fake, 'tradingPage').mockImplementation(async (...a) => ({ ...(await page(...a)), next: { at: '2000-01-01T00:00:00Z', id: 'none' } }));
  renderIn(fake, <TradesScreen />, { path: '/admin/trades' });
  await screen.findByRole('button', { name: CLOSE_A });
  return fake;
}

describe('lit: a close', () => {
  test.each(['refused', 'thrown'] as const)('%s: Close it is busy with focus, the rest of the closes held, and a held press does nothing', async (how) => {
    const fake = await open();
    const held = hold(fake, 'closeOfferAsAdmin');
    await press(CLOSE_A);
    await press(CLOSE_IT);
    expect(attrs(button(CLOSE_IT))).toEqual(BUSY);
    expect(button(CLOSE_IT)).toHaveFocus();
    expect(attrs(button(KEEP))).toEqual(HELD);
    expect(attrs(button(CLOSE_B))).toEqual(HELD);
    expect(attrs(button(MORE))).toEqual(REST);
    await press(CLOSE_IT);
    await press(KEEP);
    await press(CLOSE_B);
    expect(held.spy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('group', { name: `Close ${A}?` })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: `Close ${B}?` })).toBeNull();
    if (how === 'refused') await held.answer({ ok: false, error: 'Not that one.' }); else await held.fail();
    for (const name of [CLOSE_IT, KEEP, CLOSE_B]) expect([name, attrs(button(name))]).toEqual([name, REST]);
  });
});

describe('lit: Show more offers', () => {
  test('busy with focus and a meter, reading once, and at rest when the read fails', async () => {
    const fake = await open();
    const reads = vi.mocked(fake.tradingPage);
    const before = reads.mock.calls.length;
    let fail!: () => void;
    reads.mockImplementationOnce(() => new Promise((_, reject) => { fail = () => reject(new Error('offline')); }));
    await press(MORE);
    expect(attrs(button(MORE))).toEqual(BUSY);
    expect(button(MORE)).toHaveFocus();
    expect(attrs(button(CLOSE_A))).toEqual(REST);
    await waitFor(() => expect(button(MORE)).toHaveAttribute('data-kb-waiting'));
    await press(MORE);
    expect(reads.mock.calls.length).toBe(before + 1);
    fail();
    await screen.findByRole('alert');
    await waitFor(() => expect(attrs(button(MORE))).toEqual(REST));
    await press(MORE);
    expect(reads.mock.calls.length).toBe(before + 2);
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('Close it is busy alone; the others stay pressable and do what they did', async () => {
    const fake = await open();
    const held = hold(fake, 'closeOfferAsAdmin');
    await press(CLOSE_A);
    await press(CLOSE_IT);
    expect(attrs(button(CLOSE_IT))).toEqual(BUSY);
    expect(attrs(button(KEEP))).toEqual(REST);
    expect(attrs(button(CLOSE_B))).toEqual(REST);
    await press(CLOSE_B);
    expect(screen.getByRole('group', { name: `Close ${B}?` })).toBeInTheDocument();
    expect(held.spy).toHaveBeenCalledTimes(1);
  });

  test('Show more offers draws no wait, and a second press reads nothing', async () => {
    const fake = await open();
    const reads = vi.mocked(fake.tradingPage);
    const before = reads.mock.calls.length;
    reads.mockImplementationOnce(() => new Promise(() => {}));
    await press(MORE);
    await press(MORE);
    expect(attrs(button(MORE))).toEqual(REST);
    expect(button(MORE)).not.toHaveAttribute('data-kb-waiting');
    expect(reads.mock.calls.length).toBe(before + 1);
  });
});
