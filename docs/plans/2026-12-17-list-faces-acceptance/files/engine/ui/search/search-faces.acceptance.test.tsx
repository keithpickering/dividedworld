/**
 * Acceptance (the list faces plan, Task 8): Search's authors. On the search page, in the Threads view and the Posts view, a hit by a character with a
 * picture has, in its `.kb-search-who`, a `.kb-mini` whose img has that picture; a hit by one with none has its first letter, as today. A `Mini`
 * given a `character` and no `src` draws the character's own `avatarSquare` as it always has.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { Mini } from '../mini.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { SearchScreen } from './SearchScreen.tsx';

afterEach(cleanup);

const PIPE = 'https://avatars.test/pipe.webp';
const query = { q: 'zebrafish', author: null, board: null, fromAt: null, toAt: null, titlesOnly: false, sort: null, perPage: null } as const;

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
  fake.seed.avatar(pipe, { square: PIPE });
  fake.seed.thread('general', pipe, 'zebrafish by the pipe', 'The zebrafish speaks.');
  fake.seed.thread('general', spritey, 'zebrafish by sprite', 'The zebrafish speaks.');
  fake.signInAs(me);
  return { fake };
}

async function show(view: 'posts' | 'threads') {
  const w = world();
  const ask = { query, view, page: 1, after: null };
  const doc = { ask, authorName: null, posts: view === 'posts' ? await w.fake.searchPosts(query) : null, threads: view === 'threads' ? await w.fake.searchThreads(query) : null, refused: false, unreached: false };
  renderIn(w.fake, <SearchScreen doc={doc} />, { path: `/search?q=zebrafish&as=${view}`, boot: await w.fake.boot() });
  await screen.findByTestId('search-count');
}

const whoOf = (name: string) => [...document.querySelectorAll<HTMLElement>('.kb-search-who')].find((w) => w.textContent!.includes(name))!;

describe.each(['posts', 'threads'] as const)('the %s view', (view) => {
  test('a hit by a character with a picture shows it in its mini avatar', async () => {
    await show(view);
    const mini = whoOf('Pipewrench').querySelector('.kb-mini') as HTMLElement;
    expect(mini).not.toBeNull();
    expect(mini.querySelector('img')).toHaveAttribute('src', PIPE);
  });

  test('[holds] a hit by a character with none shows its first letter', async () => {
    await show(view);
    const mini = whoOf('Spritey').querySelector('.kb-mini') as HTMLElement;
    expect(mini).not.toBeNull();
    expect(mini.querySelector('img')).toBeNull();
    expect(mini.textContent).toBe('S');
  });
});

describe('Mini', () => {
  test('[holds] given a character and no src it draws the character\'s avatarSquare', () => {
    const { container } = render(<Mini character={{ id: 'c1', avatarSquare: 'https://avatars.test/own.webp' } as never} name="Pipewrench" />);
    expect(container.querySelector('.kb-mini img')).toHaveAttribute('src', 'https://avatars.test/own.webp');
  });

  test('[holds] with neither it draws the name\'s first letter', () => {
    const { container } = render(<Mini character={undefined} name="Pipewrench" />);
    expect(container.querySelector('.kb-mini img')).toBeNull();
    expect(within(container).getByText('P')).toBeInTheDocument();
  });
});
