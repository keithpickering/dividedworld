import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MOST_POST_PLAYS, STAGED_NOW, stagedMoment, stagedPlayAt, stagedPostAt } from './moments.ts';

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
  test('Infinity, negatives, fractions and places past the end are refused', () => {
    for (const [i, n] of [[Infinity, 3], [-1, 3], [0.5, 3], [3, 3], [0, 2.5]] as const) assert.throws(() => stagedPostAt(i, n), RangeError, `post ${i} of ${n}`);
    for (const j of [-1, 1.5, Infinity, 1440]) assert.throws(() => stagedPlayAt(0, j, 3), RangeError, `play ${j}`);
  });
  test('the last play a post holds lands before the next post, and the last post\'s before STAGED_NOW', () => {
    assert.equal(MOST_POST_PLAYS, 1439);
    assert.ok(Date.parse(stagedPlayAt(0, MOST_POST_PLAYS - 1, 2)) < Date.parse(stagedPostAt(1, 2)));
    assert.ok(Date.parse(stagedPlayAt(1, MOST_POST_PLAYS - 1, 2)) < Date.parse(STAGED_NOW));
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
  test('NaN, a negative, a fraction and a play past the last are refused', () => {
    for (const j of [Number.NaN, -1, 0.5, 1]) assert.throws(() => stagedMoment(act('p'), [act('a')], j), { name: 'RangeError', message: `play ${j} is not one of the post's 1` });
  });
});
