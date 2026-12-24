/** A deployed build leaves the Pound dark (engine/flags.ts): the Rulings alert says what it said before letters. */
import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { LoadedSettings } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

vi.mock('../where.ts', () => ({ WHERE: 'deployed' }));

test('Rulings speaks of characters alone', async () => {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  renderIn(fake, <LoadedSettings />, { path: '/settings?section=notifications' });
  expect(await screen.findByRole('switch', { name: 'Rulings' })).toHaveAccessibleDescription(expect.stringContaining('A Mod Bot, the Boss or an admin rules on one of your characters.'));
});
