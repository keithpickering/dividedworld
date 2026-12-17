/**
 * Acceptance (the play landing plan, Task 1): the beats of a landing and the look a play lands with. Run under node's own runner:
 * `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  CASCADE_STEP_MS, FALL_MS, FLOOD_MS, HOLD_MS, LANDING_FRAMED_MS, RECEDE_LAG_MS, RECEDE_MS, SETTLE_CAP_MS, THROW_MS,
  landingBeats, landingLook, type LandingBeats, type LandingKind,
} from './landing-beats.ts';

const FIELDS = ['startAt', 'throwMs', 'hitAt', 'floodMs', 'shutAt', 'holdMs', 'openAt', 'fallMs', 'recedeAt', 'recedeMs', 'endsAt'] as const;
const row = (...n: number[]): LandingBeats => Object.fromEntries(FIELDS.map((f, i) => [f, n[i]])) as unknown as LandingBeats;

/* [kind, pace, index (undefined: none), the eleven fields in the spec's column order] */
const TABLE: readonly [LandingKind, number, number | undefined, LandingBeats][] = [
  ['cover', 1, undefined, row(0, 300, 300, 135, 435, 280, 715, 440, 768, 352, 1155)],
  ['cover', 1, 0, row(0, 300, 300, 135, 435, 280, 715, 440, 768, 352, 1155)],
  ['cover', 0.5, 0, row(0, 150, 150, 68, 218, 140, 358, 220, 385, 176, 578)],
  ['cover', 1, 2, row(180, 300, 480, 135, 615, 280, 895, 440, 948, 352, 1335)],
  ['cover', 0.5, 1, row(45, 150, 195, 68, 263, 140, 403, 220, 430, 176, 623)],
  ['tap', 1, 0, row(0, 300, 300, 0, 300, 280, 580, 440, 580, 0, 1020)],
  ['tap', 0.5, 0, row(0, 150, 150, 0, 150, 140, 290, 220, 290, 0, 510)],
  ['tap', 1, 3, row(270, 300, 570, 0, 570, 280, 850, 440, 850, 0, 1290)],
  ['cover', 0, 0, row(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)],
  ['tap', 0, 4, row(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)],
];

describe('landingBeats', () => {
  for (const [kind, pace, index, want] of TABLE) {
    test(`${kind} at pace ${pace}, index ${index ?? 'none'}, is the table's row`, () => {
      const got = index === undefined ? landingBeats(kind, pace) : landingBeats(kind, pace, index);
      assert.deepEqual({ ...got }, { ...want });
    });
  }

  test('rounds each duration by itself (a pace of 0.7)', () => {
    // 300*0.7=210, 135*0.7=94.5->95, 280*0.7=196, 440*0.7=308, 53*0.7=37.1->37, 352*0.7=246.4->246, 90*0.7=63
    const b = landingBeats('cover', 0.7, 2);
    assert.deepEqual({ ...b }, { ...row(126, 210, 336, 95, 431, 196, 627, 308, 664, 246, 935) });
    const t = landingBeats('tap', 0.7, 1);
    assert.deepEqual({ ...t }, { ...row(63, 210, 273, 0, 273, 196, 469, 308, 469, 0, 777) });
  });

  test('every duration is the rounded constant times the pace, and the constants are exactly the spec numbers', () => {
    assert.deepEqual([THROW_MS, FLOOD_MS, HOLD_MS, FALL_MS, RECEDE_LAG_MS, RECEDE_MS, CASCADE_STEP_MS, SETTLE_CAP_MS, LANDING_FRAMED_MS], [300, 135, 280, 440, 53, 352, 90, 600, 300]);
    const b = landingBeats('cover', 2, 1);
    assert.equal(b.throwMs, 2 * THROW_MS);
    assert.equal(b.floodMs, 2 * FLOOD_MS);
    assert.equal(b.holdMs, 2 * HOLD_MS);
    assert.equal(b.fallMs, 2 * FALL_MS);
    assert.equal(b.recedeMs, 2 * RECEDE_MS);
    assert.equal(b.startAt, 2 * CASCADE_STEP_MS);
    assert.equal(b.recedeAt - b.openAt, 2 * RECEDE_LAG_MS);
  });

  test('keeps its order, and every field is a whole number of at least 0, for every kind, pace and index', () => {
    for (const kind of ['cover', 'tap'] as const) {
      for (const pace of [0, 0.5, 0.7, 1, 2]) {
        for (let index = 0; index <= 5; index++) {
          const b = landingBeats(kind, pace, index);
          const at = `${kind} pace ${pace} index ${index}`;
          assert.ok(b.startAt <= b.hitAt && b.hitAt <= b.shutAt && b.shutAt <= b.openAt && b.openAt <= b.recedeAt, `${at}: times in order`);
          assert.ok(b.recedeAt + b.recedeMs <= b.endsAt, `${at}: the flood is gone by the end`);
          for (const f of FIELDS) assert.ok(Number.isInteger(b[f]) && b[f] >= 0, `${at}: ${f} is ${b[f]}`);
        }
      }
    }
  });
});

describe('landingLook', () => {
  const ALIGNMENTS = ['sweet', 'salty', 'pepperoni'] as const;

  test('a face-down play is a tap with the back and no flavor, whatever else and whatever its card', () => {
    const back = { kind: 'tap', face: 'back', flavor: null };
    for (const A of ALIGNMENTS) {
      assert.deepEqual({ ...landingLook({ faceDown: true }, { alignment: A, draws: true }) }, back);
      assert.deepEqual({ ...landingLook({ faceDown: true }, { alignment: A, draws: false }) }, back);
      assert.deepEqual({ ...landingLook({ faceDown: true, caught: 'x', untaken: true }, { alignment: A, draws: true }) }, back);
    }
    assert.deepEqual({ ...landingLook({ faceDown: true }, undefined) }, back);
  });

  test('a card this machine does not have is a tap with the back and no flavor', () => {
    const back = { kind: 'tap', face: 'back', flavor: null };
    assert.deepEqual({ ...landingLook({}, undefined) }, back);
    assert.deepEqual({ ...landingLook({ caught: 'x' }, undefined) }, back);
    assert.deepEqual({ ...landingLook({ untaken: true }, undefined) }, back);
  });

  test('a caught play taps with its own face and flavor, drawing or not', () => {
    for (const A of ALIGNMENTS) for (const draws of [true, false]) {
      assert.deepEqual({ ...landingLook({ caught: 'trap-1' }, { alignment: A, draws }) }, { kind: 'tap', face: 'card', flavor: A });
    }
  });

  test('an untaken play taps with its own face and flavor, drawing or not', () => {
    for (const A of ALIGNMENTS) for (const draws of [true, false]) {
      assert.deepEqual({ ...landingLook({ untaken: true }, { alignment: A, draws }) }, { kind: 'tap', face: 'card', flavor: A });
    }
  });

  test('a caught play that is also untaken still taps', () => {
    assert.deepEqual({ ...landingLook({ caught: 'x', untaken: true }, { alignment: 'salty', draws: true }) }, { kind: 'tap', face: 'card', flavor: 'salty' });
  });

  test('a card that draws nothing taps', () => {
    for (const A of ALIGNMENTS) assert.deepEqual({ ...landingLook({}, { alignment: A, draws: false }) }, { kind: 'tap', face: 'card', flavor: A });
  });

  test('a card that draws covers, in its own flavor', () => {
    for (const A of ALIGNMENTS) assert.deepEqual({ ...landingLook({}, { alignment: A, draws: true }) }, { kind: 'cover', face: 'card', flavor: A });
  });
});
