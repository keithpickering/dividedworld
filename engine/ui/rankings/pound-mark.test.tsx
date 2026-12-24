/**
 * Rankings marks the characters waiting in the Pound (the Pound's plan, Task 15), in a build where the Pound is lit; pound-mark-dark.test.tsx holds a deployed one.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { LoadedSeason } from '../loaded.tsx';
import { adoptionInstance, poundWorld } from '../test-pound-world.ts';
import { renderIn } from '../test-world.tsx';
import { RankingsScreen, type RankingsDoc } from './Rankings.tsx';

afterEach(() => { cleanup(); });

const row = async (name: string) => (await screen.findByRole('link', { name })).closest('tr')!;

describe('the mark "In the Pound"', () => {
  test('is on a waiting character\'s row, after "Yours" on the player\'s own, and on no other', async () => {
    const w = poundWorld();
    w.fake.seed.settle({ at: w.fake.now() - 1_000, standings: { [w.mask]: 100, [w.other]: 50 } });
    await w.giveUp();
    w.fake.signInAs(w.giver);
    renderIn(w.fake, <LoadedSeason />, { path: '/season?tab=rankings', instance: adoptionInstance });
    const mine = await row('Spritey');
    const name = within(mine).getByRole('rowheader');
    /* "Yours" comes with the player's own rows, which can be read after the table is drawn. */
    await within(name).findByText('Yours');
    expect(within(name).getByText('In the Pound').closest('.kb-glass-tag')).toHaveAttribute('data-kb-tone', 'outline');
    expect(name.textContent).toMatch(/Yours.*In the Pound/u);
    expect(within(await row('Gloomba')).queryByText('In the Pound')).toBeNull();
  });

  test('is on another player\'s waiting character with no "Yours"', async () => {
    const w = poundWorld();
    w.fake.seed.settle({ at: w.fake.now() - 1_000, standings: { [w.mask]: 100, [w.other]: 50 } });
    await w.giveUp();
    renderIn(w.fake, <LoadedSeason />, { path: '/season?tab=rankings', instance: adoptionInstance });
    const theirs = await row('Spritey');
    expect(within(theirs).getByText('In the Pound')).toBeTruthy();
    expect(within(theirs).queryByText('Yours')).toBeNull();
  });

  test('the table says when its standings were last settled', async () => {
    const w = poundWorld();
    w.fake.seed.settle({ at: w.fake.now() - 1_000, standings: { [w.mask]: 100, [w.other]: 50 } });
    const doc = (await w.fake.seasonPage('standings', null, null, 1)) as RankingsDoc;
    renderIn(w.fake, <RankingsScreen doc={doc} />, { instance: adoptionInstance, boot: await w.fake.boot() });
    expect(screen.getByText(/· Settled /u)).toBeTruthy();
    expect(screen.queryByText(/Nothing settled yet/u)).toBeNull();
  });
});
