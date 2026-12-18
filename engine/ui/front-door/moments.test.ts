import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { STAGED_NOW, stagedMoment, stagedPlayAt, stagedPostAt } from './moments.ts';

const DAY = 86_400_000;
const act = (id: string) => ({ id, createdAt: `2026-01-01T00:00:0${id.length}.000Z` }) as never;

describe('the door\'s staged times (design 2)', () => {
  test('a post is n - i days before STAGED_NOW, to the millisecond', () => {
    assert.equal(Date.parse(STAGED_NOW) - Date.parse(stagedPostAt(3, 7)), 4 * DAY);
  });
  test('a play is j + 1 minutes after its post', () => {
    assert.equal(Date.parse(stagedPlayAt(3, 9, 7)) - Date.parse(stagedPostAt(3, 7)), 10 * 60_000);
  });
  test('a non-number is refused with a RangeError', () => {
    assert.throws(() => stagedPostAt(Number.NaN, 3), RangeError);
    assert.throws(() => stagedPlayAt(0, Number.NaN, 3), RangeError);
  });
});

describe('stagedMoment', () => {
  test('is play j first, then the earlier plays in list order, with no state', () => {
    const post = act('p');
    const m = stagedMoment(post, [act('a'), act('bb'), act('ccc')], 1);
    assert.deepEqual(m.layers.map((l) => (l.act as unknown as { id: string }).id), ['bb', 'a']);
    assert.ok(m.layers.every((l) => l.state === null));
    assert.equal(m.version, post);
    assert.equal(m.recorded, true);
    assert.deepEqual(m.above, []);
  });
  test('NaN is refused', () => {
    assert.throws(() => stagedMoment(act('p'), [act('a')], Number.NaN), RangeError);
  });
});
