/**
 * What a press on a present does (press.ts): the builder's own cases beside the plan's. A press is settled by three facts on the reader's own screen and by nothing else.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onlyWords, pressOf } from './press.ts';

test('the author of a live box at rest is asked; while its open is out or playing a press does nothing', () => {
  assert.equal(pressOf({ live: true, acts: true, busy: false }), 'ask');
  assert.equal(pressOf({ live: true, acts: true, busy: true }), 'none');
});

test('anyone else pressing a live box is denied, and a box that is not live answers no one', () => {
  assert.equal(pressOf({ live: true, acts: false, busy: false }), 'deny');
  assert.equal(pressOf({ live: true, acts: false, busy: true }), 'deny');
  assert.equal(pressOf({ live: false, acts: true, busy: false }), 'none');
  assert.equal(pressOf({ live: false, acts: false, busy: false }), 'none');
});

test('the denial names the author as the post does', () => {
  assert.equal(onlyWords('Marigold'), 'Only Marigold can open this.');
  assert.equal(onlyWords('the Mayor '), 'Only the Mayor  can open this.');
});
