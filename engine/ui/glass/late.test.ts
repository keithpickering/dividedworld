/**
 * The builder's tests for `lateBatch` and `lateShift` (the entrance coverage plan, Task 2), beside the acceptance pack: the
 * cases the plan leaves to the builder ("left to the builder's tests, decided here") and the invariant with `entrance`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { entrance, type EntranceRole } from './entrance.ts';
import { lateBatch, lateShift, type Read } from './late.ts';

const r = (role: EntranceRole, within = -1, head = false): Read => ({ role, within, head });
const WORKED: Read[] = [r('slab', -1, true), r('title', -1, true), r('pane'), r('heading', 2), r('text', 2), r('pane'), r('text', 5)];
const ok = { pace: 1, kind: 'full' as const, headPlayed: true, headInBatch: false };

describe('lateBatch: left to the builder', () => {
  test('an entrant that is not head carries head false, not absent', () => {
    const batch = lateBatch(WORKED, WORKED.map(() => true));
    assert.deepEqual(batch.entrants.map((e) => e.head), [true, true, false, false, false, false, false]);
    for (const e of batch.entrants) assert.equal(typeof e.head, 'boolean');
  });

  test('entrants and from are new arrays, one per call, not the arguments', () => {
    const read = [r('pane')];
    const fresh = [true];
    const a = lateBatch(read, fresh);
    const b = lateBatch(read, fresh);
    assert.notEqual(a.entrants, b.entrants);
    assert.notEqual(a.from, b.from);
    assert.notEqual(a.entrants as unknown, read);
    assert.notEqual(a.from as unknown, fresh);
    assert.notEqual(a.entrants[0], read[0]);
  });

  test('entrance takes every batch of the worked read, for every fresh of its length', () => {
    for (let mask = 0; mask < 1 << WORKED.length; mask++) {
      const fresh = WORKED.map((_, i) => (mask & (1 << i)) !== 0);
      assert.doesNotThrow(() => entrance(lateBatch(WORKED, fresh).entrants), `mask ${mask}`);
    }
  });
});

describe('lateShift: left to the builder', () => {
  test('throws for a pace that is not of type number, even where it would coerce', () => {
    for (const pace of ['1', null, undefined, true, {}, [1]]) {
      assert.throws(() => lateShift(0, { ...ok, pace: pace as unknown as number }), RangeError, String(pace));
    }
  });

  test('throws for an elapsed that is not of type number, even where it would coerce', () => {
    for (const elapsed of ['0', null, undefined, false, {}, [0]]) {
      assert.throws(() => lateShift(elapsed as unknown as number, ok), RangeError, String(elapsed));
    }
  });

  test('an elapsed of -0 is 0', () => {
    assert.equal(lateShift(-0, ok), 200);
    assert.equal(Object.is(lateShift(-0, { ...ok, kind: 'brief' }), 0), true);
    assert.equal(Object.is(lateShift(-0, { ...ok, headPlayed: false }), 0), true);
    assert.equal(Object.is(lateShift(500, ok), 0), true);
  });
});
