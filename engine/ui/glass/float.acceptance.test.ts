import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { FLOAT_AT_REST, floatNudge, floatResting, floatStep, type FloatState, type FloatTuning } from './float.ts';
import { feelTokens } from './motion-tokens.ts';

/**
 * The floating bands' spring (docs/plans/2026-12-18-floating-bands-plan.md, Task 1). `float.ts` is the pure model: a scroll nudges the
 * offset by the distance scrolled up to a reach (a jump of more than a viewport's height nudges nothing), a spring steps it home, and each
 * feel carries its own tuning as a `float` token that an instance's override replaces whole. The tests run under plain node, so the model
 * imports nothing that is not a type. `FeelTokens` has no `float` on the base, so the token is read through a narrow cast.
 */
const t40: FloatTuning = { stiffness: 180, damping: 0.72, reach: 40 };
const VIEW = 900;
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

describe('floatNudge', () => {
  test('the page scrolled down by 7 holds the piece 7px below its slot', () => {
    assert.deepEqual(floatNudge({ offset: 0, velocity: 0 }, 7, t40, VIEW), { offset: 7, velocity: 0 });
  });
  test('the page scrolled up by 7 holds it 7px above', () => {
    assert.deepEqual(floatNudge({ offset: 0, velocity: 0 }, -7, t40, VIEW), { offset: -7, velocity: 0 });
  });
  test('the offset is clamped to the reach, down', () => {
    assert.equal(floatNudge({ offset: 35, velocity: 0 }, 30, t40, VIEW).offset, 40);
  });
  test('the offset is clamped to the reach, up', () => {
    assert.equal(floatNudge({ offset: -35, velocity: 0 }, -30, t40, VIEW).offset, -40);
  });
  test('a nudge leaves the velocity as it was', () => {
    assert.deepEqual(floatNudge({ offset: 3, velocity: 5 }, 10, t40, VIEW), { offset: 13, velocity: 5 });
  });
  test('a jump down (more than the view) nudges nothing', () => {
    assert.deepEqual(floatNudge({ offset: 3, velocity: 5 }, 901, t40, VIEW), { offset: 3, velocity: 5 });
  });
  test('a jump up (more than the view) nudges nothing', () => {
    assert.deepEqual(floatNudge({ offset: 3, velocity: 5 }, -901, t40, VIEW), { offset: 3, velocity: 5 });
  });
  test('exactly the view is a scroll, and is clamped', () => {
    assert.equal(floatNudge({ offset: 3, velocity: 5 }, 900, t40, VIEW).offset, 40);
  });
});

describe('floatStep', () => {
  const starts: FloatState[] = [{ offset: 0, velocity: 0 }, { offset: 12, velocity: 0 }, { offset: -30, velocity: 200 }, { offset: 40, velocity: -999 }];

  test('a stiffness of 0 is no float: at rest for any state and any time', () => {
    for (const s of starts) for (const ms of [0, 8, 16, 500]) {
      assert.deepEqual(floatStep(s, ms, { stiffness: 0, damping: 0.72, reach: 40 }), { offset: 0, velocity: 0 });
    }
  });
  test('no time passes, no state changes', () => {
    for (const s of starts) {
      const r = floatStep(s, 0, t40);
      near(r.offset, s.offset);
      near(r.velocity, s.velocity);
    }
  });
  test('one frame from 20px out is pulled toward home, moving home', () => {
    const r = floatStep({ offset: 20, velocity: 0 }, 16, t40);
    assert.ok(r.offset > 0 && r.offset < 20, `offset ${r.offset}`);
    assert.ok(r.velocity < 0, `velocity ${r.velocity}`);
  });
  test('a long frame stays within the reach', () => {
    assert.ok(Math.abs(floatStep({ offset: 40, velocity: 0 }, 500, t40).offset) <= 40);
  });
  test('a long frame is taken as at most 64ms', () => {
    assert.deepEqual(floatStep({ offset: 40, velocity: 0 }, 500, t40), floatStep({ offset: 40, velocity: 0 }, 64, t40));
  });
  test('the reach holds for any state within it, any time and any tuning', () => {
    const tunings: FloatTuning[] = [t40, { stiffness: 40, damping: 0.52, reach: 12 }, { stiffness: 5000, damping: 0.05, reach: 12 }, { stiffness: 160, damping: 0, reach: 3 }, { stiffness: 1, damping: 5, reach: 100 }];
    for (const t of tunings) for (const f of [-1, -0.4, 0, 0.7, 1]) for (const v of [-5000, 0, 5000]) for (const ms of [0, 1, 8, 16, 33, 64, 500]) {
      const r = floatStep({ offset: f * t.reach, velocity: v }, ms, t);
      assert.ok(Math.abs(r.offset) <= t.reach, `|${r.offset}| > ${t.reach} for ${JSON.stringify(t)} f ${f} v ${v} ms ${ms}`);
    }
  });
});

describe('floatResting', () => {
  test('close to home and slow is resting', () => assert.equal(floatResting({ offset: 0.04, velocity: 0.9 }), true));
  test('0.05px out is not resting', () => assert.equal(floatResting({ offset: 0.05, velocity: 0 }), false));
  test('a velocity of 1px a second is not resting', () => assert.equal(floatResting({ offset: 0, velocity: 1 }), false));
});

test('FLOAT_AT_REST is home with no velocity', () => {
  assert.deepEqual({ offset: FLOAT_AT_REST.offset, velocity: FLOAT_AT_REST.velocity }, { offset: 0, velocity: 0 });
});

describe('the feels carry the spring', () => {
  const floatOf = (t: unknown) => (t as { float?: FloatTuning }).float;

  /** From 12px out, 16ms a frame until resting: the sign changes of the offset, and the time taken. */
  function settle(t: FloatTuning): { crossings: number; ms: number } {
    let s: FloatState = { offset: 12, velocity: 0 };
    let crossings = 0;
    let ms = 0;
    for (; ms < 20_000 && !floatResting(s); ms += 16) {
      const next = floatStep(s, 16, t);
      if (Math.sign(next.offset) * Math.sign(s.offset) < 0) crossings++;
      s = next;
    }
    return { crossings, ms };
  }

  test('smooth is 40 / 0.52 / 12', () => {
    assert.deepEqual(floatOf(feelTokens('smooth')), { stiffness: 40, damping: 0.52, reach: 12 });
  });
  test('snappy is 160 / 0.52 / 12', () => {
    assert.deepEqual(floatOf(feelTokens('snappy')), { stiffness: 160, damping: 0.52, reach: 12 });
  });
  test('smooth swings home and past it at least twice, and rests within 2000ms', () => {
    const { crossings, ms } = settle(floatOf(feelTokens('smooth'))!);
    assert.ok(crossings >= 2, `${crossings} crossings`);
    assert.ok(ms <= 2000, `${ms}ms`);
  });
  test('snappy swings home and past it at least twice, and rests within 1000ms', () => {
    const { crossings, ms } = settle(floatOf(feelTokens('snappy'))!);
    assert.ok(crossings >= 2, `${crossings} crossings`);
    assert.ok(ms <= 1000, `${ms}ms`);
  });
  test('an instance\'s smooth override replaces the whole float, and leaves snappy its default', () => {
    const overrides = { smooth: { float: { stiffness: 90, damping: 0.6, reach: 20 } } };
    // `float` is not on `FeelTokens` on the base, so the override is typed as the glass motion's own shape through unknown.
    const o = overrides as unknown as Parameters<typeof feelTokens>[1];
    assert.deepEqual(floatOf(feelTokens('smooth', o)), { stiffness: 90, damping: 0.6, reach: 20 });
    assert.deepEqual(floatOf(feelTokens('snappy', o)), { stiffness: 160, damping: 0.52, reach: 12 });
  });
});
