import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fillOffer, matches, offerProblem, picksProblem, type Catalog, type GiveLine, type Holdings, type Pick, type WantLine } from './trades.ts';
import type { TradingSettings } from './types.ts';

const T: TradingSettings = { offerHours: 168, openMost: 5, linesMost: 3, copiesMost: 10 };
const catalog: Catalog = { cards: ['whoops', 'splat'], gear: ['mustache'], packKinds: ['booster'] };
const card = (key: string, n: number): GiveLine => ({ item: 'card', card: key, n });
const exact = (key: string, n: number): WantLine => ({ exact: { item: 'card', card: key }, n });
const any = (n: number): WantLine => ({ group: { item: 'card' }, n });
const problem = (give: GiveLine[], want: WantLine[], t: TradingSettings = T) => offerProblem(give, want, t, catalog);

test('an offer with a line on each side, inside the limits, has no problem', () => {
  assert.equal(problem([card('whoops', 3), { item: 'gear', gear: 'mustache', n: 1 }, { item: 'pack', pack: 'p1' }], [exact('splat', 2), any(1)]), null);
});

test('each side holds at least one line and at most linesMost', () => {
  assert.equal(problem([], [any(1)]), 'the give side has no lines; an offer gives at least one');
  assert.equal(problem([card('whoops', 1)], []), 'the want side has no lines; an offer asks for at least one');
  assert.equal(problem([card('whoops', 1), card('splat', 1), { item: 'gear', gear: 'mustache', n: 1 }, { item: 'pack', pack: 'p1' }], [any(1)]), 'the give side has 4 lines; an offer holds at most 3');
  assert.equal(problem([card('whoops', 1)], [exact('whoops', 1), exact('splat', 1), any(1), any(1)]), 'the want side has 4 lines; an offer holds at most 3');
});

test('a count is a whole number, at least 1', () => {
  for (const n of [0, -2, 1.5, Number.NaN, '3' as unknown as number]) {
    assert.equal(problem([card('whoops', n)], [any(1)]), 'every count is a whole number, at least 1', `give ${String(n)}`);
    assert.equal(problem([card('whoops', 1)], [any(n)]), 'every count is a whole number, at least 1', `want ${String(n)}`);
  }
});

test('each side holds at most copiesMost copies, counting every line', () => {
  assert.equal(problem([card('whoops', 6), card('splat', 5)], [any(1)]), 'the give side has 11 copies; an offer holds at most 10');
  assert.equal(problem([card('whoops', 1)], [any(4), exact('splat', 7)]), 'the want side has 11 copies; an offer holds at most 10');
  assert.equal(problem([card('whoops', 10)], [any(10)]), null, 'the limit itself is allowed');
});

test('a card or gear named is in the catalog', () => {
  assert.equal(problem([card('nope', 1)], [any(1)]), 'card "nope" is not in the catalog');
  assert.equal(problem([{ item: 'gear', gear: 'hat', n: 1 }], [any(1)]), 'gear "hat" is not in the catalog');
  assert.equal(problem([card('whoops', 1)], [exact('nope', 1)]), 'card "nope" is not in the catalog');
  assert.equal(problem([card('whoops', 1)], [{ exact: { item: 'gear', gear: 'hat' }, n: 1 }]), 'gear "hat" is not in the catalog');
  assert.equal(problem([card('whoops', 1)], [{ exact: { item: 'pack', kind: 'mega' }, n: 1 }]), 'pack kind "mega" is not in the catalog');
});

test('a pack is given at most once, and an exact want line names no item twice', () => {
  assert.equal(problem([{ item: 'pack', pack: 'p1' }, { item: 'pack', pack: 'p1' }], [any(1)]), 'pack p1 is given twice; a pack is given at most once');
  assert.equal(problem([card('whoops', 1), card('whoops', 2)], [any(1)]), 'card "whoops" is given on two lines; give it on one');
  assert.equal(problem([card('whoops', 1)], [exact('splat', 1), exact('splat', 2)]), 'the want side names card "splat" twice; name it once');
  assert.equal(problem([card('whoops', 1)], [any(1), any(2)]), null, 'group lines may repeat');
});

test('the first thing wrong is the one named', () => {
  assert.equal(problem([], []), 'the give side has no lines; an offer gives at least one');
});

test('matches: each dimension of a group, and a group with none matches every one of its item', () => {
  const sweetRareUse = { item: 'card', alignment: 'sweet', play: 'use', rarity: 'rare' } as const;
  assert.equal(matches({ item: 'card' }, sweetRareUse), true);
  assert.equal(matches({ item: 'card', alignment: 'sweet' }, sweetRareUse), true);
  assert.equal(matches({ item: 'card', alignment: 'salty' }, sweetRareUse), false);
  assert.equal(matches({ item: 'card', play: 'use' }, sweetRareUse), true);
  assert.equal(matches({ item: 'card', play: 'set' }, sweetRareUse), false);
  assert.equal(matches({ item: 'card', rarity: 'rare' }, sweetRareUse), true);
  assert.equal(matches({ item: 'card', rarity: 'common' }, sweetRareUse), false);
  assert.equal(matches({ item: 'card', alignment: 'sweet', play: 'use', rarity: 'rare' }, sweetRareUse), true);
  assert.equal(matches({ item: 'card', alignment: 'sweet', play: 'use', rarity: 'common' }, sweetRareUse), false, 'every named column must match');
  assert.equal(matches({ item: 'gear' }, { item: 'gear', rarity: 'rare' }), true);
  assert.equal(matches({ item: 'gear', rarity: 'rare' }, { item: 'gear', rarity: 'rare' }), true);
  assert.equal(matches({ item: 'gear', rarity: 'legendary' }, { item: 'gear', rarity: 'rare' }), false);
  assert.equal(matches({ item: 'pack' }, { item: 'pack', kind: 'booster' }), true);
  assert.equal(matches({ item: 'pack', kind: 'booster' }, { item: 'pack', kind: 'booster' }), true);
  assert.equal(matches({ item: 'pack', kind: 'mega' }, { item: 'pack', kind: 'booster' }), false);
  assert.equal(matches({ item: 'card' }, { item: 'gear', rarity: 'rare' }), false, 'a card group never matches gear');
  assert.equal(matches({ item: 'gear' }, sweetRareUse), false);
  assert.equal(matches({ item: 'pack' }, sweetRareUse), false);
});

interface FillCase { name: string; want: WantLine[]; holdings: Holdings; expect: { picks: Pick[][]; missing: number[] }; hand?: Pick[][] }
const cases = JSON.parse(readFileSync(new URL('./trade-fills.json', import.meta.url), 'utf8')) as FillCase[];

test('the case table holds at least twelve cases, each with a distinct name', () => {
  assert.ok(cases.length >= 12);
  assert.equal(new Set(cases.map((c) => c.name)).size, cases.length);
});

for (const c of cases) {
  test(`fillOffer: ${c.name}`, () => {
    assert.deepEqual(fillOffer(c.want, c.holdings), c.expect);
  });
}

test('fillOffer does not change what it is given', () => {
  const c = cases[7]!;
  const before = JSON.stringify([c.want, c.holdings]);
  fillOffer(c.want, c.holdings);
  assert.equal(JSON.stringify([c.want, c.holdings]), before);
});

test('picksProblem accepts every greedy fill that is complete', () => {
  for (const c of cases.filter((k) => k.expect.missing.every((m) => m === 0))) assert.equal(picksProblem(c.want, c.expect.picks, c.holdings), null, c.name);
});

test('picksProblem refuses a greedy fill that is short', () => {
  const c = cases.find((k) => k.name.startsWith('an exact line short'))!;
  assert.equal(picksProblem(c.want, c.expect.picks, c.holdings), 'line 1 is filled with 1 copies; it asks for 4');
});

test('picksProblem accepts the hand fill the greedy one missed', () => {
  const c = cases.find((k) => k.hand !== undefined)!;
  assert.notDeepEqual(fillOffer(c.want, c.holdings).missing, [0, 0], 'the greedy fill is short');
  assert.equal(picksProblem(c.want, c.hand!, c.holdings), null);
});

test('picksProblem refuses a copy used twice, and more than is held', () => {
  const c = cases.find((k) => k.hand !== undefined)!;
  // the one a is used for both lines
  assert.equal(picksProblem(c.want, [[{ item: 'card', card: 'a', n: 1 }], [{ item: 'card', card: 'a', n: 1 }, { item: 'card', card: 'x', n: 1 }]], c.holdings), 'card "a" is picked 2 times; 1 is held');
  const packs = cases.find((k) => k.name === 'any sealed pack is the most recently bought')!;
  assert.equal(picksProblem([{ group: { item: 'pack' }, n: 2 }], [[{ item: 'pack', pack: 'p2', n: 1 }, { item: 'pack', pack: 'p2', n: 1 }]], packs.holdings), 'pack p2 is picked twice; a pack is one copy');
});

test('picksProblem refuses a pick that does not fit its line or is not held', () => {
  const c = cases[0]!;
  const h = c.holdings;
  assert.equal(picksProblem(c.want, [], h), 'there are 0 sets of picks for 1 lines');
  assert.equal(picksProblem(c.want, [[{ item: 'card', card: 'x', n: 3 }]], h), 'line 1 is an exact line for card "a"; card "x" does not fill it');
  assert.equal(picksProblem(c.want, [[{ item: 'card', card: 'a', n: 2 }]], h), 'line 1 is filled with 2 copies; it asks for 3');
  assert.equal(picksProblem(c.want, [[{ item: 'card', card: 'a', n: 4 }]], h), 'line 1 is filled with 4 copies; it asks for 3');
  assert.equal(picksProblem([any(6)], [[{ item: 'card', card: 'a', n: 6 }]], h), 'card "a" is picked 6 times; 5 is held');
  assert.equal(picksProblem([any(1)], [[{ item: 'card', card: 'zzz', n: 1 }]], h), 'card "zzz" is picked 1 times; 0 is held');
  assert.equal(picksProblem([any(1)], [[{ item: 'card', card: 'a', n: 0 }]], h), 'every pick is a whole number of copies, at least 1');
  const sweet: WantLine[] = [{ group: { item: 'card', alignment: 'salty' }, n: 1 }];
  assert.equal(picksProblem(sweet, [[{ item: 'card', card: 'a', n: 1 }]], h), 'line 1 is a group line; card "a" is not in the group');
  assert.equal(picksProblem([any(1)], [[{ item: 'gear', gear: 'm', n: 1 }]], h), 'line 1 is a group line; gear "m" is not in the group');
});
