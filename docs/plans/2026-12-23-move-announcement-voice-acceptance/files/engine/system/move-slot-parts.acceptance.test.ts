// Acceptance tests for Task 2 of the move announcement voice plan: a machine move's sentence names the slot and its price. Written from the Spec before the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveKind, type MoveNames } from './moves.ts';

// The names are written through a cast, so the file type-checks on a base whose MoveNames has no slot.
const say = (kind: string, tense: 'done' | 'plan', names: Record<string, unknown> | undefined): string => {
  const params = { slot: '00000000-0000-4000-8000-000000000001', ...(kind === 'flashSale' ? { hours: 24 } : kind === 'repriceSlot' ? { percent: 50 } : {}) };
  return moveKind(kind)!.parts(params, null, tense, names as MoveNames | undefined).join('');
};
const SALE = { slot: 'Main Event', slotWas: 300, slotPrice: 300 };
const REPRICE = { slot: 'Whoops!', slotWas: 100, slotPrice: 50 };

test('a flash sale names the slot and the price it is on sale at', () => {
  assert.equal(say('flashSale', 'done', SALE), 'Opened a flash sale on Main Event at 3.00 orbs for 24 hours');
});
test('a flash sale with a slot and no price names the slot', () => {
  assert.equal(say('flashSale', 'done', { slot: 'Main Event' }), 'Opened a flash sale on Main Event for 24 hours');
});
test('[holds] a flash sale with no names says a slot', () => {
  assert.equal(say('flashSale', 'done', undefined), 'Opened a flash sale on a slot for 24 hours');
});
test('a reprice names the slot, the percent and the price from and to', () => {
  assert.equal(say('repriceSlot', 'done', REPRICE), 'Repriced Whoops! to 50% of its price, from 1.00 to 0.50 orbs');
});
test('a reprice with a slot and no price names the slot and the percent', () => {
  assert.equal(say('repriceSlot', 'done', { slot: 'Whoops!' }), 'Repriced Whoops! to 50% of its price');
});
test('[holds] a reprice with no names says a slot', () => {
  assert.equal(say('repriceSlot', 'done', undefined), 'Repriced a slot to 50% of its price');
});
test('a pull names the slot', () => {
  assert.equal(say('pullSlot', 'done', { slot: 'Whoops!' }), 'Pulled Whoops! from the machine');
});
test('[holds] a pull with no names says a slot', () => {
  assert.equal(say('pullSlot', 'done', undefined), 'Pulled a slot from the machine');
});

test('a waiting move says Open, Reprice and Pull and is otherwise the same', () => {
  assert.equal(say('flashSale', 'plan', SALE), 'Open a flash sale on Main Event at 3.00 orbs for 24 hours');
  assert.equal(say('repriceSlot', 'plan', REPRICE), 'Reprice Whoops! to 50% of its price, from 1.00 to 0.50 orbs');
  assert.equal(say('pullSlot', 'plan', { slot: 'Whoops!' }), 'Pull Whoops! from the machine');
});
test('[holds] a waiting move with no names says Open, Reprice and Pull on a slot', () => {
  assert.equal(say('flashSale', 'plan', undefined), 'Open a flash sale on a slot for 24 hours');
  assert.equal(say('repriceSlot', 'plan', undefined), 'Reprice a slot to 50% of its price');
  assert.equal(say('pullSlot', 'plan', undefined), 'Pull a slot from the machine');
});

for (const only of ['slotWas', 'slotPrice'] as const) {
  test(`a price is not said when only ${only} is given`, () => {
    assert.equal(say('flashSale', 'done', { slot: 'Main Event', [only]: 300 }), 'Opened a flash sale on Main Event for 24 hours');
    assert.equal(say('repriceSlot', 'done', { slot: 'Whoops!', [only]: 100 }), 'Repriced Whoops! to 50% of its price');
  });
}
