/** The spray-on's timing (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1); what the plan's table says of it is arrival.acceptance.test.ts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPRAY_MS, shareAt } from './arrival.ts';

test('a drawing goes on as the chosen mock does: a hand that eases in and out, the same from either end', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  /* The mock's curve at a quarter of the time: 0.6 of a squared ease and 0.4 of an even pace. */
  near(shareAt(SPRAY_MS / 4), 0.175);
  near(shareAt((3 * SPRAY_MS) / 4), 0.825);
  for (let ms = 0; ms <= SPRAY_MS; ms += 50) near(shareAt(ms) + shareAt(SPRAY_MS - ms), 1);
});
