/**
 * Acceptance (docs/plans/2026-12-18-front-door-moments-plan.md, Task 1): the front door's staged times and the moment of one of its plays.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { STAGED_NOW, stagedMoment, stagedPlayAt, stagedPostAt } from './moments.ts';

const act = (id: string, over: Record<string, unknown> = {}) => ({
  id, character: 'c', kind: 'card', thread: 't', targetActId: 'post', seq: null, createdAt: `2026-01-01T00:0${id.length}:00.000Z`,
  payload: { card: 'x', layer: 1 }, currentPayload: {}, editedAt: null, shownEditedAt: null, ...over,
}) as never;
const post = { id: 'post', character: 'c', kind: 'post', thread: 't', targetActId: null, seq: 1, createdAt: '2025-12-31T00:00:00.000Z', payload: { body: 'Hi' }, currentPayload: { body: 'Hi' }, editedAt: null, shownEditedAt: null } as never;

describe('STAGED_NOW', () => {
  test('is the first instant of 2026, as an ISO string', () => {
    assert.equal(STAGED_NOW, '2026-01-01T00:00:00.000Z');
  });
});

describe('stagedPostAt and stagedPlayAt', () => {
  test('the spec\'s four answers', () => {
    assert.equal(stagedPostAt(0, 3), '2025-12-29T00:00:00.000Z');
    assert.equal(stagedPostAt(2, 3), '2025-12-31T00:00:00.000Z');
    assert.equal(stagedPlayAt(2, 0, 3), '2025-12-31T00:01:00.000Z');
    assert.equal(stagedPlayAt(1, 3, 3), '2025-12-30T00:04:00.000Z');
  });

  test('the last post of a door is a day before STAGED_NOW, and a lone post too', () => {
    assert.equal(stagedPostAt(0, 1), '2025-12-31T00:00:00.000Z');
    assert.equal(stagedPostAt(9, 10), '2025-12-31T00:00:00.000Z');
  });

  test('a play lands a minute after its post for its first, and each next play a minute after the one before', () => {
    assert.equal(stagedPlayAt(0, 0, 1), '2025-12-31T00:01:00.000Z');
    assert.equal(stagedPlayAt(0, 1, 1), '2025-12-31T00:02:00.000Z');
    assert.equal(stagedPlayAt(0, 59, 1), '2025-12-31T01:00:00.000Z');
  });

  test('the times are toISOString strings (milliseconds and a Z), not another form', () => {
    for (const t of [stagedPostAt(1, 4), stagedPlayAt(1, 7, 4)]) assert.match(t, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u);
  });

  test('over a door of posts of at most 1,439 plays the times in list order rise strictly and every one is before STAGED_NOW', () => {
    const n = 12;
    const counts = [1439, 0, 1, 1439, 1439, 2, 0, 0, 1439, 5, 1439, 1439];
    const times: number[] = [];
    for (let i = 0; i < n; i += 1) {
      times.push(Date.parse(stagedPostAt(i, n)));
      for (let j = 0; j < counts[i]!; j += 1) times.push(Date.parse(stagedPlayAt(i, j, n)));
    }
    const now = Date.parse(STAGED_NOW);
    for (let k = 0; k < times.length; k += 1) {
      assert.ok(Number.isFinite(times[k]), `time ${k} is a date`);
      assert.ok(times[k]! < now, `time ${k} is before STAGED_NOW`);
      if (k > 0) assert.ok(times[k]! > times[k - 1]!, `time ${k} is after time ${k - 1}`);
    }
  });

  test('a lone post of 1,439 plays has its last play before STAGED_NOW', () => {
    assert.ok(Date.parse(stagedPlayAt(0, 1438, 1)) < Date.parse(STAGED_NOW));
  });
});

describe('stagedPostAt and stagedPlayAt refuse what is not a place in the door', () => {
  const range = (f: () => unknown) => assert.throws(f, RangeError);
  test('stagedPostAt: i below 0, i not below n, a fraction, and n of 0', () => {
    range(() => stagedPostAt(-1, 3));
    range(() => stagedPostAt(3, 3));
    range(() => stagedPostAt(4, 3));
    range(() => stagedPostAt(1.5, 3));
    range(() => stagedPostAt(0, 2.5));
    range(() => stagedPostAt(0, 0));
  });

  test('stagedPlayAt: the same of i and n, and j below 0, a fraction, or 1,440 and over', () => {
    range(() => stagedPlayAt(-1, 0, 3));
    range(() => stagedPlayAt(3, 0, 3));
    range(() => stagedPlayAt(0.5, 0, 3));
    range(() => stagedPlayAt(0, -1, 3));
    range(() => stagedPlayAt(0, 0.5, 3));
    range(() => stagedPlayAt(0, 1440, 3));
    range(() => stagedPlayAt(0, 5000, 3));
  });

  test('stagedPlayAt: j of 1,439 is the last it takes (a minute for each of 1,440 after the post is the next day)', () => {
    assert.equal(stagedPlayAt(0, 1439, 1), '2026-01-01T00:00:00.000Z');
    assert.equal(stagedPlayAt(0, 1439, 2), '2025-12-31T00:00:00.000Z');
  });
});

describe('stagedMoment', () => {
  const plays = [act('a'), act('bb'), act('ccc'), act('dddd')];

  test('play j\'s layer comes first, then plays 0 to j-1 in list order, every state null', () => {
    const m = stagedMoment(post, plays, 2);
    assert.deepEqual(m.layers.map((l) => (l.act as { id: string }).id), ['ccc', 'a', 'bb']);
    assert.deepEqual(m.layers.map((l) => l.state), [null, null, null]);
  });

  test('play 0\'s moment is itself alone', () => {
    const m = stagedMoment(post, plays, 0);
    assert.deepEqual(m.layers.map((l) => (l.act as { id: string }).id), ['a']);
  });

  test('the last play draws every play, itself first', () => {
    const m = stagedMoment(post, plays, 3);
    assert.deepEqual(m.layers.map((l) => (l.act as { id: string }).id), ['dddd', 'a', 'bb', 'ccc']);
  });

  test('holds no play listed after j', () => {
    const ids = stagedMoment(post, plays, 1).layers.map((l) => (l.act as { id: string }).id);
    assert.ok(!ids.includes('ccc') && !ids.includes('dddd'));
  });

  test('its version is the post\'s own object, nothing is above, it is recorded, and it is at play j\'s createdAt', () => {
    const m = stagedMoment(post, plays, 1);
    assert.equal(m.version, post);
    assert.deepEqual(m.above, []);
    assert.equal(m.recorded, true);
    assert.equal(m.at, (plays[1] as unknown as { createdAt: string }).createdAt);
  });

  test('the layers are the plays\' own Acts (the same objects)', () => {
    const m = stagedMoment(post, plays, 1);
    assert.equal(m.layers[0]!.act, plays[1]);
    assert.equal(m.layers[1]!.act, plays[0]);
  });

  test('it does not change the plays it is given', () => {
    const before = [...plays];
    stagedMoment(post, plays, 3);
    assert.deepEqual(plays, before);
  });

  test('j below 0, j not below the number of plays, and a door with no plays all refuse with a RangeError', () => {
    assert.throws(() => stagedMoment(post, plays, -1), RangeError);
    assert.throws(() => stagedMoment(post, plays, 4), RangeError);
    assert.throws(() => stagedMoment(post, [], 0), RangeError);
    assert.throws(() => stagedMoment(post, plays, 1.5), RangeError);
  });
});
