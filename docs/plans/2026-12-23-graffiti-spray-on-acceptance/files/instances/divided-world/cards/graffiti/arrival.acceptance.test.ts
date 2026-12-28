/** Graffiti's spray-on, the pure part (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1). */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DOT_EMS, FRESH_MS, MOST_ARRIVING, NO_ARRIVALS, SPRAY_MS, finished, putUp, readWall, shareAt, sprayedTo, type Arrivals, type SprayGroup } from './arrival.ts';

type Pt = readonly [number, number];
type Strokes = SprayGroup['strokes'];
const stroke = (points: Pt[], can = 'red') => ({ can, cap: 'stock', points });
const em = (...strokes: Strokes): SprayGroup => ({ unit: 'em', strokes });
const image = (width: number | undefined, ...strokes: Strokes): SprayGroup => ({ unit: 'image', ...(width === undefined ? {} : { em: width }), strokes });

const near = (got: Pt, want: Pt) => assert.ok(Math.hypot(got[0] - want[0], got[1] - want[1]) < 1e-6, `point ${String(got)} is not ${String(want)}`);
/** The strokes are these points, to rounding. */
function same(got: Strokes, want: readonly (readonly Pt[])[]) {
  assert.equal(got.length, want.length, `${got.length} strokes, not ${want.length}`);
  got.forEach((s, i) => {
    assert.equal(s.points.length, want[i]!.length, `stroke ${i} has ${JSON.stringify(s.points)}`);
    s.points.forEach((p, j) => near(p, want[i]![j]!));
  });
}
const states = (s: ReturnType<typeof sprayedTo>) => s.groups.map((g) => g.state);

/** Three segments, 3 + 4 + 3 = 10 ems. */
const BENT: Pt[] = [[0, 0], [3, 0], [3, 4], [6, 4]];
/** A mixed draw: a bent line, a dot, an image group and a short line. */
const MIXED: readonly SprayGroup[] = [
  em(stroke(BENT, 'red'), stroke([[1, 1]], 'blue')),
  image(20, stroke([[0, 0], [0.3, 0]], 'green'), stroke([[0, 0.1], [0.1, 0.1], [0.2, 0.1]], 'yellow')),
  em(stroke([[0, 0], [0.2, 0]], 'black'), stroke([[0, 2], [5, 2]], 'white')),
];

describe('shareAt', () => {
  test('a drawing takes 800 ms: none of it is on at 0 ms and before', () => {
    assert.equal(SPRAY_MS, 800);
    for (const ms of [0, -1, -SPRAY_MS, -1e9]) assert.equal(shareAt(ms), 0, `${ms} ms`);
  });
  test('all of it is on at SPRAY_MS and after', () => {
    for (const ms of [SPRAY_MS, SPRAY_MS + 1, SPRAY_MS * 3, 1e9]) assert.equal(shareAt(ms), 1, `${ms} ms`);
  });
  test('half of it is on at half the time', () => {
    assert.ok(Math.abs(shareAt(SPRAY_MS / 2) - 0.5) < 1e-9);
  });
  test('the share never falls as time passes', () => {
    let was = shareAt(-50);
    for (let ms = -49; ms <= SPRAY_MS + 50; ms += 1) {
      const next = shareAt(ms);
      assert.ok(next >= was, `the share falls at ${ms} ms`);
      assert.ok(next >= 0 && next <= 1, `${next} at ${ms} ms`);
      was = next;
    }
  });
  test('a time that is not finite is a whole drawing', () => {
    for (const ms of [Number.NaN, Infinity, -Infinity]) assert.equal(shareAt(ms), 1, `${ms}`);
  });
});

describe('sprayedTo', () => {
  test('at a share of 0 or less every group is none, with no strokes and no nozzle', () => {
    for (const share of [0, -0.5, -10]) {
      const got = sprayedTo(MIXED, share);
      assert.deepEqual(states(got), ['none', 'none', 'none']);
      for (const g of got.groups) assert.equal(g.strokes.length, 0);
      assert.equal(got.nib, null);
    }
  });
  test('at a share of 1 or more every group is whole, as given, with no nozzle', () => {
    for (const share of [1, 1.5, 100, Infinity]) {
      const got = sprayedTo(MIXED, share);
      assert.deepEqual(states(got), ['whole', 'whole', 'whole']);
      got.groups.forEach((g, i) => assert.deepEqual(g.strokes, MIXED[i]!.strokes));
      assert.equal(got.nib, null);
    }
  });
  test('a share that is not finite leaves every group whole', () => {
    for (const share of [Number.NaN, Infinity, -Infinity]) {
      const got = sprayedTo(MIXED, share);
      assert.deepEqual(states(got), ['whole', 'whole', 'whole'], `${share}`);
      got.groups.forEach((g, i) => assert.deepEqual(g.strokes, MIXED[i]!.strokes));
    }
  });
  test('the stroke reached ends where the path does, its earlier points unchanged', () => {
    for (const [share, want] of [
      [0.2, [[0, 0], [2, 0]]],
      [0.5, [[0, 0], [3, 0], [3, 2]]],
      [0.9, [[0, 0], [3, 0], [3, 4], [5, 4]]],
    ] as [number, Pt[]][]) {
      const got = sprayedTo([em(stroke(BENT))], share);
      same(got.groups[0]!.strokes, [want]);
      assert.equal(got.groups[0]!.state, 'part');
    }
  });
  test('strokes before the point are whole and those after it are absent', () => {
    const group = em(stroke([[0, 0], [2, 0]]), stroke([[0, 1], [2, 1]]), stroke([[0, 2], [2, 2]]));
    same(sprayedTo([group], 0.5).groups[0]!.strokes, [[[0, 0], [2, 0]], [[0, 1], [1, 1]]]);
    same(sprayedTo([group], 0.25).groups[0]!.strokes, [[[0, 0], [1.5, 0]]]);
  });
  test('the path runs group by group, and a group is whole, part or none', () => {
    const groups = [em(stroke([[0, 0], [4, 0]])), em(stroke([[0, 0], [4, 0]])), em(stroke([[0, 0], [4, 0]]))];
    const got = sprayedTo(groups, 0.5);
    assert.deepEqual(states(got), ['whole', 'part', 'none']);
    assert.deepEqual(got.groups[0]!.strokes, groups[0]!.strokes);
    same(got.groups[1]!.strokes, [[[0, 0], [2, 0]]]);
    assert.equal(got.groups[2]!.strokes.length, 0);
  });
  test('an image group\'s length is its widths times its em', () => {
    /* 0.5 widths at 20 ems is 10 ems, the same as the em group after it. */
    const groups = [image(20, stroke([[0, 0], [0.5, 0]])), em(stroke([[0, 0], [10, 0]]))];
    const early = sprayedTo(groups, 0.25);
    assert.deepEqual(states(early), ['part', 'none']);
    same(early.groups[0]!.strokes, [[[0, 0], [0.25, 0]]]);
    const late = sprayedTo(groups, 0.75);
    assert.deepEqual(states(late), ['whole', 'part']);
    same(late.groups[1]!.strokes, [[[0, 0], [5, 0]]]);
  });
  test('an image group with no em counts its widths as they are', () => {
    const groups = [image(undefined, stroke([[0, 0], [3, 0]])), em(stroke([[0, 0], [1, 0]]))];
    const got = sprayedTo(groups, 0.5);
    assert.deepEqual(states(got), ['part', 'none']);
    same(got.groups[0]!.strokes, [[[0, 0], [2, 0]]]);
  });
  test('a dot counts as DOT_EMS of path, and is there as it is once started', () => {
    assert.equal(DOT_EMS, 0.8);
    /* 0.8 for the dot and 3.2 for the line: 4 ems. */
    const group = em(stroke([[1, 1]]), stroke([[0, 0], [3.2, 0]]));
    same(sprayedTo([group], 0.1).groups[0]!.strokes, [[[1, 1]]]);
    same(sprayedTo([group], 0.6).groups[0]!.strokes, [[[1, 1]], [[0, 0], [1.6, 0]]]);
  });
  test('a dot not yet reached is absent', () => {
    const got = sprayedTo([em(stroke([[0, 0], [4, 0]]), stroke([[9, 9]]))], 0.5);
    same(got.groups[0]!.strokes, [[[0, 0], [2.4, 0]]]);
  });
  test('a line shorter than DOT_EMS counts as DOT_EMS', () => {
    /* 0.8 for the short line and 3.2 for the long one: 4 ems, so half is 1.2 ems into the long one. */
    const group = em(stroke([[0, 0], [0.2, 0]]), stroke([[0, 1], [3.2, 1]]));
    same(sprayedTo([group], 0.5).groups[0]!.strokes, [[[0, 0], [0.2, 0]], [[0, 1], [1.2, 1]]]);
  });
  test('a stroke shorter than DOT_EMS goes on evenly over its DOT_EMS', () => {
    /* 0.8 for the short line and 3.2 for the long one: 4 ems, so a share of 0.1 is half of the short one\'s. */
    const group = em(stroke([[0, 0], [0.2, 0]]), stroke([[0, 1], [3.2, 1]]));
    for (const [share, x] of [[0.05, 0.05], [0.1, 0.1], [0.15, 0.15]] as const) same(sprayedTo([group], share).groups[0]!.strokes, [[[0, 0], [x, 0]]]);
    /* The same along a bent one, and in an image group: 0.01 widths at 20 ems is 0.2 ems. */
    const bent = em(stroke([[0, 0], [0.1, 0], [0.1, 0.1]]), stroke([[0, 1], [3.2, 1]]));
    same(sprayedTo([bent], 0.05).groups[0]!.strokes, [[[0, 0], [0.05, 0]]]);
    same(sprayedTo([bent], 0.15).groups[0]!.strokes, [[[0, 0], [0.1, 0], [0.1, 0.05]]]);
    const small = image(20, stroke([[0, 0], [0.01, 0]]), stroke([[0, 1], [0.16, 1]]));
    same(sprayedTo([small], 0.1).groups[0]!.strokes, [[[0, 0], [0.005, 0]]]);
  });
  test('a group given no strokes is whole above a share of 0', () => {
    const line = em(stroke([[0, 0], [4, 0]]));
    assert.deepEqual(states(sprayedTo([em(), line], 0.5)), ['whole', 'part']);
    assert.deepEqual(states(sprayedTo([line, em()], 0.5)), ['part', 'whole']);
    for (const share of [0.01, 0.5, 1]) assert.deepEqual(states(sprayedTo([em(), image(20)], share)), ['whole', 'whole'], `${share}`);
    assert.deepEqual(states(sprayedTo([em(), line], 0)), ['none', 'none']);
  });
  test('a share that is not finite has no nozzle', () => {
    for (const share of [Number.NaN, Infinity, -Infinity]) assert.equal(sprayedTo(MIXED, share).nib, null, `${share}`);
  });
  test('the nozzle is at the last point of the last stroke given, with its can', () => {
    for (let i = 1; i < 40; i++) {
      const share = i / 40;
      const got = sprayedTo(MIXED, share);
      let group = -1;
      got.groups.forEach((g, k) => { if (g.strokes.length > 0) group = k; });
      const last = got.groups[group]!.strokes.at(-1)!;
      assert.ok(got.nib, `no nozzle at ${share}`);
      assert.equal(got.nib.group, group, `group at ${share}`);
      near(got.nib.at, last.points.at(-1)!);
      assert.equal(got.nib.can, last.can, `can at ${share}`);
    }
  });
  test('a larger share never gives fewer strokes or a shorter path', () => {
    const measure = (s: ReturnType<typeof sprayedTo>) => {
      let count = 0, length = 0;
      s.groups.forEach((g, k) => {
        const scale = MIXED[k]!.unit === 'image' ? MIXED[k]!.em ?? 1 : 1;
        for (const st of g.strokes) {
          count += 1;
          for (let i = 1; i < st.points.length; i++) length += scale * Math.hypot(st.points[i]![0] - st.points[i - 1]![0], st.points[i]![1] - st.points[i - 1]![1]);
        }
      });
      return { count, length };
    };
    let was = measure(sprayedTo(MIXED, 0));
    for (let i = 1; i <= 200; i++) {
      const next = measure(sprayedTo(MIXED, i / 200));
      assert.ok(next.count >= was.count, `fewer strokes at ${i / 200}`);
      assert.ok(next.length >= was.length - 1e-9, `a shorter path at ${i / 200}`);
      was = next;
    }
  });
  test('the input is left as it was', () => {
    const input = structuredClone(MIXED) as SprayGroup[];
    for (const share of [-1, 0, 0.05, 0.3, 0.5, 0.77, 0.99, 1, 2, Number.NaN]) sprayedTo(input, share);
    assert.deepEqual(input, MIXED);
  });
  test('no groups, or groups with no strokes, give no nozzle and do not throw', () => {
    for (const groups of [[], [em()], [em(), image(20)]] as SprayGroup[][]) {
      for (const share of [0, 0.5, 1]) {
        const got = sprayedTo(groups, share);
        assert.equal(got.nib, null);
        assert.equal(got.groups.length, groups.length);
      }
    }
  });
});

const d = (id: string, character: string | null = 'other') => ({ id, character });
const how = (watched: boolean, landed = false, own: string | null = 'me') => ({ watched, landed, own });
const seen = (a: Arrivals) => [...a.seen!].sort();
/** A wall read once, not as it landed: its drawings are seen and none is arriving. */
const read = (...ids: string[]) => readWall(NO_ARRIVALS, ids.map((id) => d(id)), how(true));
const draws = (...ids: string[]) => ids.map((id) => d(id));

describe('readWall', () => {
  test('the first read of a wall that did not just land sees every drawing and queues none', () => {
    assert.deepEqual(NO_ARRIVALS, { seen: null, queue: [] });
    for (const watched of [true, false]) {
      const got = readWall(NO_ARRIVALS, [d('a'), d('b', 'me'), d('c', null)], how(watched));
      assert.deepEqual(seen(got), ['a', 'b', 'c']);
      assert.deepEqual(got.queue, []);
    }
  });
  test('the first read of a landed, watched wall queues every drawing but the reader\'s own, oldest first', () => {
    const got = readWall(NO_ARRIVALS, [d('c'), d('mine', 'me'), d('a', null)], how(true, true));
    assert.deepEqual(seen(got), ['a', 'c', 'mine']);
    assert.deepEqual(got.queue, ['c', 'a']);
  });
  test('with no character of the reader\'s own, no drawing is left out', () => {
    const got = readWall(NO_ARRIVALS, [d('a'), d('b', null)], how(true, true, null));
    assert.deepEqual(got.queue, ['a', 'b']);
  });
  test('more than MOST_ARRIVING keeps the first and the newest two', () => {
    assert.equal(MOST_ARRIVING, 3);
    assert.equal(FRESH_MS, 2000);
    const got = readWall(NO_ARRIVALS, draws('a', 'b', 'c', 'd', 'e'), how(true, true));
    assert.deepEqual(got.queue, ['a', 'd', 'e']);
    assert.deepEqual(seen(got), ['a', 'b', 'c', 'd', 'e']);
  });
  test('a landed wall nobody watches queues nothing', () => {
    const got = readWall(NO_ARRIVALS, draws('a', 'b'), how(false, true));
    assert.deepEqual(seen(got), ['a', 'b']);
    assert.deepEqual(got.queue, []);
  });
  test('a later read queues the new drawings but the reader\'s own', () => {
    const got = readWall(read('a'), [d('a'), d('b'), d('mine', 'me'), d('c', null)], how(true));
    assert.deepEqual(seen(got), ['a', 'b', 'c', 'mine']);
    assert.deepEqual(got.queue, ['b', 'c']);
  });
  test('new drawings go after the queue, held to the first and the newest two', () => {
    const one = readWall(read('a'), draws('a', 'b'), how(true));
    const two = readWall(one, draws('a', 'b', 'c'), how(true));
    assert.deepEqual(two.queue, ['b', 'c']);
    const got = readWall(two, draws('a', 'b', 'c', 'd', 'e'), how(true));
    assert.deepEqual(got.queue, ['b', 'd', 'e']);
    assert.deepEqual(seen(got), ['a', 'b', 'c', 'd', 'e']);
  });
  test('a read of a wall nobody watches empties the queue and sees the new drawings', () => {
    const queued = readWall(read('a'), draws('a', 'b'), how(true));
    const got = readWall(queued, draws('a', 'b', 'c'), how(false));
    assert.deepEqual(seen(got), ['a', 'b', 'c']);
    assert.deepEqual(got.queue, []);
    const same = readWall(queued, draws('a', 'b'), how(false));
    assert.deepEqual(same.queue, []);
  });
  test('a drawing that was seen, left and came back is not queued', () => {
    const gone = readWall(read('a', 'b'), draws('a'), how(true));
    const back = readWall(gone, draws('a', 'b'), how(true));
    assert.deepEqual(seen(back), ['a', 'b']);
    assert.deepEqual(back.queue, []);
  });
  test('a queued drawing that leaves the wall leaves the queue and stays seen', () => {
    const queued = readWall(read('a'), draws('a', 'b', 'c'), how(true));
    const got = readWall(queued, draws('a', 'c'), how(true));
    assert.deepEqual(got.queue, ['c']);
    assert.deepEqual(seen(got), ['a', 'b', 'c']);
  });
  test('after the first read, landed changes nothing', () => {
    const still = readWall(read('a', 'b'), draws('a', 'b'), how(true, true));
    assert.deepEqual(still.queue, []);
    const got = readWall(read('a'), draws('a', 'b'), how(true, true));
    assert.deepEqual(got.queue, ['b']);
    assert.deepEqual(seen(got), ['a', 'b']);
  });
  test('a read that changes nothing returns the same object', () => {
    const quiet = read('a', 'b');
    for (const h of [how(true), how(false), how(true, true)]) assert.equal(readWall(quiet, draws('a', 'b'), h), quiet);
    const queued = readWall(read('a'), draws('a', 'b'), how(true));
    assert.equal(readWall(queued, draws('a', 'b'), how(true)), queued);
  });
});

describe('finished and putUp', () => {
  const three = () => readWall(read('a'), draws('a', 'b', 'c', 'd'), how(true));
  test('finished takes a drawing out of the queue wherever it is', () => {
    for (const [id, rest] of [['b', ['c', 'd']], ['c', ['b', 'd']], ['d', ['b', 'c']]] as const) {
      const was = three();
      const got = finished(was, id);
      assert.deepEqual(got.queue, rest);
      assert.deepEqual(seen(got), ['a', 'b', 'c', 'd']);
    }
  });
  test('finished of a drawing not in the queue returns the same object', () => {
    const was = three();
    assert.equal(finished(was, 'a'), was);
    assert.equal(finished(was, 'nothing'), was);
  });
  test('putUp empties the queue and keeps what was seen', () => {
    const got = putUp(three());
    assert.deepEqual(got.queue, []);
    assert.deepEqual(seen(got), ['a', 'b', 'c', 'd']);
  });
  test('putUp of an empty queue returns the same object', () => {
    const was = read('a');
    assert.equal(putUp(was), was);
    assert.equal(putUp(NO_ARRIVALS), NO_ARRIVALS);
  });
});
