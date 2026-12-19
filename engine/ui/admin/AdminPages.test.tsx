import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { shortTime } from '../postbit/dates.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { AdminPages } from './AdminPages.tsx';

afterEach(cleanup);

const MINUTE = 60_000;
const isoAgo = (fake: Fake, minutes: number) => new Date(fake.clock.now() - minutes * MINUTE).toISOString();

function world(stopped: Record<string, number> = {}): Fake {
  const fake = buildWorld();
  for (const [job, minutes] of Object.entries(stopped)) fake.seed.job(job, { lastOkAt: isoAgo(fake, minutes) });
  fake.signInAs(fake.seed.account('strip-admin', { admin: true }));
  return fake;
}
const open = (fake: Fake) => renderIn(fake, <AdminPages current="moves" />, { path: '/admin/queue' });

describe('the admin pages strip', () => {
  test('has Trades after Jobs', async () => {
    open(world());
    const nav = await screen.findByRole('navigation', { name: 'Admin pages' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Moves', 'Reports', 'The machine', 'Trophies', 'Jobs', 'Links', 'Trades']);
  });

  test('is a row of tabs (Tabs as a nav), the current page a marked tab and never a button', async () => {
    open(world());
    const nav = await screen.findByRole('navigation', { name: 'Admin pages' });
    const links = within(nav).getAllByRole('link');
    expect(links.every((a) => a.classList.contains('kb-glass-tab'))).toBe(true);
    expect(nav.querySelector('.kb-glass-button')).toBeNull();
    const current = links.filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current.map((a) => a.textContent)).toEqual(['Moves']);
    expect(current[0]!.querySelector('.kb-glass-tab-bar')).not.toBeNull();
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/admin/queue', '/admin/reports', '/admin/machine', '/admin/trophies', '/admin/jobs', '/admin/links', '/admin/trades']);
  });

  test.each([['moves', 'Moves'], ['reports', 'Reports'], ['machine', 'The machine'], ['trophies', 'Trophies'], ['jobs', 'Jobs'], ['links', 'Links'], ['trades', 'Trades']] as const)('on %s, only %s is the current page', async (page, label) => {
    renderIn(world(), <AdminPages current={page} />, { path: '/admin/queue' });
    const nav = await screen.findByRole('navigation', { name: 'Admin pages' });
    const current = within(nav).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current.map((a) => a.textContent)).toEqual([label]);
  });

  test('shows no line while every job is running', async () => {
    open(world());
    await screen.findByRole('navigation', { name: 'Admin pages' });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('says one job has stopped, since when, and links to Jobs', async () => {
    const fake = world({ 'kayfabb-conceal': 30 });
    open(fake);
    const line = await screen.findByRole('status');
    expect(line).toHaveTextContent(`1 job has stopped: conceal, since ${shortTime(isoAgo(fake, 30), fake.clock.now())}.`);
    expect(within(line).getByRole('link', { name: /1 job has stopped/u })).toHaveAttribute('href', '/admin/jobs');
  });

  test('names two stopped jobs in the jobs\' order, with the earliest since', async () => {
    const fake = world({ 'kayfabb-write': 50, 'kayfabb-mail': 30 });
    open(fake);
    const line = await screen.findByRole('status');
    expect(line).toHaveTextContent(`2 jobs have stopped: mail, write, since ${shortTime(isoAgo(fake, 50), fake.clock.now())}.`);
  });

  const NO_ADDRESS = 'No admin address is set (Settings.conduct.adminAddress). Until it is, moderation emails wait unsent, and the door\'s variant-address email goes out with no reply address: it tells a newcomer to sign in with the address they first used, or to ask for a code again later.';

  test('warns plainly, in a status, while no admin address is set', async () => {
    const fake = world();
    fake.seed.mailWaiting(0);
    open(fake);
    const warning = await screen.findByText(NO_ADDRESS);
    expect(warning).toHaveAttribute('role', 'status');
  });

  test('shows no such warning once an admin address is set', async () => {
    open(world());
    await screen.findByRole('navigation', { name: 'Admin pages' });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/No admin address is set/u)).toBeNull();
  });

  test('leaves the warning to the Reports page there, which says the same in its own notice', async () => {
    const fake = world();
    fake.seed.mailWaiting(0);
    renderIn(fake, <AdminPages current="reports" />, { path: '/admin/reports' });
    await screen.findByRole('navigation', { name: 'Admin pages' });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/No admin address is set/u)).toBeNull();
  });

  test('shows no such warning where the read answers null (not an admin)', async () => {
    const fake = world();
    fake.seed.mailWaiting(0);
    vi.spyOn(fake, 'adminAddressSet').mockResolvedValue(null);
    open(fake);
    await screen.findByRole('navigation', { name: 'Admin pages' });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/No admin address is set/u)).toBeNull();
  });

  test('shows no such warning where the read fails', async () => {
    const fake = world();
    fake.seed.mailWaiting(0);
    vi.spyOn(fake, 'adminAddressSet').mockRejectedValue(new Error('down'));
    open(fake);
    await screen.findByRole('navigation', { name: 'Admin pages' });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/No admin address is set/u)).toBeNull();
  });
});
