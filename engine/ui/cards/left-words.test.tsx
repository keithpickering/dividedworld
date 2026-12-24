import { expect, test } from 'vitest';
import { leftWords } from './left-words.ts';

/* A play found on the target may be this one or another of the player's: whether it was there is not said, and the place is still named. */
test.each([
  [null, true, 'No answer came back for your Ink', 'What you filled in is kept. Look on Gloomba\'s post #1 first: that play may have landed.'],
  [null, false, 'No answer came back for your Ink', 'Look on Gloomba\'s post #1 first: that play may have landed.'],
  ['The server is out.', true, 'Your Ink may not have gone through', 'The server is out. What you filled in is kept. Look on Gloomba\'s post #1 first: that play may have landed.'],
])('a play found that may be another: why %s, kept %s', (why, kept, line, detail) => {
  expect(leftWords({ how: 'unanswered', looked: null, why }, 'Ink', 'Gloomba\'s post #1', true, kept)).toEqual({ line, detail });
});
