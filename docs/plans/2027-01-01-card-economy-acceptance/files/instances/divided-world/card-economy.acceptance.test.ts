/**
 * Acceptance tests for Task 1 of the card economy, "The numbers". Written from the Spec before the code. All amounts are in
 * hundredths of an orb.
 *
 * Not decided by the Spec, so not asserted:
 * - Autocorrect's price before a phrase is typed (what a card face asks), and what either charge is on a target that is no post.
 * - The playtest instance's numbers, and a database whose settings or machine slots were already seeded.
 * - The words any card says about its price.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';
import { defaults } from './settings.ts';
import { machine } from './machine.ts';
import { cards, prices } from './cards/index.ts';
import { postTarget, type CardRules } from '../../engine/rules/cards.ts';

const FIFTY = [
  'autocorrect', 'below-the-fold', 'hot-box', 'hype-up', 'kick-me', 'overreaction', 'pop-steal', 'required-reading', 'rope-break',
  'steel-chair', 'stick-around', 'whoopee-cushion', 'whoops', 'you-were-saying',
];
const TWENTY = ['feelin-fab', 'this'];

/** Each named card's machine slot, as availability and price, so a failure names every card that is off. */
const slotsOf = (keys: readonly string[]) => Object.fromEntries(keys.map((key) => {
  const slot = machine.find((s) => (s.item as { card?: string }).card === key);
  return [key, slot === undefined ? 'no slot' : `${slot.availability} at ${slot.price}`];
}));
const all = (keys: readonly string[], words: string) => Object.fromEntries(keys.map((key) => [key, words]));

const card = (key: string): CardRules => {
  const found = cards.find((c) => c.key === key);
  assert.ok(found, `no card ${key}`);
  return found;
};
const post = (body: string) => postTarget('p1', 'post', body);
const cats = (times: number) => Array<string>(times).fill('cats').join(' ');

test('the machine sells the fourteen singles on sale at 50', () => {
  assert.deepEqual(slotsOf(FIFTY), all(FIFTY, 'onSale at 50'));
});

test("[holds] the machine sells Feelin' Fab and This on sale at 20", () => {
  assert.deepEqual(slotsOf(TWENTY), all(TWENTY, 'onSale at 20'));
});

test('no common costs more than 50', () => {
  const commons = cards.filter((c) => c.rarity === 'common');
  assert.ok(commons.length > 0, 'there are commons');
  const over = commons.filter((c) => !((prices.get(c.key) ?? Infinity) <= 50)).map((c) => `${c.key} costs ${prices.get(c.key)}`);
  assert.deepEqual(over, [], 'commons over 50');
});

test('[holds] no uncommon is under 100, no rare under 300 and no legendary under 500', () => {
  const least = { uncommon: 100, rare: 300, legendary: 500 } as const;
  const under = cards.flatMap((c) => c.rarity !== 'common' && !((prices.get(c.key) ?? 0) >= least[c.rarity])
    ? [`${c.key} (${c.rarity}) costs ${prices.get(c.key)}`]
    : []);
  assert.deepEqual(under, []);
});

test('the Booster is the first slot, on sale at 250, and has five pulls', () => {
  assert.deepEqual(machine[0], { item: { pack: 'booster' }, availability: 'onSale', price: 250 }, 'the first slot');
  assert.equal(instance.packs?.find((p) => p.key === 'booster') !== undefined, true, 'there is a booster pack');
  const booster = instance.packs?.find((p) => p.key === 'booster') as unknown as { pulls: readonly unknown[] };
  assert.equal(booster.pulls.length, 5, 'the Booster\'s pulls');
});

test('crowd pay is 4 each', () => {
  assert.equal(defaults.crowdPayEach, 4, 'crowdPayEach');
});

test('[holds] crowd pay is at most 10', () => {
  assert.equal(defaults.crowdPayMost, 10, 'crowdPayMost');
});

test('a Random Event is a line 70, gear 3 or a card 5, and nothing else', () => {
  const settings = defaults as unknown as { cosmetics: { events: { outcomes: unknown } } };
  assert.deepEqual(settings.cosmetics.events.outcomes, { line: 70, gear: 3, card: 5 });
});

test('[holds] the vote, crowd floor, wallet cap and Console Slog\'s charge are left alone', () => {
  assert.deepEqual(
    {
      vote: defaults.vote,
      crowdFloor: defaults.crowdFloor,
      walletCap: defaults.walletCap,
      'consoleSlog.perLength': defaults.economy['consoleSlog.perLength'],
      'consoleSlog.lengthStep': defaults.economy['consoleSlog.lengthStep'],
      'consoleSlog.mostAdded': defaults.economy['consoleSlog.mostAdded'],
    },
    { vote: 10, crowdFloor: 2, walletCap: 600, 'consoleSlog.perLength': 25, 'consoleSlog.lengthStep': 500, 'consoleSlog.mostAdded': 200 },
  );
});

test("Whoops!'s charge is 25 for each 1,000 characters, at most 100", () => {
  const table: readonly (readonly [length: number, charge: number])[] = [
    [999, 0], [1_000, 25], [1_999, 25], [2_000, 50], [4_000, 100], [20_000, 100],
  ];
  const charged = table.map(([length]) => {
    const charge = card('whoops').playPrice(defaults, post('x'.repeat(length)), { color: 'red' }, []);
    return `${length} characters: ${charge}`;
  });
  assert.deepEqual(charged, table.map(([length, charge]) => `${length} characters: ${charge}`), "Whoops!'s charge by length");
});

test("Autocorrect's charge is 25 for each 100 characters covered, at most 100", () => {
  const table: readonly (readonly [times: number, charge: number])[] = [
    [24, 0], [25, 25], [50, 50], [100, 100], [1_000, 100],
  ];
  const charged = table.map(([times]) => {
    const charge = card('autocorrect').playPrice(defaults, post(cats(times)), { phrase: 'cats' }, []);
    return `${times} times (${times * 4} covered): ${charge}`;
  });
  assert.deepEqual(charged, table.map(([times, charge]) => `${times} times (${times * 4} covered): ${charge}`), "Autocorrect's charge by length covered");
});

test('[holds] both charges still follow the settings', () => {
  const changed = (economy: Record<string, number>) => ({ ...defaults, economy: { ...defaults.economy, ...economy } });
  const whoops = (mostAdded: number) => card('whoops').playPrice(
    changed({ 'whoops.perLength': 10, 'whoops.lengthStep': 500, 'whoops.mostAdded': mostAdded }), post('x'.repeat(2_000)), { color: 'red' }, []);
  assert.equal(whoops(200), 40, 'Whoops! on 2,000 characters: four steps of 500 at 10');
  assert.equal(whoops(30), 30, 'Whoops! on 2,000 characters: no more than mostAdded');
  const autocorrect = (mostAdded: number) => card('autocorrect').playPrice(
    changed({ 'autocorrect.perVolume': 10, 'autocorrect.volumeStep': 50, 'autocorrect.mostAdded': mostAdded }), post(cats(50)), { phrase: 'cats' }, []);
  assert.equal(autocorrect(200), 40, 'Autocorrect on 200 characters covered: four steps of 50 at 10');
  assert.equal(autocorrect(30), 30, 'Autocorrect on 200 characters covered: no more than mostAdded');
});
