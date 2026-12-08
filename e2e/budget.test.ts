// @vitest-environment node
/**
 * The calibrated budget's self-test (e2e/budget.ts): the formula `nominal x max(1, reference / nominal reference)`, with the tripwire past 2.5.
 *
 * Four cases drive it: a reference equal to its nominal time gives the nominal budget; half of it (a faster runner) gives the nominal budget still (the
 * floor); twice gives twice; 2.6 times throws a message beginning `TRIPWIRE:` (the cap). Each poison is a helper with one of those taken out, and is run
 * through the same cases to see which it fails: a helper that scales without the floor fails the half case, and one without the cap fails the 2.6 case.
 * A check never red is not known to work, so the last two tests assert that each poison is named by the case that exists to catch it.
 */
import { describe, expect, test } from 'vitest';
import { budgetFrom, median, scaledBudget, slowdown, TRIPWIRE_SLOWDOWN } from './budget.ts';

type Budget = (nominal: number, nominalReference: number, measured: number) => number;
const NOMINAL = 8, REF = 100;

/** Every case a helper must hold, as the names of the ones it fails. */
function failures(f: Budget): string[] {
  const out: string[] = [];
  const holds = (name: string, ok: () => boolean) => { try { if (!ok()) out.push(name); } catch { out.push(name); } };
  holds('equal reference gives the nominal budget', () => f(NOMINAL, REF, REF) === NOMINAL);
  holds('half the reference gives the nominal budget (the floor)', () => f(NOMINAL, REF, REF / 2) === NOMINAL);
  holds('twice the reference gives twice the budget', () => f(NOMINAL, REF, REF * 2) === NOMINAL * 2);
  holds('2.6 times the reference throws a TRIPWIRE', () => {
    try { f(NOMINAL, REF, REF * 2.6); } catch (e) { return e instanceof Error && e.message.startsWith('TRIPWIRE:'); }
    return false;
  });
  return out;
}

/** The formula without the floor: a faster runner gets a tighter budget than the nominal one. */
const noFloor: Budget = (nominal, ref, measured) => {
  const by = measured / ref;
  if (by > TRIPWIRE_SLOWDOWN) throw new Error('TRIPWIRE: too slow');
  return nominal * by;
};
/** The formula without the cap: a runner as slow as any is given a budget to match, and is never told it is too slow to judge. */
const noCap: Budget = (nominal, ref, measured) => nominal * Math.max(1, measured / ref);

describe('the calibrated budget', () => {
  test('at a reference equal to the nominal one, the budget is the nominal budget', () => {
    expect(scaledBudget(NOMINAL, REF, REF)).toBe(NOMINAL);
  });
  test('at half the nominal reference (a faster runner), the budget is still the nominal budget: the floor', () => {
    expect(scaledBudget(NOMINAL, REF, REF / 2)).toBe(NOMINAL);
    expect(scaledBudget(NOMINAL, REF, 1)).toBe(NOMINAL);
  });
  test('at twice the nominal reference, the budget is twice the nominal one', () => {
    expect(scaledBudget(NOMINAL, REF, REF * 2)).toBe(NOMINAL * 2);
    expect(scaledBudget(NOMINAL, REF, REF * 1.25)).toBeCloseTo(NOMINAL * 1.25, 10);
  });
  test('at exactly the cap the budget is scaled, and past it the test stops with a TRIPWIRE that says the runner is too slow to judge', () => {
    expect(scaledBudget(NOMINAL, REF, REF * TRIPWIRE_SLOWDOWN)).toBe(NOMINAL * TRIPWIRE_SLOWDOWN);
    expect(() => scaledBudget(NOMINAL, REF, REF * 2.6)).toThrow(/^TRIPWIRE: .*too slow to judge/);
  });
  test('the real helper holds every case', () => {
    expect(failures(scaledBudget)).toEqual([]);
  });
  test('figures that cannot be a budget are refused, not scaled', () => {
    for (const [n, r, m] of [[0, REF, REF], [NOMINAL, 0, REF], [NOMINAL, REF, 0], [NOMINAL, REF, NaN]] as const) expect(() => scaledBudget(n, r, m)).toThrow(/positive figures/);
  });
  test('the slowdown never reads under 1', () => {
    expect(slowdown(50, 100)).toBe(1);
    expect(slowdown(150, 100)).toBe(1.5);
  });
  test('the median of the references taken decides the budget, so one noisy reading does not', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(budgetFrom(NOMINAL, REF, [100, 100, 300])).toBe(NOMINAL);
    expect(budgetFrom(NOMINAL, REF, [200, 200, 100])).toBe(NOMINAL * 2);
    expect(() => median([])).toThrow();
  });
  test('poison: a helper with no floor is named by the half case, and only that one', () => {
    expect(failures(noFloor)).toEqual(['half the reference gives the nominal budget (the floor)']);
  });
  test('poison: a helper with no cap is named by the 2.6 times case, and only that one', () => {
    expect(failures(noCap)).toEqual(['2.6 times the reference throws a TRIPWIRE']);
  });
});
