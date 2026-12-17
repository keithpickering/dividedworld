/**
 * Acceptance, Task 1: summaries any reader can read (docs/plans/2026-12-11-lens-fit-and-about-plan.md). A summary speaks of "the card's
 * player" and "its player's own" posts, never to "you". It is read through the property, so a getter counts. A summary may be a
 * function of the instance's settings, so its numbers follow them (docs/plans/2026-12-17-card-info-plan.md); it is read under the
 * test world's settings.
 */
import { expect, test } from 'vitest';
import { testInstance } from '../../../engine/ui/test-world.tsx';
import { cardsUi } from './cards.ts';

const said = (summary: (typeof cardsUi)[number]['summary']): unknown => (typeof summary === 'function' ? summary(testInstance.settings) : summary);

test('[holds] every entry has a summary that is a string, or gives one under the settings', () => {
  expect(cardsUi.length).toBeGreaterThan(0);
  expect(cardsUi.filter((ui) => typeof said(ui.summary) !== 'string').map((ui) => ui.key)).toEqual([]);
});

test('[holds] every summary is non-empty', () => {
  expect(cardsUi.filter((ui) => { const s = said(ui.summary); return typeof s !== 'string' || s.trim() === ''; }).map((ui) => ui.key)).toEqual([]);
});

test('no summary has the word you, your, yours or yourself, in any letter case', () => {
  const second = /\b(?:you|your|yours|yourself)\b/iu;
  expect(cardsUi.filter((ui) => second.test(String(said(ui.summary) ?? ''))).map((ui) => `${ui.key}: ${String(said(ui.summary))}`)).toEqual([]);
});
