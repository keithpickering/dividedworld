import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markPress, navClicks, pressMarked } from './nav-click.ts';
import type { MoveStart } from '../router.tsx';

const at = (path: string) => ({ path, query: new URLSearchParams(), hash: '', popped: false, state: null });
const move = (over: Partial<MoveStart> & { readonly to: string }, from = '/t/4'): MoveStart => ({ from: at(from), by: 'navigate', replace: false, afterAccountChange: false, ...over });

test('isGlass is asked of the path moved from and of the path moved to, once each, with no query or fragment', () => {
  const asked: string[] = [];
  navClicks(move({ to: '/characters?tab=2#x' }, '/t/4'), (p) => { asked.push(p); return false; });
  assert.deepEqual(asked, ['/t/4', '/characters']);
});
test('a fragment alone, or a query alone, is cut off the path moved to', () => {
  const asked: string[] = [];
  navClicks(move({ to: '/a#b?c' }), (p) => { asked.push(p); return false; });
  navClicks(move({ to: '/a?b#c' }), (p) => { asked.push(p); return false; });
  assert.deepEqual(asked.filter((p) => p.startsWith('/a')), ['/a', '/a']);
});
test('a back or a forward that replaces is still a click: replace silences a navigate alone', () => {
  for (const by of ['back', 'forward', 'reload'] as const) assert.equal(navClicks(move({ to: '/b/general', by, replace: true }), () => false), true);
  assert.equal(navClicks(move({ to: '/b/general', by: 'navigate', replace: true }), () => false), false);
});
test('a move after an account change is silent whatever started it', () => {
  for (const by of ['navigate', 'back', 'forward', 'reload'] as const) assert.equal(navClicks(move({ to: '/', by, afterAccountChange: true }), () => false), false);
});
test('a page that is glass at either end is silent', () => {
  const glass = (p: string) => p === '/log';
  assert.equal(navClicks(move({ to: '/log' }), glass), false);
  assert.equal(navClicks(move({ to: '/b/x' }, '/log'), glass), false);
  assert.equal(navClicks(move({ to: '/b/x' }, '/t/4'), glass), true);
});
test('a move a press already clicked is silent', () => {
  assert.equal(navClicks(move({ to: '/b/general' }), () => false), true);
  assert.equal(navClicks(move({ to: '/b/general', clicked: true }), () => false), false);
});
test('a press is marked for the rest of its task, and no longer', async () => {
  assert.equal(pressMarked(), false);
  markPress();
  assert.equal(pressMarked(), true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(pressMarked(), false);
});
