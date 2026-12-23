/**
 * Acceptance: docs/plans/2026-12-22-plural-item-names-plan.md, Task 1. The `pair` setting is checked on an instance, and
 * Divided World marks the gear that is spoken of as a pair.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GearRules } from '../../engine/rules/cosmetics.ts';
import { instanceProblems } from '../../engine/rules/instance.ts';
import { eventWords } from '../../engine/ui/copy-words.ts';
import { instance } from './index.ts';

/** What `instanceProblems` says of one more gear, "cap", beyond what it says of the instance as it stands. */
function added(extra: Readonly<Record<string, unknown>>): string[] {
  const cap = { key: 'cap', name: 'Cap', line: 'Keeps the sun off.', rarity: 'common', ...extra } as unknown as GearRules;
  const before = instanceProblems(instance);
  return instanceProblems({ ...instance, gear: [...instance.gear, cap] }).filter((p) => !before.includes(p));
}

test('[holds] a gear with pair true, or with no pair setting, is no problem', () => {
  assert.deepEqual(added({ pair: true }), []);
  assert.deepEqual(added({}), []);
});

for (const value of [false, 'yes', 1, 0, null]) {
  test(`a pair setting of ${JSON.stringify(value)} is a problem`, () => {
    assert.deepEqual(added({ pair: value }), [`gear "cap" has the pair setting ${JSON.stringify(value)}; it is true or left out`]);
  });
}

const PAIRS = [
  'Shades',
  'Headphones', 'Blue Headphones', 'Green Headphones', 'Purple Headphones', 'Yellow Headphones',
  'Round Glasses', 'Rose-Colored Glasses', 'Green Round Glasses', 'Purple Round Glasses',
  'Aviators', 'Amber Aviators', 'Blue Aviators', 'Red Aviators',
  '3D Glasses',
  'Taped Glasses', 'Red Taped Glasses', 'Blue Taped Glasses', 'Green Taped Glasses',
  'Devil Horns', 'Purple Devil Horns', 'Blue Devil Horns',
];

test('each of these twenty-two gear is spoken of as a pair', () => {
  assert.equal(PAIRS.length, 22);
  const marked = new Set(instance.gear.filter((g) => g.pair === true).map((g) => g.name));
  assert.deepEqual(PAIRS.filter((name) => !marked.has(name)), []);
});

test('[holds] no monocle is spoken of as a pair', () => {
  for (const g of instance.gear.filter((g) => g.name.includes('Monocle'))) assert.equal(g.pair, undefined, g.name);
});

const BEGINNINGS = [
  ['park-bench', 'You find a pair of Shades under a park bench.'],
  ['lost-and-found', 'Someone left a pair of Shades in the lost and found.'],
  ['vending-slot', 'A pair of Shades falls out of a vending machine,'],
] as const;

for (const [key, begins] of BEGINNINGS) {
  test(`the ${key} line, filled with Shades, begins "${begins}"`, () => {
    const line = instance.events.lines.find((l) => l.key === key)!;
    const shades = instance.gear.find((g) => g.name === 'Shades')!;
    const read = eventWords(line.text, shades.name, shades.pair).join(shades.name);
    assert.equal(read.slice(0, begins.length), begins);
  });
}
