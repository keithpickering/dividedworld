/** With every character in the Pound, the boxes that need one say how to have one again, not that a character is yet to debut (the Pound's plan, Task 13). */
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Wardrobe } from '../wardrobe/Wardrobe.tsx';

const mode = vi.hoisted(() => ({ where: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return mode.where; } }));
beforeEach(() => { mode.where = 'dev'; Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); localStorage.clear(); });

const said = () => (document.body.textContent ?? '').replace(/\s+/gu, ' ');
async function world(gives: boolean) {
  const fake = buildWorld({ systemEnabled: true });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const mask = fake.seed.character(me, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', fake.seed.character(other, 'Pipewrench', 'heel'), 'A thread', 'post 1');
  fake.signInAs(me);
  if (gives) expect((await fake.giveUp(mask)).ok).toBe(true);
  else fake.seed.retire(mask);
  return { fake, thread };
}

test('the reply box says My characters says when one can be taken back, and offers a new one', async () => {
  const w = await world(true);
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}` });
  expect(await screen.findByText(/None of your characters can post now\./u)).toHaveTextContent('None of your characters can post now. My characters says when you can take one back from the Pound, or you can make a new one.');
  expect(screen.getByRole('link', { name: 'My characters' })).toHaveAttribute('href', '/characters');
  expect(screen.getByRole('link', { name: 'make a new one' })).toHaveAttribute('href', '/characters/new');
});

test('the wardrobe says the same of dressing', async () => {
  const w = await world(true);
  renderIn(w.fake, <Wardrobe />, { path: '/wardrobe' });
  await screen.findByText(/None of your characters can be dressed now\./u);
  expect(said()).toContain('None of your characters can be dressed now. My characters says when you can take one back from the Pound.');
});

test.each([['with none in the Pound', false, 'dev'], ['in a deployed build', true, 'deployed']] as const)('%s both say what they said before', async (_, gives, where) => {
  mode.where = where;
  const w = await world(gives);
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}` });
  expect(await screen.findByText(/None of your characters can post yet\./u)).toBeInTheDocument();
  cleanup();
  renderIn(w.fake, <Wardrobe />, { path: '/wardrobe' });
  await screen.findByText(/None of your characters can be dressed yet: a character is dressed once it has debuted and until it is retired\./u);
  expect(said()).not.toContain('Pound');
});
