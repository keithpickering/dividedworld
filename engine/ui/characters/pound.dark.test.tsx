/** A deployed build leaves the Pound dark (engine/flags.ts): My characters, New character and Edit profile say what they said before it. */
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { LoadedCharacters } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { NewCharacter } from './NewCharacter.tsx';

vi.mock('../where.ts', () => ({ WHERE: 'deployed' }));
afterEach(() => { cleanup(); localStorage.clear(); });

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/gu, ' ').trim();
const MOST = 'You play 1 of 1 characters, the most there are. There is no way to free a slot yet; an admin can retire a character on request, and keeps every Act it made.';

function world() {
  const settings = { charactersPerPlayer: 1, systemEnabled: true };
  const fake = buildWorld(settings);
  const me = fake.seed.account('me');
  const spritey = fake.seed.character(me, 'Spritey', 'face');
  fake.signInAs(me);
  return { fake, spritey, settings };
}

test('My characters offers no giving up, and words a full roster as before', async () => {
  const w = world();
  renderIn(w.fake, <LoadedCharacters />, { path: '/characters', settings: w.settings });
  await screen.findByRole('tabpanel', { name: 'Spritey' });
  const said = norm(document.body.textContent);
  expect(said).toContain(MOST);
  expect(said).toContain('1 characters at most. To free a slot, ask an admin to retire one; every Act it made stays on the board.');
  expect(said).not.toContain('Give up');
  expect(said).not.toContain('Pound');
});

test('New character words a full roster as before, and a waiting one still counts', async () => {
  const w = world();
  await w.fake.giveUp(w.spritey);
  renderIn(w.fake, <NewCharacter />, { path: '/characters/new', settings: w.settings });
  await waitFor(() => expect(norm(document.body.textContent)).toContain(MOST));
});

test('a character the data calls waiting is drawn as before', async () => {
  const w = world();
  await w.fake.giveUp(w.spritey);
  renderIn(w.fake, <LoadedCharacters />, { path: '/characters', settings: w.settings });
  await screen.findByRole('tabpanel', { name: 'Spritey' });
  expect(norm(document.body.textContent)).toContain('1 of 1');
  expect(norm(document.body.textContent)).not.toContain('Pound');
  cleanup();
  renderIn(w.fake, <LoadedCharacters />, { path: '/characters/edit', settings: w.settings });
  expect(await screen.findByRole('form', { name: 'Profile' })).toBeInTheDocument();
});
