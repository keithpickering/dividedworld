/** What is happening, Task 5: the index's folders, their key, and Mark all as read. */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import type { IndexListener } from '../data/api.ts';
import { LoadedIndex } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

beforeEach(() => localStorage.clear());

const HOUR = 3_600_000;
const NEW = 'New posts';
const NONE = 'No new posts';
const MARK = 'Mark all as read';

/** Two open boards beside the staff's: General and Second. */
function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const mine = fake.seed.character(me, 'Pipewrench', 'heel', { at: fake.now() - 100 * HOUR });
  const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face', { at: fake.now() - 100 * HOUR });
  fake.seed.board('second', 'Second');
  const thread = (board: string, title: string) => fake.seed.thread(board, spritey, title, 'x', { at: fake.now() - 2 * HOUR }).thread;
  return { fake, me, mine, spritey, thread };
}

const rowOf = (board: string) => screen.getByRole('link', { name: board }).closest('tr')!;
const says = (board: string, state: string) => {
  expect(within(rowOf(board)).getByText(state)).toBeInTheDocument();
  expect(within(rowOf(board)).queryByText(state === NEW ? NONE : NEW)).toBeNull();
};
const show = async (fake: ReturnType<typeof buildWorld>) => {
  renderIn(fake, <LoadedIndex />, { boot: await fake.boot() });
  await screen.findByRole('link', { name: 'General' });
};

describe('the index\'s folders', () => {
  test('each board\'s row says whether it has new posts, with a matching folder that the key under the table shows', async () => {
    const { fake, me, thread } = world();
    thread('general', 'Alpha Thread');
    fake.signInAs(me);
    await show(fake);
    says('General', NEW);
    says('Second', NONE);
    const table = rowOf('General').closest('table')!;
    const drawn = (board: string) => rowOf(board).querySelector('svg')?.outerHTML;
    expect(drawn('General')).toBeTruthy();
    expect(drawn('Second')).toBeTruthy();
    expect(drawn('General')).not.toBe(drawn('Second'));
    const keyDrawings = [...document.querySelectorAll('svg')].filter((s) => !table.contains(s)).map((s) => s.outerHTML);
    expect(keyDrawings).toContain(drawn('General'));
    expect(keyDrawings).toContain(drawn('Second'));
    for (const state of [NEW, NONE]) {
      expect(screen.getAllByText(state).some((e) => !table.contains(e) && (table.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)).toBe(true);
    }
  });

  test('a live later post by another\'s character lights its board, and one by the reader\'s own does not', async () => {
    const { fake, me, mine, spritey, thread } = world();
    const general = thread('general', 'Alpha Thread');
    const second = thread('second', 'Beta Thread');
    fake.signInAs(me);
    fake.markRead(general, 1, null);
    fake.markRead(second, 1, null);
    let heard: IndexListener | null = null;
    const subscribe = fake.subscribeIndex.bind(fake);
    fake.subscribeIndex = (listener) => { heard = listener; return subscribe(listener); };
    await show(fake);
    says('General', NONE);
    says('Second', NONE);
    await waitFor(() => expect(heard).not.toBeNull());
    fake.clock.advance(60_000);
    fake.seed.post(second, mine, 'mine');
    fake.seed.post(general, spritey, 'theirs');
    const boards = await fake.boards();
    act(() => { for (const slug of ['second', 'general']) heard!.onBoard!(boards.find((b) => b.slug === slug)!); });
    await waitFor(() => says('General', NEW));
    expect(within(rowOf('Second')).getByRole('link', { name: 'Pipewrench' })).toBeInTheDocument();
    says('Second', NONE);
  });

  test('Mark all as read puts every folder out and Undo lights the same boards', async () => {
    const { fake, me, thread } = world();
    thread('general', 'Alpha Thread');
    fake.seed.board('third', 'Third');
    thread('second', 'Beta Thread');
    fake.signInAs(me);
    await show(fake);
    says('General', NEW);
    await userEvent.click(screen.getByRole('button', { name: MARK }));
    expect(await screen.findByText('Marked as read.')).toBeInTheDocument();
    for (const board of ['General', 'Second', 'Third']) says(board, NONE);
    expect(screen.queryByRole('button', { name: MARK })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => says('General', NEW));
    says('Second', NEW);
    says('Third', NONE);
  });

  test('a board goes quiet once its only unread thread has been read to the end', async () => {
    const { fake, me, thread } = world();
    const only = thread('general', 'Alpha Thread');
    fake.signInAs(me);
    await show(fake);
    says('General', NEW);
    cleanup();
    /* What opening a thread to its end writes. */
    await fake.markRead(only, 1, null);
    await show(fake);
    says('General', NONE);
  });
});
