import { expect, test } from 'vitest';
import { didNot, full, leftWords, noAnswer } from './left-words.ts';

/* What the notice looks like goes with what it says: `outcome` is Toasts.tsx's, and the icon and the ink follow it. */
const SAFE = "Playing it again is safe: it won't go through twice.";
test.each([
  ['unknown', { how: 'unanswered' } as const, true, 'No answer came back for your Ink', `What you filled in is kept. ${SAFE}`],
  ['unknown', { how: 'unanswered' } as const, false, 'No answer came back for your Ink', SAFE],
  ['unknown', { how: 'unanswered', why: 'The server is out.' } as const, true, 'No answer came back for your Ink', 'The server is out. What you filled in is kept.'],
  ['worked', { how: 'landed' } as const, true, 'Your Ink went through', 'What you filled in is kept.'],
  ['worked', { how: 'landed' } as const, false, 'Your Ink went through', ''],
  ['didNot', { how: 'nothing' } as const, true, "Your Ink didn't go through", 'What you filled in is kept.'],
  ['didNot', { how: 'nothing' } as const, false, "Your Ink didn't go through", ''],
  ['didNot', { how: 'refused', why: 'The server says no.' } as const, false, "Your Ink didn't go through", 'You still have the card. The server says no.'],
  ['didNot', { how: 'caught' } as const, false, 'Your Ink was caught by a trap', 'It did nothing, and it cost you the card. Your reply was not posted.'],
])('it looks %s: what a notice says of %o, words kept %s', (outcome, failure, kept, line, detail) => {
  expect(leftWords(failure, 'Ink', true, kept)).toEqual({ outcome, line, detail });
});

test.each([
  [noAnswer('Ink'), 'No answer came back for your Ink.'],
  [noAnswer('Whoops!'), 'No answer came back for your Whoops!'],
  [didNot('Whoops!'), "Your Whoops! didn't go through."],
])('%s, as a sentence', (line, said) => { expect(full(line)).toBe(said); });
