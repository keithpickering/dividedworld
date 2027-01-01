/** What is happening, Task 2: `/online`, who is doing what, and the index's link to it. */
import { screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as loaded from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

beforeEach(() => localStorage.clear());

const Loaded = loaded as unknown as { LoadedOnline: () => ReactElement };

interface Seeded { readonly thread: string; readonly general: { readonly id: string; readonly slug: string; readonly name: string } }
type At = (s: Seeded) => unknown;

/** The page for these rows, one character each, answered by the test's `onlinePage`. */
async function open(rows: readonly { readonly name: string; readonly at: At; readonly own?: true }[], path = '/online', total = rows.length) {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const mine = fake.seed.character(me, 'Pipewrench', 'heel');
  const ids = rows.map((r, i) => (r.own ? mine : fake.seed.character(fake.seed.account(`other${i}`), r.name, 'face')));
  const { thread } = fake.seed.thread('general', ids[0]!, 'Alpha Thread', 'x');
  fake.signInAs(me);
  const board = (await fake.boards()).find((b) => b.slug === 'general')!;
  const seeded: Seeded = { thread, general: { id: board.id, slug: board.slug, name: board.name } };
  const onlinePage = vi.fn(async (page: number) => ({
    rows: rows.map((r, i) => ({ id: ids[i]!, name: r.name, staff: false, at: r.at(seeded) })), total, page: page < 1 ? 1 : page, unread: 0,
  }));
  Object.assign(fake, { onlinePage });
  const here = vi.spyOn(fake, 'here');
  renderIn(fake, <Loaded.LoadedOnline />, { path, boot: await fake.boot() });
  return { fake, ids, seeded, onlinePage, here };
}

const words = () => (document.body.textContent ?? '').replace(/\s+/gu, ' ');

const KINDS: readonly (readonly [string, At, string])[] = [
  ['thread', (s) => ({ kind: 'thread', thread: { id: s.thread, title: 'Alpha Thread' }, board: s.general }), 'Reading Alpha Thread in General'],
  ['board', (s) => ({ kind: 'board', board: s.general }), 'Looking over General'],
  ['index', () => ({ kind: 'index' }), 'On the index'],
  ['profile', () => ({ kind: 'profile' }), 'Viewing a profile'],
  ['search', () => ({ kind: 'search' }), 'Searching'],
  ['new', () => ({ kind: 'new' }), 'Catching up on new posts'],
  ['online', () => ({ kind: 'online' }), 'Seeing who is online'],
  ['elsewhere', () => ({ kind: 'elsewhere' }), 'Elsewhere on the site'],
  ['duty', () => ({ kind: 'duty' }), 'On duty'],
];

describe('who is doing what', () => {
  test('is headed "Who is online" and links each character to its profile', async () => {
    const { ids } = await open([{ name: 'Spritey', at: () => ({ kind: 'index' }) }, { name: 'Wario Fan', at: () => ({ kind: 'search' }) }]);
    expect(await screen.findByRole('heading', { name: 'Who is online' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Spritey' })).toHaveAttribute('href', `/c/${ids[0]}`);
    expect(screen.getByRole('link', { name: 'Wario Fan' })).toHaveAttribute('href', `/c/${ids[1]}`);
  });

  test.each(KINDS)('says what a character at the %s place is doing', async (_kind, at, said) => {
    await open([{ name: 'Spritey', at }]);
    await screen.findByRole('link', { name: 'Spritey' });
    expect(words()).toContain(said);
  });

  test('links the thread being read and its board', async () => {
    const { seeded } = await open([{ name: 'Spritey', at: KINDS[0]![1] }]);
    expect(await screen.findByRole('link', { name: 'Alpha Thread' })).toHaveAttribute('href', `/t/${seeded.thread}?page=1`);
    expect(screen.getByRole('link', { name: 'General' })).toHaveAttribute('href', '/b/general');
  });

  test('links the board being looked over', async () => {
    await open([{ name: 'Spritey', at: KINDS[1]![1] }]);
    expect(await screen.findByRole('link', { name: 'General' })).toHaveAttribute('href', '/b/general');
  });

  test('reads the page the address names', async () => {
    const { onlinePage } = await open([{ name: 'Spritey', at: () => ({ kind: 'index' }) }], '/online?page=2');
    await waitFor(() => expect(onlinePage).toHaveBeenCalledWith(2));
  });

  test('says its own reader is seeing who is online', async () => {
    const { here } = await open([{ name: 'Spritey', at: () => ({ kind: 'index' }) }]);
    await waitFor(() => expect(here).toHaveBeenCalled());
    for (const call of here.mock.calls) expect(call[0]).toStrictEqual({ kind: 'online' });
  });

  test('says the reader\'s own HUD mask is seeing who is online, whatever its row says', async () => {
    await open([{ name: 'Pipewrench', own: true, at: () => ({ kind: 'index' }) }, { name: 'Spritey', at: () => ({ kind: 'search' }) }]);
    await screen.findByRole('link', { name: 'Pipewrench' });
    await waitFor(() => expect(words()).toContain('Seeing who is online'));
    expect(words()).not.toContain('On the index');
    expect(words()).toContain('Searching');
  });

  test('links to a second page when there are more than 50', async () => {
    await open([{ name: 'Spritey', at: () => ({ kind: 'index' }) }], '/online', 51);
    await screen.findByRole('link', { name: 'Spritey' });
    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute('href', '/online?page=2');
  });

  test('has no second page at 50', async () => {
    await open([{ name: 'Spritey', at: () => ({ kind: 'index' }) }], '/online', 50);
    await screen.findByRole('link', { name: 'Spritey' });
    expect(screen.queryByRole('link', { name: 'Page 2' })).toBeNull();
  });

  test('shows a signed-out visitor the front door, and reads no list', async () => {
    const fake = buildWorld();
    const onlinePage = vi.fn();
    Object.assign(fake, { onlinePage });
    renderIn(fake, <Loaded.LoadedOnline />, { path: '/online' });
    expect(await screen.findByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    expect(onlinePage).not.toHaveBeenCalled();
  });

  test('is linked from the index\'s "Who is online" box', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    fake.seed.character(me, 'Pipewrench', 'heel');
    fake.signInAs(me);
    renderIn(fake, <loaded.LoadedIndex />);
    await screen.findByRole('region', { name: 'Who is online' });
    expect(await screen.findByRole('link', { name: 'See what everyone is doing' })).toHaveAttribute('href', '/online');
  });
});
