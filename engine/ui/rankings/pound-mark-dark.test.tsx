/**
 * A deployed build draws no "In the Pound" on Rankings while the Pound is dark, even where the read says a character is in it (the Pound's plan, Task 15).
 */
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { LoadedSeason } from '../loaded.tsx';
import { adoptionInstance, poundWorld } from '../test-pound-world.ts';
import { renderIn } from '../test-world.tsx';

vi.mock('../where.ts', () => ({ WHERE: 'deployed' }));

afterEach(() => { cleanup(); });

test('a waiting character has no mark in a deployed build', async () => {
  const w = poundWorld();
  w.fake.seed.settle({ at: w.fake.now() - 1_000, standings: { [w.mask]: 100 } });
  await w.giveUp();
  renderIn(w.fake, <LoadedSeason />, { path: '/season?tab=rankings', instance: adoptionInstance });
  await screen.findByRole('link', { name: 'Spritey' });
  expect(screen.queryByText('In the Pound')).toBeNull();
});
