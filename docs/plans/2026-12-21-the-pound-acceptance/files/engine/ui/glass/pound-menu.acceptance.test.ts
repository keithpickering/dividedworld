/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 14): the Pound in the menu, under Characters.
 * The third argument goes when the Pound opens (Task 16), so the call here is one that still reads right without it. Today's menu, with two arguments, is held by menu.acceptance.test.ts.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuEntries, menuPlace, type MenuNames } from './menu.ts';

const names = { market: 'Bazaar', vending: 'Vendo-Tron', trading: 'Swap Meet' };
/** The menu with the Pound in it, whether `menuEntries` takes a third argument or no longer needs it. */
const withPound = menuEntries as (names: MenuNames, admin: boolean, pound: true) => ReturnType<typeof menuEntries>;
/** Every tab a player has: [key, label, to]. */
const tabs = [['alerts', 'Alerts', '/alerts'], ['market', 'Bazaar', '/vending'], ['characters', 'Characters', '/characters'], ['season', 'Season', '/season'], ['log', 'My log', '/log'], ['guide', 'Guide', '/guide'], ['updates', 'Updates', '/updates'], ['settings', 'Settings', '/settings']];

test('with pound true, the characters tab is Characters with its two pages, and nothing else moves', () => {
  for (const admin of [false, true]) {
    const entries = withPound(names, admin, true);
    assert.deepEqual(entries.map((e) => [e.key, e.label, e.to]), admin ? [...tabs, ['admin', 'Admin', '/admin/queue']] : tabs);
    const tab = entries.find((e) => e.key === 'characters')!;
    assert.equal(tab.label, 'Characters');
    assert.equal(tab.to, '/characters');
    assert.deepEqual(tab.pages.map((p) => ({ key: p.key, label: p.label, to: p.to })), [
      { key: 'characters', label: 'My characters', to: '/characters' },
      { key: 'pound', label: 'The Pound', to: '/pound' },
    ]);
    assert.deepEqual(entries.filter((e) => e.pages.length > 0).map((e) => e.key), ['market', 'characters', 'guide']);
  }
});

test('the two pages have their places, and nothing under /pound but /pound', () => {
  const entries = withPound(names, false, true);
  const entry = entries.findIndex((e) => e.key === 'characters');
  for (const [path, page] of [['/characters', 0], ['/pound', 1], ['/characters/new', 0], ['/characters/edit', 0]] as const) {
    assert.deepEqual(menuPlace(entries, path), { entry, page }, path);
  }
  for (const path of ['/poundX', '/pound/x']) assert.equal(menuPlace(entries, path).entry, -1, path);
});
