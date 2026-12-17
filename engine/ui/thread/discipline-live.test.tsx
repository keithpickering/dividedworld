/**
 * A discipline card that changes a character's bar as it lands (a heart takes warn points off, an unban ends the ban) redraws that character's postbit on the screen
 * at once: on the caster's own screen from the play's answer, without waiting on the live broadcast, and on every other reader's from the play heard on `reach`.
 * The postbit's warn bar and ban are what the page read with its people, so the play alone would leave them as they were until the page was read again.
 * The cards are the engine's own test cards, never an instance's.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules, type DisciplineEffect } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { createFake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey } from '../player.tsx';
import { renderIn, testInstance } from '../test-world.tsx';
import type { CardUi } from '../cards/types.ts';
import { LoadedThread } from '../loaded.tsx';

const disciplined = (key: string, name: string, discipline: DisciplineEffect): CardRules => ({
  key, name, alignment: 'sweet', rarity: 'uncommon', reaches: ['character'], discipline, playPrice: () => 0, validateConfig: () => ok({}),
  canApply: (t, e, _config, now) => landsOn({ key, reaches: ['character'], discipline }, t, e, now),
});
const instance: Instance = {
  ...testInstance,
  cards: [disciplined('t-heart', 'T Heart', { kind: 'relief', points: 'all' }), disciplined('t-ultra', 'T Ultra', { kind: 'unban' })],
  settings: { ...testInstance.settings, economy: { 'test.price': 100 } },
};
const cards: CardUi[] = ['t-heart', 't-ultra'].map((key) => ({ key, art: { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.` }));

vi.setConfig({ testTimeout: 20_000 });
const landed = { timeout: 5_000 };
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function open() {
  const fake = createFake({ instance, now: () => Date.now() });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const third = fake.seed.account('third');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const gloomba = fake.seed.character(third, 'Gloomba', 'heel');
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
  const { thread, act: first } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  /* Four points on Spritey's bar, from a filing on post 2 an hour ago. */
  fake.seed.infraction(fake.seed.visit(clerk, second, { at: Date.now() - 3_600_000 }), { points: 4, at: Date.now() - 3_600_000 });
  fake.seed.cards(me, { 't-heart': 2 });
  fake.seed.cards(third, { 't-heart': 2 });
  fake.seed.wallet(me, 500);
  fake.seed.wallet(third, 500);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  renderIn(fake, <Frame><LoadedThread thread={thread} /></Frame>, { path: `/t/${thread}`, instance, cards });
  await screen.findByRole('article', { name: /^Post 2 /u });
  await waitFor(() => expect(fake.broadcast.reachListeners()).toBeGreaterThanOrEqual(2), landed);
  return { fake, me, third, pipe, spritey, gloomba, thread, first, second };
}
const postbit = (seq: number) => document.getElementById(`post-${seq}`)!.querySelector('.kb-postbit') as HTMLElement;
const meter = (seq: number) => within(postbit(seq)).queryByRole('img', { name: /^Warnings: / });

describe("a heart's play on a character's warn bar", () => {
  test("another player's heart, heard live, empties the bar on every postbit of the character in view", async () => {
    const w = await open();
    expect(meter(1)).toHaveAccessibleName('Warnings: 4/10');
    expect(meter(2)).toHaveAccessibleName('Warnings: 4/10');
    w.fake.signInAs(w.third);
    const answer = await w.fake.playCard('t-heart', w.gloomba, w.spritey, {}, '', 'character', w.second);
    w.fake.signInAs(w.me);
    expect(answer.ok).toBe(true);
    await waitFor(() => { expect(meter(1)).toBeNull(); expect(meter(2)).toBeNull(); }, landed);
  });

  test("the reader's own heart, played from the postbit, empties the bar from the play's answer, with the broadcast not yet heard", async () => {
    const w = await open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Hand, \d postcards?/u }));
    await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getAllByRole('button', { name: /^T Heart, /u })[0]!);
    const ghost = await within(postbit(2)).findByRole('button', { name: 'Play T Heart on Spritey' });
    await user.click(ghost);
    const dialog = await screen.findByRole('dialog', { name: /T Heart/u });
    w.fake.broadcast.hold();
    await user.click(within(dialog).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => { expect(meter(1)).toBeNull(); expect(meter(2)).toBeNull(); }, landed);
    w.fake.broadcast.flush();
  });
});
