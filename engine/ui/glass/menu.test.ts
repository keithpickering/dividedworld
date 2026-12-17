/**
 * The menu bar's list, beyond the acceptance pack: every link lands on its own tab, and `menuPlace` answers with
 * indexes into the list it is handed, whatever order that list is in.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuEntries, menuPlace } from './menu.ts';
import type { MenuNames } from './menu.ts';

const names: MenuNames = { market: 'Bazaar', vending: 'Vendo-Tron', trading: 'Swap Meet' };

test('every tab\'s link lands on that tab, and every page\'s link on that page', () => {
  for (const admin of [false, true]) {
    const entries = menuEntries(names, admin);
    assert.equal(entries.length, admin ? 9 : 8);
    entries.forEach((e, i) => {
      assert.equal(menuPlace(entries, e.to).entry, i, e.key);
      e.pages.forEach((p, j) => assert.deepEqual(menuPlace(entries, p.to), { entry: i, page: j }, p.key));
    });
  }
});

test('a tab that groups pages holds two or more, and a tab that does not holds none', () => {
  for (const e of menuEntries(names, true)) assert.ok(e.pages.length === 0 || e.pages.length >= 2, e.key);
});

test('the list a player gets is not shared with the list an admin gets', () => {
  const player = menuEntries(names, false);
  const admin = menuEntries(names, true);
  assert.notEqual(player, admin);
  assert.notEqual(player[1], admin[1]);
  assert.equal(player.length, 8);
});

test('menuPlace answers with an index into the list it was given, in any order', () => {
  const entries = menuEntries(names, true);
  assert.equal(entries.length, 9);
  const reversed = [...entries].reverse();
  assert.deepEqual(menuPlace(reversed, '/alerts'), { entry: 8, page: -1 });
  assert.deepEqual(menuPlace(reversed, '/admin/x'), { entry: 0, page: -1 });
  assert.deepEqual(menuPlace(reversed, '/trading'), { entry: 7, page: 1 });
});

test('menuPlace reads a list that holds only the admin tab', () => {
  const only = menuEntries(names, true).filter((e) => e.key === 'admin');
  assert.equal(only.length, 1);
  assert.deepEqual(menuPlace(only, '/admin/queue'), { entry: 0, page: -1 });
  assert.deepEqual(menuPlace(only, '/alerts'), { entry: -1, page: -1 });
});

test('the Guide tab groups the Strategy Guide and the Cards page, and /guide/cards is the tab\'s second page', () => {
  const entries = menuEntries(names, false);
  const guide = entries.findIndex((e) => e.key === 'guide');
  assert.deepEqual(entries[guide]!.pages.map((p) => p.to), ['/guide', '/guide/cards']);
  assert.equal(entries[guide]!.to, '/guide');
  assert.deepEqual(menuPlace(entries, '/guide'), { entry: guide, page: 0 });
  assert.deepEqual(menuPlace(entries, '/guide/cards'), { entry: guide, page: 1 });
  assert.deepEqual(menuPlace(entries, '/guide/elsewhere'), { entry: -1, page: -1 });
});
