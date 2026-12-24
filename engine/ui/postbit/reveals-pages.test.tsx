/**
 * The pages that say a character's class from its reveal (a profile, Rankings, the Edit profile preview): with no placement they read as they did, and a placement after the reveal
 * takes the class off each. The thread's postbit is held in pound-thread.test.tsx.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { LoadedProfile, LoadedSeason } from '../loaded.tsx';
import { factsOf } from '../profile-edit/ProfilePreview.tsx';
import { adoptionInstance, poundWorld } from '../test-pound-world.ts';
import { renderIn } from '../test-world.tsx';

afterEach(() => { cleanup(); });

type World = ReturnType<typeof poundWorld>;
const profile = async (w: World) => {
  renderIn(w.fake, <LoadedProfile id={w.mask} />, { path: `/c/${w.mask}`, instance: adoptionInstance });
  await screen.findByRole('rowheader', { name: 'Pronouns' });
  return screen.queryByRole('rowheader', { name: 'Class' })?.closest('tr')?.textContent ?? null;
};
const rankings = async (w: World) => {
  renderIn(w.fake, <LoadedSeason />, { path: '/season?tab=rankings', instance: adoptionInstance });
  const row = (await screen.findByRole('link', { name: 'Spritey' })).closest('tr')!;
  return within(row).queryByText(/^Revealed/u)?.textContent ?? null;
};
const preview = async (w: World) => {
  /* The preview is the player's own: whoever holds the mask. */
  const page = await w.fake.myCharactersPage();
  return factsOf(page, w.mask).revealed;
};
/** A world whose mask is on the standings; `adopted` also gives it up and places it with the writer. */
const world = async (adopted: boolean) => {
  const w = poundWorld();
  w.fake.seed.settle({ at: w.fake.now() - 1_000, standings: { [w.mask]: 100, [w.other]: 50 } });
  if (adopted) { await w.giveUp(); w.place(); }
  return w;
};

describe('a class shown from a reveal', () => {
  test('a profile says it, and not after an adoption', async () => {
    expect(await profile(await world(false))).toContain('Revealed: Heel');
    cleanup();
    expect(await profile(await world(true))).toBeNull();
  });

  test('Rankings says it, and not after an adoption', async () => {
    expect(await rankings(await world(false))).toMatch(/^Revealed/u);
    cleanup();
    expect(await rankings(await world(true))).toBeNull();
  });

  test('the Edit profile preview says it, and not to the adopter', async () => {
    const before = await world(false);
    before.fake.signInAs(before.giver);
    expect((await preview(before))?.class).toBe('heel');
    const after = await world(true);
    after.fake.signInAs(after.writer);
    expect(await preview(after)).toBeNull();
  });
});
