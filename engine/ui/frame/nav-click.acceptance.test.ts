/**
 * Acceptance (the board click plan, Task 1): the one rule that says which move the board started plays the board's
 * click. Every row of the spec's table, each of the four conditions alone, and that `isGlass` is asked of paths only.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test engine/ui/frame/nav-click.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navClicks } from './nav-click.ts';
import type { MoveStart } from '../router.tsx';

type By = MoveStart['by'];

const at = (path: string) => ({ path, query: new URLSearchParams(), hash: '', popped: false, state: null });
const move = (by: By, from: string, to: string, replace = false, afterAccountChange = false): MoveStart => ({ from: at(from), to, by, replace, afterAccountChange });
const glassOf = (...paths: string[]) => (p: string) => paths.includes(p);

interface Row { readonly by: By; readonly from: string; readonly to: string; readonly replace: boolean; readonly afterAccountChange: boolean; readonly glass: readonly string[]; readonly answer: boolean }
const ROWS: readonly Row[] = [
  { by: 'navigate', from: '/', to: '/b/general', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'navigate', from: '/t/4', to: '/t/4?page=2#post-31', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'navigate', from: '/t/4', to: '/t/4#post-3', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'navigate', from: '/t/4', to: '/t/4', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'navigate', from: '/t/4', to: '/characters', replace: false, afterAccountChange: false, glass: ['/characters'], answer: false },
  { by: 'navigate', from: '/t/4', to: '/characters?tab=2#x', replace: false, afterAccountChange: false, glass: ['/characters'], answer: false },
  { by: 'navigate', from: '/characters', to: '/t/4', replace: false, afterAccountChange: false, glass: ['/characters'], answer: false },
  { by: 'navigate', from: '/characters', to: '/log', replace: false, afterAccountChange: false, glass: ['/characters', '/log'], answer: false },
  { by: 'navigate', from: '/t/4', to: '/t/4?page=3', replace: true, afterAccountChange: false, glass: [], answer: false },
  { by: 'navigate', from: '/', to: '/', replace: false, afterAccountChange: true, glass: [], answer: false },
  { by: 'back', from: '/t/4', to: '/b/general', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'forward', from: '/b/general', to: '/t/4', replace: false, afterAccountChange: false, glass: [], answer: true },
  { by: 'back', from: '/t/4', to: '/characters', replace: false, afterAccountChange: false, glass: ['/characters'], answer: false },
  { by: 'back', from: '/characters', to: '/t/4', replace: false, afterAccountChange: false, glass: ['/characters'], answer: false },
  { by: 'reload', from: '/t/4', to: '/t/4?page=2', replace: true, afterAccountChange: false, glass: [], answer: true },
  { by: 'reload', from: '/characters', to: '/characters', replace: true, afterAccountChange: false, glass: ['/characters'], answer: false },
];

for (const r of ROWS) {
  test(`${r.by} from ${r.from} to ${r.to}${r.replace ? ' (replace)' : ''}${r.afterAccountChange ? ' (after an account change)' : ''}${r.glass.length ? ` with glass ${r.glass.join(', ')}` : ''} is ${r.answer}`, () => {
    assert.equal(navClicks(move(r.by, r.from, r.to, r.replace, r.afterAccountChange), glassOf(...r.glass)), r.answer);
  });
}

test('a plain navigate between two non-glass pages clicks', () => {
  assert.equal(navClicks(move('navigate', '/b/general', '/t/9'), () => false), true);
});

test('each condition alone silences the click: the page moved from being glass', () => {
  assert.equal(navClicks(move('navigate', '/log', '/b/general'), glassOf('/log')), false);
  assert.equal(navClicks(move('navigate', '/b/general', '/t/9'), glassOf('/log')), true);
});

test('each condition alone silences the click: the page moved to being glass, whatever its query or fragment', () => {
  assert.equal(navClicks(move('navigate', '/t/9', '/log?x=1#y'), glassOf('/log')), false);
  assert.equal(navClicks(move('navigate', '/t/9', '/log#y?x=1'), glassOf('/log')), false);
  assert.equal(navClicks(move('navigate', '/t/9', '/log#y'), glassOf('/log')), false);
  assert.equal(navClicks(move('navigate', '/t/9', '/b/general?x=1#y'), glassOf('/log')), true);
});

test('each condition alone silences the click: a navigate that replaces, but not a reload (always a replace), a back or a forward', () => {
  assert.equal(navClicks(move('navigate', '/b/general', '/t/9', true), () => false), false);
  assert.equal(navClicks(move('reload', '/t/9', '/t/9', true), () => false), true);
  assert.equal(navClicks(move('back', '/t/9', '/b/general', true), () => false), true);
  assert.equal(navClicks(move('forward', '/b/general', '/t/9', true), () => false), true);
});

test('each condition alone silences the click: a move after an account change, whichever way it was started', () => {
  assert.equal(navClicks(move('navigate', '/b/general', '/t/9', false, true), () => false), false);
  assert.equal(navClicks(move('reload', '/t/9', '/t/9', true, true), () => false), false);
  assert.equal(navClicks(move('back', '/t/9', '/b/general', false, true), () => false), false);
  assert.equal(navClicks(move('forward', '/b/general', '/t/9', false, true), () => false), false);
  assert.equal(navClicks(move('navigate', '/b/general', '/t/9', false, false), () => false), true);
});

test('isGlass is called with paths only: never with a ? or a # in its argument', () => {
  const asked: string[] = [];
  const isGlass = (p: string) => { asked.push(p); return false; };
  for (const r of ROWS) navClicks(move(r.by, r.from, r.to, r.replace, r.afterAccountChange), isGlass);
  for (const to of ['/t/4?page=2#post-31', '/t/4#post-3?x', '/log?a=1', '/log#frag', '/a?b#c', '/a#b?c']) navClicks(move('navigate', '/t/4', to), isGlass);
  assert.ok(asked.length > 0, 'isGlass is asked of at least one path');
  for (const p of asked) assert.doesNotMatch(p, /[?#]/, `isGlass(${JSON.stringify(p)})`);
});

test('isGlass is asked of the path moved from and of the path moved to, each up to its first ? or #', () => {
  const asked = new Set<string>();
  navClicks(move('navigate', '/t/4', '/characters?tab=2#x'), (p) => { asked.add(p); return false; });
  assert.ok(asked.has('/t/4'), 'the path moved from');
  assert.ok(asked.has('/characters'), 'the path moved to, without its query or fragment');
  const askedFragment = new Set<string>();
  navClicks(move('navigate', '/t/4', '/log#x?y'), (p) => { askedFragment.add(p); return false; });
  assert.ok(askedFragment.has('/log'), 'the path moved to, cut at the first # even when a ? follows');
});
