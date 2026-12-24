/**
 * The one map of the glass pages: the app routes from it (App.tsx), and the build hands its keys to the first-load splash (vite.config.ts
 * names them to splashPlugin, which writes them into the splash script), so the splash tells a board path from a glass one by the same
 * list. CLAUDE.md, "Two lists that must agree are one list". It imports the flags and no screen, so the build config can read it.
 * A page a flag keeps dark is no glass path where the flag is dark, so the splash and the app treat its address as any unknown one.
 * The build config has no `import.meta.env`, so it asks for the map of the mode it builds (`glassPaths`); the app reads `GLASS`.
 */
import { engineFlags, type Where } from '../../engine/flags.ts';
import type { GlassSurface } from '../../engine/ui/glass/index.ts';
import { WHERE } from '../../engine/ui/where.ts';

/**
 * The routes that are glass pages (the glass build's Task 1.4), each with the surface whose smoke it
 * stands on, its screen drawn on the glass itself; every other route is a board page, in the frame
 * with its banner and Game HUD.
 */
export const glassPaths = (where: Where): Readonly<Record<string, GlassSurface>> => ({
  '/characters': 'characters',
  '/characters/new': 'characters',
  '/characters/edit': 'characters',
  '/invites': 'account',
  '/settings': 'settings',
  '/sign-in': 'account',
  '/register': 'account',
  '/season': 'rankings',
  /* The old addresses are glass too, so a move to the season page stays on the glass. */
  '/rankings': 'rankings',
  '/standings': 'rankings',
  '/vending': 'vending',
  /* The Trading Post has its own surface name, so an instance may give it its own smoke; Divided World's is the page smoke. */
  '/trading': 'trading',
  /* The Pound stands on the page smoke of Settings, for the same reason as Updates: no surface of its own. */
  ...(engineFlags.lit('the-pound', where) ? { '/pound': 'settings' as const } : {}),
  /* Updates stands on the page smoke of Settings, Log and Rankings: no surface of its own, so no instance must name another recipe. */
  '/updates': 'settings',
  /* The Strategy Guide stands on the same page smoke, for the same reason. */
  '/guide': 'settings',
  /* The Cards page is the guide's second page, on the same page smoke. */
  '/guide/cards': 'settings',
  /* Reach a person stands on the same page smoke, for the same reason, and is readable signed out. */
  '/contact': 'settings',
  /* The code of conduct stands on the same page smoke, for the same reason, and is readable signed out (registration links to it). */
  '/conduct': 'settings',
  /* The license and credits page stands on the same page smoke, for the same reason, and is readable signed out (the footer links to it). */
  '/license': 'settings',
  /* The welcome stands on the same page smoke, for the same reason. */
  '/welcome': 'settings',
  /* Alerts stands on the same page smoke as Updates, for the same reason: no surface of its own. */
  '/alerts': 'settings',
  '/admin/queue': 'settings',
  '/admin/reports': 'settings',
  '/admin/machine': 'settings',
  '/admin/trophies': 'settings',
  '/admin/jobs': 'settings',
  '/admin/links': 'settings',
  '/admin/trades': 'settings',
  /* The dress-up page stands on the page smoke of Settings, for the same reason: no surface of its own. */
  '/wardrobe': 'settings',
  '/log': 'log',
  '/log/settlement': 'settlement',
});

export const GLASS = glassPaths(WHERE);

export const isGlass = (path: string): boolean => Object.hasOwn(GLASS, path);
