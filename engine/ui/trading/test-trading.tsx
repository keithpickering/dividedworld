/**
 * The Trading Post's tests' world: an instance with the things an offer can hold (four cards, two pieces of gear, one fixed pack), two accounts whose
 * characters have names the tests look for (a page must never say them), and the helpers every test of the page, the composer and the Take dialog shares.
 */
import type { CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import type { CardUi } from '../cards/types.ts';
import type { GiveLine, WantLine } from '../../rules/trades.ts';
import type { Fake } from '../data/fake.ts';
import { buildWorld, testInstance } from '../test-world.tsx';

const ok = { ok: true as const, value: undefined };
const card = (key: string, name: string, alignment: CardRules['alignment'], rarity: CardRules['rarity'], play?: CardRules['play']): CardRules => ({
  key, name, alignment, rarity, ...(play === undefined ? {} : { play }), stack: 9, playPrice: () => 0, canApply: () => ok, validateConfig: (c) => ({ ok: true, value: c }),
});

export const CARDS: readonly CardRules[] = [
  card('whoops', 'Whoops!', 'salty', 'common'),
  card('stick', 'Stick Around', 'sweet', 'common'),
  card('hush', 'Hush', 'sweet', 'rare', 'set'),
  card('keeper', 'Keeper', 'sweet', 'common', 'keep'),
];
const art = { color: '', ink: '', canvas: '', mark: '', credit: 'Test' };
export const FACES: readonly CardUi[] = CARDS.map((c) => ({ key: c.key, art, summary: `${c.name}, said short.`, lasts: () => 'Until it ends', effect: () => `${c.name} in plain words.` }));

export const GEAR = [
  { key: 'band', name: 'Headband', line: 'Holds a thought in place.', rarity: 'common' as const },
  { key: 'tall', name: 'Tall Hat', line: 'Taller than it needs to be.', rarity: 'rare' as const },
];

export const PACKS = { starter: { name: 'Starter Pack', tagline: 'Four cards.', art: { color: '', ink: '', canvas: '', mark: '', credit: 'Test' } } };

export const shop: Instance = {
  ...testInstance,
  cards: [...CARDS],
  gear: GEAR,
  packs: [{ key: 'starter', contents: ['whoops', 'stick', 'hush', 'whoops'] }],
  settings: { ...testInstance.settings, startingPack: 'starter' },
};

/** Names no page may say: the players' characters, and the accounts' own names. */
export const PRIVATE = ['Zorblat', 'Quibble', 'Frumious', 'ana-account', 'bo-account', 'cy-account'] as const;

export interface Players {
  readonly fake: Fake;
  /** The instance the fake was built from (`shop`, or its twin with a larger cap of open offers). */
  readonly instance: Instance;
  readonly ana: string;
  readonly bo: string;
  readonly cy: string;
  /** Signs the fake in as one of them. */
  readonly as: (who: 'ana' | 'bo' | 'cy') => void;
}

/** Three accounts (the reader, an offerer and another), each with a mask, holding what the tests give them. */
export function players(held: { readonly ana?: Record<string, number>; readonly bo?: Record<string, number>; readonly cy?: Record<string, number> } = {}, openMost?: number): Players {
  const instance: Instance = openMost === undefined ? shop : { ...shop, settings: { ...shop.settings, trading: { ...shop.settings.trading, openMost } } };
  const fake = buildWorld(undefined, instance);
  const ana = fake.seed.account('ana-account');
  const bo = fake.seed.account('bo-account');
  const cy = fake.seed.account('cy-account');
  fake.seed.character(ana, 'Zorblat', 'heel');
  fake.seed.character(bo, 'Quibble', 'face');
  fake.seed.character(cy, 'Frumious', 'face');
  fake.seed.cards(ana, held.ana ?? { whoops: 6, stick: 4 });
  fake.seed.cards(bo, held.bo ?? { whoops: 12, stick: 3, hush: 2 });
  fake.seed.cards(cy, held.cy ?? { whoops: 4 });
  const ids = { ana, bo, cy };
  fake.signInAs(ana);
  return { fake, instance, ana, bo, cy, as: (who) => fake.signInAs(ids[who]) };
}

/** A post by one of the players; returns its id. Leaves the fake signed in as `who`. */
export async function post(p: Players, who: 'ana' | 'bo' | 'cy', give: readonly GiveLine[], want: readonly WantLine[]): Promise<string> {
  p.as(who);
  const posted = await p.fake.postOffer(give, want);
  if (!posted.ok) throw new Error(posted.error);
  return posted.value.offer;
}

export const card1 = (card: string, n = 1): GiveLine => ({ item: 'card', card, n });
export const gear1 = (gear: string, n = 1): GiveLine => ({ item: 'gear', gear, n });
export const wantCard = (card: string, n = 1): WantLine => ({ exact: { item: 'card', card }, n });
export const wantAny = (alignment: 'sweet' | 'salty' | 'pepperoni', n: number): WantLine => ({ group: { item: 'card', alignment }, n });
