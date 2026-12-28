/**
 * Acceptance (the press-and-landing-sounds plan, Task 3): a move told `clicked: true` never plays the board's click again, and a board press's
 * mark stands for the rest of the task that made it.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test engine/ui/frame/nav-click.press.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as nav from './nav-click.ts';
import { navClicks } from './nav-click.ts';
import type { MoveStart } from '../router.tsx';

type By = MoveStart['by'];

const at = (path: string) => ({ path, query: new URLSearchParams(), hash: '', popped: false, state: null });
const move = (by: By, from: string, to: string, replace = false, afterAccountChange = false): MoveStart => ({ from: at(from), to, by, replace, afterAccountChange });
/* `clicked` is not on a move's type on the base: it is added to the object, and the type is held. */
const clicked = (s: MoveStart, c: boolean): MoveStart => Object.assign({}, s, { clicked: c });
const glassOf = (...paths: string[]) => (p: string) => paths.includes(p);

/* The names are reached through a cast: they do not exist on the base, and the test holds what they do once they do. */
const press = nav as unknown as { markPress: () => void; pressMarked: () => boolean };

interface Row { readonly by: By; readonly from: string; readonly to: string; readonly replace: boolean; readonly afterAccountChange: boolean; readonly glass: readonly string[]; readonly answer: boolean }
const ROWS: readonly Row[] = [
  { by: 'navigate', from: '/', to: '/b/general', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'navigate', from: '/t/4', to: '/t/4?page=2#post-31', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'navigate', from: '/t/4', to: '/t/4', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'navigate', from: '/t/4', to: '/characters', replace: false, afterAccountChange: false, glass: ['/characters'], answer: false },
  { by: 'navigate', from: '/characters', to: '/t/4', replace: false, afterAccountChange: false, glass: ['/characters'], answer: false },
  { by: 'navigate', from: '/t/4', to: '/t/4?page=3', replace: true, afterAccountChange: false, glass: [], answer: false },
  { by: 'navigate', from: '/', to: '/', replace: false, afterAccountChange: true, glass: [], answer: false },
  { by: 'back', from: '/t/4', to: '/b/general', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'forward', from: '/b/general', to: '/t/4', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'back', from: '/t/4', to: '/characters', replace: false, afterAccountChange: false, glass: ['/characters'], answer: false },
  { by: 'reload', from: '/t/4', to: '/t/4?page=2', replace: true, afterAccountChange: false, glass: [], answer: true },
  { by: 'reload', from: '/characters', to: '/characters', replace: true, afterAccountChange: false, glass: ['/characters'], answer: false },
];

for (const r of ROWS) {
  const s = move(r.by, r.from, r.to, r.replace, r.afterAccountChange);
  const words = `${r.by} from ${r.from} to ${r.to}${r.replace ? ' (replace)' : ''}${r.afterAccountChange ? ' (after an account change)' : ''}${r.glass.length ? ` with glass ${r.glass.join(', ')}` : ''}`;
  test(`[holds] ${words} is ${r.answer} with clicked absent`, () => {
    assert.equal(navClicks(s, glassOf(...r.glass)), r.answer);
  });
  test(`[holds] ${words} is ${r.answer} with clicked false`, () => {
    assert.equal(navClicks(clicked(s, false), glassOf(...r.glass)), r.answer);
  });
  test(`${r.answer ? '' : '[holds] '}${words} is false with clicked true`, () => {
    assert.equal(navClicks(clicked(s, true), glassOf(...r.glass)), false);
  });
}

test('a plain navigate between two non-glass pages clicks unless it was clicked', () => {
  const s = move('navigate', '/b/general', '/t/9');
  assert.equal(navClicks(s, () => false), true);
  assert.equal(navClicks(clicked(s, true), () => false), false);
});

/* The mark: the cases run in order, and each leaves the mark clear (it waits out its task) before the next. */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test('the press mark is not set at first', () => {
  assert.equal(typeof press.pressMarked, 'function', 'pressMarked is exported');
  assert.equal(press.pressMarked(), false);
});

test('after markPress it stands for the rest of the task, and is clear after a setTimeout of 0 has run', async () => {
  assert.equal(typeof press.markPress, 'function', 'markPress is exported');
  press.markPress();
  assert.equal(press.pressMarked(), true);
  await Promise.resolve();
  assert.equal(press.pressMarked(), true, 'still marked after a microtask');
  await nextTask();
  assert.equal(press.pressMarked(), false);
});

test('a second markPress in a later task marks again', async () => {
  press.markPress();
  assert.equal(press.pressMarked(), true);
  await nextTask();
  assert.equal(press.pressMarked(), false);
  press.markPress();
  assert.equal(press.pressMarked(), true);
  await nextTask();
  assert.equal(press.pressMarked(), false);
});

test('marking twice in one task is one mark', async () => {
  press.markPress();
  press.markPress();
  assert.equal(press.pressMarked(), true);
  await nextTask();
  assert.equal(press.pressMarked(), false);
});
