// The Boss owns up (docs/plans/2026-12-29-talk-before-opus-plan.md, Task 1): what the closing post's call is told.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closingPrompt } from './talk.ts';

const OWN_UP = 'Compare the talk with the moves that stand. Where a move goes against what the staff agreed, or against what you said in the talk yourself, say in the post that you went the other way, in your own voice. Never say that something the staff agreed on was done unless a move that stands does it.';

type Input = Parameters<typeof closingPrompt>[0];
const system = { offices: { boss: { premise: 'You run the board.', answerRules: 'Answer in words.' } } } as unknown as Input['system'];
const pronouns = { subject: 'they', object: 'them', possessive: 'their', possessivePronoun: 'theirs', reflexive: 'themselves', plural: true } as unknown as Input['pronouns'];
const input = (over: Partial<Input> = {}): Input => ({
  system,
  persona: { selfPrompt: 'You are the test Boss.' },
  pronouns,
  seats: [{ key: 'boss', name: 'Boss', office: 'boss', pronouns }, { key: 'mod', name: 'Mod', office: 'mod', pronouns }],
  turns: [{ staff: 'boss', body: 'Let us rename the board.', floor: 'settled', with: null }, { staff: 'mod', body: 'Agreed.', floor: 'settled', with: null }],
  moves: ['Renamed a board'],
  ...over,
});
const times = (text: string) => text.split(OWN_UP).length - 1;

test('the closing call\'s system holds the sentence on owning up, once', () => {
  assert.equal(times(closingPrompt(input()).system), 1);
});

test('it holds it once where no move stands, for a persona with an office line and an announcing voice', () => {
  const persona = { selfPrompt: 'You are the test Boss.', officeLines: { boss: 'You wear the hat.' }, announcing: 'Shout it.' };
  assert.equal(times(closingPrompt(input({ persona, moves: [] })).system), 1);
});
