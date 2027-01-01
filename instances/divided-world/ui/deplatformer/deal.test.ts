/** Deplatformer's deal, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 2). */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { adsOn, dealing, dealt, itemsOn, type Judge, type Kinded } from './deal.ts';
import { climbs, tower, type Tower } from './tower.ts';
import { readsUp } from './words.ts';

const SEEDS = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

function run<T>(going: Generator<void, T>): { value: T; slices: number } {
  let slices = 0;
  let at = going.next();
  for (; !at.done; at = going.next()) slices++;
  return { value: at.value, slices };
}
/** A judge that says what it is told to, try by try, and remembers the seeds it was shown. */
function judge(answer: (n: number) => number | null) {
  const seen: number[] = [];
  const says: Judge = function* (w: Tower) {
    seen.push(w.seed);
    return answer(seen.length);
  };
  return { seen, says };
}
const never = () => judge(() => null);
const always = () => judge(() => 1);

describe('dealing again', () => {
  test('is twenty tries, the seed\'s own first, and then the first again as slabs', () => {
    const first = never();
    const second = always();
    const got = run(dealing(5, 5000, [first.says, second.says])).value;
    assert.equal(first.seen.length, 20);
    assert.equal(first.seen[0], 5);
    assert.equal(new Set(first.seen).size, 20);
    for (const seed of first.seen) assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 2147483647, `${seed}`);
    assert.ok(first.seen.slice(1).some((seed) => seed > 1e9), 'the seeds are drawn from the whole range');
    assert.deepEqual(second.seen, [], 'the second judge is not asked once the first has said no');
    const own = tower(5, 36);
    for (const kind of ['spin', 'bridge', 'roll', 'tick'] as const) assert.ok(own.platforms.some((p) => p.kind === kind), kind);
    assert.deepEqual(got, {
      ...own,
      platforms: own.platforms.map(({ blocks: _blocks, pegs: _pegs, ...p }) => ({ ...p, kind: 'slab', d: 2.7, h: 0.7, w: p.kind === 'spin' ? 2.9 : p.w })),
    });
  });
  test('gives slabs that both judges get up', () => {
    for (const seed of SEEDS(40)) {
      const w = run(dealing(seed, 0, [never().says])).value;
      assert.notEqual(climbs(w), null, `seed ${seed}: the bot`);
      assert.notEqual(readsUp(w), null, `seed ${seed}: in words`);
    }
  });
  test('follows a no from either judge, to the same tower every time', () => {
    const nextSeeds = never();
    run(dealing(5, 0, [nextSeeds.says]));
    for (const which of [0, 1]) {
      const deal = () => {
        const judges = [always(), always()];
        judges[which] = judge((n) => (n === 1 ? null : 1));
        return run(dealing(5, 0, judges.map((j) => j.says))).value;
      };
      assert.deepEqual(deal(), tower(nextSeeds.seen[1]!, 12), `judge ${which}`);
      assert.deepEqual(deal(), deal());
    }
    const twice = judge((n) => (n < 3 ? null : 1));
    assert.deepEqual(run(dealing(5, 0, [twice.says])).value, tower(nextSeeds.seen[2]!, 12));
    assert.deepEqual(twice.seen, nextSeeds.seen.slice(0, 3));
  });
  test('deals other seeds to another seed', () => {
    const a = never();
    const b = never();
    run(dealing(5, 0, [a.says]));
    run(dealing(6, 0, [b.says]));
    assert.notDeepEqual(a.seen.slice(1), b.seen.slice(1));
  });
  test('runs in slices through both judges, and comes to what dealt does', () => {
    for (const seed of SEEDS(3)) {
      const got = run(dealing(seed, 880));
      assert.deepEqual(got.value, dealt(seed, 880), `seed ${seed}`);
      /* A climb takes some seconds of the bot's 120 steps a second, so there are many slices. */
      assert.ok(got.slices > 4, `${got.slices} slices`);
    }
  });
});

const QUADRANTS = ['a', 'b', 'c', 'd'];
const KINDS: readonly Kinded[] = QUADRANTS.flatMap((quadrant) => [1, 2, 3].map((n) => ({ key: `${quadrant}${n}`, quadrant })));

describe('items', () => {
  test('within a quadrant no kind is rarer', () => {
    for (const seed of SEEDS(10)) {
      const items = itemsOn(tower(seed, 36), KINDS);
      for (const q of QUADRANTS) {
        const counts = [1, 2, 3].map((n) => items.filter((i) => i.kind === `${q}${n}`).length);
        assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `seed ${seed}, ${q}: ${counts}`);
      }
    }
  });
  test('stand in two rows turn about, the near one first, and across the width', () => {
    const w = tower(3, 36);
    const items = itemsOn(w, KINDS);
    items.forEach((item, i) => {
      const p = w.platforms[item.platform]!;
      assert.equal(item.lz, (i % 2 ? 0.27 : -0.27) * p.d, `item ${i}`);
    });
    const across = items.map((item) => item.lx / w.platforms[item.platform]!.w);
    assert.ok(Math.min(...across) < -0.18 && Math.max(...across) > 0.18, `${Math.min(...across)} to ${Math.max(...across)}`);
  });
  test('differ from tower to tower, and each group of quadrants from the last', () => {
    const quadrants = (seed: number) => itemsOn(tower(seed, 36), KINDS).map((i) => i.kind[0]).join('');
    assert.notEqual(quadrants(1), quadrants(2));
    assert.ok(new Set(quadrants(1).match(/..../g)).size > 2, quadrants(1));
  });
  test('come in threes where three quadrants have a kind', () => {
    const got = itemsOn(tower(3, 36), KINDS.filter((k) => k.quadrant !== 'd')).map((i) => i.kind[0]!);
    for (let at = 0; at + 3 <= got.length; at += 3) assert.deepEqual(got.slice(at, at + 3).sort(), ['a', 'b', 'c']);
  });
});

describe('ads', () => {
  test('stand just along from the middle, and start on the third platform or the fourth', () => {
    const firsts = new Set<number>();
    for (const seed of SEEDS(40)) {
      const w = tower(seed, 12);
      const ads = adsOn(w);
      /* Only where the third has room does the first ad's place show which of the two was picked. */
      if (['slab', 'lift', 'slide', 'sink', 'spin'].includes(w.platforms[2]!.kind)) firsts.add(ads[0]!.platform);
      for (const ad of ads) assert.deepEqual([ad.lx, ad.lz], [0.08 * w.platforms[ad.platform]!.w, 0]);
    }
    assert.ok(firsts.has(2) && firsts.has(3), [...firsts].join());
  });
});
