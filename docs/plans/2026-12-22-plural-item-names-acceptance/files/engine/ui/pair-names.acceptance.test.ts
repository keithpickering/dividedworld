/**
 * Acceptance: docs/plans/2026-12-22-plural-item-names-plan.md, Task 1. A name spoken of as a pair: the article before it
 * (`withArticle`) and a Random Event's line filled with it (`eventWords`).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventWords, withArticle } from './copy-words.ts';

/** The line as a reader sees it: the parts around the name, joined with the name. */
const read = (line: string, item: string, pair?: boolean) => eventWords(line, item, pair).join(item);

for (const name of ['Shades', 'Orange Mittens', '3D Glasses']) {
  test(`with pair true, ${name} takes "a pair of"`, () => {
    assert.equal(withArticle(name, true), `a pair of ${name}`);
  });
}

test('[holds] with pair false or left out, the article is as before', () => {
  for (const [name, said] of [['Shades', 'a Shades'], ['Orange Mittens', 'an Orange Mittens'], ['3D Glasses', 'a 3D Glasses'], ['Headband', 'a Headband']] as const) {
    assert.equal(withArticle(name), said);
    assert.equal(withArticle(name, false), said);
  }
});

const REWRITTEN = [
  ['You find a {item} under a bench.', 'You find a pair of Shades under a bench.'],
  ['An {item} fell.', 'A pair of Shades fell.'],
  ['A {item}? Yes, a {item}.', 'A pair of Shades? Yes, a pair of Shades.'],
] as const;

for (const [line, reads] of REWRITTEN) {
  test(`with pair true, "${line}" reads "${reads}"`, () => {
    assert.equal(read(line, 'Shades', true), reads);
  });
}

const KEPT = [
  ['You find the {item}.', 'You find the Shades.'],
  ['You found {item}.', 'You found Shades.'],
  ['You find a loose {item}.', 'You find a loose Shades.'],
] as const;

for (const [line, reads] of KEPT) {
  test(`[holds] with pair true, "${line}" reads "${reads}"`, () => {
    assert.equal(read(line, 'Shades', true), reads);
  });
}

test('[holds] with pair false or left out, a line is filled as before', () => {
  for (const pair of [false, undefined]) {
    assert.equal(read('You find a {item} under a bench.', 'Shades', pair), 'You find a Shades under a bench.');
    assert.equal(read('An {item} fell.', 'Shades', pair), 'A Shades fell.');
    assert.equal(read('A {item} fell.', 'Orange Beanie', pair), 'An Orange Beanie fell.');
  }
});

test('[holds] with no item, the line is cut at {item} and nothing else changes', () => {
  for (const pair of [true, false, undefined]) {
    assert.deepEqual(eventWords('You find a {item} under a bench.', null, pair), ['You find a ', ' under a bench.']);
    assert.deepEqual(eventWords('You touched the statue.', null, pair), ['You touched the statue.']);
  }
});
