/**
 * Acceptance, Task 6: Time Machine's own words for going back to a moment (docs/plans/2026-12-22-time-machine-moments-plan.md).
 */
import { expect, test } from 'vitest';
import { ui } from './ui.ts';

test('the status says an earlier moment is showing', () => {
  expect(ui.status).toBe('Showing an earlier moment');
});

test('the effect says the words and every card as they looked then, that nothing cleaned is saved, and the rarity it stops', () => {
  /* The rarity is the card's own rule, which its summary states too. */
  const summary = typeof ui.summary === 'function' ? (ui.summary as () => string)() : ui.summary!;
  const upTo = /No card (\w+) or lower/u.exec(summary);
  expect(upTo, 'the summary names a rarity').not.toBeNull();
  expect((ui.effect as () => string)()).toBe(`Shows the post as it was at an earlier moment you pick: its words, and every card on it as it looked then. Nothing you clean is saved. While this card is active, no card ${upTo![1]} or lower can be played on it.`);
});
