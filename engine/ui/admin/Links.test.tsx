import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { LinksPage } from '../data/api.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { flagSentence, LinksScreen } from './Links.tsx';

afterEach(cleanup);

const acct = (account: string, ...characters: string[]) => ({ account, characters });
const AT = '2031-03-01T12:00:00Z';
const page = (): LinksPage => ({
  flags: [
    { id: 3, signal: 'votes', at: AT, evidence: { votes: 7, of: 12, days: 14 }, a: acct('acc-a', 'Mira', 'Dax'), b: acct('acc-b') },
    { id: 2, signal: 'network', at: AT, evidence: { sign_ins: 4, days: 30 }, a: acct('acc-c', 'Pip'), b: acct('acc-d', 'Quill') },
    { id: 1, signal: 'door', at: AT, evidence: {}, a: acct('acc-e', 'Solo'), b: null },
  ],
  more: false,
  known: [],
});

function open(p: LinksPage | null, admin = true) {
  const fake = buildWorld();
  if (admin) fake.signInAs(fake.seed.account('links-admin', { admin: true }));
  fake.setLinks(p);
  renderIn(fake, <LinksScreen />, { path: '/admin/links' });
  return fake;
}
const item = async (text: string) => {
  await screen.findByText(text, { exact: false });
  return screen.getAllByRole('listitem').filter((li) => (li.textContent ?? '').includes(text)).sort((x, y) => (x.textContent ?? '').length - (y.textContent ?? '').length)[0]!;
};

describe('the sentences', () => {
  test.each([
    ['door', {}, "A different spelling of this account's address asked for a code."],
    ['network', { sign_ins: 4, days: 30 }, 'Signed in from the same network 4 times in 30 days.'],
    ['votes', { votes: 7, of: 12, days: 14 }, "7 of 12 votes in 14 days went to the second account's characters."],
  ] as const)('%s', (signal, evidence, words) => {
    expect(flagSentence({ id: 1, signal, at: AT, evidence, a: acct('x'), b: null })).toBe(words);
  });
});

describe('the page', () => {
  test('a caller with no page sees only the line for admins', async () => {
    open(null, false);
    expect(await screen.findByText('This page is for admins.')).toBeInTheDocument();
    expect(screen.queryByText('No open flags.')).toBeNull();
  });

  test('a door flag shows no second account and neither of its buttons', async () => {
    open(page());
    const door = await item("A different spelling");
    expect(door.textContent).not.toContain('Second account');
    expect(within(door).queryByRole('button', { name: 'Mark as known link' })).toBeNull();
    expect(within(door).queryByRole('button', { name: 'Act on second account' })).toBeNull();
    expect(within(door).getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    expect(within(door).getByRole('button', { name: 'Act on first account' })).toBeInTheDocument();
  });

  test('No characters is said for an account with none', async () => {
    open(page());
    expect((await item('7 of 12')).textContent).toContain('Second account: No characters');
  });

  test('Dismiss, Mark as known link and Remove call the data and the lists follow', async () => {
    const fake = open(page());
    const close = vi.spyOn(fake, 'closeLinkFlag');
    const remove = vi.spyOn(fake, 'removeKnownLink');
    await userEvent.click(within(await item('Signed in from')).getByRole('button', { name: 'Dismiss' }));
    expect(close).toHaveBeenCalledWith(2, 'dismissed');
    await waitFor(() => expect(screen.queryByText('Signed in from', { exact: false })).toBeNull());
    await userEvent.click(within(await item('7 of 12')).getByRole('button', { name: 'Mark as known link' }));
    expect(close).toHaveBeenCalledWith(3, 'known');
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(remove).toHaveBeenCalledWith('acc-a', 'acc-b');
    expect(await screen.findByText('No known links.')).toBeInTheDocument();
  });

  test('a refused close is said where it was pressed and the flag stays', async () => {
    const fake = open(page());
    vi.spyOn(fake, 'closeLinkFlag').mockResolvedValue({ ok: false, error: 'that flag is not open' });
    await userEvent.click(within(await item('Signed in from')).getByRole('button', { name: 'Dismiss' }));
    expect(await screen.findByText('That flag is not open.')).toBeInTheDocument();
    expect(screen.getByText('Signed in from', { exact: false })).toBeInTheDocument();
  });
});

describe('the outcome form', () => {
  test('opening it closes nothing and decides nothing', async () => {
    const fake = open(page());
    const close = vi.spyOn(fake, 'closeLinkFlag');
    const decide = vi.spyOn(fake, 'decide');
    await userEvent.click(within(await item('7 of 12')).getByRole('button', { name: 'Act on second account' }));
    expect(await screen.findByRole('form', { name: 'Outcome for the second account' })).toBeInTheDocument();
    expect(close).not.toHaveBeenCalled();
    expect(decide).not.toHaveBeenCalled();
  });

  test('deciding calls decide for that account and closes the flag as acted', async () => {
    const fake = open(page());
    const close = vi.spyOn(fake, 'closeLinkFlag');
    const decide = vi.spyOn(fake, 'decide');
    await userEvent.click(within(await item('Signed in from')).getByRole('button', { name: 'Act on second account' }));
    const form = await screen.findByRole('form', { name: 'Outcome for the second account' });
    await userEvent.click(within(form).getByRole('radio', { name: 'Nudge' }));
    await userEvent.type(within(form).getByLabelText('A note for the player'), 'Hello');
    await userEvent.click(within(form).getByRole('button', { name: 'Decide' }));
    await waitFor(() => expect(close).toHaveBeenCalledWith(2, 'acted'));
    expect(decide).toHaveBeenCalledWith({ account: 'acc-d' }, 'nudge', undefined, 'Hello');
    await waitFor(() => expect(screen.queryByText('Signed in from', { exact: false })).toBeNull());
  });

  test('a suspension needs an end date, and a refusal from decide leaves the flag open', async () => {
    const fake = open(page());
    const close = vi.spyOn(fake, 'closeLinkFlag');
    await userEvent.click(within(await item('Signed in from')).getByRole('button', { name: 'Act on first account' }));
    const form = await screen.findByRole('form', { name: 'Outcome for the first account' });
    await userEvent.click(within(form).getByRole('button', { name: 'Decide' }));
    expect(await screen.findByText('Pick an outcome.')).toBeInTheDocument();
    await userEvent.click(within(form).getByRole('radio', { name: 'Suspend' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Decide' }));
    expect(await screen.findByText('A suspension needs an end date.')).toBeInTheDocument();
    vi.spyOn(fake, 'decide').mockResolvedValue({ ok: false, error: 'nope' });
    await userEvent.click(within(form).getByRole('radio', { name: 'Ban' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Decide' }));
    expect(await screen.findByText('Nope.')).toBeInTheDocument();
    expect(close).not.toHaveBeenCalled();
  });
});
