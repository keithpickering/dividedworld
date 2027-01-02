/** What is happening, Task 6: New posts, Threads you follow, and the links to them. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as loaded from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

beforeEach(() => localStorage.clear());

const Loaded = loaded as unknown as { LoadedNewPosts: () => ReactElement; LoadedFollowing: () => ReactElement };
const HOUR = 3_600_000;

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const mine = fake.seed.character(me, 'Pipewrench', 'heel', { at: fake.now() - 100 * HOUR });
  const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face', { at: fake.now() - 100 * HOUR });
  const thread = (title: string, replies = 0, age = 5 * HOUR) => {
    const made = fake.seed.thread('general', spritey, title, 'x', { at: fake.now() - age }).thread;
    for (let i = 0; i < replies; i++) fake.seed.post(made, spritey, `reply ${i}`, { at: fake.now() - age + (i + 1) * 1000 });
    return made;
  };
  return { fake, me, mine, spritey, thread };
}

const show = async (fake: ReturnType<typeof buildWorld>, element: ReactElement, path: string) => {
  renderIn(fake, element, { path, boot: await fake.boot() });
};

/** The largest element around a thread's title link that holds no other thread's: its row, however it is marked up. */
function rowOf(title: string, others: readonly string[]): HTMLElement {
  const links = others.map((o) => screen.getByRole('link', { name: o }));
  let row: HTMLElement = screen.getByRole('link', { name: title });
  while (row.parentElement && !links.some((o) => row.parentElement!.contains(o))) row = row.parentElement;
  return row;
}

/** The navigation between the two pages: `current` is marked current and `other` is a link. */
async function expectNav(current: string, other: string, href: string) {
  const link = await screen.findByRole('link', { name: other });
  expect(link).toHaveAttribute('href', href);
  const nav = link.closest('nav, [role="navigation"]') as HTMLElement;
  expect(nav).not.toBeNull();
  const here = within(nav).getByText(current).closest('[aria-current]');
  expect(here).not.toBeNull();
  expect(here).not.toHaveAttribute('aria-current', 'false');
}

describe('New posts', () => {
  test('lists each thread with new posts, with its board and its first unread post, beside the way to Threads you follow', async () => {
    const { fake, me, thread } = world();
    const alpha = thread('Alpha Thread', 2);
    const beta = thread('Beta Thread', 1, 6 * HOUR);
    const read = thread('Read Thread');
    fake.signInAs(me);
    fake.markRead(alpha, 1, null);
    fake.markRead(read, 1, null);
    await show(fake, <Loaded.LoadedNewPosts />, '/new');
    expect(await screen.findByRole('heading', { name: 'New posts' })).toBeInTheDocument();
    await expectNav('New posts', 'Threads you follow', '/following');
    await screen.findByRole('link', { name: 'Alpha Thread' });
    expect(screen.queryByRole('link', { name: 'Read Thread' })).toBeNull();
    for (const [title, other, id, post] of [['Alpha Thread', 'Beta Thread', alpha, 2], ['Beta Thread', 'Alpha Thread', beta, 1]] as const) {
      const row = within(rowOf(title, [other]));
      expect(row.getByRole('link', { name: 'General' })).toHaveAttribute('href', '/b/general');
      expect(row.getByRole('link', { name: /first unread/iu })).toHaveAttribute('href', `/t/${id}?page=1#post-${post}`);
    }
  });

  test('Mark all as read empties the list and offers Undo, which brings it back', async () => {
    const { fake, me, thread } = world();
    thread('Alpha Thread', 1);
    thread('Beta Thread');
    fake.signInAs(me);
    await show(fake, <Loaded.LoadedNewPosts />, '/new');
    await screen.findByRole('link', { name: 'Alpha Thread' });
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Alpha Thread' })).toBeNull());
    expect(screen.queryByRole('link', { name: 'Beta Thread' })).toBeNull();
    await userEvent.click(undo);
    expect(await screen.findByRole('link', { name: 'Alpha Thread' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Beta Thread' })).toBeInTheDocument();
  });

  test('says there is nothing new, with no mark button', async () => {
    const { fake, me, thread } = world();
    const alpha = thread('Alpha Thread');
    fake.signInAs(me);
    fake.markRead(alpha, 1, null);
    await show(fake, <Loaded.LoadedNewPosts />, '/new');
    expect(await screen.findByText('Nothing new to read.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark all as read' })).toBeNull();
  });
});

describe('Threads you follow', () => {
  async function following() {
    const w = world();
    const alpha = w.thread('Alpha Thread', 2);
    const quiet = w.thread('Quiet Thread', 0, 6 * HOUR);
    w.thread('Other Thread');
    w.fake.signInAs(w.me);
    await w.fake.follow(alpha, true);
    await w.fake.follow(quiet, true);
    w.fake.markRead(quiet, 1, null);
    const follow = vi.spyOn(w.fake, 'follow');
    await show(w.fake, <Loaded.LoadedFollowing />, '/following');
    return { ...w, alpha, quiet, follow };
  }

  test('lists every followed thread, new or not, beside the way to New posts', async () => {
    await following();
    expect(await screen.findByRole('heading', { name: 'Threads you follow' })).toBeInTheDocument();
    await expectNav('Threads you follow', 'New posts', '/new');
    await screen.findByRole('link', { name: 'Alpha Thread' });
    expect(screen.queryByRole('link', { name: 'Other Thread' })).toBeNull();
    expect(within(rowOf('Quiet Thread', ['Alpha Thread'])).getAllByText('No new posts').length).toBeGreaterThan(0);
    expect(within(rowOf('Alpha Thread', ['Quiet Thread'])).queryByText('No new posts')).toBeNull();
    for (const title of ['Alpha Thread', 'Quiet Thread']) expect(screen.getByRole('button', { name: new RegExp(`^Unfollow\\b.*${title}`, 'u') })).toBeInTheDocument();
  });

  test('Unfollow takes the row away and stops following the thread', async () => {
    const { alpha, follow } = await following();
    await userEvent.click(await screen.findByRole('button', { name: /^Unfollow\b.*Alpha Thread/u }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Alpha Thread' })).toBeNull());
    expect(follow).toHaveBeenCalledWith(alpha, false);
    expect(screen.getByRole('link', { name: 'Quiet Thread' })).toBeInTheDocument();
  });

  test('says how threads come to be followed when there are none', async () => {
    const { fake, me } = world();
    fake.signInAs(me);
    await show(fake, <Loaded.LoadedFollowing />, '/following');
    expect(await screen.findByText('You\'re not following any threads. Threads your characters start are followed for you.')).toBeInTheDocument();
  });
});

/* A time with an offset and fractions, as the server sends it: its `+` and colons must be encoded in an address. */
const AT = '2026-10-28T09:30:00.123456+00:00';

const PAGES = [
  ['New posts', '/new', 'newPostsPage', () => <Loaded.LoadedNewPosts />],
  ['Threads you follow', '/following', 'followingPage', () => <Loaded.LoadedFollowing />],
] as const;

describe.each(PAGES)('%s, older threads and no reader', (_name, path, read, element) => {
  /** The page at `at`, its read answered with one thread and this `older`. */
  async function answered(older: 'more' | null, at: string = path) {
    const { fake, me, spritey, thread } = world();
    const alpha = thread('Alpha Thread');
    fake.signInAs(me);
    const page = {
      threads: [(await fake.thread(alpha))!], boards: (await fake.boards()).filter((b) => b.slug === 'general').map((b) => ({ id: b.id, slug: b.slug, name: b.name })),
      reading: {}, characters: await fake.characters([spritey]), asOf: new Date(fake.now()).toISOString(), newSince: new Date(fake.now() - 90 * 24 * HOUR).toISOString(),
      older: older === null ? null : { at: AT, id: alpha }, unread: 0,
    };
    const call = vi.fn(async () => page);
    Object.assign(fake, { [read]: call });
    await show(fake, element(), at);
    await screen.findByRole('link', { name: 'Alpha Thread' });
    return { alpha, call };
  }

  test('links to the older ones where the answer has them', async () => {
    const { alpha } = await answered('more');
    expect(screen.getByRole('link', { name: 'Older' })).toHaveAttribute('href', `${path}?before=${encodeURIComponent(AT)},${encodeURIComponent(alpha)}`);
  });

  test('has no link to older ones where there are none', async () => {
    await answered(null);
    expect(screen.queryByRole('link', { name: 'Older' })).toBeNull();
  });

  test('reads the threads before the place the address names', async () => {
    const before = '0b5f2c1e-0000-4000-8000-000000000001';
    const { call } = await answered(null, `${path}?before=${encodeURIComponent(AT)},${before}`);
    expect(call).toHaveBeenCalledWith({ at: AT, id: before });
  });

  test('shows a signed-out visitor the front door, and calls neither read', async () => {
    const { fake } = world();
    const newPostsPage = vi.fn();
    const followingPage = vi.fn();
    Object.assign(fake, { newPostsPage, followingPage });
    renderIn(fake, element(), { path });
    expect(await screen.findByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    expect(newPostsPage).not.toHaveBeenCalled();
    expect(followingPage).not.toHaveBeenCalled();
  });
});

describe('the ways in', () => {
  test('the index links to New posts', async () => {
    const { fake, me } = world();
    fake.signInAs(me);
    await show(fake, <loaded.LoadedIndex />, '/');
    await screen.findByRole('link', { name: 'General' });
    expect(screen.getByRole('link', { name: 'New posts' })).toHaveAttribute('href', '/new');
  });

  test('Alerts links to Threads you follow and to the alert settings', async () => {
    const { fake, me } = world();
    fake.signInAs(me);
    await show(fake, <loaded.LoadedAlerts />, '/alerts');
    await screen.findByRole('group', { name: 'Your alerts' });
    expect(screen.getByRole('link', { name: 'Threads you follow' })).toHaveAttribute('href', '/following');
    expect(screen.getByRole('link', { name: 'Alert settings' })).toHaveAttribute('href', '/settings?section=notifications');
  });
});
