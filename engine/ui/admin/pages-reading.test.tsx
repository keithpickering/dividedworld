/**
 * The admin pages' own reads (the glass-loading plan, Task 8; its design, section 2.6): a wait is the meter with its words for a screen
 * reader, nothing is claimed before the read lands, and a failed read offers Try again, which hands focus to what lands.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { attrs, BUSY, hold } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { JobsScreen } from './Jobs.tsx';
import { LinksScreen } from './Links.tsx';
import { MachineScreen } from './Machine.tsx';
import { TradesScreen } from './Trades.tsx';
import { TrophiesScreen } from './Trophies.tsx';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const open = (element: ReactElement, path: string, arrange: (fake: Fake) => void = () => {}) => {
  const fake = buildWorld();
  const root = fake.seed.account('root', { admin: true });
  fake.signInAs(root);
  if (path === '/admin/links') fake.setLinks({ flags: [], known: [], allowed: [], more: false });
  arrange(fake);
  renderIn(fake, element, { path });
  return fake;
};
const said = () => screen.queryAllByRole('status').map((s) => s.textContent);
const loading = (what: string) => waitFor(() => expect(said()).toContain(`Loading ${what}.`));
const never = () => new Promise<never>(() => {});

type Read = 'adminMachine' | 'adminStaffPins' | 'adminAwards' | 'linksPage' | 'adminJobs' | 'tradingPage' | 'isAdmin';
const PAGES: readonly (readonly [ReactElement, string, Read, string, string, string, RegExp])[] = [
  /* page, path, read, what, failure sentence, a heading or words once landed, what is not claimed while it is out */
  [<MachineScreen />, '/admin/machine', 'adminMachine', 'the machine', 'The machine could not be read.', 'Save changes', /Save changes/u],
  [<MachineScreen />, '/admin/machine', 'adminStaffPins', 'the pinned staff threads', 'The pinned staff threads could not be read.', 'No staff thread is pinned.', /No staff thread/u],
  [<TrophiesScreen />, '/admin/trophies', 'adminAwards', 'the trophies page', 'This page could not be read.', 'Recent awards', /No trophy|No award/u],
  [<LinksScreen />, '/admin/links', 'linksPage', 'the account links', 'The page could not be read.', 'Open flags', /No open flags|No known links/u],
  [<JobsScreen />, '/admin/jobs', 'adminJobs', 'the jobs', 'The jobs could not be read.', 'Schedule', /running|stopped/u],
  [<TradesScreen />, '/admin/trades', 'tradingPage', 'the open offers', 'The offers could not be read.', 'No offers are open.', /No offers are open/u],
  [<TradesScreen />, '/admin/trades', 'isAdmin', 'the open offers', 'The page could not check whether you are an admin.', 'No offers are open.', /No offers are open/u],
];

describe.each(PAGES)('%#: %s', (element, path, read, what, failure, landed, claim) => {
  test(`${read}: a wait says "Loading ${what}." and claims nothing`, async () => {
    open(element, path, (fake) => { vi.spyOn(fake, read).mockImplementation(never); });
    await loading(what);
    expect(document.querySelector('.kb-reading .kb-spinner')).not.toBeNull();
    expect(document.body.textContent).not.toMatch(claim);
  });

  test(`${read}: a failed read offers Try again, which lands and hands on focus`, async () => {
    const fake = open(element, path, (f) => { vi.spyOn(f, read).mockRejectedValueOnce(new Error('down')); });
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('alert')).toHaveTextContent(failure);
    expect(screen.getByRole('alert').textContent).not.toMatch(/Reload/u);
    expect(document.body.textContent).not.toMatch(claim);
    again.focus();
    fireEvent.click(again);
    await waitFor(() => expect(document.body.textContent).toContain(landed));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(document.activeElement).toHaveClass('kb-reading');
    expect(fake[read]).toHaveBeenCalledTimes(2);
  });
});

test('the admin check still out says the page is loading', async () => {
  for (const [element, path, what] of [[<MachineScreen />, '/admin/machine', 'the machine'], [<TrophiesScreen />, '/admin/trophies', 'the trophies page'], [<JobsScreen />, '/admin/jobs', 'the jobs'], [<TradesScreen />, '/admin/trades', 'the open offers']] as const) {
    open(element, path, (fake) => { vi.spyOn(fake, 'isAdmin').mockImplementation(never); });
    await loading(what);
    expect(within(document.body).getByRole('heading', { level: 1 })).toBeInTheDocument();
    cleanup();
  }
});

test('trades: with the admin check and the offers read both down, Try again waits through both reads', async () => {
  let down = true;
  let land!: () => void;
  const fake = open(<TradesScreen />, '/admin/trades', (f) => {
    const real = f.tradingPage.bind(f);
    vi.spyOn(f, 'isAdmin').mockRejectedValueOnce(new Error('down'));
    vi.spyOn(f, 'tradingPage').mockImplementation((...a) => (down ? Promise.reject(new Error('down')) : new Promise((resolve) => { land = () => resolve(real(...a)); })));
  });
  const again = await screen.findByRole('button', { name: 'Try again' });
  const admin = hold(fake, 'isAdmin');
  down = false;
  again.focus();
  fireEvent.click(again);
  const waiting = () => {
    expect(screen.queryByRole('alert')).toBeNull();
    expect(attrs(screen.getByRole<HTMLButtonElement>('button', { name: 'Try again' }))).toEqual(BUSY);
  };
  waiting();
  await admin.answer(true);
  waiting();
  land();
  expect(await screen.findByText('No offers are open.')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

describe('a read again that fails over content on show keeps it, with the sentence beside it', () => {
  const kept = (sentence: string) => {
    expect(screen.getByRole('alert')).toHaveTextContent(sentence);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  };

  test('the machine, with a price typed while it was read', async () => {
    const fake = open(<MachineScreen />, '/admin/machine');
    const prices = await screen.findAllByRole('textbox', { name: /: price$/u });
    await userEvent.clear(prices[0]!);
    await userEvent.type(prices[0]!, '7.77');
    let fail!: () => void;
    const read = vi.spyOn(fake, 'adminMachine').mockImplementation(() => new Promise((_, no) => { fail = () => no(new Error('down')); }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(read).toHaveBeenCalled());
    const price = screen.getAllByRole('textbox', { name: /: price$/u })[0]!;
    await userEvent.clear(price);
    await userEvent.type(price, '8.88');
    fail();
    await screen.findAllByRole('alert');
    expect(price).toBeInTheDocument();
    expect(price).toHaveValue('8.88');
    kept('The machine could not be read.');
  });

  test('trophies, with a name typed', async () => {
    const fake = open(<TrophiesScreen />, '/admin/trophies');
    const name = await screen.findByRole('textbox', { name: 'Name' });
    await userEvent.type(name, 'Cup');
    vi.spyOn(fake, 'adminAwards').mockRejectedValue(new Error('down'));
    await userEvent.type(screen.getAllByRole('textbox', { name: 'To the character' })[0]!, 'Nobody');
    /* Make it reads the page again once the kind is made. */
    vi.spyOn(fake, 'makeTrophy').mockResolvedValue({ ok: true, value: { trophy: 'cup' } } as never);
    await userEvent.click(screen.getByRole('button', { name: 'Make it' }));
    await screen.findAllByRole('alert');
    expect(screen.getByRole('heading', { name: 'Recent awards' })).toBeInTheDocument();
    expect(screen.getAllByRole('textbox', { name: 'To the character' })[0]).toHaveValue('Nobody');
    kept('This page could not be read.');
  });

  test('account links, with an address typed on a door flag', async () => {
    const door = (id: number, account: string) => ({ id, signal: 'door' as const, at: '2031-03-01T12:00:00Z', evidence: {}, a: { account, characters: [account] }, b: null });
    const fake = open(<LinksScreen />, '/admin/links');
    cleanup();
    fake.setLinks({ flags: [door(1, 'Solo'), door(2, 'Duet')], known: [], more: false });
    renderIn(fake, <LinksScreen />, { path: '/admin/links' });
    const fields = await screen.findAllByRole('textbox');
    await userEvent.type(fields[1]!, 'someone@example.test');
    vi.spyOn(fake, 'linksPage').mockRejectedValue(new Error('down'));
    await userEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0]!);
    await screen.findAllByRole('alert');
    expect(screen.getByRole('heading', { name: 'Open flags' })).toBeInTheDocument();
    expect(fields[1]).toBeInTheDocument();
    expect(fields[1]).toHaveValue('someone@example.test');
    kept('The page could not be read.');
  });
});

test('account links: the lead and the admin strip stay on show while Try again reads', async () => {
  const fake = open(<LinksScreen />, '/admin/links', (f) => { vi.spyOn(f, 'linksPage').mockRejectedValueOnce(new Error('down')); });
  const again = await screen.findByRole('button', { name: 'Try again' });
  hold(fake, 'linksPage');
  fireEvent.click(again);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('navigation', { name: 'Admin pages' })).toBeInTheDocument();
  expect(screen.getByText(/^Logins that may belong to one player\./u)).toBeInTheDocument();
});
