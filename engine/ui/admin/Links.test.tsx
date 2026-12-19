import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
    expect(await screen.findByRole('form', { name: /^Outcome for the second account/ })).toBeInTheDocument();
    expect(close).not.toHaveBeenCalled();
    expect(decide).not.toHaveBeenCalled();
  });

  test('deciding calls decide for that account and closes the flag as acted', async () => {
    const fake = open(page());
    const close = vi.spyOn(fake, 'closeLinkFlag');
    const decide = vi.spyOn(fake, 'decide');
    await userEvent.click(within(await item('Signed in from')).getByRole('button', { name: 'Act on second account' }));
    const form = await screen.findByRole('form', { name: /^Outcome for the second account/ });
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
    const form = await screen.findByRole('form', { name: /^Outcome for the first account/ });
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

const VOTES_WORDS = "7 of 12 votes in 14 days went to the second account's characters.";

describe('names and descriptions', () => {
  test('each flag button is described by its flag\'s sentence, and Remove by its two accounts', async () => {
    const p = page();
    open({ ...p, known: [{ a: acct('k1', 'Wren'), b: acct('k2', 'Yarrow'), at: AT }] });
    await screen.findByText(VOTES_WORDS);
    for (const name of ['Dismiss', 'Mark as known link', 'Act on first account', 'Act on second account']) {
      expect(screen.getByRole('button', { name, description: VOTES_WORDS })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Remove', description: 'Wren Yarrow' })).toBeInTheDocument();
  });

  test('forms open on two flags differ by the characters of their account', async () => {
    open(page());
    await userEvent.click(within(await item('7 of 12')).getByRole('button', { name: 'Act on first account' }));
    await userEvent.click(within(await item('Signed in from')).getByRole('button', { name: 'Act on second account' }));
    expect(screen.getByRole('form', { name: 'Outcome for the first account (Mira, Dax)' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Outcome for the second account (Quill)' })).toBeInTheDocument();
  });
});

describe('focus', () => {
  test('opening the form focuses its first radio, and Cancel returns focus to the button that opened it', async () => {
    open(page());
    const opener = within(await item('7 of 12')).getByRole('button', { name: 'Act on second account' });
    await userEvent.click(opener);
    const form = await screen.findByRole('form', { name: /^Outcome for the second account/ });
    expect(within(form).getByRole('radio', { name: 'Nudge' })).toHaveFocus();
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form', { name: /^Outcome/ })).toBeNull();
    expect(opener).toHaveFocus();
  });

  test('after Remove, focus goes to the Known links heading', async () => {
    open({ flags: [], more: false, known: [{ a: acct('k1', 'Wren'), b: acct('k2', 'Yarrow'), at: AT }] });
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await screen.findByText('No known links.');
    expect(screen.getByRole('heading', { name: 'Known links' })).toHaveFocus();
  });
});

describe('a decision and its close', () => {
  test('when the close fails after decide went through, a second press retries only the close', async () => {
    const fake = open(page());
    const decide = vi.spyOn(fake, 'decide');
    const close = vi.spyOn(fake, 'closeLinkFlag').mockResolvedValueOnce({ ok: false, error: 'try later' });
    await userEvent.click(within(await item('Signed in from')).getByRole('button', { name: 'Act on first account' }));
    const form = await screen.findByRole('form', { name: /^Outcome for the first account/ });
    await userEvent.click(within(form).getByRole('radio', { name: 'Ban' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Decide' }));
    expect(await screen.findByText(/did not close: try later\. Press Decide again/)).toBeInTheDocument();
    for (const radio of within(form).getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(within(form).getByLabelText('A note for the player')).toBeDisabled();
    await userEvent.click(within(form).getByRole('button', { name: 'Decide' }));
    await waitFor(() => expect(close).toHaveBeenCalledTimes(2));
    expect(decide).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText('Signed in from', { exact: false })).toBeNull());
  });

  test('a suspension passes its end date as an ISO time, and lift passes no note', async () => {
    const fake = open(page());
    const decide = vi.spyOn(fake, 'decide');
    await userEvent.click(within(await item('Signed in from')).getByRole('button', { name: 'Act on first account' }));
    let form = await screen.findByRole('form', { name: /^Outcome for the first account/ });
    await userEvent.click(within(form).getByRole('radio', { name: 'Suspend' }));
    fireEvent.change(within(form).getByLabelText('Suspended until (UTC)'), { target: { value: '2032-01-02T03:04' } });
    await userEvent.type(within(form).getByLabelText('A note for the player'), 'Cool off');
    await userEvent.click(within(form).getByRole('button', { name: 'Decide' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith({ account: 'acc-c' }, 'suspend', '2032-01-02T03:04:00.000Z', 'Cool off'));
    await userEvent.click(within(await item('7 of 12')).getByRole('button', { name: 'Act on first account' }));
    form = await screen.findByRole('form', { name: /^Outcome for the first account/ });
    await userEvent.type(within(form).getByLabelText('A note for the player'), 'typed then lifted');
    await userEvent.click(within(form).getByRole('radio', { name: 'Lift a bar' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Decide' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith({ account: 'acc-a' }, 'lift', undefined, undefined));
  });
});

describe('more states', () => {
  test('the more note, and a known link drawn with both accounts', async () => {
    open({ ...page(), more: true, known: [{ a: acct('k1', 'Wren'), b: acct('k2', 'Yarrow', 'Zinc'), at: AT }] });
    expect(await screen.findByText(/More flags are waiting than are listed here/)).toBeInTheDocument();
    const link = screen.getByRole('button', { name: 'Remove' }).closest('li')!;
    expect(link.textContent).toContain('Wren');
    expect(link.textContent).toContain('Yarrow, Zinc');
  });

  test('a failed read says so', async () => {
    const fake = buildWorld();
    vi.spyOn(fake, 'linksPage').mockRejectedValue(new Error('down'));
    renderIn(fake, <LinksScreen />, { path: '/admin/links' });
    expect(await screen.findByRole('alert')).toHaveTextContent('The page could not be read. Reload it to try again.');
  });

  test('a refused Remove and a refused Mark as known link are said, and nothing leaves', async () => {
    const fake = open({ ...page(), known: [{ a: acct('k1', 'Wren'), b: acct('k2', 'Yarrow'), at: AT }] });
    vi.spyOn(fake, 'removeKnownLink').mockResolvedValue({ ok: false, error: 'no such link' });
    vi.spyOn(fake, 'closeLinkFlag').mockResolvedValue({ ok: false, error: 'not allowed' });
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('No such link.')).toBeInTheDocument();
    expect(screen.getByText('Wren', { exact: false })).toBeInTheDocument();
    await userEvent.click(within(await item('7 of 12')).getByRole('button', { name: 'Mark as known link' }));
    expect(await screen.findByText('Not allowed.')).toBeInTheDocument();
    expect(screen.getByText('7 of 12', { exact: false })).toBeInTheDocument();
  });
});

describe('known links', () => {
  test('with none, the section says so and holds no list', async () => {
    open(page());
    const heading = await screen.findByRole('heading', { name: 'Known links' });
    const section = heading.closest('section')!;
    expect(within(section).getByText('No known links.')).toBeInTheDocument();
    expect(within(section).queryByRole('list')).toBeNull();
    expect(within(section).queryAllByRole('listitem')).toHaveLength(0);
  });
});
