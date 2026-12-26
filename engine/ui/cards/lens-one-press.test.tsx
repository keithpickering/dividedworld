/**
 * A card taken back and an admin's End this card, pressed again safely (docs/plans/2026-12-24-one-press-plan.md, Task 6), from the Lens. A second api
 * object on the same localStorage is a later page life.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { NOT_RUN } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { SAFE_AGAIN } from '../once-words.ts';
import { lensHooks, width, world, open, article, markOf, lens } from './test-lens.tsx';

lensHooks();

type World = ReturnType<typeof world>;
const notRun = `${NOT_RUN[0]!.toUpperCase()}${NOT_RUN.slice(1)}.`;
const said = (text: string) => waitFor(() => expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContain(text));
const quiet = () => expect(screen.queryByText(SAFE_AGAIN)).toBeNull();
const settleLater = (w: World) => vi.spyOn(w.fake, 'settle').mockResolvedValue({ ok: false, error: 'lost', uncertain: true });
/** Hold the next settle until it is let go. */
function hold(fake: Fake) {
  let go!: () => void;
  const held = new Promise<void>((r) => { go = r; });
  const real = fake.settle.bind(fake);
  vi.spyOn(fake, 'settle').mockImplementationOnce(async (p) => { await held; return real(p); });
  return go;
}
const again = (w: World): World => ({ ...w, fake: { ...w.fake } });

describe('a card taken back with no answer', () => {
  const mine = () => {
    width(false);
    const w = world();
    const post = w.fake.seed.post(w.thread, w.pipe, 'my own post');
    w.fake.clock.advance(60_000);
    w.fake.seed.set(w.pipe, post, 'k2', { at: w.fake.clock.now() });
    return w;
  };
  const openBack = async () => { await userEvent.click(await within(await article(4)).findByRole('button', { name: /^A card set face down/u })); };
  const take = () => userEvent.click(within(lens()).getByRole('button', { name: 'Take back' }));
  const held = async (w: World) => (await w.fake.myCards()).find((c) => c.card === 'k2')?.held ?? 0;
  const gone = () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull());
  /* A lost answer: the channel misses it too where asked, so the back is still on the screen. */
  const lose = async (w: World, went: boolean) => {
    if (went) w.fake.broadcast.hold();
    w.fake.seed.loseNextAnswer(went);
    await take();
    await said(SAFE_AGAIN);
  };

  test.each([['had landed', true, 1], ['had not landed', false, 2]] as const)('goes through once when pressed again and the first %s', async (_when, went, calls) => {
    const w = mine();
    const spy = vi.spyOn(w.fake, 'takeBack');
    open(w);
    await openBack();
    await lose(w, went);
    await take();
    await gone();
    expect(spy).toHaveBeenCalledTimes(calls);
    expect(await held(w)).toBe(1);
  });

  test('keeps saying so when the Lens is closed and opened again', async () => {
    const w = mine();
    settleLater(w);
    open(w);
    await openBack();
    await lose(w, false);
    await userEvent.keyboard('{Escape}');
    await openBack();
    await said(SAFE_AGAIN);
  });

  test('sends nothing beside itself when pressed in a Lens opened while it is asked after', async () => {
    const w = mine();
    const spy = vi.spyOn(w.fake, 'takeBack');
    open(w);
    await openBack();
    await lose(w, true);
    const go = hold(w.fake);
    await take();
    await userEvent.keyboard('{Escape}');
    await openBack();
    await take();
    await act(async () => { go(); });
    await gone();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test('found landed by the page, the Lens goes and focus is on the post, as when it is pressed', async () => {
    const w = mine();
    open(w);
    await openBack();
    await lose(w, true);
    const on = await article(4);
    within(lens()).getByRole('button', { name: 'Take back' }).focus();
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await gone();
    await waitFor(() => expect(document.activeElement?.closest('article')).toBe(on));
  });

  test('after a reload is asked after by the page, which says it did not go through', async () => {
    const w = mine();
    const settle = settleLater(w);
    open(w);
    await openBack();
    await lose(w, false);
    cleanup();
    settle.mockRestore();
    const later = again(w);
    const spy = vi.spyOn(later.fake, 'takeBack');
    open(later);
    await openBack();
    await said(notRun);
    quiet();
    expect(spy).not.toHaveBeenCalled();
  });

  test('leaves nothing said after a sign-out', async () => {
    const w = mine();
    settleLater(w);
    open(w);
    await openBack();
    await lose(w, false);
    await act(async () => { await w.fake.signOut(); });
    await waitFor(() => quiet());
  });
});

describe('an admin ending a card with no answer', () => {
  const up = () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    const play = w.play('k2');
    return { ...w, played: play };
  };
  const openEnd = async () => { await userEvent.click(await within(lens()).findByRole('button', { name: 'End this card' })); };
  const start = async (w: World) => { open(w); await userEvent.click(await markOf(2, 'Card 2')); await openEnd(); };
  const confirm = () => screen.queryByRole('dialog', { name: 'End this card?' });
  const end = () => userEvent.click(screen.getByRole('button', { name: 'End it' }));
  const cancel = () => userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  const lose = async (w: World, went: boolean) => {
    if (went) w.fake.broadcast.hold();
    w.fake.seed.loseNextAnswer(went);
    await end();
    await said(SAFE_AGAIN);
    expect(confirm()).not.toBeNull();
  };

  test.each([['had landed', true, 1], ['had not landed', false, 2]] as const)('ends it once when pressed again and the first %s', async (_when, went, calls) => {
    const w = up();
    const spy = vi.spyOn(w.fake, 'reverseCard');
    await start(w);
    await lose(w, went);
    await end();
    await waitFor(() => expect(confirm()).toBeNull());
    expect(spy).toHaveBeenCalledTimes(calls);
    await waitFor(() => expect(within(lens()).queryByRole('button', { name: 'End this card' })).toBeNull());
  });

  test('keeps saying so when the dialog is closed and opened again, and sends one end while it is asked after', async () => {
    const w = up();
    const spy = vi.spyOn(w.fake, 'reverseCard');
    await start(w);
    await lose(w, true);
    const go = hold(w.fake);
    await end();
    await cancel();
    await openEnd();
    await end();
    await act(async () => { go(); });
    await waitFor(() => expect(confirm()).toBeNull());
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test('says so again in a dialog opened later', async () => {
    const w = up();
    settleLater(w);
    await start(w);
    await lose(w, false);
    await cancel();
    await openEnd();
    await said(SAFE_AGAIN);
  });

  test('after a reload is asked after by the page, which says it did not go through', async () => {
    const w = up();
    const settle = settleLater(w);
    await start(w);
    await lose(w, false);
    cleanup();
    settle.mockRestore();
    const later = again(w);
    const spy = vi.spyOn(later.fake, 'reverseCard');
    width(false);
    await start(later);
    await said(notRun);
    quiet();
    expect(spy).not.toHaveBeenCalled();
  });

  test('leaves nothing said after a sign-out', async () => {
    const w = up();
    settleLater(w);
    await start(w);
    await lose(w, false);
    await act(async () => { await w.fake.signOut(); });
    await waitFor(() => quiet());
  });
});
