/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 16): My characters as a deployed build draws it, and the menu. The build's mode is stubbed to a deployed one before anything of
 * the engine is imported, so a flag still in the registry would be dark.
 */
import { cleanup, waitFor, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { menuEntries } from '../glass/menu.ts';

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv('MODE', 'production');
  vi.resetModules();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** My characters for a player with so many live characters, from modules imported after the mode was stubbed. */
async function draw(characters: number) {
  const { LoadedCharacters } = await import('../loaded.tsx');
  const { buildWorld, renderIn } = await import('../test-world.tsx');
  const fake = buildWorld({ charactersPerPlayer: 3 });
  const me = fake.seed.account('me');
  for (let i = 0; i < characters; i++) fake.seed.character(me, `Mask ${i + 1}`, 'face');
  fake.signInAs(me);
  renderIn(fake, <LoadedCharacters />, { path: '/characters', settings: { charactersPerPlayer: 3 } });
  await screen.findByRole('heading', { level: 1, name: `Your characters (${characters} of 3)` });
}
const words = () => (document.body.textContent ?? '').replace(/\s+/gu, ' ');

describe('the Pound as a deployed build draws it', () => {
  test('one live character has a Give up… button', async () => {
    await draw(1);
    await waitFor(() => expect(screen.queryAllByRole('button').filter((b) => b.textContent?.trim().startsWith('Give up…'))).toHaveLength(1));
  });

  test('a full roster says giving up a character frees a slot', async () => {
    await draw(3);
    await waitFor(() => expect(words()).toMatch(/giving up a character frees a slot/iu));
    expect(words()).not.toContain('There is no way to free a slot yet');
  });
});

describe('the menu', () => {
  test('called with two arguments, has the tab Characters with My characters and The Pound', () => {
    const tab = menuEntries({ market: 'Bazaar', vending: 'Vendo-Tron', trading: 'Swap Meet' }, false).find((e) => e.key === 'characters');
    expect(tab?.label).toBe('Characters');
    expect(tab?.pages.map((p) => [p.key, p.label, p.to])).toEqual([['characters', 'My characters', '/characters'], ['pound', 'The Pound', '/pound']]);
  });
});
