// Acceptance for Task 4 of docs/plans/2027-01-01-picture-descriptions-plan.md: the note a model reads holds the player's words for a picture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pictureNotes } from './pictures.ts';

const URL_A = 'https://x.example/a.png';
const note = (words?: string) => `[picture, which you cannot see: a.png from x.example${words === undefined ? '' : `. The player's own words for it: "${words}"`}]`;
const body = (value: string) => `[img=${value}]${URL_A}[/img]`;

test('6 the note gives the player\'s own words', () => {
  assert.equal(pictureNotes(`Look: ${body('my son')}!`), `Look: ${note('my son')}!`);
  assert.equal(pictureNotes(body('200x100')), note());
});

test('6 the words are cleaned as a name is', () => {
  assert.equal(pictureNotes(body('the "big" {one} “here”')), note("the 'big' (one) 'here'"));
  assert.equal(pictureNotes(body('a\t\t b\n\nc')), note('a b c'));
  assert.equal(pictureNotes(body('w'.repeat(100))), note('w'.repeat(100)));
});
