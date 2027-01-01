/** What is happening, Task 3: who posted in a thread, and the reply count that opens it. */
import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as loaded from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

beforeEach(() => localStorage.clear());

const Loaded = loaded as unknown as { LoadedPosters: (props: { readonly thread: string }) => ReactElement };

/** The largest element around `el` that holds none of `others`: a character's row, however it is marked up. */
function rowAround(el: Element, others: readonly Element[]): Element {
  let row = el;
  while (row.parentElement && !others.some((o) => row.parentElement!.contains(o))) row = row.parentElement;
  return row;
}

async function players() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(fake.seed.account('one'), 'Spritey', 'face');
  const wario = fake.seed.character(fake.seed.account('two'), 'Wario Fan', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'Alpha Thread', 'x');
  fake.seed.post(thread, spritey, 'again');
  fake.seed.post(thread, spritey, 'and again');
  fake.seed.post(thread, wario, 'me too');
  fake.seed.post(thread, wario, 'me three');
  fake.signInAs(me);
  renderIn(fake, <Loaded.LoadedPosters thread={thread} />, { path: `/t/${thread}/posters`, boot: await fake.boot() });
  return { fake, thread, spritey, wario };
}

describe('the page of who posted in a thread', () => {
  test('is headed so, with a link to the thread under the heading', async () => {
    const { thread } = await players();
    const heading = await screen.findByRole('heading', { name: 'Who posted in this thread' });
    const back = screen.getAllByRole('link').filter((a) => new RegExp(`^/t/${thread}(\\?|$)`, 'u').test(a.getAttribute('href') ?? ''));
    expect(back.length).toBeGreaterThan(0);
    expect(heading.compareDocumentPosition(back[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('links each character to its profile beside the number of its posts', async () => {
    const { spritey, wario } = await players();
    const one = await screen.findByRole('link', { name: 'Spritey' });
    const two = screen.getByRole('link', { name: 'Wario Fan' });
    expect(one).toHaveAttribute('href', `/c/${spritey}`);
    expect(two).toHaveAttribute('href', `/c/${wario}`);
    expect(rowAround(one, [two]).textContent!.replace('Spritey', '')).toMatch(/(^|\D)3(\D|$)/u);
    expect(rowAround(two, [one]).textContent!.replace('Wario Fan', '')).toMatch(/(^|\D)2(\D|$)/u);
  });

});

/** The page for a thread that this many characters posted in. */
async function crowd(characters: number, query = '') {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const ids = Array.from({ length: characters }, (_, i) => fake.seed.character(fake.seed.account(`poster${i}`), `Poster ${i}`, 'face'));
  const { thread } = fake.seed.thread('general', ids[0]!, 'Alpha Thread', 'x');
  for (const id of ids.slice(1)) fake.seed.post(thread, id, 'me too');
  fake.signInAs(me);
  renderIn(fake, <Loaded.LoadedPosters thread={thread} />, { path: `/t/${thread}/posters${query}`, boot: await fake.boot() });
  await screen.findAllByRole('link', { name: /^Poster \d+$/u });
  return { thread };
}

describe('more characters than a page holds, and no reader', () => {
  test('links to a second page when there are more than 50', async () => {
    const { thread } = await crowd(51);
    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute('href', `/t/${thread}/posters?page=2`);
  });

  test('reads the page the address names', async () => {
    await crowd(51, '?page=2');
    expect(screen.getAllByRole('link', { name: /^Poster \d+$/u })).toHaveLength(1);
  });

  test('has no second page at 50', async () => {
    await crowd(50);
    expect(screen.queryByRole('link', { name: 'Page 2' })).toBeNull();
  });

  test('shows a signed-out visitor the front door, and reads no list', async () => {
    const fake = buildWorld();
    const spritey = fake.seed.character(fake.seed.account('one'), 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', spritey, 'Alpha Thread', 'x');
    const postersPage = vi.fn();
    Object.assign(fake, { postersPage });
    renderIn(fake, <Loaded.LoadedPosters thread={thread} />, { path: `/t/${thread}/posters` });
    expect(await screen.findByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    expect(postersPage).not.toHaveBeenCalled();
  });
});

describe('a board row\'s reply count', () => {
  test('opens who posted in the thread, and does so with no replies too', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(fake.seed.account('one'), 'Spritey', 'face');
    const busy = fake.seed.thread('general', spritey, 'Alpha Thread', 'x').thread;
    for (const body of ['a', 'b', 'c']) fake.seed.post(busy, spritey, body);
    const quiet = fake.seed.thread('general', spritey, 'Quiet Thread', 'x').thread;
    fake.signInAs(me);
    renderIn(fake, <loaded.LoadedBoard slug="general" />, { path: '/b/general' });
    await screen.findByRole('link', { name: 'Alpha Thread' });
    expect(screen.getByRole('link', { name: /^3\b.*who posted in Alpha Thread$/u })).toHaveAttribute('href', `/t/${busy}/posters`);
    expect(screen.getByRole('link', { name: /^0\b.*who posted in Quiet Thread$/u })).toHaveAttribute('href', `/t/${quiet}/posters`);
  });
});
