/** `window.__kbDeck.seatAs` (tools/deck/take.mjs's `seatAs`): the seat changes in place, with the stage's look, and the view is drawn again. */
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { allowSoftwareMotion } from '../../../../engine/ui/glass/haze-motion.ts';
import { hudKey } from '../../../../engine/ui/player.tsx';
import { buildWorld, renderIn, testGlass } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { forceFogLevel } from '../hot-box/ladder.ts';
import { allowSoftware } from '../steel-chair/solid.ts';
import meta, { Stage } from './Deck.board.stories.tsx';

afterEach(() => { cleanup(); allowSoftwareMotion(false); allowSoftware(false); forceFogLevel(null); delete window.__kbDeck; globalThis.localStorage?.clear(); });

async function stage() {
  const fake = buildWorld(undefined, instance);
  const parameters: any = { ...meta.parameters, ...Stage.parameters };
  parameters.world?.(fake, instance);
  const Base = meta.component!;
  renderIn(fake, <Base {...(Stage.args as object)} />, { instance, glass: testGlass });
  await waitFor(() => expect(window.__kbDeck).toBeDefined(), { timeout: 5000 });
  return { fake, deck: window.__kbDeck! };
}
const me = async (fake: any) => (await fake.myCharacters()).map((c: any) => c.id);

describe('seatAs', () => {
  test('signs in as the seat, holds its character for the HUD, keeps the look, says so in `seat`, and draws the view again', async () => {
    const { fake, deck } = await stage();
    await deck.look('house', 'dark');
    const before = document.querySelector('article.kb-act');
    await deck.seatAs('snuckles');
    expect(deck.seat).toBe('snuckles');
    expect(window.__kbDeck!.seat).toBe('snuckles');
    const seat = deck.seats['snuckles']!;
    expect(await me(fake)).toEqual([seat.character]);
    expect(localStorage.getItem(hudKey(seat.account))).toBe(seat.character);
    expect(await fake.preferences()).toMatchObject({ theme: 'house', mode: 'dark', motion: 'full', gameSound: 'on', captions: 'off' });
    await waitFor(() => { const now = document.querySelector('article.kb-act'); expect(now).not.toBeNull(); expect(now).not.toBe(before); }, { timeout: 5000 });
  });

  test('null seats the reader, who holds no character', async () => {
    const { fake, deck } = await stage();
    await deck.seatAs('accountant');
    await deck.seatAs(null);
    expect(deck.seat).toBeNull();
    expect(await me(fake)).toEqual([]);
  });

  test('a key that is no seat is refused, naming it, and the seat stays', async () => {
    const { deck } = await stage();
    await expect(deck.seatAs('nobody')).rejects.toThrow(/nobody/);
    expect(deck.seat).toBeNull();
  });
});
