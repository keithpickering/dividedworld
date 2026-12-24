/**
 * Acceptance: the menu bar's tabs and where a path stands in them (docs/plans/2026-12-11-trading-post-look-plan.md,
 * Task 1). Written from the plan's Spec before the code; laid in unchanged by the build.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuEntries, menuPlace } from './menu.ts';
import type { MenuNames } from './menu.ts';

const names: MenuNames = { market: 'Bazaar', vending: 'Vendo-Tron', trading: 'Swap Meet' };

/** The tabs the spec lists, without the group's pages: [key, label, to]. */
const base: readonly (readonly [string, string, string])[] = [
  ['alerts', 'Alerts', '/alerts'],
  ['market', names.market, '/vending'],
  ['characters', 'Characters', '/characters'],
  ['season', 'Season', '/season'],
  ['log', 'My log', '/log'],
  ['guide', 'Guide', '/guide'],
  ['updates', 'Updates', '/updates'],
  ['settings', 'Settings', '/settings'],
];

test('menuEntries: a player gets eight tabs in order, with their keys, labels and links', () => {
  const entries = menuEntries(names, false);
  assert.equal(entries.length, 8);
  assert.deepEqual(entries.map((e) => [e.key, e.label, e.to]), base);
});

test('menuEntries: an admin gets nine tabs, the player\'s eight with the admin tab last', () => {
  const entries = menuEntries(names, true);
  assert.equal(entries.length, 9);
  assert.deepEqual(entries.map((e) => [e.key, e.label, e.to]), [...base, ['admin', 'Admin', '/admin/queue']]);
});

test('menuEntries: only the market, characters and guide tabs group pages, and every other tab has none', () => {
  const entries = menuEntries(names, true);
  assert.equal(entries.length, 9);
  for (const e of entries) {
    if (e.key === 'market' || e.key === 'characters' || e.key === 'guide') continue;
    assert.deepEqual(e.pages, [], `${e.key} has pages`);
  }
  assert.deepEqual(entries[2]?.pages, [
    { key: 'characters', label: 'My characters', to: '/characters' },
    { key: 'pound', label: 'The Pound', to: '/pound' },
  ]);
});

test('menuEntries: the market tab\'s pages are the vending and trading pages, named by the instance', () => {
  const market = menuEntries(names, false)[1];
  assert.ok(market, 'there is a second tab');
  assert.deepEqual(market.pages, [
    { key: 'vending', label: names.vending, to: '/vending' },
    { key: 'trading', label: names.trading, to: '/trading' },
  ]);
});

test('menuEntries: the instance\'s words reach the labels, whatever they are', () => {
  const other: MenuNames = { market: 'M', vending: 'V', trading: 'T' };
  const market = menuEntries(other, false)[1];
  assert.ok(market, 'there is a second tab');
  assert.equal(market.label, 'M');
  assert.deepEqual(market.pages.map((p) => p.label), ['V', 'T']);
});

test('menuEntries: a group links to its first page', () => {
  for (const admin of [false, true]) {
    const entries = menuEntries(names, admin);
    assert.ok(entries.length > 0);
    for (const e of entries) {
      if (e.pages.length > 0) assert.equal(e.to, e.pages[0]!.to, e.key);
    }
    assert.ok(entries.some((e) => e.pages.length >= 2), 'a tab groups two or more pages');
  }
});

test('menuEntries: keys are unique across the tabs, and across the pages of one tab', () => {
  for (const admin of [false, true]) {
    const entries = menuEntries(names, admin);
    assert.equal(entries.length, admin ? 9 : 8);
    const keys = entries.map((e) => e.key);
    assert.equal(new Set(keys).size, keys.length);
    for (const e of entries) {
      const pageKeys = e.pages.map((p) => p.key);
      assert.equal(new Set(pageKeys).size, pageKeys.length);
    }
  }
});

test('menuEntries: an admin\'s list is a player\'s list with the admin tab appended', () => {
  const player = menuEntries(names, false);
  const admin = menuEntries(names, true);
  assert.equal(player.length, 8);
  assert.equal(admin.length, 9);
  assert.deepEqual(admin.slice(0, 8), player);
  assert.equal(admin[8]?.key, 'admin');
  assert.ok(!player.some((e) => e.key === 'admin'));
});

test('menuEntries: each call returns a new, equal list', () => {
  for (const admin of [false, true]) {
    const a = menuEntries(names, admin);
    const b = menuEntries(names, admin);
    assert.ok(a.length > 0);
    assert.notEqual(a, b);
    assert.deepEqual(a, b);
    assert.notEqual(a[1], b[1]);
  }
});

test('menuEntries: a call does not change what an earlier call returned, whatever it is given', () => {
  const first = menuEntries(names, false);
  const snapshot = JSON.parse(JSON.stringify(first));
  menuEntries({ market: 'X', vending: 'Y', trading: 'Z' }, true);
  assert.equal(first.length, 8);
  assert.deepEqual(JSON.parse(JSON.stringify(first)), snapshot);
  assert.deepEqual(menuEntries(names, false), first);
});

const player = (): ReturnType<typeof menuEntries> => menuEntries(names, false);
const admin = (): ReturnType<typeof menuEntries> => menuEntries(names, true);

const table: readonly (readonly [string, boolean, string, number, number])[] = [
  ['player', false, '/alerts', 0, -1],
  ['player', false, '/vending', 1, 0],
  ['player', false, '/trading', 1, 1],
  ['player', false, '/characters/new', 2, 0],
  ['player', false, '/charactersX', -1, -1],
  ['player', false, '/invites', 7, -1],
  ['player', false, '/wardrobe', -1, -1],
  ['player', false, '/', -1, -1],
  ['player', false, '/admin/jobs', -1, -1],
  ['admin', true, '/admin/jobs', 8, -1],
  ['admin', true, '/admin/queue', 8, -1],
  ['admin', true, '/trading', 1, 1],
];

for (const [who, isAdmin, path, entry, page] of table) {
  test(`menuPlace: ${who} at ${path} is entry ${entry}, page ${page}`, () => {
    const entries = isAdmin ? admin() : player();
    assert.equal(entries.length, isAdmin ? 9 : 8);
    assert.deepEqual(menuPlace(entries, path), { entry, page });
  });
}

test('menuPlace: each tab\'s exact paths belong to it', () => {
  const entries = player();
  assert.equal(entries.length, 8);
  assert.deepEqual(menuPlace(entries, '/season'), { entry: 3, page: -1 });
  assert.deepEqual(menuPlace(entries, '/log'), { entry: 4, page: -1 });
  assert.deepEqual(menuPlace(entries, '/guide'), { entry: 5, page: 0 });
  assert.deepEqual(menuPlace(entries, '/guide/cards'), { entry: 5, page: 1 });
  assert.deepEqual(menuPlace(entries, '/updates'), { entry: 6, page: -1 });
  assert.deepEqual(menuPlace(entries, '/settings'), { entry: 7, page: -1 });
  assert.deepEqual(menuPlace(entries, '/characters'), { entry: 2, page: 0 });
});

test('menuPlace: a path under /characters/ belongs to the characters tab, however deep', () => {
  const entries = player();
  assert.equal(entries.length, 8);
  assert.deepEqual(menuPlace(entries, '/characters/abc/edit'), { entry: 2, page: 0 });
});

test('menuPlace: a path that only begins like a tab\'s does not belong to it', () => {
  const entries = admin();
  assert.equal(entries.length, 9);
  for (const path of ['/alertsX', '/alerts/x', '/vending/x', '/trading/x', '/seasons', '/logs', '/guides', '/updates/1', '/settings/x', '/invites/x', '/adminX', '/admin']) {
    assert.deepEqual(menuPlace(entries, path), { entry: -1, page: -1 }, path);
  }
});

test('menuPlace: the admin tab takes /admin/queue and anything under /admin/', () => {
  const entries = admin();
  assert.equal(entries.length, 9);
  assert.deepEqual(menuPlace(entries, '/admin/a/b'), { entry: 8, page: -1 });
});

test('menuPlace: it reads only the entries it is given, so a list without a tab never matches that tab\'s paths', () => {
  const entries = player();
  assert.equal(entries.length, 8);
  const noMarket = entries.filter((e) => e.key !== 'market');
  assert.equal(noMarket.length, 7);
  assert.deepEqual(menuPlace(noMarket, '/vending'), { entry: -1, page: -1 });
  assert.deepEqual(menuPlace(noMarket, '/alerts'), { entry: 0, page: -1 });
  assert.deepEqual(menuPlace(noMarket, '/characters'), { entry: 1, page: 0 });
});

test('menuPlace: an empty list holds nothing', () => {
  assert.deepEqual(menuPlace([], '/alerts'), { entry: -1, page: -1 });
});

test('menuPlace: it does not change the entries it reads', () => {
  const entries = admin();
  assert.equal(entries.length, 9);
  const snapshot = JSON.stringify(entries);
  menuPlace(entries, '/trading');
  assert.equal(JSON.stringify(entries), snapshot);
});
