/**
 * The machine's press with no answer, pressed again (docs/plans/2026-12-24-one-press-plan.md, Task 6): what changed between the two presses, a screen
 * closed or a page loaded again meanwhile, and a sign-out. once-buy.acceptance.test.tsx holds the plain cases.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { presses } from '../data/unanswered.ts';
import { didNotGo, SAFE_AGAIN, wentThrough } from '../once-words.ts';
import { secondTab } from '../test-tabs.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Vending } from './Vending.tsx';

type Rules = (typeof testInstance)['cards'][number];
const yes = { ok: true as const, value: undefined };
const rule = (key: string, name: string): Rules => ({ key, name, alignment: 'sweet', rarity: 'common', stack: 9, playPrice: () => 0, canApply: () => yes, validateConfig: (c) => ({ ok: true, value: c }) });
const shop: typeof testInstance = {
  ...testInstance, cards: [rule('stick', 'Stick Around'), rule('whoops', 'Whoops!')],
  packs: [{ key: 'booster', pulls: [{ weights: { common: 1 } }, { weights: { common: 1 } }] }],
  machine: [
    { item: { card: 'stick' }, availability: 'onSale', price: 100 }, { item: { card: 'whoops' }, availability: 'onSale', price: 100 },
    { item: { pack: 'booster' }, availability: 'onSale', price: 300 },
  ],
};
const art = { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' };
const faces = shop.cards.map((c) => ({ key: c.key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${c.name} in plain words.` }));
const PACKS = { booster: { name: 'Booster', art: { color: '#ffd93d', ink: '#1a1403', canvas: '', mark: '', credit: 'Test' } } };

beforeEach(() => { localStorage.clear(); document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

const show = (fake: Fake) => renderIn(fake, <Vending />, { instance: shop, cards: faces, packs: PACKS, path: '/vending' });
const slot = (name: string) => screen.findByRole('button', { name: new RegExp(`^(Buy )?${name}, `, 'u') });
const buyButton = (name: string) => screen.findByRole('button', { name: new RegExp(`^Buy ${name} · `, 'u') });
async function machine(wallet = 562) {
  const fake = buildWorld(undefined, shop);
  const me = fake.seed.account('ana');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.seed.wallet(me, wallet);
  fake.signInAs(me);
  show(fake);
  return { fake, me, user: userEvent.setup() };
}
type Machine = Awaited<ReturnType<typeof machine>>;
const press = async (m: Machine, name: string) => {
  const button = await buyButton(name);
  await waitFor(() => expect(button).toBeEnabled());
  await m.user.click(button);
};
const choose = async (m: Machine, name: string) => m.user.click(await slot(name));
async function lost(went: boolean, name = 'Whoops!', wallet?: number) {
  const m = await machine(wallet);
  await choose(m, name);
  m.fake.seed.loseNextAnswer(went);
  await press(m, name);
  await screen.findByText(SAFE_AGAIN);
  return m;
}
const has = (text: string) => waitFor(() => expect(document.body).toHaveTextContent(text));
const balance = async (m: Machine) => (await m.fake.wallet()).balance;
const held = async (m: Machine) => (await m.fake.myCards()).reduce((n, c) => n + c.held, 0);
/** Holds the next call of a method until it is let go: it runs then. */
function hold(fake: Fake, name: 'settle') {
  const run = fake[name].bind(fake) as (...a: unknown[]) => Promise<unknown>;
  let go!: () => void;
  const held_ = new Promise<void>((r) => { go = r; });
  vi.spyOn(fake, name).mockImplementationOnce((async (...a: unknown[]) => { await held_; return run(...a); }) as never);
  return () => act(async () => { go(); await new Promise((r) => { setTimeout(r, 20); }); });
}

describe('pressed again after what it cost or held changed', () => {
  test('the price moved after the first landed: nothing more is charged, and no old balance is said', async () => {
    const m = await machine();
    await choose(m, 'Whoops!');
    m.fake.seed.loseNextAnswer(true);
    const real = m.fake.machine.bind(m.fake);
    /* The machine read again after the press shows the new price, and the second press is made on it. */
    vi.spyOn(m.fake, 'machine').mockImplementation(async () => (await real()).map((s) => ('card' in s.item && s.item.card === 'whoops' ? { ...s, price: 200 } : s)));
    await press(m, 'Whoops!');
    await screen.findByText(SAFE_AGAIN);
    await waitFor(async () => expect(await buyButton('Whoops!')).toHaveAccessibleName(/2\.00/u));
    const buys = vi.spyOn(m.fake, 'buyCard');
    await press(m, 'Whoops!');
    await has('Whoops! is in your hand.');
    expect(document.body).not.toHaveTextContent('is left, solid');
    expect(buys).not.toHaveBeenCalled();
    expect(await balance(m)).toBe(462);
  });

  test('the slot sold out after the first landed: it stays pressable and shows the purchase as made', async () => {
    const m = await machine();
    await choose(m, 'Whoops!');
    m.fake.seed.loseNextAnswer(true);
    const real = m.fake.machine.bind(m.fake);
    let sold = false;
    vi.spyOn(m.fake, 'machine').mockImplementation(async () => (await real()).map((s) => (sold && 'card' in s.item && s.item.card === 'whoops' ? { ...s, availability: 'soldOut' as const } : s)));
    sold = true;
    await press(m, 'Whoops!');
    await screen.findByText(SAFE_AGAIN);
    await waitFor(async () => expect(await slot('Whoops!')).toHaveAccessibleName(/sold out/u));
    await press(m, 'Whoops!');
    await has('Whoops! is in your hand.');
    expect(await balance(m)).toBe(462);
  });

  test('the slot sold out and the first had not landed: it says so, and nothing is sent', async () => {
    const m = await machine();
    await choose(m, 'Whoops!');
    m.fake.seed.loseNextAnswer(false);
    const real = m.fake.machine.bind(m.fake);
    vi.spyOn(m.fake, 'machine').mockImplementation(async () => (await real()).map((s) => ('card' in s.item && s.item.card === 'whoops' ? { ...s, availability: 'soldOut' as const } : s)));
    await press(m, 'Whoops!');
    await screen.findByText(SAFE_AGAIN);
    await waitFor(async () => expect(await slot('Whoops!')).toHaveAccessibleName(/sold out/u));
    const buys = vi.spyOn(m.fake, 'buyCard');
    await press(m, 'Whoops!');
    await has(`${didNotGo('Whoops! purchase')} Whoops! is sold out.`);
    expect(buys).not.toHaveBeenCalled();
    expect(await balance(m)).toBe(562);
  });

  test('the slot left the machine after the first landed: Buy stays for it, and shows the purchase as made', async () => {
    const m = await machine();
    await choose(m, 'Whoops!');
    m.fake.seed.loseNextAnswer(true);
    const real = m.fake.machine.bind(m.fake);
    vi.spyOn(m.fake, 'machine').mockImplementation(async () => (await real()).filter((s) => !('card' in s.item && s.item.card === 'whoops')));
    await press(m, 'Whoops!');
    await screen.findByText(SAFE_AGAIN);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Buy Whoops!, /u })).not.toBeInTheDocument());
    await press(m, 'Whoops!');
    await has('Whoops! is in your hand.');
    expect(await balance(m)).toBe(462);
  });

  test('a slot that left the machine with nothing unanswered is not picked any more', async () => {
    const m = await machine();
    await choose(m, 'Whoops!');
    const real = m.fake.machine.bind(m.fake);
    vi.spyOn(m.fake, 'machine').mockImplementation(async () => (await real()).filter((s) => !('card' in s.item && s.item.card === 'whoops')));
    await press(m, 'Whoops!');
    await has('Whoops! is in your hand.');
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Buy Whoops! · /u })).toBeNull());
  });

  test('the wallet is short after the first landed: pressing again still asks, and shows it as made', async () => {
    const m = await lost(true, 'Whoops!', 150);
    await press(m, 'Whoops!');
    await has('Whoops! is in your hand.');
    expect(await balance(m)).toBe(50);
    expect(await held(m)).toBe(1);
  });

  test('the wallet is short and the first had not landed: it says so with the price, and nothing is sent', async () => {
    const m = await lost(false);
    m.fake.seed.wallet(m.me, 50);
    /* The screen has not read the wallet since, so the server is asked and refuses. */
    await press(m, 'Whoops!');
    await has(`${didNotGo('Whoops! purchase')} That costs 1.00, and your wallet holds 0.50.`);
    expect(await balance(m)).toBe(50);
    expect(await held(m)).toBe(0);
  });

  test('the screen knows the wallet is short and the first had not landed: it says so with the price, and nothing is sent', async () => {
    const m = await machine(150);
    await choose(m, 'Whoops!');
    vi.spyOn(m.fake, 'buyCard').mockImplementationOnce(() => {
      /* Spent elsewhere while this press was on its way, and read again after it. */
      m.fake.seed.wallet(m.me, 50);
      return Promise.resolve({ ok: false, error: 'no answer came back', uncertain: true, unanswered: { request: 'r', action: 'buyCard', at: Date.now() } });
    });
    await press(m, 'Whoops!');
    await screen.findByText(SAFE_AGAIN);
    await has('0.50');
    const buys = vi.spyOn(m.fake, 'buyCard');
    buys.mockClear();
    await press(m, 'Whoops!');
    await has(`${didNotGo('Whoops! purchase')} Whoops! costs 1.00 and your wallet holds 0.50.`);
    expect(buys).not.toHaveBeenCalled();
  });

  test('another slot the wallet cannot pay, after the first landed: says the first went through, and sends nothing', async () => {
    const m = await lost(true);
    const packs = vi.spyOn(m.fake, 'buyPack');
    m.fake.seed.slot({ pack: 'booster' }, { price: 900 });
    await act(async () => { await m.fake.machine(); });
    await choose(m, 'Booster');
    await press(m, 'Booster');
    await has(wentThrough('Whoops! purchase'));
    expect(document.body).not.toHaveTextContent(didNotGo('Whoops! purchase'));
    expect(await balance(m)).toBe(462);
    expect(packs.mock.calls.length).toBeLessThanOrEqual(1);
  });

  test('two older purchases, one landed and one that cannot be asked after: says the one, and that trying again is safe', async () => {
    const m = await lost(true);
    const [key, raw] = Object.entries(localStorage).find(([k]) => k.includes(':press:'))! as [string, string];
    const kept = JSON.parse(raw) as { press: { request: string; at: number } };
    localStorage.setItem(key.replace(kept.press.request, 'r2'), JSON.stringify({ ...kept, said: 'another slot', press: { ...kept.press, request: 'r2', at: kept.press.at + 1 } }));
    const real = m.fake.settle.bind(m.fake);
    vi.spyOn(m.fake, 'settle').mockImplementation(async (p) => (p.request === 'r2' ? { ok: false, error: 'offline', uncertain: true } : real(p)));
    const buys = vi.spyOn(m.fake, 'buyCard');
    await choose(m, 'Stick Around');
    await press(m, 'Stick Around');
    await has(`${wentThrough('Whoops! purchase')} ${SAFE_AGAIN}`);
    expect(buys).not.toHaveBeenCalled();
  });

  test('bought in another tab, which learned that it landed while this one said trying again is safe: pressed again, nothing more is charged', async () => {
    const m = await machine();
    const other = { ...m.fake };
    const whoops = (await m.fake.machine()).find((s) => 'card' in s.item && s.item.card === 'whoops')!;
    await choose(m, 'Whoops!');
    m.fake.seed.loseNextAnswer(true);
    await presses(other).make(m.me, { kind: 'buy', about: 'machine', said: whoops.id, note: null }, () => other.buyCard(whoops));
    vi.spyOn(m.fake, 'settle').mockResolvedValueOnce({ ok: false, error: 'lost', uncertain: true });
    await press(m, 'Whoops!');
    await screen.findByText(SAFE_AGAIN);
    await act(async () => { await presses(other).settle(m.me, presses(other).unanswered(m.me, 'buy')[0]!); });
    const buys = vi.spyOn(m.fake, 'buyCard');
    await press(m, 'Whoops!');
    await has('Whoops! is in your hand.');
    expect(buys).not.toHaveBeenCalled();
    expect(await balance(m)).toBe(462);
    expect(await held(m)).toBe(1);
  });

  /** The machine open here with Whoops! chosen, while another tab's purchase of it gets no answer. */
  async function besideAnother(went: boolean) {
    const m = await lost(went);
    const tab = secondTab(m.fake, m.me);
    show(tab.page);
    await choose(m, 'Whoops!');
    await tab.loses();
    await has(SAFE_AGAIN);
    return { m, tab, buys: vi.spyOn(tab.page, 'buyCard') };
  }

  test.each([['landed', true], ['not landed', false]] as const)('a purchase another tab made and learned of is said here too: %s', async (_w, went) => {
    const { tab, buys } = await besideAnother(went);
    await tab.learns();
    await has(went ? wentThrough('Whoops! purchase') : didNotGo('Whoops! purchase'));
    expect(document.body).not.toHaveTextContent(SAFE_AGAIN);
    expect(buys).not.toHaveBeenCalled();
  });

  test('a purchase pressed again in another tab once the first came to nothing: this one says it went through, not that it did not', async () => {
    const { m, tab, buys } = await besideAnother(false);
    const whoops = (await m.fake.machine()).find((s) => 'card' in s.item && s.item.card === 'whoops')!;
    await tab.learns();
    await tab.pressesAgain(() => m.fake.buyCard(whoops));
    await has(wentThrough('Whoops! purchase'));
    expect(document.body).not.toHaveTextContent(didNotGo('Whoops! purchase'));
    expect(buys).not.toHaveBeenCalled();
    expect(await balance(m)).toBe(462);
  });

  test('a purchase pressed again in another tab, where this one could not ask after the first: what is said last is that it went through', async () => {
    const { m, tab } = await besideAnother(false);
    const whoops = (await m.fake.machine()).find((s) => 'card' in s.item && s.item.card === 'whoops')!;
    vi.spyOn(tab.page, 'settle').mockResolvedValueOnce({ ok: false, error: 'lost', uncertain: true });
    await tab.learns();
    await tab.pressesAgain(() => m.fake.buyCard(whoops));
    await act(async () => { await new Promise((r) => { setTimeout(r, 5_500); }); });
    expect(document.body).toHaveTextContent(wentThrough('Whoops! purchase'));
    expect(document.body).not.toHaveTextContent(didNotGo('Whoops! purchase'));
  }, 15_000);

  test('a purchase that came to nothing, pressed again in another tab with no answer: this one says trying again is safe, and pressing charges once', async () => {
    const { m, tab, buys } = await besideAnother(false);
    const whoops = (await m.fake.machine()).find((s) => 'card' in s.item && s.item.card === 'whoops')!;
    await tab.learns();
    await has(didNotGo('Whoops! purchase'));
    m.fake.seed.loseNextAnswer(true);
    await tab.pressesAgain(() => m.fake.buyCard(whoops));
    await has(SAFE_AGAIN);
    expect(document.body).not.toHaveTextContent(didNotGo('Whoops! purchase'));
    await press(m, 'Whoops!');
    await has('Whoops! is in your hand.');
    expect(buys).not.toHaveBeenCalled();
    expect(await balance(m)).toBe(462);
  });

  test('a purchase still being sent here, bought in another tab meanwhile with no answer: what is said last is that it went through', async () => {
    const m = await machine();
    await choose(m, 'Whoops!');
    const whoops = (await m.fake.machine()).find((s) => 'card' in s.item && s.item.card === 'whoops')!;
    const buy = m.fake.buyCard;
    let end!: () => void;
    const sending = new Promise<void>((r) => { end = r; });
    vi.spyOn(m.fake, 'buyCard').mockImplementationOnce(async (...at) => { const made = buy(...at); await sending; return made; });
    m.fake.seed.loseNextAnswer(false);
    await press(m, 'Whoops!');
    const there = { ...m.fake, buyCard: buy } as Fake;
    const [older] = presses(there).unanswered(m.me, 'buy', undefined, { any: true });
    await presses(there).settle(m.me, older!);
    m.fake.seed.loseNextAnswer(true);
    await presses(there).make(m.me, { kind: older!.kind, about: older!.about, said: older!.said, note: older!.note }, () => there.buyCard(whoops));
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => { setTimeout(r, 50); }); });
    await act(async () => { end(); await new Promise((r) => { setTimeout(r, 5_500); }); });
    expect(document.body).toHaveTextContent(wentThrough('Whoops! purchase'));
    expect(document.body).not.toHaveTextContent(didNotGo('Whoops! purchase'));
    expect(await balance(m)).toBe(462);
  }, 15_000);

  test('a purchase made here that another tab learned of first is said here at once', async () => {
    const m = await lost(true);
    const [key] = Object.entries(localStorage).find(([k]) => k.includes(':press:'))!;
    localStorage.removeItem(key);
    await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key })); });
    await has(wentThrough('Whoops! purchase'));
  });

  test('a purchase another tab learned had landed, while this one cannot ask: the line stays, and pressing here charges nothing more', async () => {
    const { m, tab, buys } = await besideAnother(true);
    vi.spyOn(tab.page, 'settle').mockResolvedValueOnce({ ok: false, error: 'lost', uncertain: true });
    await tab.learns();
    expect(document.body).toHaveTextContent(SAFE_AGAIN);
    await press(m, 'Whoops!');
    await has('Whoops! is in your hand.');
    expect(buys).not.toHaveBeenCalled();
    expect(await balance(m)).toBe(462);
    expect(await held(m)).toBe(1);
  });

  test('a pack whose look the instance does not give is bought and opened all the same', async () => {
    const fake = buildWorld(undefined, shop);
    const me = fake.seed.account('ana');
    fake.seed.character(me, 'Pipewrench', 'heel');
    fake.seed.wallet(me, 562);
    fake.signInAs(me);
    renderIn(fake, <Vending />, { instance: shop, cards: faces, path: '/vending' });
    const m = { fake, me, user: userEvent.setup() };
    await choose(m, 'booster');
    await press(m, 'booster');
    await has('booster opened: its 2 cards are in your hand.');
  });

  test('another slot that gets no answer says what came of the first, then that trying again is safe', async () => {
    const m = await lost(true);
    await choose(m, 'Stick Around');
    m.fake.seed.loseNextAnswer(false);
    await press(m, 'Stick Around');
    await has(`${wentThrough('Whoops! purchase')} ${SAFE_AGAIN}`);
  });

  test('a purchase kept by a build that did not name it is said without a name', async () => {
    const m = await lost(true);
    const [key, raw] = Object.entries(localStorage).find(([k]) => k.includes(':press:'))! as [string, string];
    cleanup();
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(raw), note: null }));
    show({ ...m.fake });
    await has(wentThrough('purchase'));
  });
});

describe('a screen closed, a page loaded again, and a sign-out', () => {
  test.each([['landed', true], ['not landed', false]] as const)('opened again while the first is asked after, sends once: %s', async (_w, went) => {
    const m = await lost(went);
    const buys = vi.spyOn(m.fake, 'buyCard');
    const go = hold(m.fake, 'settle');
    await press(m, 'Whoops!');
    cleanup();
    show(m.fake);
    await choose(m, 'Whoops!');
    await press(m, 'Whoops!');
    await go();
    await has('Whoops! is in your hand.');
    expect(buys).toHaveBeenCalledTimes(went ? 0 : 1);
    expect(await balance(m)).toBe(462);
  });

  test.each([['landed', true], ['not landed', false]] as const)('a page loaded again asks by itself and says what came of it, sending nothing: %s', async (_w, went) => {
    const m = await lost(went, 'Booster');
    cleanup();
    const later: Fake = { ...m.fake };
    const packs = vi.spyOn(later, 'buyPack');
    show(later);
    await has(went ? wentThrough('Booster purchase') : didNotGo('Booster purchase'));
    expect(screen.getByRole('alert').textContent).toBe(went ? '' : didNotGo('Booster purchase'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(SAFE_AGAIN);
    expect(packs).not.toHaveBeenCalled();
  });

  test('signed out while the press is asked after: nothing is said and nothing sent', async () => {
    const m = await lost(false);
    const buys = vi.spyOn(m.fake, 'buyCard');
    const go = hold(m.fake, 'settle');
    await press(m, 'Whoops!');
    await act(async () => { await m.fake.signOut(); });
    await go();
    await screen.findByText(/The Vending Machine is for players/u);
    expect(within(document.body).queryByText(SAFE_AGAIN)).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(didNotGo('Whoops! purchase'));
    expect(buys).not.toHaveBeenCalled();
    const other = m.fake.seed.account('bo');
    await act(async () => { m.fake.signInAs(other); });
    await slot('Whoops!');
    expect(document.body).not.toHaveTextContent(SAFE_AGAIN);
    expect(document.body).not.toHaveTextContent(didNotGo('Whoops! purchase'));
  });
});
