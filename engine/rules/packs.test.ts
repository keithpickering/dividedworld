import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFixed, packHit, packOdds, packsHolding, rollPack, type FixedPack, type PackRules, type PullPack } from './packs.ts';
import type { CardRules, Rarity } from './cards.ts';

const card = (key: string, rarity: Rarity) => ({ key, rarity }) as unknown as CardRules;
const cards = [card('a', 'common'), card('b', 'common'), card('c', 'uncommon'), card('d', 'uncommon'), card('e', 'uncommon'), card('f', 'rare')];
const on = { oldVoice: true };
const pack: PullPack = { key: 'p', pulls: [{ weights: { common: 85, uncommon: 15 } }, { weights: { uncommon: 75, rare: 25 } }] };

test('packOdds gives each pull its rarities and the eligible cards with their chances', () => {
  const odds = packOdds(pack, cards, on);
  assert.equal(odds.length, 2);
  assert.deepEqual(odds[0]!.map((r) => [r.rarity, r.chance]), [['common', 0.85], ['uncommon', 0.15]]);
  assert.deepEqual(odds[0]![0]!.cards, [{ card: 'a', chance: 0.425 }, { card: 'b', chance: 0.425 }]);
  assert.deepEqual(odds[1]!.map((r) => [r.rarity, r.chance]), [['uncommon', 0.75], ['rare', 0.25]]);
  assert.deepEqual(odds[1]![1]!.cards, [{ card: 'f', chance: 0.25 }]);
  assert.deepEqual(odds[1]![0]!.cards.map((c) => c.chance), [0.25, 0.25, 0.25]);
});

test('a card the pack leaves out is not eligible', () => {
  const odds = packOdds({ ...pack, leaves: ['a'] }, cards, on);
  assert.deepEqual(odds[0]![0]!.cards, [{ card: 'b', chance: 0.85 }]);
});

const script = (...xs: number[]) => () => xs.shift()!;

test('rollPack draws a rarity, then a card of it, per pull, in pull order', () => {
  // 0.1 is common (0 to 0.85) and 0 picks its first card; 0.9 in the second pull is rare (0.75 to 1).
  assert.deepEqual(rollPack(pack, cards, on, script(0.1, 0.0, 0.9, 0.0)), ['a', 'f']);
  // 0.9 is uncommon (0.85 up) and 0.5 of three is the second; 0.3 is uncommon (under 0.75) and 0 the first.
  assert.deepEqual(rollPack(pack, cards, on, script(0.9, 0.5, 0.3, 0.0)), ['d', 'c']);
});

test('rollPack with random always just under 1 returns the last eligible card of the last rarity', () => {
  assert.deepEqual(rollPack(pack, cards, on, () => 0.9999999999), ['e', 'f']);
});

test('a rarity with no eligible card is dropped from a pull\'s odds and its roll alike', () => {
  const thin: PackRules = { key: 't', pulls: [{ weights: { common: 1, legendary: 1 } }] };
  assert.deepEqual(packOdds(thin, cards, on)[0]!.map((r) => [r.rarity, r.chance]), [['common', 1]]);
  assert.deepEqual(rollPack(thin, cards, on, script(0.99, 0.0)), ['a']);
});

test('rollPack with random 0 picks the first card of the first rarity', () => {
  assert.deepEqual(rollPack(pack, cards, on, () => 0), ['a', 'c']);
});

test('rollPack refuses a pull with no card to give', () => {
  assert.throws(() => rollPack({ key: 'x', pulls: [{ weights: { legendary: 1 } }] }, cards, on, () => 0), /no card to give/u);
});

test('a card that writes is not among the leaves where the instance runs no old voice, in the odds or the roll, and is where it does', () => {
  const writer = { key: 'w', rarity: 'rare', writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 1, frame: () => ({ prompt: '', stop: [] }) } } as unknown as CardRules;
  const all = [...cards, writer];
  const keys = (settings: { oldVoice: boolean }) => packOdds(pack, all, settings).flat().flatMap((r) => r.cards.map((c) => c.card));
  assert.ok(keys({ oldVoice: true }).includes('w'));
  assert.ok(!keys({ oldVoice: false }).includes('w'), 'the odds do not list it');
  assert.deepEqual(packOdds(pack, all, { oldVoice: false })[1]![1]!.cards, [{ card: 'f', chance: 0.25 }], 'the rare it shared is the only one left');
  assert.deepEqual(rollPack({ key: 'x', pulls: [{ weights: { rare: 1 } }] }, [writer], { oldVoice: true }, () => 0), ['w'], 'where it runs, a rare-only pack can roll it');
  assert.throws(() => rollPack({ key: 'x', pulls: [{ weights: { rare: 1 } }] }, [writer], { oldVoice: false }, () => 0), /no card to give/u, 'and where it does not, it is never rolled');
});

test('rollPack on a fixed pack returns its contents as they are and draws nothing', () => {
  const fixed: PackRules = { key: 'f', contents: ['c', 'a', 'a', 'f'] };
  let draws = 0;
  assert.deepEqual(rollPack(fixed, cards, on, () => { draws += 1; return 0; }), ['c', 'a', 'a', 'f']);
  assert.equal(draws, 0, 'a fixed pack never calls random');
  assert.equal(isFixed(fixed), true);
  assert.equal(isFixed(pack), false);
});

test('packHit says a pull pack has a hit card and a fixed pack has none', () => {
  const fixed: FixedPack = { key: 'f', contents: ['a'] };
  assert.equal(packHit(pack), true);
  assert.equal(packHit(fixed), false);
});

test('a card that is out of print is never eligible: not in the odds, never rolled, and a rarity of only such cards is not rolled', () => {
  const kept = [{ ...card('a', 'common'), retired: true }, card('b', 'common'), { ...card('c', 'uncommon'), retired: true }, { ...card('d', 'uncommon'), retired: true }, card('f', 'rare')] as unknown as CardRules[];
  const odds = packOdds(pack, kept, on);
  assert.deepEqual(odds[0]!.map((r) => r.rarity), ['common']);
  assert.deepEqual(odds.flat().flatMap((r) => r.cards.map((c) => c.card)).sort(), ['b', 'f']);
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 300; i++) for (const k of rollPack(pack, kept, on, random)) assert.ok(k === 'b' || k === 'f', `rolled ${k}`);
});

test('an event-only card is never listed in the odds or rolled', () => {
  const only = { ...card('o', 'common'), eventOnly: true } as unknown as CardRules;
  const thin: PullPack = { key: 'x', pulls: [{ weights: { common: 1 } }] };
  const odds = packOdds(thin, [only, card('p', 'common')], on);
  assert.deepEqual(odds[0]![0]!.cards, [{ card: 'p', chance: 1 }], 'only the plain one, at the whole common chance');
  for (let i = 0; i < 20; i++) assert.deepEqual(rollPack(thin, [only, card('p', 'common')], on, () => i / 20), ['p']);
  assert.throws(() => rollPack(thin, [only], on, () => 0), /no card to give/u);
});

test('packsHolding names the packs that can hand out a card, in the packs\' order', () => {
  const rolls: PackRules = { key: 'r', pulls: [{ weights: { common: 1 } }] };
  const rare: PackRules = { key: 'q', pulls: [{ weights: { rare: 1 } }] };
  const fixed: FixedPack = { key: 'fx', contents: ['a', 'zzz'] };
  const both: PackRules = { key: 'b', pulls: [{ weights: { common: 1 } }, { weights: { rare: 1 } }] };
  const all = [fixed, rolls, rare, both];
  assert.deepEqual(packsHolding('a', all, cards, on), ['fx', 'r', 'b']);
  assert.deepEqual(packsHolding('f', all, cards, on), ['q', 'b'], 'any pull counts');
  assert.deepEqual(packsHolding('c', all, cards, on), []);
});

test('packsHolding: a fixed pack holds what its contents name, even a key no card has', () => {
  const fixed: FixedPack = { key: 'fx', contents: ['ghost'] };
  const rolls: PackRules = { key: 'r', pulls: [{ weights: { common: 1 } }] };
  assert.deepEqual(packsHolding('ghost', [rolls, fixed], cards, on), ['fx']);
  assert.deepEqual(packsHolding('a', [fixed], cards, on), []);
});

test('packsHolding: a pack that rolls does not hold a card out of print, event-only, left out or withheld', () => {
  const tweak = (key: string, extra: object) => ({ ...card(key, 'common'), ...extra }) as unknown as CardRules;
  const pool = [tweak('gone', { retired: true }), tweak('event', { eventOnly: true }), tweak('left', {}), tweak('writer', { writes: {} }), tweak('plain', {})];
  const p: PullPack = { key: 'p', pulls: [{ weights: { common: 1 } }], leaves: ['left'] };
  for (const k of ['gone', 'event', 'left']) assert.deepEqual(packsHolding(k, [p], pool, on), [], k);
  assert.deepEqual(packsHolding('writer', [p], pool, on), ['p']);
  assert.deepEqual(packsHolding('writer', [p], pool, { oldVoice: false }), []);
  assert.deepEqual(packsHolding('plain', [p], pool, { oldVoice: false }), ['p']);
});

test('packsHolding: a key no card has is held by no pack that rolls, and no packs hold nothing', () => {
  const p: PullPack = { key: 'p', pulls: [{ weights: { common: 1 } }] };
  assert.deepEqual(packsHolding('nope', [p], cards, on), []);
  assert.deepEqual(packsHolding('a', [], cards, on), []);
});
