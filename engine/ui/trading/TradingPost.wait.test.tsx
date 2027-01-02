/** The Trading Post's rail while a withdrawal or a read of more rows is out, the flag lit and dark. */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { renderIn } from '../test-world.tsx';
import { LoadedTrading } from '../loaded.tsx';
import { FACES, PACKS, players, post } from './test-trading.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const STALE = { at: '2000-01-01T00:00:00Z', id: 'none' };
const DARK_RAW = { busy: 'true', dim: 'true', held: null, disabled: false };

/** One offer of the reader's, and both rail reads saying there are more. */
async function open() {
  const p = players();
  await post(p, 'ana', [{ item: 'card', card: 'whoops', n: 1 }], [{ exact: { item: 'card', card: 'stick' }, n: 1 }]);
  p.as('ana');
  const page = p.fake.tradingPage.bind(p.fake);
  vi.spyOn(p.fake, 'tradingPage').mockImplementation(async (...a) => { const r = await page(...a); return a[0] === 'mine' ? { ...r, next: STALE } : r; });
  const recent = p.fake.tradesRecent.bind(p.fake);
  vi.spyOn(p.fake, 'tradesRecent').mockImplementation(async (...a) => ({ ...(await recent(...a)), next: STALE }));
  renderIn(p.fake, <LoadedTrading />, { instance: p.instance, cards: FACES, packs: PACKS as never, path: '/trading' });
  await screen.findByRole('button', { name: /^Withdraw:/u });
  return p;
}

const pane = (name: string) => screen.getByRole('region', { name: new RegExp(name, 'u') });
const moreIn = (name: string) => within(pane(name)).getByRole('button', { name: 'Show more' });

describe('lit: Withdraw it', () => {
  test.each(['refused', 'thrown'] as const)('%s: Keep it open is held while it is out, and back at rest after', async (how) => {
    const p = await open();
    const held = hold(p.fake, 'withdrawOffer');
    await userEvent.click(screen.getByRole('button', { name: /^Withdraw:/u }));
    const keep = screen.getByRole('button', { name: 'Keep it open' });
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw it' }));
    expect(attrs(screen.getByRole('button', { name: 'Withdraw it' }))).toEqual(BUSY);
    expect(attrs(keep)).toEqual(HELD);
    await userEvent.click(keep);
    expect(screen.getByRole('group', { name: 'Withdraw this offer?' })).toBeInTheDocument();
    if (how === 'refused') await held.answer({ ok: false, error: 'Not that one.' }); else await held.fail();
    await waitFor(() => expect(attrs(keep)).toEqual(REST));
    if (how === 'thrown') return;
    expect(screen.getByText('Not that one.')).toBeInTheDocument();
    await userEvent.click(keep);
    await userEvent.click(screen.getByRole('button', { name: /^Withdraw:/u }));
    expect(screen.getByRole('group', { name: 'Withdraw this offer?' })).toBeInTheDocument();
    expect(screen.queryByText('Not that one.')).toBeNull();
  });
});

describe.each([['Your offers', 'tradingPage'], ['Recently traded', 'tradesRecent']] as const)('lit: Show more in %s', (name, read) => {
  test.each(['answered', 'thrown'] as const)('%s: busy with focus and a meter over words that keep the underline, reading once', async (how) => {
    const p = await open();
    const spy = vi.mocked(p.fake[read] as (...a: unknown[]) => Promise<unknown>);
    const button = moreIn(name);
    const words = within(button).getByText('Show more');
    expect(words).toHaveClass('kb-trade-pane-word');
    expect(words.parentElement).toHaveClass('kb-wait-swap');
    expect(attrs(button)).toEqual(REST);
    const before = spy.mock.calls.length;
    const real = spy.getMockImplementation()!;
    let end!: () => void;
    spy.mockImplementationOnce((...args) => new Promise((resolve, reject) => { end = () => (how === 'thrown' ? reject(new Error('offline')) : void real(...args).then(resolve)); }));
    await userEvent.click(button);
    expect(attrs(button)).toEqual(BUSY);
    expect(button).toHaveFocus();
    await waitFor(() => expect(words.parentElement).toHaveAttribute('data-kb-waiting'));
    await userEvent.click(button);
    expect(spy.mock.calls.length).toBe(before + 1);
    await act(async () => { end(); });
    if (how === 'answered') await waitFor(() => expect(attrs(moreIn(name))).toEqual(REST));
    else expect(await within(pane(name)).findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('Keep it open stays pressable while the withdrawal is out', async () => {
    const p = await open();
    hold(p.fake, 'withdrawOffer');
    await userEvent.click(screen.getByRole('button', { name: /^Withdraw:/u }));
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw it' }));
    const keep = screen.getByRole('button', { name: 'Keep it open' });
    expect(attrs(keep)).toEqual(REST);
    await userEvent.click(keep);
    expect(screen.queryByRole('group', { name: 'Withdraw this offer?' })).toBeNull();
  });

  test.each([['Your offers', 'tradingPage'], ['Recently traded', 'tradesRecent']] as const)('Show more in %s says busy and dimmed, with no meter', async (name, read) => {
    const p = await open();
    const spy = vi.mocked(p.fake[read] as (...a: unknown[]) => Promise<unknown>);
    const button = moreIn(name);
    expect(button.querySelector('.kb-wait-swap')).toBeNull();
    expect(attrs(button)).toEqual(REST);
    spy.mockImplementationOnce(() => new Promise(() => {}));
    await userEvent.click(button);
    expect(attrs(button)).toEqual(DARK_RAW);
    expect(button.querySelector('.kb-spinner')).toBeNull();
  });
});
