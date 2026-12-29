/**
 * The cue replaces the callout (the effect-cues plan, Task 5), on the instance's side: which cards carry a cue, in what words and
 * with what gesture; no card carries a hint, and the first-card tip is gone; and instanceUiProblems refuses a cue that is empty,
 * over six words, or names a gesture the engine does not draw. The cue's look on the front door is e2e/cues.acceptance.spec.ts.
 */
import { describe, expect, test } from 'vitest';
import { instanceUi } from './index.ts';
import { instance } from '../index.ts';
import { instanceUiProblems } from '../../../engine/ui/tips/problems.ts';
import { TIP_KEYS } from '../../../engine/ui/tips/keys.ts';

const CUES: readonly (readonly [card: string, words: string, gesture: string])[] = [
  ['whoops', 'Scrub the goop!', 'scrub'],
  ['autocorrect', 'Peel the tape!', 'peel'],
  ['adflock', 'Close the ads!', 'tap'],
  ['hot-box', 'Part the smoke!', 'sweep'],
  ['its-curtains', 'Open the curtain!', 'tap'],
  ['below-the-fold', 'Unfold the post!', 'tap'],
  ['console-slog', 'Type it yourself!', 'type'],
  ['tune-it-out', 'Change the channel!', 'turn'],
  ['heads-will-roll', 'Catch an emoji!', 'catch'],
  ['graffiti', 'Tag the wall, or scrub it!', 'scrub'],
  ['cut-to-pieces', 'Put it back together!', 'catch'],
];

/** `instanceUi.cards` with one card's cue replaced, however it is wrong. */
const withCue = (key: string, cue: unknown) => ({ ...instanceUi, cards: instanceUi.cards.map((c) => (c.key === key ? { ...c, cue } : c)) }) as typeof instanceUi;
const cueOf = (card: unknown): { words: string; gesture: string } | undefined => (card as { cue?: { words: string; gesture: string } }).cue;

describe('which cards carry a cue', () => {
  test.each(CUES)('%s: "%s", drawn as %s', (key, words, gesture) => {
    const card = instanceUi.cards.find((c) => c.key === key);
    expect(card, `no CardUi for ${key}`).toBeDefined();
    expect(cueOf(card)).toEqual({ words, gesture });
  });

  test('no other card has a cue: the eleven above are the only ones', () => {
    const withCues = instanceUi.cards.filter((c) => cueOf(c) !== undefined).map((c) => c.key).sort();
    expect(withCues).toEqual(CUES.map(([key]) => key).sort());
  });

  test('no card has a hint key', () => {
    expect(instanceUi.cards.filter((c) => 'hint' in c).map((c) => c.key)).toEqual([]);
  });
});

describe('the first-card tip is gone', () => {
  test('TIP_KEYS does not hold it', () => {
    expect((TIP_KEYS as readonly string[]).includes('first-card')).toBe(false);
  });

  test('the instance has no words for it', () => {
    expect('first-card' in instanceUi.onboarding.tips).toBe(false);
  });
});

describe('instanceUiProblems and the cues', () => {
  test('[holds] the instance as it stands has none', () => {
    expect(instanceUiProblems(instanceUi, instance)).toEqual([]);
  });

  test('a cue with empty or blank words is refused', () => {
    for (const words of ['', '   ']) {
      expect(instanceUiProblems(withCue('whoops', { words, gesture: 'scrub' }), instance)).toContain('the card "whoops" has a cue with no words');
    }
  });

  test('a cue of more than six words is refused, saying how many', () => {
    expect(instanceUiProblems(withCue('autocorrect', { words: 'one two three four five six seven', gesture: 'peel' }), instance)).toContain('the card "autocorrect"\'s cue is 7 words, over the 6 a cue holds');
  });

  test('[holds] a cue of six words is not refused for its length', () => {
    const problems = instanceUiProblems(withCue('autocorrect', { words: 'one two three four five six', gesture: 'peel' }), instance);
    expect(problems.filter((p) => p.includes('words, over the 6'))).toEqual([]);
  });

  test('a gesture the engine does not draw is refused, by name', () => {
    expect(instanceUiProblems(withCue('adflock', { words: 'Close the ads!', gesture: 'wiggle' }), instance)).toContain('the card "adflock"\'s cue names the gesture "wiggle", which the engine does not draw');
  });
});
