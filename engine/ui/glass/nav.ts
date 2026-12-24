/**
 * Where the glass's menu bar goes (the glass plan, section 7, board 02; the alerts plan, Task 9). The bar's tabs and their order are `menuEntries`'s
 * (menu.ts), which reads these routes: after Back to the board, Alerts, the tab that groups the Vending Machine and the Trading Post (its two pages, a strip
 * under the bar; its link opens the Vending Machine), My characters, Season (Rankings grown into the season page), My log, Guide, Updates and Settings, and the
 * Admin tab for an admin. A route changed here changes the menu's link with it (MenuBar.test.tsx holds that).
 */
export interface GlassNav {
  /** The player's Alerts: what happened to their characters, and what is new in the game. */
  readonly alerts: string;
  readonly characters: string;
  /** The Pound, the second page under the menu's Characters; a deployed build draws no link to it while it is dark. */
  readonly pound: string;
  /** The season page: Rankings and News. `/rankings` and `/standings` open it. */
  readonly season: string;
  readonly log: string;
  /** The Strategy Guide (the onboarding plan's Task 8); the welcome letter is its first section, so there is no Welcome tab. */
  readonly guide: string;
  /** The Cards page, the Guide tab's second page: every card in the game, with a finder. */
  readonly cards: string;
  readonly settings: string;
  readonly vending: string;
  /** The developer persona's Updates page. */
  readonly updates: string;
  /** The admin queue, whose tab only an admin sees. */
  readonly admin: string;
  /** The machine's admin page, reached from the queue by the admin pages' strip (engine/ui/admin/AdminPages.tsx). */
  readonly adminMachine: string;
  /** The reports screen, reached from the queue by the admin pages' strip. */
  readonly adminReports: string;
  /** The trophies and gear admin page, reached from the queue by the admin pages' strip. */
  readonly adminTrophies: string;
  /** The jobs admin page, reached from the queue by the admin pages' strip and from its marker on the Admin tab. */
  readonly adminJobs: string;
  /** The account links admin page, reached from the admin pages' strip: flags that two logins may be one player. */
  readonly adminLinks: string;
  /** The Trading Post (the trading post plan, Task 7): `?tab=mine` or `?tab=recent` names a part (a phone's switch, a desktop's focus); an alert about the player's own offer opens `?tab=mine`. */
  readonly trading: string;
  /** The trades admin page, reached from the queue by the admin pages' strip: the open offers, each with a Close. */
  readonly adminTrades: string;
  /** The dress-up page: the account's gear and one mask's outfit. No address names the mask. */
  readonly wardrobe: string;
}

export const GLASS_NAV: GlassNav = {
  alerts: '/alerts',
  vending: '/vending',
  characters: '/characters',
  pound: '/pound',
  season: '/season',
  log: '/log',
  guide: '/guide',
  cards: '/guide/cards',
  settings: '/settings',
  updates: '/updates',
  admin: '/admin/queue',
  adminMachine: '/admin/machine',
  adminReports: '/admin/reports',
  adminTrophies: '/admin/trophies',
  adminJobs: '/admin/jobs',
  adminLinks: '/admin/links',
  trading: '/trading',
  adminTrades: '/admin/trades',
  wardrobe: '/wardrobe',
};
