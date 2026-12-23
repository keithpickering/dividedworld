/**
 * Acceptance: docs/plans/2026-12-22-plural-item-names-plan.md, Task 2. It's Curtains' line in the log says the article
 * its fabric's name takes.
 */
import { describe, expect, test } from 'vitest';
import { ui } from './ui.ts';

describe('It\'s Curtains in the log', () => {
  test('an emerald curtain is "an Emerald curtain"', () => {
    expect(ui.logPlay!({ fabric: 'emerald' }, {})).toBe('It hung an Emerald curtain over the post.');
  });

  test('[holds] a red curtain is "a Red curtain"', () => {
    expect(ui.logPlay!({ fabric: 'red' }, {})).toBe('It hung a Red curtain over the post.');
  });
});
