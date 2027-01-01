/** What is happening, Task 7: the Statistics box under Who is online. */
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { LoadedIndex } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

beforeEach(() => localStorage.clear());

interface Statistics { readonly posts: number; readonly threads: number; readonly characters: number; readonly newest: { readonly id: string; readonly name: string } | null; readonly peak: { readonly count: number; readonly at: string } | null }

/** The index, its `indexPage` answered with the statistics `given` makes of the seeded newest character. */
async function open(given: (newest: { readonly id: string; readonly name: string }) => Statistics) {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const newest = { id: fake.seed.character(fake.seed.account('other'), 'Spritey', 'face'), name: 'Spritey' };
  fake.signInAs(me);
  const real = fake.indexPage.bind(fake);
  const statistics = given(newest);
  Object.assign(fake, { indexPage: async () => ({ ...(await real()), statistics }) });
  renderIn(fake, <LoadedIndex />, { boot: await fake.boot() });
  await screen.findByRole('region', { name: 'Who is online' });
  return { newest };
}

const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ');

describe('the board\'s statistics', () => {
  test('stand after Who is online, with the counts, the newest character and the most online at once', async () => {
    const { newest } = await open((n) => ({ posts: 1204, threads: 98, characters: 23, newest: n, peak: { count: 9, at: '2026-12-12T18:00:00Z' } }));
    const box = screen.getByRole('region', { name: 'Statistics' });
    expect(screen.getByRole('region', { name: 'Who is online' }).compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(words(box)).toContain('1,204 posts in 98 threads · 23 characters');
    expect(words(box)).toContain('Newest character: Spritey');
    expect(words(box)).toContain('Most online at once: 9, on Dec 12, 2026');
    const links = [...box.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toContainEqual(['23 characters', '/members']);
    expect(links).toContainEqual(['Spritey', `/c/${newest.id}`]);
  });

  test('say one of each in the singular', async () => {
    await open((n) => ({ posts: 1, threads: 1, characters: 1, newest: n, peak: null }));
    expect(words(screen.getByRole('region', { name: 'Statistics' }))).toContain('1 post in 1 thread · 1 character');
    expect(words(screen.getByRole('region', { name: 'Statistics' }))).not.toContain('1 characters');
  });

  test('leave out the newest character and the most online while there is none', async () => {
    await open(() => ({ posts: 2, threads: 2, characters: 0, newest: null, peak: null }));
    const box = screen.getByRole('region', { name: 'Statistics' });
    expect(words(box)).toContain('2 posts in 2 threads');
    expect(words(box)).not.toContain('Newest character');
    expect(words(box)).not.toContain('Most online at once');
  });
});
