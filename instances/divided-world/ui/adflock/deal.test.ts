/**
 * The deal (deal.ts, pure; docs/plans/2026-11-27-season-two-cards-plan.md, Task 11): a hand of ads that covers the share asked of the words' box, at most `most` of them, one to each
 * jittered cell of a grid over the words, every window inside the layer (the row plus its overhang). A fixed random makes a load repeatable here; the effect gives it a new one on
 * each mount.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADS } from './ads.ts';
import { clampTo, deal, scatter, sizeOf, type Box } from './deal.ts';
import { seeded } from '../seeded.ts';

/* A wide row (988 px, the postbit's 150 beside the words) and a phone-width one (340 px, the postbit above the words), each with the overhang's 14 px all round. */
const WIDE = { layer: { width: 1016, height: 420 }, words: { left: 14 + 150, top: 14, width: 838, height: 392 } satisfies Box };
const NARROW = { layer: { width: 368, height: 620 }, words: { left: 14, top: 14 + 90, width: 340, height: 506 } satisfies Box };
const SETTINGS = { cover: 1.1, most: 9 };

/** The share of the words' box some window covers, sampled on a 6 px grid. */
function union(words: Box, wins: readonly { x: number; y: number; w: number; h: number }[]): number {
  let hit = 0, all = 0;
  for (let y = words.top + 3; y < words.top + words.height; y += 6) for (let x = words.left + 3; x < words.left + words.width; x += 6) {
    all++;
    if (wins.some((w) => x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h)) hit++;
  }
  return hit / all;
}

for (const [name, { layer, words }] of [['a wide row', WIDE], ['a narrow row', NARROW]] as const) {
  test(`${name}: the hand's windows add up to the share asked of the words' box, or the hand is as many as may be dealt`, () => {
    for (let seed = 1; seed <= 25; seed++) {
      const wins = deal(ADS, words, layer, SETTINGS, seeded(`s${seed}`));
      const area = wins.reduce((n, w) => n + w.w * w.h, 0);
      assert.ok(wins.length > 0);
      assert.ok(area >= words.width * words.height * SETTINGS.cover || wins.length === Math.min(SETTINGS.most, ADS.length), `seed ${seed}`);
    }
  });

  test(`${name}: the windows are spread one to each cell, so they cover the words rather than pile up`, () => {
    const shares = Array.from({ length: 25 }, (_, i) => union(words, deal(ADS, words, layer, SETTINGS, seeded(`s${i}`))));
    assert.ok(Math.min(...shares) > 0.5, `least ${Math.min(...shares)}`);
  });

  test(`${name}: never more than most, and none inside the layer is lost: every window is wholly inside it`, () => {
    for (const most of [2, 3, 9, 16]) for (let seed = 1; seed <= 25; seed++) {
      const wins = deal(ADS, words, layer, { cover: 1.6, most }, seeded(`m${seed}`));
      assert.ok(wins.length <= most);
      for (const w of wins) {
        assert.ok(w.x >= 0);
        assert.ok(w.y >= 0);
        assert.ok(w.x + w.w <= layer.width);
        assert.ok(w.y + w.h <= layer.height);
      }
    }
  });

  test(`${name}: a window made later (a spawn) is inside the layer too`, () => {
    for (let seed = 1; seed <= 25; seed++) {
      const w = scatter(ADS[seed % ADS.length]!, words, layer, seeded(`p${seed}`));
      assert.ok(w.x >= 0);
      assert.ok(w.y >= 0);
      assert.ok(w.x + w.w <= layer.width);
      assert.ok(w.y + w.h <= layer.height);
    }
  });
}

test('a fixed random makes the same deal, and another random another', () => {
  const key = (r: () => number) => deal(ADS, WIDE.words, WIDE.layer, SETTINGS, r).map((w) => `${w.ad.key}@${Math.round(w.x)},${Math.round(w.y)}`).join(' ');
  assert.equal(key(seeded('a')), key(seeded('a')));
  assert.notEqual(key(seeded('a')), key(seeded('b')));
});

test('a window is never wider than its layer leaves room for', () => {
  assert.equal(sizeOf(ADS[0]!, 1016).w, 250);
  assert.equal(sizeOf(ADS[0]!, 200).w, 192);
});

test('clampTo keeps a window inside the layer, and a window taller than the layer at its top', () => {
  const layer = { width: 300, height: 200 };
  assert.deepEqual(clampTo(layer, { x: -40, y: -5, w: 100, h: 80 }), { x: 0, y: 0 });
  assert.deepEqual(clampTo(layer, { x: 290, y: 190, w: 100, h: 80 }), { x: 200, y: 120 });
  assert.deepEqual(clampTo(layer, { x: 50, y: 30, w: 100, h: 80 }), { x: 50, y: 30 });
  assert.deepEqual(clampTo(layer, { x: 10, y: 50, w: 100, h: 260 }), { x: 10, y: 0 });
});

test('no ads deal nothing', () => {
  assert.deepEqual(deal([], WIDE.words, WIDE.layer, SETTINGS, seeded('x')), []);
});

test('a words box with no area (nothing laid out) has nothing to cover and deals nothing', () => {
  assert.deepEqual(deal(ADS, { left: 0, top: 0, width: 0, height: 0 }, { width: 0, height: 0 }, SETTINGS, seeded('x')), []);
});

/* The ORIGIN box of a three-line post: an area 192 px tall, with no overhang. A window of any look is dealt inside it, none taller than the layer, so no call to action is clipped away at its bottom border. */
test('a short layer (192 px, the ORIGIN box of a three-line post): every window is dealt inside it, and no window is taller than it', () => {
  const layer = { width: 965, height: 192 };
  const words = { left: 0, top: 0, width: 965, height: 192 } satisfies Box;
  for (let seed = 1; seed <= 25; seed++) {
    for (const w of deal(ADS, words, layer, SETTINGS, seeded(`short${seed}`))) {
      assert.ok(w.h <= layer.height, `seed ${seed}: ${w.ad.key} is ${w.h} tall`);
      assert.ok(w.y >= 0 && w.y + w.h <= layer.height, `seed ${seed}: ${w.ad.key} stands at ${w.y} to ${w.y + w.h}`);
      assert.ok(w.x >= 0 && w.x + w.w <= layer.width);
    }
  }
  assert.ok(sizeOf(ADS.find((a) => a.look === 'slick')!, 965, 192).h <= 192);
  for (const a of ADS) assert.equal(scatter(a, words, layer, seeded('s')).h <= 192, true);
});

test('a large ad is dealt as a 320 by 300 window, and a keygen ad of no size likewise', () => {
  const large = { ...ADS[0]!, key: 'big', size: 'large' as const };
  const keygen = { ...ADS[0]!, key: 'kg', look: 'keygen' as const };
  for (const a of [large, keygen]) {
    const [placed] = deal([a], WIDE.words, WIDE.layer, SETTINGS, seeded('large'));
    assert.deepEqual([placed!.w, placed!.h], [320, 300], a.key);
    assert.deepEqual(scatter(a, WIDE.words, WIDE.layer, seeded('s')).w, 320);
  }
  assert.deepEqual(sizeOf(large, 300, 200), { w: 292, h: 200 }, 'a large ad is cut to a narrow, short layer as any is');
});
