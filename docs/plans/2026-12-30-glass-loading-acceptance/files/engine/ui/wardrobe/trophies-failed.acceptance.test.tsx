/**
 * Acceptance tests for the Wardrobe when its trophies cannot be read (Task 8): it does not claim there are none, and Try again
 * reads them.
 * Boundary: engine/ui/wardrobe/Wardrobe.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/ui/context.tsx,
 * engine/ui/router.tsx.
 */
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Wardrobe } from './Wardrobe.tsx';

beforeEach(() => { localStorage.clear(); document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

test('a refused read does not say there are no trophies, and Try again brings them', async () => {
  const fake = buildWorld();
  const account = fake.seed.account('ana');
  const pipe = fake.seed.character(account, 'Pipewrench', 'heel');
  fake.seed.avatar(pipe, { square: 'https://img.test/pipe-sq.webp', portrait: 'https://img.test/pipe.webp' });
  fake.seed.award(pipe, 'p1', { by: 'admin', at: Date.parse('2026-10-01T00:00:00Z') });
  fake.signInAs(account);
  const real = fake.trophies.bind(fake);
  let answering = false;
  vi.spyOn(fake, 'trophies').mockImplementation((...args) => (answering ? real(...args) : Promise.reject(new Error('down'))));
  renderIn(fake, <Wardrobe />, { path: '/wardrobe' });
  const panel = await screen.findByRole('region', { name: 'Trophies on posts' });
  const again = await within(panel).findByRole('button', { name: 'Try again' });
  expect(within(panel).queryByText('No trophies yet.')).toBeNull();
  answering = true;
  await userEvent.click(again);
  expect(await within(panel).findByRole('checkbox', { name: 'P1' })).toBeInTheDocument();
});
