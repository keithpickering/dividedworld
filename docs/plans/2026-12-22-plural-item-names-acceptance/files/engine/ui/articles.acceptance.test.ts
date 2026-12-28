/**
 * Acceptance: docs/plans/2026-12-22-plural-item-names-plan.md, Task 2. The article before a name suits how the name is
 * said, in `withArticle` and in the Lens's words.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withArticle } from './copy-words.ts';
import { cutByWords, pierceWords } from './cards/lens-words.ts';

for (const name of ['Honolulu Shirt', 'Unanimous Vote', 'Uranium Ring', 'USB Stick']) {
  test(`"a ${name}"`, () => {
    assert.equal(withArticle(name), `a ${name}`);
  });
}

test('[holds] names still said with a vowel keep "an"', () => {
  for (const name of ['Honorary Cap', 'Honest Mistake', 'Uninvited Guest', 'Umbrella Hat', 'Usher Cap']) assert.equal(withArticle(name), `an ${name}`);
});

test('a pierce on an Autocorrect says "an"', () => {
  assert.equal(pierceWords('Autocorrect'), 'Played on an Autocorrect');
});

test('a pierce on an Autocorrect past a Ward says "an"', () => {
  assert.equal(pierceWords('Autocorrect', 'Force Field'), 'Played on an Autocorrect, past Force Field');
});

test('[holds] a pierce on a Cheap Shot says "a"', () => {
  assert.equal(pierceWords('Cheap Shot'), 'Played on a Cheap Shot');
});

test('a play cut by an Overreaction says "an"', () => {
  assert.equal(cutByWords('Overreaction'), 'Ended early by an Overreaction');
});

test('[holds] a play cut by a Buzzkill says "a"', () => {
  assert.equal(cutByWords('Buzzkill'), 'Ended early by a Buzzkill');
});
