/**
 * A press made again safely (engine/ui/useOnce.ts): docs/plans/2026-12-24-one-press-plan.md, Task 6. The backend is the fake, and what is pressed is a
 * purchase, since the wallet shows a second one. A second api object on the same localStorage stands for another page life.
 */
import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer, Bought, KayfaApi, Slot } from './data/api.ts';
import type { Fake } from './data/fake.ts';
import { presses } from './data/unanswered.ts';
import { usePlayer } from './player.tsx';
import { buildWorld, renderIn, testInstance } from './test-world.tsx';
import { pressOnce, useHeard, useOnce, useWaiting, type Earlier, type Once, type OncePress } from './useOnce.ts';

type Rules = (typeof testInstance)['cards'][number];
const rule = (key: string): Rules => ({ key, name: key, alignment: 'salty', rarity: 'common', stack: 9, playPrice: () => 0, canApply: () => ({ ok: true, value: undefined }), validateConfig: (c) => ({ ok: true, value: c }) });
const shop: typeof testInstance = {
  ...testInstance, cards: [rule('stick'), rule('whoops')], packs: [],
  machine: [{ item: { card: 'stick' }, availability: 'onSale', price: 100 }, { item: { card: 'whoops' }, availability: 'onSale', price: 100 }],
};

async function world() {
  const fake = buildWorld(undefined, shop);
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.seed.wallet(me, 562);
  fake.signInAs(me);
  const slots = Object.fromEntries((await fake.machine()).map((s) => ['card' in s.item ? s.item.card : '', s])) as Record<'stick' | 'whoops', Slot>;
  return { fake, me, slots, buys: vi.spyOn(fake, 'buyCard'), settles: vi.spyOn(fake, 'settle') };
}
type World = Awaited<ReturnType<typeof world>>;
const here = () => true;
const another = (fake: Fake): Fake => ({ ...fake });
const buying = (w: World, card: 'stick' | 'whoops' = 'whoops', over: Partial<OncePress<Bought>> = {}, api: KayfaApi = w.fake): OncePress<Bought> => ({
  kind: 'buy', about: 'machine', said: card, note: card, changed: 'stop', send: () => api.buyCard(w.slots[card]), ...over,
});
const press = (w: World, card?: 'stick' | 'whoops', over?: Partial<OncePress<Bought>>, api: KayfaApi = w.fake) => pressOnce(api, w.me, here, buying(w, card, over, api));
async function lose(w: World, went: boolean, card?: 'stick' | 'whoops') {
  w.fake.seed.loseNextAnswer(went);
  const once = await press(w, card);
  expect(once).toMatchObject({ how: 'answered', answer: { ok: false, uncertain: true }, kept: { said: card ?? 'whoops' } });
}
const balance = async (w: World) => (await w.fake.wallet()).balance;
const kept = (w: World, api: KayfaApi = w.fake) => presses(api).unanswered(w.me, 'buy', undefined, { any: true });
/** Hold the next call of a method until it is let go: it runs then. */
function hold(fake: Fake, name: 'settle' | 'buyCard') {
  const run = fake[name].bind(fake) as (...a: unknown[]) => Promise<unknown>;
  let go!: () => void;
  const held = new Promise<void>((r) => { go = r; });
  vi.spyOn(fake, name).mockImplementationOnce((async (...a: unknown[]) => { await held; return run(...a); }) as never);
  return go;
}
const WHEN = [['had landed', true], ['had not landed', false]] as const;

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('pressed again', () => {
  it.each(WHEN)('the same press goes through once, when the first %s', async (_when, went) => {
    const w = await world();
    await lose(w, went);
    const once = await press(w);
    expect(once).toMatchObject(went ? { how: 'landed', value: { card: 'whoops' } } : { how: 'answered', answer: { ok: true }, kept: null, earlier: [{ landed: false }] });
    expect(await balance(w)).toBe(462);
    expect(w.buys).toHaveBeenCalledTimes(went ? 1 : 2);
    expect(kept(w)).toEqual([]);
  });

  it.each(WHEN)('one that says something else sends nothing over a landed one, and goes over one that came to nothing, when the first %s', async (_when, went) => {
    const w = await world();
    await lose(w, went, 'stick');
    expect(await press(w)).toMatchObject(went ? { how: 'second' } : { how: 'answered', answer: { ok: true } });
    expect(w.buys).toHaveBeenCalledTimes(went ? 1 : 2);
    if (!went) return;
    expect(await press(w)).toMatchObject({ how: 'answered', answer: { ok: true }, earlier: [] });
    expect(await balance(w)).toBe(362);
  });

  it.each(WHEN)('one that is a press of its own goes after the first is asked after, and says what came of it, when the first %s', async (_when, went) => {
    const w = await world();
    await lose(w, went, 'stick');
    expect(await press(w, 'whoops', { changed: 'send' })).toMatchObject({ how: 'answered', answer: { ok: true }, earlier: [{ landed: went, said: 'stick', note: 'stick' }] });
    expect(w.settles.mock.invocationCallOrder[0]!).toBeLessThan(w.buys.mock.invocationCallOrder.at(-1)!);
    expect(await balance(w)).toBe(went ? 362 : 462);
  });

  it('sends nothing while the first cannot be asked after, and asks again at the next press', async () => {
    const w = await world();
    await lose(w, true);
    w.settles.mockResolvedValueOnce({ ok: false, error: 'lost', uncertain: true });
    expect(await press(w)).toMatchObject({ how: 'stopped', answer: { uncertain: true }, earlier: [] });
    expect(w.buys).toHaveBeenCalledTimes(1);
    expect(kept(w)).toHaveLength(1);
    expect(await press(w)).toMatchObject({ how: 'landed' });
    expect(await balance(w)).toBe(462);
  });

  /* The answer to another page's press can be had there first, and the press is then on the device no more. */
  it.each(WHEN)('goes through once where another page learned what came of the first after this one could not, when it %s', async (_when, went) => {
    const w = await world();
    const other = another(w.fake);
    /* Two, so the one it stopped at is not the only one it did not learn of. */
    for (const card of ['stick', 'whoops'] as const) {
      w.fake.seed.loseNextAnswer(went);
      await presses(other).make(w.me, { kind: 'buy', about: 'machine', said: card, note: card }, () => other.buyCard(w.slots[card]));
    }
    const before = kept(w);
    w.settles.mockResolvedValueOnce({ ok: false, error: 'lost', uncertain: true });
    expect(await press(w)).toMatchObject({ how: 'stopped' });
    for (const k of before) await presses(other).settle(w.me, k);
    expect(localStorage).toHaveLength(0);
    const had = await balance(w);
    expect(await press(w)).toMatchObject({ how: went ? 'landed' : 'answered' });
    expect(await balance(w)).toBe(went ? had : had - 100);
  });

  it.each(WHEN)('one that cannot be made now still asks, and never sends, when the first %s', async (_when, went) => {
    const w = await world();
    await lose(w, went);
    expect(await press(w, 'whoops', { blocked: true })).toMatchObject({ how: went ? 'landed' : 'nothing' });
    expect(w.buys).toHaveBeenCalledTimes(1);
  });

  it.each(WHEN)('after a reload goes through once, when the first %s', async (_when, went) => {
    const w = await world();
    await lose(w, went);
    const later = another(w.fake);
    expect(kept(w, later)).toHaveLength(1);
    expect(await press(w, 'whoops', {}, later)).toMatchObject({ how: went ? 'landed' : 'answered' });
    expect(await balance(w)).toBe(462);
  });
});

describe('two screens of one page', () => {
  it.each(WHEN)('a screen closed and opened again while the first is asked after sends once, when the first %s', async (_when, went) => {
    const w = await world();
    await lose(w, went);
    const go = hold(w.fake, 'settle');
    const closed = press(w);
    const opened = press(w);
    go();
    await closed;
    expect(await opened).toMatchObject({ how: 'landed', value: { card: 'whoops' } });
    expect(await balance(w)).toBe(462);
  });

  it('a press waits for one still being sent, and takes its answer', async () => {
    const w = await world();
    const go = hold(w.fake, 'buyCard');
    const first = press(w);
    const second = press(w);
    go();
    expect(await first).toMatchObject({ how: 'answered', answer: { ok: true } });
    expect(await second).toMatchObject({ how: 'landed' });
    expect(await balance(w)).toBe(462);
  });

  it('a press behind one refused is sent', async () => {
    const w = await world();
    w.buys.mockResolvedValueOnce({ ok: false, error: 'no' });
    const [first, second] = await Promise.all([press(w), press(w)]);
    expect(first).toMatchObject({ how: 'answered', answer: { ok: false, error: 'no' }, kept: null });
    expect(second).toMatchObject({ how: 'answered', answer: { ok: true } });
  });
});

describe('the account that pressed', () => {
  it('signed out while the first is asked after: nothing is sent and nothing told', async () => {
    const w = await world();
    await lose(w, false);
    const go = hold(w.fake, 'settle');
    const asked = vi.mocked(w.fake.settle).mock.calls.length;
    const pressed = press(w);
    await waitFor(() => expect(w.fake.settle).toHaveBeenCalledTimes(asked + 1));
    presses(w.fake).forget(w.me);
    go();
    expect(await pressed).toEqual({ how: 'gone' });
    expect(w.buys).toHaveBeenCalledTimes(1);
  });

  it('off the page while the first is asked after: nothing is sent', async () => {
    const w = await world();
    await lose(w, false);
    let on = true;
    const go = hold(w.fake, 'settle');
    const asked = vi.mocked(w.fake.settle).mock.calls.length;
    const pressed = pressOnce(w.fake, w.me, () => on, buying(w));
    await waitFor(() => expect(w.fake.settle).toHaveBeenCalledTimes(asked + 1));
    on = false;
    go();
    expect(await pressed).toEqual({ how: 'gone' });
    expect(w.buys).toHaveBeenCalledTimes(1);
  });
});

/* ---- on a screen ---- */
interface Screen { once: <T>(press: OncePress<T>) => Promise<Once<T>>; waiting: boolean; balance: number | undefined; loaded: boolean; heard: (Earlier & { about: string })[]; told: boolean }
function Shown({ into }: { readonly into: Screen }) {
  const player = usePlayer();
  into.once = useOnce();
  into.waiting = useWaiting('buy', 'machine');
  into.balance = player.wallet?.balance;
  into.loaded = player.loaded;
  useHeard('buy', (came) => { into.heard.push(came); return into.told; });
  return null;
}
async function open(w: World, api: Fake = w.fake, told = true) {
  const into = { heard: [], told } as unknown as Screen;
  const shown = renderIn(api, <Shown into={into} />, { instance: shop });
  await waitFor(() => expect(into.balance).toBeDefined());
  return { into, shown };
}
const settled = () => act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });

describe('on a screen', () => {
  it('waits while a press has no answer, and reads the wallet again once it is found to have landed', async () => {
    const w = await world();
    const { into } = await open(w);
    w.fake.seed.loseNextAnswer(true);
    await act(() => into.once(buying(w)));
    expect(into.waiting).toBe(true);
    let once: Once<Bought> | undefined;
    await act(async () => { once = await into.once(buying(w)); });
    expect(once).toMatchObject({ how: 'landed' });
    expect(into.waiting).toBe(false);
    expect(into.balance).toBe(462);
    /* The press asked, so the screen is not told of it a second time. */
    expect(into.heard).toEqual([]);
  });

  it.each(WHEN)('is told what the page found by asking, when the press %s', async (_when, went) => {
    const w = await world();
    await lose(w, went);
    const { into } = await open(w, another(w.fake));
    await waitFor(() => expect(into.heard).toEqual([expect.objectContaining({ about: 'machine', said: 'whoops', note: 'whoops', landed: went })]));
    expect(into.waiting).toBe(false);
    expect(w.buys).toHaveBeenCalledTimes(1);
  });

  it.each(WHEN)('pressed while the page is asking by itself, takes that answer and sends no second, when the press %s', async (_when, went) => {
    const w = await world();
    await lose(w, went);
    const later = another(w.fake);
    const go = hold(later, 'settle');
    const { into } = await open(w, later);
    await settled();
    let once: Once<Bought> | undefined;
    await act(async () => { const pressed = into.once(buying(w, 'whoops', {}, later)); go(); once = await pressed; });
    expect(once).toMatchObject({ how: went ? 'landed' : 'answered' });
    expect(into.heard).toEqual([]);
    expect(await balance(w)).toBe(462);
  });

  it.each([['the same', 'whoops', 'landed'], ['another', 'stick', 'second']] as const)('one the page found landed and nobody was told of still counts, when what is pressed next is %s', async (_what, card, how) => {
    const w = await world();
    await lose(w, true);
    const later = another(w.fake);
    const { into } = await open(w, later, false);
    await waitFor(() => expect(into.heard).toHaveLength(1));
    let once: Once<Bought> | undefined;
    await act(async () => { once = await into.once(buying(w, card, {}, later)); });
    expect(once).toMatchObject({ how });
    expect(w.buys).toHaveBeenCalledTimes(1);
    /* Said once: the next press is its own. */
    await act(async () => { once = await into.once(buying(w, card, {}, later)); });
    expect(once).toMatchObject({ how: 'answered', earlier: [] });
    expect(await balance(w)).toBe(362);
  });

  it('one the player was told of is over, and the next press is its own', async () => {
    const w = await world();
    await lose(w, true);
    const later = another(w.fake);
    const { into } = await open(w, later);
    await waitFor(() => expect(into.heard).toHaveLength(1));
    let once: Once<Bought> | undefined;
    await act(async () => { once = await into.once(buying(w, 'whoops', {}, later)); });
    expect(once).toMatchObject({ how: 'answered', earlier: [] });
    expect(await balance(w)).toBe(362);
  });

  it('one nobody was told of goes with the account', async () => {
    const w = await world();
    await lose(w, true);
    const later = another(w.fake);
    const { into } = await open(w, later, false);
    await waitFor(() => expect(into.heard).toHaveLength(1));
    presses(later).forget(w.me);
    presses(later).on(w.me);
    let once: Once<Bought> | undefined;
    await act(async () => { once = await into.once(buying(w, 'whoops', {}, later)); });
    expect(once).toMatchObject({ how: 'answered', earlier: [] });
  });

  it('says nothing to a player who signed out meanwhile', async () => {
    const w = await world();
    const { into } = await open(w);
    const go = hold(w.fake, 'buyCard');
    let once: Once<Bought> | undefined;
    await act(async () => { const pressed = into.once(buying(w)); w.fake.signOut(); go(); once = await pressed; });
    expect(once).toEqual({ how: 'gone' });
    expect(into.waiting).toBe(false);
  });

  it('sends with nobody signed in, for the server to refuse', async () => {
    const w = await world();
    const { into } = await open(w);
    await act(async () => { await w.fake.signOut(); });
    await waitFor(() => expect(into.balance).toBeUndefined());
    const no: Answer<Bought> = { ok: false, error: 'sign in' };
    let once: Once<Bought> | undefined;
    await act(async () => { once = await into.once(buying(w, 'whoops', { send: async () => no })); });
    expect(once).toEqual({ how: 'answered', answer: no, kept: null, earlier: [] });
  });
});
