/**
 * What the glass's menu bar holds: the one list of its tabs, in order, which the bar, the strip under a tab that groups
 * pages, the direction the bar's slide moves and the specs all read (the trading post look plan, Task 1). Pure: no
 * React and no import but types, so a spec can read the list without drawing it. The instance supplies the words for
 * the tabs the engine does not name itself; an admin's list is a player's list with the Admin tab appended.
 */

/** The instance's words for the tabs the engine does not name itself. */
export interface MenuNames { readonly market: string; readonly vending: string; readonly trading: string }

/** A page the menu reaches: `key` is the engine's name for it, `label` its words, `to` where its link goes. */
export interface MenuPage { readonly key: string; readonly label: string; readonly to: string }

/** A tab of the bar. `pages` is empty for a tab that is one page, and holds two or more for a tab that groups pages. */
export interface MenuEntry extends MenuPage { readonly pages: readonly MenuPage[] }

function single(key: string, label: string, to: string): MenuEntry {
  return { key, label, to, pages: [] };
}

/**
 * The bar's tabs in order, for a player (`admin` false) or an admin (`admin` true). The characters tab is Characters and groups two pages, as Market and Guide do;
 * the first keeps the name My characters.
 */
export function menuEntries(names: MenuNames, admin: boolean): readonly MenuEntry[] {
  const pages: readonly MenuPage[] = [
    { key: 'vending', label: names.vending, to: '/vending' },
    { key: 'trading', label: names.trading, to: '/trading' },
  ];
  const guide: readonly MenuPage[] = [
    { key: 'guide', label: 'Strategy Guide', to: '/guide' },
    { key: 'cards', label: 'Cards', to: '/guide/cards' },
  ];
  const characters: readonly MenuPage[] = [
    { key: 'characters', label: 'My characters', to: '/characters' },
    { key: 'pound', label: 'The Pound', to: '/pound' },
  ];
  const entries: MenuEntry[] = [
    single('alerts', 'Alerts', '/alerts'),
    { key: 'market', label: names.market, to: pages[0]!.to, pages },
    { key: 'characters', label: 'Characters', to: characters[0]!.to, pages: characters },
    single('season', 'Season', '/season'),
    single('log', 'My log', '/log'),
    { key: 'guide', label: 'Guide', to: guide[0]!.to, pages: guide },
    single('updates', 'Updates', '/updates'),
    single('settings', 'Settings', '/settings'),
  ];
  if (admin) entries.push(single('admin', 'Admin', '/admin/queue'));
  return entries;
}

/** Whether `path` belongs to the tab `key`: exact paths, plus the prefixes a tab owns. */
function belongs(key: string, path: string): boolean {
  switch (key) {
    case 'alerts': return path === '/alerts';
    case 'market': return path === '/vending' || path === '/trading';
    case 'characters': return path === '/characters' || path.startsWith('/characters/');
    case 'season': return path === '/season';
    case 'log': return path === '/log';
    case 'guide': return path === '/guide' || path === '/guide/cards';
    case 'updates': return path === '/updates';
    case 'settings': return path === '/settings' || path === '/invites';
    case 'admin': return path === '/admin/queue' || path.startsWith('/admin/');
    default: return false;
  }
}

/** Where `path` stands in `entries`: the tab's index and, in a tab that groups pages, the page's index. */
export function menuPlace(entries: readonly MenuEntry[], path: string): { readonly entry: number; readonly page: number } {
  /* A tab's own pages are its paths too (the Pound's is listed, not owned). */
  const entry = entries.findIndex((e) => belongs(e.key, path) || e.pages.some((p) => p.to === path));
  if (entry < 0) return { entry: -1, page: -1 };
  const { key, pages } = entries[entry]!;
  const at = pages.findIndex((p) => p.to === path);
  /* New character and Edit profile are under My characters: its strip stands on them, with it current. */
  return { entry, page: at < 0 && key === 'characters' ? 0 : at };
}
