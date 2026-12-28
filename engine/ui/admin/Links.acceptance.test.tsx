/**
 * Acceptance (the one-account plan, Task 8): the links page at /admin/links, drawn by LinksScreen from `linksPage`, with its Dismiss, Mark as known link and Remove
 * buttons. Under Vitest with jsdom, for the real screen in the engine's own test world; the fake's `setLinks` holds the page and its closes act on it as the SQL would.
 *
 * Not decided by the Spec, so not asserted: what the outcome form that Act on first account and Act on second account open looks like, and so what deciding in it
 * does (the Spec says only that it closes the flag as 'acted'; the cases check only that pressing the button closes nothing), the words around `more`, how the lists are
 * marked up beyond one `li` a flag and one a known link, the heading levels, how an account shows in a known link (its names, not the First/Second labels), and what
 * the page says before it has loaded.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LinksScreen } from './Links.tsx';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const acct = (account: string, ...characters: string[]) => ({ account, characters });
const NET = { sign_ins: 4, days: 30 };
const VOTES = { votes: 7, of: 12, days: 14 };
const SENTENCES = {
  door: 'A different spelling of this account\'s address asked for a code.',
  network: 'Signed in from the same network 4 times in 30 days.',
  votes: '7 of 12 votes in 14 days went to the second account\'s characters.',
};
const AT = '2031-03-01T12:00:00Z';

/** Three flags, newest first as given: votes (a with two characters, b with none), network, and a door flag with no second account. */
const three = () => ({
  flags: [
    { id: 3, signal: 'votes' as const, at: AT, evidence: VOTES, a: acct('acc-a', 'Mira', 'Dax'), b: acct('acc-b') },
    { id: 2, signal: 'network' as const, at: AT, evidence: NET, a: acct('acc-c', 'Pip'), b: acct('acc-d', 'Quill', 'Rue') },
    { id: 1, signal: 'door' as const, at: AT, evidence: {}, a: acct('acc-e', 'Solo'), b: null },
  ],
  more: false,
  known: [] as { a: ReturnType<typeof acct>; b: ReturnType<typeof acct>; at: string }[],
});

function open(page: ReturnType<typeof three> | null) {
  const fake = buildWorld();
  fake.setLinks(page);
  const view = renderIn(fake, <LinksScreen />, { path: '/admin/links' });
  return { fake, view };
}
/** The list item that holds a sentence: of those that do, the smallest, so that a list around them is not it. */
const flagItem = async (sentence: string): Promise<HTMLElement> => {
  await screen.findByText(sentence, { exact: false });
  const matches = screen.getAllByRole('listitem').filter((li) => (li.textContent ?? '').includes(sentence));
  expect(matches.length, `no list item holds "${sentence}"`).toBeGreaterThan(0);
  return matches.sort((x, y) => (x.textContent ?? '').length - (y.textContent ?? '').length)[0]!;
};
const press = (item: HTMLElement, name: string) => userEvent.click(within(item).getByRole('button', { name }));

describe('who sees it', () => {
  test('a caller with no page sees exactly the line for admins', async () => {
    open(null);
    expect(await screen.findByText('This page is for admins.')).toBeInTheDocument();
    expect(screen.queryByText('No open flags.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });
});

describe('the page', () => {
  test('is headed Account links, and with nothing to show says so twice', async () => {
    open({ flags: [], more: false, known: [] });
    expect(await screen.findByRole('heading', { name: 'Account links' })).toBeInTheDocument();
    expect(screen.getByText('No open flags.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Known links' })).toBeInTheDocument();
    expect(screen.getByText('No known links.')).toBeInTheDocument();
  });

  test('has one list item a flag, newest first as given, each with the sentence of its signal', async () => {
    open(three());
    const votes = await flagItem(SENTENCES.votes);
    const network = await flagItem(SENTENCES.network);
    const door = await flagItem(SENTENCES.door);
    expect(new Set([votes, network, door]).size).toBe(3);
    expect(votes.compareDocumentPosition(network) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(network.compareDocumentPosition(door) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('No open flags.')).toBeNull();
  });

  test('shows each account by its characters joined by ", ", or No characters, the first as First account and the second as Second account', async () => {
    open(three());
    const votes = await flagItem(SENTENCES.votes);
    const text = votes.textContent ?? '';
    expect(text).toContain('First account');
    expect(text).toContain('Mira, Dax');
    expect(text).toContain('Second account');
    expect(text).toContain('No characters');
    expect(text.indexOf('First account')).toBeLessThan(text.indexOf('Second account'));
    const network = (await flagItem(SENTENCES.network)).textContent ?? '';
    expect(network).toContain('Pip');
    expect(network).toContain('Quill, Rue');
    const door = (await flagItem(SENTENCES.door)).textContent ?? '';
    expect(door).toContain('First account');
    expect(door).toContain('Solo');
    expect(door).not.toContain('Second account');
  });

  test('gives each flag the buttons its pair allows: Dismiss and Act on first account always, the rest where there is a second account', async () => {
    open(three());
    for (const sentence of [SENTENCES.votes, SENTENCES.network]) {
      const item = await flagItem(sentence);
      for (const name of ['Dismiss', 'Mark as known link', 'Act on first account', 'Act on second account']) {
        expect(within(item).getByRole('button', { name }), `${sentence}: ${name}`).toBeInTheDocument();
      }
    }
    const door = await flagItem(SENTENCES.door);
    expect(within(door).getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    expect(within(door).getByRole('button', { name: 'Act on first account' })).toBeInTheDocument();
    expect(within(door).queryByRole('button', { name: 'Mark as known link' })).toBeNull();
    expect(within(door).queryByRole('button', { name: 'Act on second account' })).toBeNull();
  });
});

describe('the buttons', () => {
  test('Dismiss closes the flag as dismissed, and the flag leaves the list', async () => {
    const { fake } = open(three());
    const closed = vi.spyOn(fake, 'closeLinkFlag');
    const network = await flagItem(SENTENCES.network);
    await press(network, 'Dismiss');
    expect(closed).toHaveBeenCalledTimes(1);
    expect(closed).toHaveBeenCalledWith(2, 'dismissed');
    await waitFor(() => expect(screen.queryByText(SENTENCES.network, { exact: false })).toBeNull());
    expect(screen.getByText(SENTENCES.votes, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(SENTENCES.door, { exact: false })).toBeInTheDocument();
  });

  test('Mark as known link closes the flag as known, moves the pair under Known links and takes every open flag of the pair off the list', async () => {
    const page = three();
    // A second flag for the same pair, of another signal, and the pair's names on neither of the other flags.
    const pair = { id: 4, signal: 'network' as const, at: AT, evidence: NET, a: acct('acc-a', 'Mira', 'Dax'), b: acct('acc-b') };
    const { fake } = open({ ...page, flags: [...page.flags, pair] });
    const closed = vi.spyOn(fake, 'closeLinkFlag');
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    const votes = await flagItem(SENTENCES.votes);
    await press(votes, 'Mark as known link');
    expect(closed).toHaveBeenCalledWith(3, 'known');
    await waitFor(() => expect(screen.queryByText(SENTENCES.votes, { exact: false })).toBeNull());
    // Flag 4 is the same pair's: gone with it. The network flag of acc-c and acc-d, and the door flag, stay.
    expect(screen.getAllByText(SENTENCES.network, { exact: false })).toHaveLength(1);
    expect(screen.getByText(SENTENCES.door, { exact: false })).toBeInTheDocument();
    expect(screen.queryByText('No known links.')).toBeNull();
    const remove = screen.getAllByRole('button', { name: 'Remove' });
    expect(remove).toHaveLength(1);
    const link = remove[0]!.closest('li')!;
    expect(link.textContent).toContain('Mira, Dax');
  });

  test('Known links has one list item a link with its two accounts and a Remove button, and Remove removes it', async () => {
    const page = { flags: [], more: false, known: [{ a: acct('acc-f', 'Wren'), b: acct('acc-g', 'Yarrow', 'Zinc'), at: AT }, { a: acct('acc-h', 'Ash'), b: acct('acc-i'), at: AT }] };
    const { fake } = open(page);
    const removed = vi.spyOn(fake, 'removeKnownLink');
    expect(await screen.findAllByRole('button', { name: 'Remove' })).toHaveLength(2);
    expect(screen.queryByText('No known links.')).toBeNull();
    const first = screen.getAllByRole('button', { name: 'Remove' }).map((b) => b.closest('li')!).find((li) => (li.textContent ?? '').includes('Wren'))!;
    expect(first.textContent).toContain('Yarrow, Zinc');
    await userEvent.click(within(first).getByRole('button', { name: 'Remove' }));
    expect(removed).toHaveBeenCalledTimes(1);
    expect(removed).toHaveBeenCalledWith('acc-f', 'acc-g');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(1));
    expect(screen.queryByText('Wren', { exact: false })).toBeNull();
    const last = screen.getByRole('button', { name: 'Remove' });
    await userEvent.click(last);
    expect(removed).toHaveBeenLastCalledWith('acc-h', 'acc-i');
    expect(await screen.findByText('No known links.')).toBeInTheDocument();
  });

  test('Act on first account and Act on second account close nothing by being pressed: the flag stays', async () => {
    const { fake } = open(three());
    const closed = vi.spyOn(fake, 'closeLinkFlag');
    const votes = await flagItem(SENTENCES.votes);
    await press(votes, 'Act on first account');
    await press(await flagItem(SENTENCES.votes), 'Act on second account');
    expect(closed).not.toHaveBeenCalled();
    expect(screen.getByText(SENTENCES.votes, { exact: false })).toBeInTheDocument();
  });
});
