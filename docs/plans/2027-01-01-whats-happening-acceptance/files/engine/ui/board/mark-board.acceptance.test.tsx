/** What is happening, Task 4: NEW ends after 90 days, and a board can be marked as read, with Undo. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { NOT_SENT } from '../data/api.ts';
import { LoadedBoard } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

beforeEach(() => localStorage.clear());

const DAY = 86_400_000;
const MARK = 'Mark this board as read';

async function open(titles: readonly (readonly [string, number])[]) {
  const fake = buildWorld();
  const now = fake.now();
  const me = fake.seed.account('me');
  const mine = fake.seed.character(me, 'Pipewrench', 'heel', { at: now - 200 * DAY });
  const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face', { at: now - 200 * DAY });
  const ids = titles.map(([title, age]) => {
    const { thread } = fake.seed.thread('general', spritey, title, 'first', { at: now - age });
    fake.seed.post(thread, spritey, 'second', { at: now - age + 1000 });
    return thread;
  });
  fake.signInAs(me);
  let listening = 0;
  const subscribe = fake.subscribeBoard.bind(fake);
  fake.subscribeBoard = (board, listener) => { listening++; return subscribe(board, listener); };
  renderIn(fake, <LoadedBoard slug="general" />, { path: '/b/general', boot: await fake.boot() });
  await screen.findByRole('link', { name: titles[0]![0] });
  return { fake, mine, ids, subscribed: () => waitFor(() => expect(listening).toBeGreaterThan(0)) };
}

const rowOf = (title: string) => screen.getByRole('link', { name: title }).closest('tr')!;
const unread = (title: string) => within(rowOf(title)).queryByRole('link', { name: `First unread post in ${title}` });

function expectNew(title: string) {
  expect(unread(title)).not.toBeNull();
  expect(within(rowOf(title)).getByText(/^New\b/u)).toBeInTheDocument();
}
function expectNotNew(title: string) {
  expect(unread(title)).toBeNull();
  expect(within(rowOf(title)).queryByText(/^New\b/u)).toBeNull();
}

describe('unread on a board', () => {
  test('a thread with a recent unread post is new, and one quiet for over 90 days is not, though never read', async () => {
    await open([['Alpha Thread', DAY], ['Dusty Thread', 91 * DAY]]);
    expectNew('Alpha Thread');
    expectNotNew('Dusty Thread');
  });

  test('marking the board as read leaves no row new and offers Undo, which brings the same rows back', async () => {
    await open([['Alpha Thread', DAY], ['Beta Thread', 2 * DAY], ['Dusty Thread', 91 * DAY]]);
    await userEvent.click(screen.getByRole('button', { name: MARK }));
    expect(await screen.findByText('Marked as read.')).toBeInTheDocument();
    expectNotNew('Alpha Thread');
    expectNotNew('Beta Thread');
    expect(screen.queryByRole('button', { name: MARK })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: MARK })).toBeInTheDocument();
    await waitFor(() => expectNew('Alpha Thread'));
    expectNew('Beta Thread');
    expectNotNew('Dusty Thread');
    expect(screen.queryByText('Marked as read.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  test('after a mark, a row that gets a later post is new and links to that post', async () => {
    const { fake, mine, ids, subscribed } = await open([['Alpha Thread', DAY]]);
    await subscribed();
    await userEvent.click(screen.getByRole('button', { name: MARK }));
    await screen.findByText('Marked as read.');
    expectNotNew('Alpha Thread');
    fake.clock.advance(60_000);
    await act(async () => { expect((await fake.post(ids[0]!, mine, 'later', null)).ok).toBe(true); });
    await waitFor(() => expectNew('Alpha Thread'));
    expect(unread('Alpha Thread')).toHaveAttribute('href', `/t/${ids[0]}?page=1#post-3`);
  });

  test('a mark that is refused leaves the rows and the button as they were, and says why', async () => {
    const { fake } = await open([['Alpha Thread', DAY]]);
    const button = screen.getByRole('button', { name: MARK });
    fake.seed.offline(true);
    await userEvent.click(button);
    expect(await screen.findByText(NOT_SENT, { exact: false })).toBeInTheDocument();
    expectNew('Alpha Thread');
    expect(screen.getByRole('button', { name: MARK })).toBeInTheDocument();
    expect(screen.queryByText('Marked as read.')).toBeNull();
  });
});
