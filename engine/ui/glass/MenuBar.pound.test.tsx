/** The menu's Characters tab and its strip (docs/plans/2026-12-21-the-pound-plan.md, Task 14), and the menu a deployed build draws while the Pound is dark. */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { MenuBar } from './MenuBar.tsx';

const mode = vi.hoisted(() => ({ where: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return mode.where; } }));

afterEach(() => { cleanup(); mode.where = 'dev'; sessionStorage.clear(); });

const bar = () => screen.getByRole('navigation', { name: 'Menu' });
const draw = (path: string) => renderInWorld(<MenuBar />, { path, seed: (fake) => fake.signInAs(fake.seed.account('me')) });

test('the tab is Characters, with a strip of My characters and The Pound, the page on show current', async () => {
  draw('/pound');
  const tab = await within(bar()).findByRole('link', { name: 'Characters' });
  expect(tab).toHaveAttribute('href', '/characters');
  expect(tab).toHaveAttribute('aria-current', 'page');
  const strip = screen.getByRole('navigation', { name: 'Characters' });
  expect(within(strip).getByRole('link', { name: 'My characters' })).not.toHaveAttribute('aria-current');
  expect(within(strip).getByRole('link', { name: 'The Pound' })).toHaveAttribute('aria-current', 'page');
});

test('in a deployed build the tab is My characters, with no strip and no Pound', async () => {
  mode.where = 'deployed';
  draw('/characters');
  expect(await within(bar()).findByRole('link', { name: 'My characters' })).toHaveAttribute('aria-current', 'page');
  expect(within(bar()).queryByRole('link', { name: 'Characters' })).toBeNull();
  expect(within(bar()).queryByRole('link', { name: 'The Pound' })).toBeNull();
});
