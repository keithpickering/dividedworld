import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { TradesScreen } from './Trades.tsx';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** A player with Whoops! posts an offer for two of the same; then `as` signs in. */
async function world(as: 'admin' | 'player' = 'admin'): Promise<{ readonly fake: Fake; readonly offer: string; readonly ana: string }> {
  const fake = buildWorld();
  const root = fake.seed.account('root', { admin: true });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  fake.seed.cards(ana, { whoops: 5 });
  fake.signInAs(ana);
  const posted = await fake.postOffer([{ item: 'card', card: 'whoops', n: 3 }], [{ exact: { item: 'card', card: 'whoops' }, n: 2 }]);
  if (!posted.ok) throw new Error(posted.error);
  fake.signInAs(as === 'admin' ? root : bo);
  return { fake, offer: posted.value.offer, ana };
}
const open = (fake: Fake) => renderIn(fake, <TradesScreen />, { path: '/admin/trades' });

describe('the trades admin page', () => {
  test('a player is told it is for admins, nothing is listed and there is no Close', async () => {
    const { fake } = await world('player');
    const asked = vi.spyOn(fake, 'tradingPage');
    open(fake);
    expect(await screen.findByText('The trades page is for admins.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 40));
    expect(asked).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Close/u })).toBeNull();
  });

  test('an admin sees the open offers as the public list shows them, with no account, and the strip marks Trades', async () => {
    const { fake } = await world();
    open(fake);
    const list = await screen.findByRole('table', { name: 'Open offers' });
    const [row] = within(list).getAllByRole('row').slice(1);
    expect(row).toHaveTextContent('Whoops! ×3');
    expect(row).toHaveTextContent('Whoops! ×2');
    expect(row).not.toHaveTextContent(/ana/iu);
    const strip = screen.getByRole('navigation', { name: 'Admin pages' });
    expect(within(strip).getByRole('link', { name: 'Trades' })).toHaveAttribute('aria-current', 'page');
    expect(within(strip).getByRole('link', { name: 'Trades' })).toHaveAttribute('href', '/admin/trades');
  });

  test('with no open offer it says so', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('root', { admin: true }));
    open(fake);
    expect(await screen.findByText('No offers are open.')).toBeInTheDocument();
  });

  test('Close asks once, and the offer is closed only when it is confirmed', async () => {
    const { fake, offer } = await world();
    const closed = vi.spyOn(fake, 'closeOfferAsAdmin');
    open(fake);
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
    expect(closed).not.toHaveBeenCalled();
    expect(screen.getByText(/its items go back to the player who posted it/iu)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep it open' }));
    expect(closed).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
    expect(closed).toHaveBeenCalledWith(offer);
    expect(await screen.findByText('Offer closed.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Open offers' })).toBeNull();
    expect((await fake.tradingPage('open', null, false, null)).rows).toEqual([]);
  });

  test('a refusal is said where the offer is, and the offer stays', async () => {
    const { fake } = await world();
    vi.spyOn(fake, 'closeOfferAsAdmin').mockResolvedValueOnce({ ok: false, error: 'No such open offer.' });
    open(fake);
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close it' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No such open offer.');
    expect(screen.getByRole('table', { name: 'Open offers' })).toBeInTheDocument();
  });
});
