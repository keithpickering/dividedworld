/**
 * The builder's tests for `entrance` (the glass entrances plan, Task 1), beside the acceptance pack: the cases the
 * plan leaves to the builder ("left to the builder's tests, decided here"); the last describe is Task 3's: every
 * EntranceMove is a name in MOVE_NAMES.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { entrance, entranceKind, type Entrant, type EntranceMove } from './entrance.ts';
import { MOVE_NAMES } from './moves.ts';

const head = (role: Entrant['role']): Entrant => ({ role, within: -1, head: true });
const body = (role: Entrant['role'], within = -1): Entrant => ({ role, within });

describe('argument checks come first', () => {
  test('a bad pace throws for an empty list and for a brief entrance', () => {
    assert.throws(() => entrance([], { pace: 0 }), RangeError);
    assert.throws(() => entrance([], { pace: Number.NaN }), RangeError);
    assert.throws(() => entrance([body('pane')], { kind: 'brief', pace: -1 }), RangeError);
  });
  test('a bad kind throws for an empty list', () => {
    assert.throws(() => entrance([], { kind: 'long' as 'full' }), RangeError);
  });
  test('an explicit undefined kind is the default', () => {
    const l = [body('pane')];
    assert.deepEqual(entrance(l, { kind: undefined }), entrance(l));
  });
});

describe('empty and beatless lists', () => {
  test('endsAt is 0 where there is no beat', () => {
    assert.deepEqual(entrance([]), { beats: [], fills: [], endsAt: 0 });
    assert.equal(entrance([body('group')]).endsAt, 0);
    assert.equal(entrance([body('row'), body('group')]).beats.length, 1);
  });
  test('a head row has its beat and a head group none', () => {
    const e = entrance([head('row'), head('group')]);
    assert.deepEqual(e.beats.map((b) => b.entrant), [0]);
  });
});

describe('fills', () => {
  test('a fill is dropped by its rounded level', () => {
    // a body text at 60 has level 0; a head text at 360 is 0.24.
    const e = entrance([body('text')]);
    assert.equal(e.fills.length, 0);
    const h = entrance([head('text')]);
    assert.equal(h.fills[0]?.level, 0.24);
  });
  test('M counts a body entrant without a beat', () => {
    // 20 texts start 60..915; 15 groups then start 960..2500, so M is 2500 and only a group can be M. Text 19 is
    // 60 + 855 * 1440 / 2440 = 564.6 compressed, and would stay 915 if groups did not count toward M.
    const list = [...Array.from({ length: 20 }, () => body('text')), ...Array.from({ length: 15 }, () => body('group'))];
    const e = entrance(list);
    assert.equal(e.beats.find((x) => x.entrant === 19)?.at, 565);
    assert.equal(e.beats.find((x) => x.entrant === 0)?.at, 60);
  });
  test('a level is computed after compression, before rounding', () => {
    // A pane (60) and 30 rows: row k starts 200 + 70k, M is 2230. Row 10 (entrant 11) is 900 uncompressed (level 1)
    // and 60 + 840 * 1440 / 2170 = 617.5 compressed: (617.46 - 250) / 450 = 0.8166 -> 0.82.
    const list = [body('pane'), ...Array.from({ length: 30 }, () => body('row', 0))];
    const e = entrance(list);
    assert.equal(e.beats.find((x) => x.entrant === 11)?.at, 617);
    assert.equal(e.fills.find((x) => x.entrant === 11)?.level, 0.82);
  });
  test('a count fill step counts count entrants with the same within, dropped ones included', () => {
    // Eight counts, no head: count k starts 140 + 45k. Counts 0-2 have level 0 and are dropped. At pace 0.5 the
    // others are at 138, 160, 183, 205 and 228 for counts 3-7; the gap (34) drops 4 and 6.
    const e = entrance(Array.from({ length: 8 }, () => body('count')), { pace: 0.5 });
    assert.deepEqual(e.fills.map((f) => f.entrant), [3, 5, 7]);
    assert.deepEqual(e.fills.map((f) => f.at), [138, 183, 228]);
    assert.equal(e.fills[0]?.step, 3);
    assert.equal(e.fills[1]?.step, 5);
    assert.equal(e.fills[2]?.step, 7);
  });
});

describe('brief', () => {
  test('only within -1 entrants, no fills', () => {
    const e = entrance([body('pane'), body('text', 0), head('slab')], { kind: 'brief' });
    assert.deepEqual(e.beats.map((b) => [b.entrant, b.at, b.ms, b.move]), [[2, 0, 240, 'wipe'], [0, 60, 240, 'fade']]);
    assert.deepEqual(e.fills, []);
  });
});

describe('does not change its arguments', () => {
  test('frozen input, and the list is the same after the call', () => {
    const plain: Entrant[] = [head('slab'), body('pane'), body('heading', 1), body('tag', 1)];
    const clone = structuredClone(plain);
    const l = Object.freeze(plain.map((x) => Object.freeze(x)));
    assert.deepEqual(entrance(l), entrance(l));
    assert.deepEqual(plain, clone);
  });
});

describe('a list that cannot be valid throws a RangeError', () => {
  const bad = (list: Entrant[]) => assert.throws(() => entrance(list), RangeError);
  test('within that is not an integer', () => bad([body('pane'), body('text', 0.5)]));
  test('within below -1', () => bad([body('pane'), body('text', -2)]));
  test('within at the entrant\'s own index', () => bad([body('pane'), body('text', 1)]));
  test('within after the entrant', () => bad([body('pane'), body('text', 5)]));
  test('a head entrant with within other than -1', () => bad([body('pane'), { role: 'text', within: 0, head: true }]));
  test('a body entrant inside a head entrant', () => bad([head('slab'), body('text', 0)]));
  test('an unknown role', () => bad([{ role: 'pan' as Entrant['role'], within: -1 }]));
  test('the same list is valid in a brief entrance check order too', () => {
    assert.throws(() => entrance([body('text', 3)], { kind: 'brief' }), RangeError);
  });
});

describe('entranceKind', () => {
  test('brief where seen', () => {
    assert.equal(entranceKind(new Set(['a']), 'a'), 'brief');
    assert.equal(entranceKind(new Set(['b']), 'a'), 'full');
    assert.equal(entranceKind(new Set(), 'a'), 'full');
  });
});

describe('the moves an entrance names', () => {
  test('every EntranceMove is one of MOVE_NAMES', () => {
    /* A Record over the union fails the type check if a move is added to EntranceMove and left out here. */
    const all: Record<EntranceMove, true> = { wipe: true, rise: true, unroll: true, fade: true, slam: true, pop: true, cross: true, glint: true, flare: true, ram: true };
    for (const name of Object.keys(all)) assert.ok((MOVE_NAMES as readonly string[]).includes(name), name);
  });
});
