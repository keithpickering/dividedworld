/**
 * The window toy plan, Task 2: `nextWindow` and `isAway`. The builder's own tests, written first: every state against
 * every event, `isAway`, and an unknown event refused by name.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAway, nextWindow, type WindowEvent, type WindowState } from './window-state.ts';

const MINIMIZE: WindowEvent = { type: 'minimize' };
const OPEN: WindowEvent = { type: 'open' };
const ARMED: WindowEvent = { type: 'armed' };
const MOVED: WindowEvent = { type: 'moved', closes: false };
const CLOSING: WindowEvent = { type: 'moved', closes: true };

const TABLE: ReadonlyArray<readonly [WindowState, WindowEvent, WindowState]> = [
  ['open', MINIMIZE, 'minimized'],
  ['open', OPEN, 'open'],
  ['open', ARMED, 'open'],
  ['open', MOVED, 'open'],
  ['open', CLOSING, 'closed'],
  ['minimized', MINIMIZE, 'minimized'],
  ['minimized', OPEN, 'open'],
  ['minimized', ARMED, 'open'],
  ['minimized', MOVED, 'open'],
  ['minimized', CLOSING, 'closed'],
  ['closed', MINIMIZE, 'closed'],
  ['closed', OPEN, 'open'],
  ['closed', ARMED, 'open'],
  ['closed', MOVED, 'open'],
  ['closed', CLOSING, 'closed'],
];

for (const [state, event, next] of TABLE) {
  test(`${state} + ${JSON.stringify(event)} is ${next}`, () => {
    assert.equal(nextWindow(state, event), next);
  });
}

test('only open is not away', () => {
  assert.deepEqual(
    (['open', 'minimized', 'closed'] as const).map(isAway),
    [false, true, true],
  );
});

test('an unknown event throws, naming its type, from every state', () => {
  for (const state of ['open', 'minimized', 'closed'] as const) {
    assert.throws(
      () => nextWindow(state, { type: 'maximize' } as unknown as WindowEvent),
      (e: unknown) => e instanceof Error && /\bmaximize\b/.test(e.message),
    );
  }
});
