/**
 * Acceptance (the entrance coverage plan, Task 2): `lateBatch` and `lateShift`, how a batch of entrants that arrives after a
 * screen's entrance began is picked and delayed. It holds the picking and the re-parenting of `lateBatch`, its errors and its
 * invariant, and the shift's rule, its table, its rounding and its errors.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { entrance, ENTRANCE_ROLES, type EntranceRole } from './entrance.ts';
import { lateBatch, lateShift, OPEN_MS, type Read } from './late.ts';

const r = (role: EntranceRole, within = -1, head = false): Read => ({ role, within, head });

/** The spec's worked read: slab head, title head, pane, heading in 2, text in 2, pane, text in 5. */
const WORKED: Read[] = [r('slab', -1, true), r('title', -1, true), r('pane'), r('heading', 2), r('text', 2), r('pane'), r('text', 5)];

const flat = (b: ReturnType<typeof lateBatch>) => ({
  entrants: b.entrants.map((e) => [e.role, e.within, e.head === true]),
  from: [...b.from],
});

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

describe('lateBatch: the worked read', () => {
  const only = (...picked: number[]): boolean[] => WORKED.map((_, i) => picked.includes(i));

  test('with no fresh entrant gives no entrants and no from', () => {
    const batch = lateBatch(WORKED, WORKED.map(() => false));
    assert.deepEqual([...batch.entrants], []);
    assert.deepEqual([...batch.from], []);
    assert.deepEqual({ entrants: [...batch.entrants], from: [...batch.from] }, { entrants: [], from: [] });
  });

  test('with every entrant fresh gives the read\'s own, the head kept, from 0 to 6', () => {
    assert.deepEqual(flat(lateBatch(WORKED, WORKED.map(() => true))), {
      entrants: [
        ['slab', -1, true], ['title', -1, true], ['pane', -1, false], ['heading', 2, false], ['text', 2, false], ['pane', -1, false], ['text', 5, false],
      ],
      from: [0, 1, 2, 3, 4, 5, 6],
    });
  });

  test('with only 5 and 6 fresh gives pane -1 and text 0, from 5 and 6', () => {
    assert.deepEqual(flat(lateBatch(WORKED, only(5, 6))), { entrants: [['pane', -1, false], ['text', 0, false]], from: [5, 6] });
  });

  test('with only 3, 4 and 6 fresh gives heading -1, text -1 and text -1, whose parents are not fresh', () => {
    assert.deepEqual(flat(lateBatch(WORKED, only(3, 4, 6))), {
      entrants: [['heading', -1, false], ['text', -1, false], ['text', -1, false]],
      from: [3, 4, 6],
    });
  });

  test('with only 2 and 4 fresh gives pane -1 and text 0, from 2 and 4', () => {
    assert.deepEqual(flat(lateBatch(WORKED, only(2, 4))), { entrants: [['pane', -1, false], ['text', 0, false]], from: [2, 4] });
  });

  test('keeps head true on a fresh head entrant and gives no head to a body one', () => {
    const batch = lateBatch(WORKED, only(1, 3));
    assert.equal(batch.entrants[0]!.head, true);
    assert.notEqual(batch.entrants[1]!.head, true);
    assert.deepEqual([...batch.from], [1, 3]);
  });

  test('gives each fresh entrant its own role, in the read\'s order', () => {
    const batch = lateBatch(WORKED, only(6, 0, 3));
    assert.deepEqual(batch.entrants.map((e) => e.role), ['slab', 'heading', 'text']);
    assert.deepEqual([...batch.from], [0, 3, 6]);
  });
});

describe('lateBatch: a parent that is not fresh', () => {
  test('is -1 even where the parent\'s own parent is fresh, so a grandchild is not re-parented', () => {
    const read = [r('pane'), r('row', 0), r('text', 1)];
    assert.deepEqual(flat(lateBatch(read, [true, false, true])), {
      entrants: [['pane', -1, false], ['text', -1, false]],
      from: [0, 2],
    });
  });

  test('is the batch\'s index of the parent where the parent is fresh, however many are left out between', () => {
    const read = [r('pane'), r('text'), r('row'), r('group', 0), r('text', 3), r('control', 3)];
    assert.deepEqual(flat(lateBatch(read, [false, true, false, true, true, true])), {
      entrants: [['text', -1, false], ['group', -1, false], ['text', 1, false], ['control', 1, false]],
      from: [1, 3, 4, 5],
    });
  });

  test('is an index into the batch and not into the read', () => {
    const read = [r('pane'), r('pane'), r('pane'), r('heading', 2)];
    assert.deepEqual(flat(lateBatch(read, [false, false, true, true])), {
      entrants: [['pane', -1, false], ['heading', 0, false]],
      from: [2, 3],
    });
  });
});

describe('lateBatch: its errors', () => {
  test('throws a RangeError where the two lists differ in length, either way', () => {
    assert.throws(() => lateBatch(WORKED, [true, false]), RangeError);
    assert.throws(() => lateBatch(WORKED, [...WORKED.map(() => true), true]), RangeError);
    assert.throws(() => lateBatch([r('pane')], []), RangeError);
    assert.throws(() => lateBatch([], [true]), RangeError);
  });

  test('is not an error for two empty lists, and gives nothing', () => {
    const batch = lateBatch([], []);
    assert.deepEqual([...batch.entrants], []);
    assert.deepEqual([...batch.from], []);
  });
});

describe('lateBatch: changes nothing and gives equal results for equal arguments', () => {
  test('leaves both arguments as they were', () => {
    const read = deepFreeze(WORKED.map((x) => ({ ...x })));
    const fresh = deepFreeze([false, false, true, false, true, true, true]);
    const before = JSON.stringify([read, fresh]);
    lateBatch(read, fresh);
    assert.equal(JSON.stringify([read, fresh]), before);
  });

  test('gives the same result twice', () => {
    const fresh = [false, true, true, true, false, true, true];
    assert.deepEqual(flat(lateBatch(WORKED, fresh)), flat(lateBatch(WORKED, fresh)));
    assert.deepEqual(flat(lateBatch(WORKED, fresh)), {
      entrants: [['title', -1, true], ['pane', -1, false], ['heading', 1, false], ['pane', -1, false], ['text', 3, false]],
      from: [1, 2, 3, 5, 6],
    });
  });
});

/** A seeded generator of valid reads: head entrants have within -1, a body entrant is in no entrant or in an earlier body one. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function randomRead(rand: () => number, length: number): Read[] {
  const read: Read[] = [];
  for (let i = 0; i < length; i++) {
    const role = ENTRANCE_ROLES[Math.floor(rand() * ENTRANCE_ROLES.length)]!;
    if (rand() < 0.2) {
      read.push(r(role, -1, true));
      continue;
    }
    const bodies = read.map((x, j) => (x.head ? -1 : j)).filter((j) => j >= 0);
    read.push(r(role, bodies.length > 0 && rand() < 0.7 ? bodies[Math.floor(rand() * bodies.length)]! : -1));
  }
  return read;
}

describe('lateBatch: invariants over generated reads', () => {
  test('entrance takes the batch without throwing, for a read entrance takes and any fresh of its length', () => {
    const rand = seeded(2024);
    let batches = 0;
    for (let round = 0; round < 300; round++) {
      const read = randomRead(rand, Math.floor(rand() * 25));
      assert.doesNotThrow(() => entrance(read), 'the generated read is valid');
      const fresh = read.map(() => rand() < 0.5);
      const batch = lateBatch(read, fresh);
      assert.doesNotThrow(() => entrance(batch.entrants));
      assert.doesNotThrow(() => entrance(batch.entrants, { kind: 'brief' }));
      batches += batch.entrants.length;
    }
    assert.ok(batches > 500);
  });

  test('picks the fresh entrants in the read\'s order and maps each parent into the batch', () => {
    const rand = seeded(77);
    for (let round = 0; round < 300; round++) {
      const read = randomRead(rand, 1 + Math.floor(rand() * 25));
      const fresh = read.map(() => rand() < 0.5);
      const batch = lateBatch(read, fresh);
      const picked = read.map((_, i) => i).filter((i) => fresh[i]);
      assert.deepEqual([...batch.from], picked);
      assert.equal(batch.entrants.length, picked.length);
      batch.entrants.forEach((e, k) => {
        const source = read[batch.from[k]!]!;
        assert.equal(e.role, source.role);
        assert.equal(e.head === true, source.head);
        const parent = picked.indexOf(source.within);
        assert.equal(e.within, source.within >= 0 && fresh[source.within] ? parent : -1);
        assert.ok(e.within < k);
      });
    }
  });
});

describe('lateShift: its rule', () => {
  const full = (elapsed: number, pace: number, over: Partial<{ kind: 'full' | 'brief'; headPlayed: boolean; headInBatch: boolean }> = {}) =>
    lateShift(elapsed, { pace, kind: 'full', headPlayed: true, headInBatch: false, ...over });

  const table: Array<[number, number, 'full' | 'brief', boolean, boolean, number]> = [
    [0, 1, 'full', true, false, 200],
    [30, 1, 'full', true, false, 170],
    [200, 1, 'full', true, false, 0],
    [500, 1, 'full', true, false, 0],
    [0, 0.5, 'full', true, false, 100],
    [30.4, 0.5, 'full', true, false, 70],
    [0, 1, 'full', false, false, 0],
    [0, 1, 'full', true, true, 0],
    [0, 1, 'brief', true, false, 0],
  ];
  for (const [elapsed, pace, kind, headPlayed, headInBatch, result] of table) {
    test(`is ${result} for elapsed ${elapsed}, pace ${pace}, ${kind}, headPlayed ${headPlayed}, headInBatch ${headInBatch}`, () => {
      assert.equal(lateShift(elapsed, { pace, kind, headPlayed, headInBatch }), result);
    });
  }

  test('is the body\'s start less the head\'s own start of 60, both of the pace, less the elapsed time (OPEN_MS is 260)', () => {
    assert.equal(OPEN_MS, 260);
    assert.equal(full(0, 1), OPEN_MS - 60);
    assert.equal(full(10, 1), OPEN_MS - 60 - 10);
  });

  test('is 0 for a brief entrance whatever else holds', () => {
    for (const elapsed of [0, 1, 100, 1000]) {
      for (const headPlayed of [true, false]) {
        for (const headInBatch of [true, false]) {
          assert.equal(lateShift(elapsed, { pace: 1, kind: 'brief', headPlayed, headInBatch }), 0);
        }
      }
    }
  });

  test('is 0 where the head is in the batch, and where the head has not played, whatever else holds', () => {
    for (const elapsed of [0, 1, 100, 1000]) {
      for (const pace of [0.5, 1, 2]) {
        assert.equal(full(elapsed, pace, { headInBatch: true }), 0);
        assert.equal(full(elapsed, pace, { headPlayed: false }), 0);
        assert.equal(full(elapsed, pace, { headPlayed: false, headInBatch: true }), 0);
      }
    }
  });

  test('stops at 0 and never goes below it, at 199, 200 and 201 milliseconds', () => {
    assert.equal(full(199, 1), 1);
    assert.equal(full(200, 1), 0);
    assert.equal(full(201, 1), 0);
    assert.equal(full(1e9, 1), 0);
  });

  test('rounds the elapsed time and each of the two paced times, at the pace given', () => {
    assert.equal(full(30.5, 1), 169); // Math.round(30.5) is 31
    assert.equal(full(30.49, 1), 170);
    assert.equal(full(0, 1.5), 300); // 390 - 90
    assert.equal(full(0, 0.3), 60); // 78 - 18
    assert.equal(full(0, 0.35), 70); // round(91) - round(21)
    assert.equal(full(0, 2), 400); // 520 - 120
    assert.equal(full(0, 0.01), 2); // round(2.6) - round(0.6)
    assert.equal(full(0, 0.001), 0); // 0 - 0
  });

  test('is an integer, never below 0, and never rises as the elapsed time rises, for generated arguments', () => {
    const rand = seeded(5);
    for (let round = 0; round < 500; round++) {
      const pace = 0.05 + rand() * 4;
      const elapsed = rand() * 1500;
      const got = full(elapsed, pace);
      assert.equal(got, Math.max(0, Math.round(260 * pace) - Math.round(60 * pace) - Math.round(elapsed)));
      assert.ok(Number.isInteger(got) && got >= 0);
      assert.ok(full(elapsed + rand() * 300, pace) <= got);
    }
  });

  test('changes nothing in its options and gives equal results for equal arguments', () => {
    const opts = deepFreeze({ pace: 0.75, kind: 'full' as const, headPlayed: true, headInBatch: false });
    const first = lateShift(12.5, opts);
    assert.equal(lateShift(12.5, opts), first);
    assert.equal(first, Math.round(195) - Math.round(45) - 13);
    assert.deepEqual(opts, { pace: 0.75, kind: 'full', headPlayed: true, headInBatch: false });
  });
});

describe('lateShift: its errors', () => {
  const ok = { pace: 1, kind: 'full' as const, headPlayed: true, headInBatch: false };
  const badPaces = [0, -1, -0.001, NaN, Infinity, -Infinity];
  const badElapsed = [-1, -0.5, NaN, Infinity, -Infinity];

  test('throws a RangeError where pace is not a finite number above 0', () => {
    for (const pace of badPaces) assert.throws(() => lateShift(0, { ...ok, pace }), RangeError, `pace ${pace}`);
  });

  test('throws a RangeError where elapsed is not a finite number of 0 or more', () => {
    for (const elapsed of badElapsed) assert.throws(() => lateShift(elapsed, ok), RangeError, `elapsed ${elapsed}`);
  });

  test('checks both before anything else, so a bad one throws for a brief entrance, a head in the batch, or a head not played', () => {
    for (const over of [{ kind: 'brief' as const }, { headInBatch: true }, { headPlayed: false }, { kind: 'brief' as const, headPlayed: false, headInBatch: true }]) {
      for (const pace of badPaces) assert.throws(() => lateShift(10, { ...ok, ...over, pace }), RangeError);
      for (const elapsed of badElapsed) assert.throws(() => lateShift(elapsed, { ...ok, ...over }), RangeError);
    }
  });

  test('accepts the least elapsed, 0, and a very small pace', () => {
    assert.doesNotThrow(() => lateShift(0, ok));
    assert.doesNotThrow(() => lateShift(0, { ...ok, pace: Number.MIN_VALUE }));
    assert.equal(lateShift(0, { ...ok, pace: Number.MIN_VALUE }), 0);
  });
});
