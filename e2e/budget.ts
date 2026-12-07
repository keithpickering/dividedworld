/**
 * Time budgets that fit the runner they run on (docs/plans/2026-12-06-deterministic-e2e-design.md, section 4; #1310, #1383).
 *
 * A wall-clock budget written in milliseconds read red on a slow shared runner (Hot Box's tile loop missed 8 ms by 0.1 ms; the forged-quotes SQL
 * missed 250 ms by 1 ms) and meant nothing on a fast one. So each budget is written as it was, its **nominal** figure, beside the **nominal** time of a
 * fixed reference workload on the machine where the budget was set (the date and the machine beside it). A test times the reference on the runner it is
 * on, between its measured runs, and judges against
 *
 *     nominal x max(1, reference / nominal reference)
 *
 * The budget is never tighter than its nominal figure (a faster runner gets no stricter judge, so a budget set on a fast machine does not fail a typical
 * one) and grows only as far as the runner is measurably slower. Past a slowdown of `TRIPWIRE_SLOWDOWN` the runner is too slow to judge: the test stops
 * with a message that begins `TRIPWIRE:` and says so, which is not a missed budget (the shape `MIN_LOOP_FRAMES` in e2e/effect-tiles.spec.ts already uses).
 * 2.5 keeps a budget's poison red: the 25 ms poisoned painter still misses the 8 ms budget scaled to 20 ms.
 *
 * The SQL suite's twin is `tests.test_budget` (supabase/tests/setup/fixtures.sql), the same formula over a `generate_series` aggregate.
 *
 * The reference in the browser is `referenceInPage`: a fixed piece of arithmetic on the page's thread, which a CPU throttle slows as it slows the page's own
 * work, so a budget judged at a throttle has its nominal reference measured at the same throttle. It was e2e/shine.spec.ts's `calibrate`.
 */

import type { Page } from '@playwright/test';

/** The slowdown past which the runner is too slow to judge a budget, as a multiple of the reference's nominal time. */
export const TRIPWIRE_SLOWDOWN = 2.5;

/**
 * The fixed workload, in the page: run it with `page.evaluate(referenceInPage)`, which returns its time in ms. It names nothing outside itself, since
 * Playwright sends its source to the page.
 */
export const referenceInPage = (): number => {
  const t0 = performance.now();
  let x = 0;
  for (let i = 0; i < 3e6; i++) x += Math.sqrt(i) * Math.sin(i);
  (window as { __kbSink?: number }).__kbSink = x;
  return performance.now() - t0;
};

/**
 * The reference's time in the page on the machine the e2e budgets were set, unthrottled, in ms: 84, the median of five runs on 2026-12-06 (three sets of five gave medians of
 * 83.6, 84.8 and 91.9), headless Chromium on an Intel Xeon at 2.30 GHz, 4 vCPUs, nothing else running. A budget set at a CPU throttle names its own nominal reference, measured
 * at that throttle (e2e/hot-box.spec.ts: 372 ms at 4x).
 */
export const REFERENCE_NOMINAL_MS = 84;

/** The median of the figures (the mean of the two in the middle for an even count). */
export function median(xs: readonly number[]): number {
  if (xs.length === 0) throw new Error('median of no figures');
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * One reference reading in a page: the median of `readings` runs of `referenceInPage` back to back, so that the moment a run of the page's own work has just ended (a tile
 * released, a frame still owed) does not decide it. The test keeps one reading at each point between its runs, and the budget is scaled by the median of those.
 */
export async function reference(page: Page, readings = 3): Promise<number> {
  const xs: number[] = [];
  for (let i = 0; i < readings; i += 1) xs.push(await page.evaluate(referenceInPage));
  return median(xs);
}

/** How many times slower than its nominal time the reference ran, never under 1 (the floor). */
export const slowdown = (measured: number, nominalReference: number): number => Math.max(1, measured / nominalReference);

/**
 * The live budget: `nominal` scaled by how much slower the reference ran than `nominalReference`, in the unit of `nominal`. Throws a message beginning
 * `TRIPWIRE:` past `TRIPWIRE_SLOWDOWN`, and says what was measured against what.
 */
export function scaledBudget(nominal: number, nominalReference: number, measured: number): number {
  if (![nominal, nominalReference, measured].every((x) => Number.isFinite(x) && x > 0)) throw new Error(`a budget needs positive figures: nominal ${nominal}, nominal reference ${nominalReference}, measured ${measured}`);
  const by = slowdown(measured, nominalReference);
  if (by > TRIPWIRE_SLOWDOWN) {
    throw new Error(`TRIPWIRE: the reference workload took ${measured.toFixed(1)} ms against a nominal ${nominalReference} ms, ${by.toFixed(2)} times slower, past ${TRIPWIRE_SLOWDOWN}: this runner is too slow to judge a ${nominal} ms budget, which is not a miss of it`);
  }
  return nominal * by;
}

/** The live budget from every reference the test has timed so far: their median, so one reading in a noisy moment does not decide it. */
export const budgetFrom = (nominal: number, nominalReference: number, references: readonly number[]): number => scaledBudget(nominal, nominalReference, median(references));
