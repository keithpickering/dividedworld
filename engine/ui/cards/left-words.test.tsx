import { expect, test } from 'vitest';
import { leftWords } from './left-words.ts';

const SAFE = "Playing it again is safe: it won't go through twice.";
test.each([
  [{ how: 'unanswered' } as const, true, 'No answer came back for your Ink', `What you filled in is kept. ${SAFE}`],
  [{ how: 'unanswered' } as const, false, 'No answer came back for your Ink', SAFE],
  [{ how: 'unanswered', why: 'The server is out.' } as const, true, 'No answer came back for your Ink', 'The server is out. What you filled in is kept.'],
  [{ how: 'landed' } as const, true, 'Your Ink went through', ''],
  [{ how: 'nothing' } as const, true, "Your Ink didn't go through", 'What you filled in is kept.'],
  [{ how: 'nothing' } as const, false, "Your Ink didn't go through", ''],
])('what a notice says of %o, words kept %s', (failure, kept, line, detail) => {
  expect(leftWords(failure, 'Ink', true, kept)).toEqual({ line, detail });
});
