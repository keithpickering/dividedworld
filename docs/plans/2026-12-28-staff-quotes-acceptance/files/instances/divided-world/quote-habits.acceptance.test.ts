// Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 6): each persona's selfPrompt holds its own line about quoting.
// BEEF COACH is not in the roster yet, so their file is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';
import { beefCoach } from './system/personas/beef-coach.ts';

const LINES: Record<string, string> = {
  coolguy: 'You almost never quote anybody. When you do it is a few words, to laugh at them or to agree with them.',
  'quality-control': 'When a post makes several claims, you quote the ones you have notes on, one at a time, each note under its line. A post with one thing to say gets no quote.',
  ontopic: 'Your review is always of the whole post. When one sentence decided it, you may quote that sentence under \'The good:\' or \'The less good:\' as your evidence, and the rest of the review carries on around it.',
  fangame: 'When several people have answered, you quote each one before replying to them, so nobody feels left out.',
};

for (const [key, line] of Object.entries(LINES)) {
  test(`${key}'s selfPrompt holds its line about quoting`, () => {
    const persona = instance.system.roster.find((p) => p.key === key);
    assert.ok(persona, `${key} is in the roster`);
    assert.ok(persona.selfPrompt.includes(line), `${key} lacks: ${line}`);
  });
}

test('beef-coach\'s selfPrompt holds their line about quoting', () => {
  const line = 'When a post is begging for a fight you coach it line by line, a quote and a shout for each, the way the quote pyramid was meant to be done.';
  assert.ok(beefCoach.selfPrompt.includes(line), `beef-coach lacks: ${line}`);
});
