/**
 * The admin pages' own reads (the glass-loading plan, Task 8; its design, section 2.6): a wait is the meter with its words for a screen
 * reader, nothing is claimed before the read lands, and a failed read offers Try again, which hands focus to what lands.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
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
