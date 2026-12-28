/**
 * Acceptance (docs/plans/2026-12-24-one-press-plan.md, Task 6): a purchase, and an offer posted, taken or withdrawn, whose answer never came
 * says that trying again is safe, and trying again never goes through twice.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LoadedTrading } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Vending } from './Vending.tsx';

vi.setConfig({ testTimeout: 20_000 });

type Instance = typeof testInstance;
type CardRules = Instance['cards'][number];
type CardUi = NonNullable<NonNullable<Parameters<typeof renderIn>[2]>['cards']>[number];

beforeEach(() => { localStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

const SAFE = /No answer came back\. Trying again is safe: it won[’']t go through twice\./u;
const saidSafe = () => waitFor(() => expect(document.body).toHaveTextContent(SAFE));
const WHEN = [['had landed', true], ['had not landed', false]] as const;

const yes = { ok: true as const, value: undefined };
const rule = (key: string, name: string): CardRules => ({ key, name, alignment: key === 'whoops' ? 'salty' : 'sweet', rarity: 'common', stack: 9, playPrice: () => 0, canApply: () => yes, validateConfig: (c) => ({ ok: true, value: c }) });
const shop: Instance = {
  ...testInstance, cards: [rule('stick', 'Stick Around'), rule('whoops', 'Whoops!'), rule('hush', 'Hush')],
  packs: [{ key: 'booster', pulls: [{ weights: { common: 1 } }, { weights: { common: 1 } }] }],
  machine: [
    { item: { card: 'stick' }, availability: 'onSale', price: 100 }, { item: { card: 'whoops' }, availability: 'onSale', price: 100 },
    { item: { pack: 'booster' }, availability: 'onSale', price: 300 },
  ],
};
const art = { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' };
const faces: CardUi[] = shop.cards.map((c) => ({ key: c.key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${c.name} in plain words.` }));
const PACKS = { booster: { name: 'Booster', art: { color: '#ffd93d', ink: '#1a1403', canvas: '', mark: '', credit: 'Test' } } };

/* ---- the machine ---- */
async function machine() {
  const fake = buildWorld(undefined, shop);
  const me = fake.seed.account('ana');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.seed.wallet(me, 562);
  fake.seed.cards(me, { stick: 1, whoops: 1 });
  fake.signInAs(me);
  renderIn(fake, <Vending />, { instance: shop, cards: faces, packs: PACKS, path: '/vending' });
  await screen.findByRole('button', { name: /^Buy Whoops!, /u });
  return { fake, user: userEvent.setup() };
}
type Machine = Awaited<ReturnType<typeof machine>>;
const pick = (m: Machine, name: string) => m.user.click(screen.getByRole('button', { name: new RegExp(`^Buy ${name}, `, 'u') }));
const buy = async (m: Machine, name: string) => {
  const button = screen.getByRole('button', { name: new RegExp(`^Buy ${name} · `, 'u') });
  await waitFor(() => expect(button).toBeEnabled());
  await m.user.click(button);
};
const held = async (m: Machine) => Object.fromEntries((await m.fake.myCards()).map((c) => [c.card, c.held]));
const total = async (m: Machine) => (await m.fake.myCards()).reduce((n, c) => n + c.held, 0);
const balance = async (m: Machine) => (await m.fake.wallet()).balance;

async function lostBuy(went: boolean, name = 'Whoops!') {
  const m = await machine();
  await pick(m, name);
  m.fake.seed.loseNextAnswer(went);
  await buy(m, name);
  await saidSafe();
  return m;
}

describe('a purchase with no answer', () => {
  test.each(WHEN)('says that trying again is safe, when the purchase %s', async (_what, went) => {
    await lostBuy(went);
    expect(document.body).not.toHaveTextContent('look before you try again');
  });

  test.each(WHEN)('pressed again on the same slot, is charged once and shown as made, when the first %s', async (_what, went) => {
    const m = await lostBuy(went);
    await buy(m, 'Whoops!');
    await waitFor(() => expect(document.body).toHaveTextContent('Whoops! is in your hand.'));
    expect(await balance(m)).toBe(462);
    expect(await held(m)).toEqual({ stick: 1, whoops: 2 });
  });

  test.each(WHEN)('followed by another slot, is settled first and the second is its own purchase, when the first %s', async (_what, went) => {
    const m = await machine();
    const settle = vi.spyOn(m.fake, 'settle');
    await pick(m, 'Whoops!');
    m.fake.seed.loseNextAnswer(went);
    await buy(m, 'Whoops!');
    await saidSafe();
    const second = vi.spyOn(m.fake, 'buyCard');
    await pick(m, 'Stick Around');
    await buy(m, 'Stick Around');
    await waitFor(() => expect(document.body).toHaveTextContent('Stick Around is in your hand.'));
    expect(await balance(m)).toBe(went ? 362 : 462);
    expect(await held(m)).toEqual({ stick: 2, whoops: went ? 2 : 1 });
    expect(second).toHaveBeenCalledTimes(1);
    expect(settle).toHaveBeenCalled();
    expect(settle.mock.invocationCallOrder[0]!).toBeLessThan(second.mock.invocationCallOrder[0]!);
  });

  test.each(WHEN)('of a pack, pressed again, is one pack, when the first %s', async (_what, went) => {
    const m = await lostBuy(went, 'Booster');
    await buy(m, 'Booster');
    await waitFor(() => expect(document.body).toHaveTextContent('Booster opened: its 2 cards are in your hand.'));
    expect(await balance(m)).toBe(262);
    expect(await total(m)).toBe(4);
  });
});

/* ---- the Trading Post ---- */
const give = [{ item: 'card' as const, card: 'whoops', n: 2 }];
const want = [{ exact: { item: 'card' as const, card: 'stick' }, n: 1 }];

async function market(offerBy: 'ana' | 'bo' | null, wants: Parameters<ReturnType<typeof buildWorld>['postOffer']>[1] = want) {
  const fake = buildWorld(undefined, shop);
  const ids = { ana: fake.seed.account('ana-account'), bo: fake.seed.account('bo-account') };
  fake.seed.character(ids.ana, 'Zorblat', 'heel');
  fake.seed.character(ids.bo, 'Quibble', 'face');
  /* Ana also holds Hush where the offer lets the taker choose among Sweet cards. */
  fake.seed.cards(ids.ana, { whoops: 6, stick: 4, ...(wants === want ? {} : { hush: 2 }) });
  fake.seed.cards(ids.bo, { whoops: 6, stick: 4 });
  if (offerBy !== null) {
    fake.signInAs(ids[offerBy]);
    const posted = await fake.postOffer(give, wants);
    if (!posted.ok) throw new Error(posted.error);
  }
  fake.signInAs(ids.ana);
  renderIn(fake, <LoadedTrading />, { instance: shop, cards: faces, packs: PACKS as never, path: '/trading' });
  await screen.findByRole('button', { name: 'Post an offer' });
  return { fake, ids, user: userEvent.setup() };
}
type Market = Awaited<ReturnType<typeof market>>;
const hand = async (t: Market) => Object.fromEntries((await t.fake.myCards()).map((c) => [c.card, c.held]));
const offers = (list: string) => {
  const found = screen.queryByRole('list', { name: list });
  return found === null ? [] : within(found).getAllByRole('listitem').filter((li) => li.hasAttribute('data-kb-offer'));
};

describe('an offer posted with no answer', () => {
  async function lostPost(went: boolean) {
    const t = await market(null);
    await t.user.click(screen.getByRole('button', { name: 'Post an offer' }));
    const d = await screen.findByRole('dialog', { name: 'Post an offer' });
    await t.user.click(await within(d).findByRole('button', { name: 'One more Whoops!' }));
    await t.user.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    t.fake.seed.loseNextAnswer(went);
    await t.user.click(within(d).getByRole('button', { name: 'Post offer' }));
    await saidSafe();
    return { t, d };
  }

  test.each(WHEN)('says the same words, and the dialog stays open with what was chosen, when the offer %s', async (_what, went) => {
    const { d } = await lostPost(went);
    expect(document.body).not.toHaveTextContent('before you try again');
    expect(d.isConnected).toBe(true);
    expect(within(d).getByRole('textbox', { name: 'Whoops!' })).toHaveValue('1');
    expect(within(d).getByRole('button', { name: /^Stick Around/u })).toBeInTheDocument();
  });

  test.each(WHEN)('posted again, is one offer and shown as posted, when the first %s', async (_what, went) => {
    const { t, d } = await lostPost(went);
    await t.user.click(within(d).getByRole('button', { name: 'Post offer' }));
    await waitFor(() => expect(document.body).toHaveTextContent(/Posted\. It stays open until /u));
    await waitFor(() => expect(offers('Your offers')).toHaveLength(1));
    expect((await hand(t))['whoops']).toBe(5);
  });
});

describe('an offer taken with no answer', () => {
  /* The offer asks for any two Sweet cards, so the taker has a choice to keep. */
  async function lostTake(went: boolean) {
    const t = await market('bo', [{ group: { item: 'card', alignment: 'sweet' }, n: 2 }]);
    await t.user.click(await screen.findByRole('button', { name: /^Take: / }));
    const d = await screen.findByRole('dialog', { name: 'Take this offer' });
    for (const [name, n] of [['Stick Around', '1'], ['Hush', '1']] as const) {
      const field = await within(d).findByRole('textbox', { name });
      await t.user.clear(field);
      await t.user.type(field, n);
    }
    t.fake.seed.loseNextAnswer(went);
    await t.user.click(within(d).getByRole('button', { name: 'Take' }));
    await saidSafe();
    return { t, d };
  }

  test.each(WHEN)('says the same words, and the dialog stays open with what was chosen, when the take %s', async (_what, went) => {
    const { d } = await lostTake(went);
    expect(document.body).not.toHaveTextContent('before you try again');
    expect(d.isConnected).toBe(true);
    expect(within(d).getByRole('textbox', { name: 'Stick Around' })).toHaveValue('1');
    expect(within(d).getByRole('textbox', { name: 'Hush' })).toHaveValue('1');
  });

  test.each(WHEN)('pressed again, is taken once and shown as taken, when the first %s', async (_what, went) => {
    const { t, d } = await lostTake(went);
    await t.user.click(within(d).getByRole('button', { name: 'Take' }));
    await waitFor(() => expect(document.body).toHaveTextContent(/You took the offer\./u));
    expect(await hand(t)).toEqual({ whoops: 8, stick: 3, hush: 1 });
  });
});

describe('an offer withdrawn with no answer', () => {
  async function withdraw(t: Market) {
    if (screen.queryByRole('button', { name: 'Withdraw it' }) === null) {
      await t.user.click(within(offers('Your offers')[0]!).getByRole('button', { name: /^Withdraw/u }));
    }
    await t.user.click(screen.getByRole('button', { name: 'Withdraw it' }));
  }
  async function lostWithdraw(went: boolean) {
    const t = await market('ana');
    await waitFor(() => expect(offers('Your offers')).toHaveLength(1));
    t.fake.seed.loseNextAnswer(went);
    await withdraw(t);
    await saidSafe();
    return t;
  }

  test.each(WHEN)('says the same words, when the withdrawal %s', async (_what, went) => {
    await lostWithdraw(went);
    expect(document.body).not.toHaveTextContent('before you try again');
  });

  test.each(WHEN)('withdrawn again, gives the cards back once and is shown as made, when the first %s', async (_what, went) => {
    const t = await lostWithdraw(went);
    await withdraw(t);
    await waitFor(() => expect(document.body).toHaveTextContent('Withdrawn. 2 Whoops! are back in your hand.'));
    expect((await hand(t))['whoops']).toBe(6);
  });
});
