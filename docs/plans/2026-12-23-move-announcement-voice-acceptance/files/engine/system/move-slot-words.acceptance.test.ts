// Acceptance tests for Task 1 of the move announcement voice plan: the words of the machine's three moves name the slot. Written from the Spec before the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveKind } from './moves.ts';

const PLAIN = {
  flashSale: 'a flash sale on {slotName} at the machine',
  repriceSlot: 'the repricing of {slotName} at the machine',
  pullSlot: 'the pulling of {slotName} from the machine',
} as const;

for (const [key, plain] of Object.entries(PLAIN)) {
  test(`the plain words of ${key} name the slot`, () => {
    assert.equal(moveKind(key)?.plain, plain);
  });
  test(`${key} derives slotName, which SQL fills from the machine's rows`, () => {
    assert.deepEqual([...(moveKind(key)?.derived ?? [])], ['slotName']);
  });
}
