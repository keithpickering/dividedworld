/** Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 2): the deal, which is the tower a post comes to and what is on it. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { adsOn, dealt, itemsOn, type Item, type Kinded } from './deal.ts';
import { climbs, platformsFor, tower, type Tower } from './tower.ts';
import { readsUp } from './words.ts';

const SEEDS = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const QUADRANTS = ['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'];
const KINDS: readonly Kinded[] = [
  ...QUADRANTS.flatMap((quadrant) => [1, 2, 3].map((n) => ({ key: `${quadrant}-${n}`, quadrant }))),
  { key: 'plain', quadrant: null },
];
const quadrantOf = (key: string) => KINDS.find((k) => k.key === key)!.quadrant;
const upward = (items: readonly Item[]) => [...items].sort((a, b) => a.platform - b.platform);

describe('dealt', () => {
  test('is a tower of as many platforms as the length comes to', () => {
    for (const length of [0, 440, 880, 2464]) assert.equal(dealt(5, length).platforms.length, platformsFor(length), `${length} characters`);
  });
  test('is a tower that both the bot and a reader in words get up', () => {
    for (const [seeds, length] of [[12, 880], [4, 2464]] as const) {
      for (const seed of SEEDS(seeds)) {
        const w = dealt(seed, length);
        assert.notEqual(climbs(w), null, `seed ${seed}, ${length}: the bot`);
        assert.notEqual(readsUp(w), null, `seed ${seed}, ${length}: in words`);
      }
    }
  });
  test('is equal for the same seed and length', () => {
    for (const seed of SEEDS(6)) assert.deepEqual(dealt(seed, 880), dealt(seed, 880), `seed ${seed}`);
  });
  test('is the seed\'s own tower where both answer for it', () => {
    let own = 0;
    for (const seed of SEEDS(12)) {
      const count = platformsFor(880);
      const w = tower(seed, count);
      if (climbs(w) === null || readsUp(w) === null) continue;
      own++;
      assert.deepEqual(dealt(seed, 880), tower(seed, count), `seed ${seed}`);
    }
    assert.ok(own > 0, 'some seed\'s own tower can be climbed both ways');
  });
});

describe('itemsOn', () => {
  test('puts one reaction on each platform but the first and the last', () => {
    for (const count of [12, 36]) {
      const items = itemsOn(tower(3, count), KINDS);
      assert.deepEqual(upward(items).map((i) => i.platform), Array.from({ length: count - 2 }, (_, i) => i + 1));
    }
  });
  test('holds one of each quadrant in each four from the bottom up', () => {
    for (const seed of SEEDS(12)) {
      const got = upward(itemsOn(tower(seed, 36), KINDS)).map((i) => quadrantOf(i.kind));
      assert.equal(got.length, 34);
      for (let at = 0; at + 4 <= got.length; at += 4) assert.deepEqual(got.slice(at, at + 4).sort(), [...QUADRANTS].sort(), `seed ${seed}, from the ${at + 1}th reaction`);
    }
  });
  test('never deals a kind with no quadrant, and passes over a quadrant with no kind', () => {
    const two: Kinded[] = [{ key: 'a', quadrant: 'calmPositive' }, { key: 'b', quadrant: 'boredNegative' }, { key: 'plain', quadrant: null }];
    const items = itemsOn(tower(3, 24), two);
    assert.equal(items.length, 22);
    assert.deepEqual([...new Set(items.map((i) => i.kind))].sort(), ['a', 'b']);
    assert.deepEqual(itemsOn(tower(3, 24), [{ key: 'plain', quadrant: null }]), []);
  });
  test('deals none where there are no kinds', () => {
    assert.deepEqual(itemsOn(tower(3, 24), []), []);
  });
  test('comes to every kind of every quadrant over 40 towers', () => {
    const met = new Set(SEEDS(40).flatMap((seed) => itemsOn(tower(seed, 36), KINDS).map((i) => i.kind)));
    assert.deepEqual([...met].sort(), KINDS.filter((k) => k.quadrant !== null).map((k) => k.key).sort());
  });
  test('stands each reaction on its platform, near its middle, and says which side it is on', () => {
    for (const seed of SEEDS(20)) {
      const w = tower(seed, 36);
      for (const i of itemsOn(w, KINDS)) {
        const p = w.platforms[i.platform]!;
        assert.ok(Math.abs(i.lx) <= 0.225 * p.w + 1e-9, `seed ${seed}: ${i.lx} across a width of ${p.w}`);
        assert.ok(Math.abs(i.lz) <= 0.27 * p.d + 1e-9, `seed ${seed}: ${i.lz} across a depth of ${p.d}`);
        assert.equal(i.near, i.lx < 0, `seed ${seed}, platform ${i.platform}`);
      }
    }
  });
  test('gives the same items for the same tower and kinds', () => {
    assert.deepEqual(itemsOn(tower(8, 30), KINDS), itemsOn(tower(8, 30), KINDS));
  });
});

describe('adsOn', () => {
  const ads = (w: Tower) => [...adsOn(w)].sort((a, b) => a.platform - b.platform);
  /** A platform's id, moved up to the next that is not a belt. */
  const offBelt = (w: Tower, id: number) => {
    while (w.platforms[id]?.kind === 'belt') id++;
    return id;
  };
  test('puts the first on the third or fourth platform and each after it three on, moved up past belts, never on the last, counting from 0', () => {
    let moved = 0;
    for (const count of [12, 36]) {
      for (const seed of SEEDS(60)) {
        const w = tower(seed, count);
        const got = ads(w);
        const first = got[0]?.platform;
        assert.ok(first === offBelt(w, 2) || first === offBelt(w, 3), `seed ${seed}, ${count}: the first is on platform ${first}`);
        const expected = [];
        for (let id = first; id < count - 1; id = offBelt(w, id + 3)) {
          expected.push(id);
          if (offBelt(w, id + 3) !== id + 3) moved++;
        }
        assert.deepEqual(got.map((ad) => ad.platform), expected, `seed ${seed}, ${count}`);
        assert.deepEqual(got.map((ad) => ad.n), expected.map((_, i) => i), `seed ${seed}, ${count}`);
      }
    }
    assert.ok(moved > 0, 'some tower had a belt in the way');
  });
  test('gives the same ads for the same tower, whether items were asked for first or not', () => {
    for (const seed of SEEDS(12)) {
      const alone = adsOn(tower(seed, 30));
      const w = tower(seed, 30);
      itemsOn(w, KINDS);
      assert.deepEqual(adsOn(w), alone, `seed ${seed}`);
      assert.deepEqual(adsOn(tower(seed, 30)), alone, `seed ${seed}`);
    }
  });
});
