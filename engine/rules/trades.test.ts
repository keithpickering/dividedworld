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
  assert.equal(problem([], [any(1)]), 'Add at least one thing to give.');
  assert.equal(problem([card('whoops', 1)], []), 'Ask for at least one thing.');
  assert.equal(problem([card('whoops', 1), card('splat', 1), { item: 'gear', gear: 'mustache', n: 1 }, { item: 'pack', pack: 'p1' }], [any(1)]), 'You can give at most 3 lines; this has 4.');
  assert.equal(problem([card('whoops', 1)], [exact('whoops', 1), exact('splat', 1), any(1), any(1)]), 'You can ask for at most 3 lines; this has 4.');
});

test('a count is a whole number, at least 1', () => {
  for (const n of [0, -2, 1.5, Number.NaN, '3' as unknown as number]) {
    assert.equal(problem([card('whoops', n)], [any(1)]), 'Each count is a whole number, 1 or more.', `give ${String(n)}`);
    assert.equal(problem([card('whoops', 1)], [any(n)]), 'Each count is a whole number, 1 or more.', `want ${String(n)}`);
  }
});

test('each side holds at most copiesMost copies, counting every line', () => {
  assert.equal(problem([card('whoops', 6), card('splat', 5)], [any(1)]), 'You can give at most 10 copies; this has 11.');
  assert.equal(problem([card('whoops', 1)], [any(4), exact('splat', 7)]), 'You can ask for at most 10 copies; this has 11.');
  assert.equal(problem([card('whoops', 10)], [any(10)]), null, 'the limit itself is allowed');
  assert.equal(offerProblem([card('whoops', 1)], [any(1)], { ...T, copiesMost: 1 }, catalog), null);
});

test('an item named must exist, and a name shown is the catalog\'s display name when it gives one', () => {
  assert.equal(problem([card('nope', 1)], [any(1)]), 'There\'s no card called "nope".');
  assert.equal(problem([{ item: 'gear', gear: 'hat', n: 1 }], [any(1)]), 'There\'s no gear called "hat".');
  assert.equal(problem([card('whoops', 1)], [exact('nope', 1)]), 'There\'s no card called "nope".');
  assert.equal(problem([card('whoops', 1)], [{ exact: { item: 'gear', gear: 'hat' }, n: 1 }]), 'There\'s no gear called "hat".');
  assert.equal(problem([card('whoops', 1)], [{ exact: { item: 'pack', kind: 'mega' }, n: 1 }]), 'There\'s no pack called "mega".');
  const named: Catalog = { ...catalog, name: (it) => (it.item === 'card' && it.card === 'whoops' ? 'Whoops!' : it.item === 'card' ? it.card : 'x') };
  assert.equal(offerProblem([card('whoops', 1), card('whoops', 1)], [any(1)], T, named), '"Whoops!" is on two give lines; use one line.');
});

test('a group names only a real alignment, play, rarity and, where the catalog lists them, pack kind', () => {
  const g = (group: unknown): string | null => problem([card('whoops', 1)], [{ group, n: 1 } as WantLine]);
  assert.equal(g({ item: 'card', rarity: 'bogus' }), 'There\'s no rarity called "bogus".');
  assert.equal(g({ item: 'card', alignment: 'sour' }), 'There\'s no alignment called "sour".');
  assert.equal(g({ item: 'card', play: 'keep' }), 'Keep cards can\'t be asked for by type.');
  assert.equal(g({ item: 'card', play: 'nope' }), 'There\'s no card type called "nope".');
  assert.equal(g({ item: 'gear', rarity: 'epic' }), 'There\'s no rarity called "epic".');
  assert.equal(g({ item: 'pack', kind: 'mega' }), 'There\'s no pack called "mega".');
  assert.equal(g({ item: 'thing' }), 'There\'s no kind of thing called "thing".');
  assert.equal(g({ item: 'card', alignment: 'sweet', play: 'use', rarity: 'rare' }), null);
  assert.equal(g({ item: 'gear', rarity: 'legendary' }), null);
  assert.equal(g({ item: 'pack', kind: 'booster' }), null);
  assert.equal(offerProblem([card('whoops', 1)], [{ group: { item: 'pack', kind: 'anything' }, n: 1 }], T, { cards: ['whoops'], gear: [] }), null, 'no pack list, no pack check');
});

test('a pack is given at most once, and an exact want line names no item twice', () => {
  assert.equal(problem([{ item: 'pack', pack: 'p1' }, { item: 'pack', pack: 'p1' }], [any(1)]), 'The same pack is on two give lines.');
  assert.equal(problem([card('whoops', 1), card('whoops', 2)], [any(1)]), '"whoops" is on two give lines; use one line.');
  assert.equal(problem([card('whoops', 1)], [exact('splat', 1), exact('splat', 2)]), '"splat" is on two ask lines; use one line.');
  assert.equal(problem([card('whoops', 1)], [any(1), any(2)]), null, 'group lines may repeat');
});

test('the first thing wrong is the one named', () => {
  assert.equal(problem([], []), 'Add at least one thing to give.');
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
  assert.equal(picksProblem(c.want, c.expect.picks, c.holdings), 'Line 1 is filled with 1 copy; it asks for 4.');
});

test('picksProblem accepts the hand fill the greedy one missed', () => {
  const c = cases.find((k) => k.hand !== undefined)!;
  assert.notDeepEqual(fillOffer(c.want, c.holdings).missing, [0, 0], 'the greedy fill is short');
  assert.equal(picksProblem(c.want, c.hand!, c.holdings), null);
});

test('picksProblem refuses a copy used twice, and more than is held', () => {
  const c = cases.find((k) => k.hand !== undefined)!;
  assert.equal(picksProblem(c.want, [[{ item: 'card', card: 'a', n: 1 }], [{ item: 'card', card: 'a', n: 1 }, { item: 'card', card: 'x', n: 1 }]], c.holdings), 'You hold 1 of "a"; this picks 2.');
  const packs = cases.find((k) => k.name === 'any sealed pack is the most recently bought')!;
  assert.equal(picksProblem([{ group: { item: 'pack' }, n: 2 }], [[{ item: 'pack', pack: 'p2', n: 1 }, { item: 'pack', pack: 'p2', n: 1 }]], packs.holdings), 'A "booster" pack can only be picked once.');
});

test('picksProblem refuses a pick that does not fit its line or is not held', () => {
  const c = cases[0]!;
  const h = c.holdings;
  assert.equal(picksProblem(c.want, [], h), 'Every line needs its picks; this has picks for 0 of 1 lines.');
  assert.equal(picksProblem(c.want, [[{ item: 'card', card: 'x', n: 3 }]], h), 'Line 1 asks for "a"; "x" does not fill it.');
  assert.equal(picksProblem(c.want, [[{ item: 'card', card: 'a', n: 2 }]], h), 'Line 1 is filled with 2 copies; it asks for 3.');
  assert.equal(picksProblem(c.want, [[{ item: 'card', card: 'a', n: 4 }]], h), 'Line 1 is filled with 4 copies; it asks for 3.');
  assert.equal(picksProblem([any(6)], [[{ item: 'card', card: 'a', n: 6 }]], h), 'You hold 5 of "a"; this picks 6.');
  assert.equal(picksProblem([any(1)], [[{ item: 'card', card: 'zzz', n: 1 }]], h), 'You do not hold "zzz".');
  assert.equal(picksProblem([any(1)], [[{ item: 'card', card: 'a', n: 0 }]], h), 'Each pick is a whole number of copies, 1 or more.');
  assert.equal(picksProblem([{ group: { item: 'card', alignment: 'salty' }, n: 1 }], [[{ item: 'card', card: 'a', n: 1 }]], h), '"a" is not in the group line 1 asks for.');
  assert.equal(picksProblem([any(1)], [[{ item: 'gear', gear: 'm', n: 1 }]], h), '"m" is not in the group line 1 asks for.');
  const named = (it: { item: string; card?: string }) => (it.card === 'a' ? 'Alpha' : '?');
  assert.equal(picksProblem([any(6)], [[{ item: 'card', card: 'a', n: 6 }]], h, named as never), 'You hold 5 of "Alpha"; this picks 6.');
});

test('picksProblem: a pack in a group line, and a pack that is not held', () => {
  const packs = cases.find((k) => k.name === 'any sealed pack of a kind')!.holdings;
  const mega: WantLine = { group: { item: 'pack', kind: 'mega' }, n: 1 };
  assert.equal(picksProblem([mega], [[{ item: 'pack', pack: 'p3', n: 1 }]], packs), null);
  assert.equal(picksProblem([mega], [[{ item: 'pack', pack: 'p2', n: 1 }]], packs), 'A "booster" pack is not in the group line 1 asks for.', 'a booster is not a mega pack');
  assert.equal(picksProblem([{ group: { item: 'pack' }, n: 1 }], [[{ item: 'pack', pack: 'p9', n: 1 }]], packs), 'You do not hold that pack.');
  assert.equal(picksProblem([{ group: { item: 'pack' }, n: 1 }], [[{ item: 'pack', pack: 'p3', n: 2 }]], packs), 'A pack is picked as one copy.');
  assert.equal(picksProblem([{ exact: { item: 'pack', kind: 'mega' }, n: 1 }], [[{ item: 'pack', pack: 'p1', n: 1 }]], packs), 'Line 1 asks for a "mega" pack; a "booster" pack does not fill it.');
});

test('keys are compared in plain code-unit order: an uppercase key comes before a lowercase one', () => {
  const h: Holdings = { cards: [{ card: 'a', alignment: 'sweet', play: 'cast', rarity: 'common', count: 2 }, { card: 'B', alignment: 'sweet', play: 'cast', rarity: 'common', count: 2 }], gear: [], packs: [] };
  assert.deepEqual(fillOffer([any(2)], h).picks, [[{ item: 'card', card: 'B', n: 2 }]]);
});

test('a pack bought at a time that cannot be read sorts as the oldest, so the order stays consistent', () => {
  const h: Holdings = { cards: [], gear: [], packs: [{ id: 'a', kind: 'booster', boughtAt: 'not a time' }, { id: 'z', kind: 'booster', boughtAt: '2020-01-01T00:00:00Z' }, { id: 'b', kind: 'booster', boughtAt: 'also not' }] };
  assert.deepEqual(fillOffer([{ group: { item: 'pack' }, n: 3 }], h).picks, [[{ item: 'pack', pack: 'z', n: 1 }, { item: 'pack', pack: 'a', n: 1 }, { item: 'pack', pack: 'b', n: 1 }]]);
});

test('a pack is named by its kind, through the catalog\'s name function, and never by its id', () => {
  const packs = cases.find((k) => k.name === 'any sealed pack of a kind')!.holdings;
  const named = (it: { item: string; kind?: string }) => (it.kind === 'booster' ? 'Booster' : '?');
  assert.equal(picksProblem([{ group: { item: 'pack', kind: 'mega' }, n: 1 }], [[{ item: 'pack', pack: 'p2', n: 1 }]], packs, named as never), 'A "Booster" pack is not in the group line 1 asks for.');
});
