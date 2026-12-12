/** The instance's words for the tabs the engine does not name itself. */
export interface MenuNames { readonly market: string; readonly vending: string; readonly trading: string }

/** A page the menu reaches: `key` is the engine's name for it, `label` its words, `to` where its link goes. */
export interface MenuPage { readonly key: string; readonly label: string; readonly to: string }

/** A tab of the bar. `pages` is empty for a tab that is one page, and holds two or more for a tab that groups pages. */
export interface MenuEntry extends MenuPage { readonly pages: readonly MenuPage[] }

/** The bar's tabs in order, for a player (`admin` false) or an admin (`admin` true). */
export function menuEntries(_names: MenuNames, _admin: boolean): readonly MenuEntry[] {
  return [];
}

/** Where `path` stands in `entries`: the tab's index and, in a tab that groups pages, the page's index. */
export function menuPlace(_entries: readonly MenuEntry[], _path: string): { readonly entry: number; readonly page: number } {
  return { entry: -2, page: -2 };
}
