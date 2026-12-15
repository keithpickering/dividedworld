/**
 * Acceptance (the Paper confetti plan, Task 4): what a press on a present does. The words the box speaks, how long a
 * denial shows, and which of ask, deny or nothing a press brings, for every state of the reader and the box.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/present-for-you/press.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASK, BOX_NAME, DENY_MS, onlyWords, pressOf, type Press } from './press.ts';

test('onlyWords names the author as given, in the denial sentence; the box speaks its constants', () => {
  assert.equal(onlyWords('Marigold'), 'Only Marigold can open this.');
  assert.equal(BOX_NAME, 'A present');
  assert.equal(DENY_MS, 450);
  assert.deepEqual({ ...ASK }, {
    title: 'OPEN IT?',
    words: 'Whatever is inside lands on this post or goes to you, and everyone can see what it was.',
    yes: 'Open it',
    no: 'Not yet',
  });
});

test('onlyWords uses the name as given: no trimming, no case change, no escaping', () => {
  for (const name of ['Mari gold', '  padded  ', 'ALLCAPS', 'lower', "O'Neil", '<b>x</b>', 'Ünï & Co.', '', 'a.b']) {
    assert.equal(onlyWords(name), `Only ${name} can open this.`);
  }
});

test('pressOf: a moment or History (not live) gives none, whoever acts and whatever the box is doing', () => {
  for (const acts of [true, false]) {
    for (const busy of [true, false]) {
      assert.equal(pressOf({ live: false, acts, busy }), 'none', `acts=${acts} busy=${busy}`);
    }
  }
});

test('pressOf: live and not the post\'s author gives deny, busy or not', () => {
  assert.equal(pressOf({ live: true, acts: false, busy: false }), 'deny');
  assert.equal(pressOf({ live: true, acts: false, busy: true }), 'deny');
});

test('pressOf: live, acting as the author: ask while the box is idle, none while its open is out or playing', () => {
  assert.equal(pressOf({ live: true, acts: true, busy: false }), 'ask');
  assert.equal(pressOf({ live: true, acts: true, busy: true }), 'none');
});

test('pressOf: the whole table, all eight states', () => {
  const table: readonly [boolean, boolean, boolean, Press][] = [
    [false, false, false, 'none'],
    [false, false, true, 'none'],
    [false, true, false, 'none'],
    [false, true, true, 'none'],
    [true, false, false, 'deny'],
    [true, false, true, 'deny'],
    [true, true, false, 'ask'],
    [true, true, true, 'none'],
  ];
  for (const [live, acts, busy, want] of table) {
    assert.equal(pressOf({ live, acts, busy }), want, `live=${live} acts=${acts} busy=${busy}`);
  }
});
