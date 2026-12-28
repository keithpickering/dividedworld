/**
 * A drive's gift pressed again safely (docs/plans/2026-12-24-one-press-plan.md, Task 6), on the drive a player sees, over the fake. A second api object on
 * the same localStorage is a later page life.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Instance } from '../../../../engine/rules/types.ts';
import { PostEffects } from '../../../../engine/ui/cards/Effects.tsx';
import { createPlays } from '../../../../engine/ui/cards/plays.ts';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { didNotGo, SAFE_AGAIN, SECOND_GIFT, wentThrough } from '../../../../engine/ui/once-words.ts';
import { buildWorld, renderIn, testInstance } from '../../../../engine/ui/test-world.tsx';
import { secondTab } from '../../../../engine/ui/test-tabs.ts';
import { ui } from '../../ui/cards/jimmy-wails/ui.ts';
import { jimmyWails } from '../jimmy-wails.ts';

const instance: Instance = {
  ...testInstance, cards: [jimmyWails],
  settings: { ...testInstance.settings, economy: { ...testInstance.settings.economy, 'jimmyWails.gift1': 10, 'jimmyWails.gift2': 25, 'jimmyWails.gift3': 50, 'jimmyWails.gift4': 100, 'jimmyWails.overhead': 25 } },
};

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

function seeded(wallet = 200) {
  const fake = buildWorld(undefined, instance);
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const giver = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const opening = fake.seed.thread('general', boFace, 'A thread', 'first words');
  fake.seed.wallet(ana, wallet);
  fake.seed.wallet(bo, 0);
  const drive = fake.seed.card(boFace, opening.act, 'jimmy-wails');
  fake.signInAs(ana);
  return { fake, ana, giver, post: opening.act, drive };
}
type World = ReturnType<typeof seeded>;

async function page(w: World, api: Fake = w.fake) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(w.fake.clock.now());
  const plays = createPlays();
  plays.add((await api.postPlays([w.post])).plays);
  const post = (await api.act(w.post))!;
  const view = renderIn(api, <PostEffects plays={plays} post={post} place="thread" nameOf={() => 'Bo Face'}><p>first words</p></PostEffects>, { cards: [ui], instance });
  await screen.findByRole('button', { name: 'Give 0.25 Aura to this drive' }, { timeout: 5000 }).catch(() => undefined);
  return view;
}
const give = (amount = '0.25') => fireEvent.click(screen.getByRole('button', { name: `Give ${amount} Aura to this drive` }));
const status = () => document.querySelector('.dw-jw-result')!.textContent;
const says = (text: string) => waitFor(() => expect(status()).toBe(text));
const balance = async (w: World) => (await w.fake.wallet()).balance;
const given = async (w: World) => (await w.fake.driveGifts([w.drive]))[0]!.count;
const settleLater = (w: World) => vi.spyOn(w.fake, 'settle').mockResolvedValue({ ok: false, error: 'lost', uncertain: true });
/** A press whose answer is lost, `went` or not. */
async function lose(w: World, went: boolean, amount = '0.25') {
  w.fake.seed.loseNextAnswer(went);
  give(amount);
  await says(SAFE_AGAIN);
}
const LANDED = 'You gave 0.25 Aura. 0.18 reached Bo Face.';

describe('a gift with no answer', () => {
  test('that had landed is shown as given when pressed again, with no old balance, and the wallet is charged once', async () => {
    const w = seeded();
    const donate = vi.spyOn(w.fake, 'donate');
    await page(w);
    await lose(w, true);
    give();
    await says(LANDED);
    expect(donate).toHaveBeenCalledTimes(1);
    expect(await balance(w)).toBe(175);
    expect(await given(w)).toBe(1);
  });

  test('reads the wallet again, so the header does not keep the old balance', async () => {
    const w = seeded();
    await page(w);
    const wallet = vi.spyOn(w.fake, 'wallet');
    await lose(w, true);
    expect(wallet).toHaveBeenCalledTimes(1);
  });

  test('that had not landed is given when pressed again, once, with the balance', async () => {
    const w = seeded();
    await page(w);
    await lose(w, false);
    give();
    await says(`${LANDED} You have 1.75 Aura left.`);
    expect(await given(w)).toBe(1);
  });

  test('that had landed stops another amount once, and the next press gives it', async () => {
    const w = seeded();
    await page(w);
    await lose(w, true);
    give('0.50');
    await says(SECOND_GIFT);
    expect(await given(w)).toBe(1);
    give('0.50');
    await waitFor(() => expect(status()).toContain('You gave 0.50 Aura.'));
    expect(await balance(w)).toBe(125);
  });

  test('can be pressed again with a wallet the first left short, and never gives twice', async () => {
    const w = seeded(30);
    await page(w);
    await lose(w, true);
    await act(async () => {});
    const button = screen.getByRole('button', { name: 'Give 0.25 Aura to this drive' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    give();
    await says(LANDED);
    expect(await balance(w)).toBe(5);
    expect(await given(w)).toBe(1);
  });

  test('can still be asked after once the drive has closed, and says it did not go through', async () => {
    const w = seeded();
    await page(w);
    const settle = settleLater(w);
    await lose(w, false);
    settle.mockRestore();
    w.fake.clock.advance(8 * 86_400_000);
    vi.setSystemTime(w.fake.clock.now());
    give();
    await says(`${didNotGo('gift')} This drive has ended.`);
    expect(await given(w)).toBe(0);
  });

  test('sends nothing beside itself when the screen is closed and opened while it is asked after', async () => {
    const w = seeded();
    const donate = vi.spyOn(w.fake, 'donate');
    const view = await page(w);
    await lose(w, true);
    let go!: () => void;
    const held = new Promise<void>((r) => { go = r; });
    const real = w.fake.settle.bind(w.fake);
    vi.spyOn(w.fake, 'settle').mockImplementationOnce(async (p) => { await held; return real(p); });
    give();
    view.unmount();
    await page(w);
    give();
    await act(async () => { go(); });
    await waitFor(() => expect(status()).toBe(LANDED));
    expect(donate).toHaveBeenCalledTimes(1);
    expect(await given(w)).toBe(1);
  });

  test.each([['had landed', true, wentThrough('gift')], ['had not landed', false, didNotGo('gift')]] as const)('after a reload is asked after by the page, which says it %s', async (_when, went, words) => {
    const w = seeded();
    const first = await page(w);
    const settle = settleLater(w);
    await lose(w, went);
    first.unmount();
    settle.mockRestore();
    const donate = vi.spyOn(w.fake, 'donate');
    await page(w, { ...w.fake });
    await says(words);
    expect(donate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryAllByRole('listitem')).toHaveLength(went ? 1 : 0));
  });

  test('after a reload still says it is safe to try again while it cannot be asked after', async () => {
    const w = seeded();
    const first = await page(w);
    settleLater(w);
    await lose(w, true);
    first.unmount();
    await page(w, { ...w.fake });
    await says(SAFE_AGAIN);
  });

  async function besideAnother(went: boolean) {
    const w = seeded();
    await page(w);
    await lose(w, went);
    const tab = secondTab(w.fake, w.ana);
    await page(w, tab.page);
    await tab.loses();
    await says(SAFE_AGAIN);
    return { w, tab, donate: vi.spyOn(tab.page, 'donate') };
  }

  test.each([['had landed', true, wentThrough('gift')], ['had not landed', false, didNotGo('gift')]] as const)('made and learned of in another tab is said here too, when it %s', async (_when, went, words) => {
    const { tab, donate } = await besideAnother(went);
    await tab.learns();
    await says(words);
    expect(donate).not.toHaveBeenCalled();
  });

  test('given again in another tab once the first came to nothing is said here to have gone through', async () => {
    const { w, tab, donate } = await besideAnother(false);
    await tab.learns();
    await tab.pressesAgain(() => w.fake.donate(w.giver, w.drive, 25));
    await says(wentThrough('gift'));
    expect(donate).not.toHaveBeenCalled();
    expect(await balance(w)).toBe(175);
  });

  test('given again in another tab with no answer once the first came to nothing: this one says trying again is safe', async () => {
    const { w, tab } = await besideAnother(false);
    await tab.learns();
    await says(didNotGo('gift'));
    w.fake.seed.loseNextAnswer(true);
    await tab.pressesAgain(() => w.fake.donate(w.giver, w.drive, 25));
    await says(SAFE_AGAIN);
  });

  test('another tab learned had landed, while this one cannot ask: the line stays, and pressing here gives nothing more', async () => {
    const { w, tab, donate } = await besideAnother(true);
    vi.spyOn(tab.page, 'settle').mockResolvedValueOnce({ ok: false, error: 'lost', uncertain: true });
    await tab.learns();
    expect(status()).toBe(SAFE_AGAIN);
    give();
    await says(LANDED);
    expect(donate).not.toHaveBeenCalled();
    expect(await balance(w)).toBe(175);
  });

  test('leaves nothing said after a sign-out', async () => {
    const w = seeded();
    await page(w);
    settleLater(w);
    await lose(w, true);
    await act(async () => { await w.fake.signOut(); });
    await waitFor(() => expect(status()).toBe(''));
  });

  test('leaves nothing the page found said after a sign-out', async () => {
    const w = seeded();
    await page(w);
    await lose(w, true);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await says(wentThrough('gift'));
    await act(async () => { await w.fake.signOut(); });
    await waitFor(() => expect(status()).toBe(''));
  });

  test('leaves no result of a gift said after a sign-out', async () => {
    const w = seeded();
    await page(w);
    give();
    await waitFor(() => expect(status()).toContain('You gave'));
    await act(async () => { await w.fake.signOut(); });
    await waitFor(() => expect(status()).toBe(''));
  });
});

