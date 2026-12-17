/**
 * Acceptance, Task 1: summaries any reader can read (docs/plans/2026-12-11-lens-fit-and-about-plan.md). A summary speaks of "the card's
 * player" and "its player's own" posts, never to "you". It is read through the property, so a getter counts.
 */
import { expect, test } from 'vitest';
import { cardsUi } from './cards.ts';

test('[holds] every entry has a summary that is a string', () => {
  expect(cardsUi.length).toBeGreaterThan(0);
  expect(cardsUi.filter((ui) => typeof ui.summary !== 'string').map((ui) => ui.key)).toEqual([]);
});

test('[holds] every summary is non-empty', () => {
  expect(cardsUi.filter((ui) => typeof ui.summary !== 'string' || ui.summary.trim() === '').map((ui) => ui.key)).toEqual([]);
});

test('no summary has the word you, your, yours or yourself, in any letter case', () => {
  const second = /\b(?:you|your|yours|yourself)\b/iu;
  expect(cardsUi.filter((ui) => second.test(ui.summary ?? '')).map((ui) => `${ui.key}: ${ui.summary}`)).toEqual([]);
});
