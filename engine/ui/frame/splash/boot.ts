/**
 * The first load's splash script: the whole body of a classic script that runs in the head, before the app. It
 * imports nothing from React or the app, because it is bundled into an IIFE; only the pure address shortener and
 * the stored shape are shared. Every environment it touches is passed in, so a test can control it.
 */
import { shortenPath } from '../address.ts';
import { SPLASH_BOARD_KEY, SPLASH_KEY, SPLASH_TOKENS, parseStored } from './stored.ts';

export type SplashEnv = {
  doc: Document;
  storage: Pick<Storage, 'getItem'> | null;
  /** True while the device prefers a dark color scheme. */
  dark: boolean;
  /** Milliseconds since the page's navigation started (`performance.now()`). */
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  limitMs: number;
  /** The paths that are glass pages, from the composition root's one map (written into the script at build). */
  glassPaths: readonly string[];
};

export function bootSplash(env: SplashEnv): void {
  const { doc } = env;
  const root = doc.documentElement;
  const where = (): Location => (doc.defaultView?.location ?? doc.location);

  // 1. Colors, before first paint. Stored values that followed the device apply only while it is in the mode they were read in.
  root.classList.add('kb-splash-js');
  try {
    const stored = parseStored(env.storage ? env.storage.getItem(SPLASH_KEY) : null);
    if (stored) {
      /* The player's text size and motion setting have nothing to do with light or dark, so they apply whichever mode the colors were read in.
       * The text size is not on the root yet (the app applies it after boot): a custom property, so the toolbar row is its real height. */
      root.style.setProperty('--kb-splash-rem', `${stored.rem}px`);
      /* The title bar's two colors are the player's own, whichever mode the colors were read in. */
      root.style.setProperty('--kb-splash-titlebar-from', stored.titlebarFrom);
      root.style.setProperty('--kb-splash-titlebar-to', stored.titlebarTo);
      if (stored.motion !== null) root.setAttribute('data-kb-motion', stored.motion);
      if (stored.fixed || (stored.mode === 'dark') === env.dark) {
        for (const token of SPLASH_TOKENS) root.style.setProperty(`--kb-splash-${token.slice('--kb-'.length)}`, stored.tokens[token]);
      }
    }
  } catch { /* blocked storage: the stylesheet's fallback holds */ }

  // 1b. The layout. The toolbar's is drawn when this device last drew the board signed in (the flag the toolbar sets and sign-out clears)
  // and the address is not a glass page; otherwise the centered meter stays. `/` without the flag is the front door or a first visit.
  try {
    const flag = env.storage ? env.storage.getItem(SPLASH_BOARD_KEY) : null;
    if (flag === '1' && !env.glassPaths.includes(where().pathname)) root.classList.add('kb-splash-board');
  } catch { /* blocked storage: the centered meter */ }
  // Maximize is always drawn; it is black only where the browser has a full screen, gray otherwise (the real bar's Maximize is disabled on the same test).
  if (doc.fullscreenEnabled) root.classList.add('kb-splash-fs');

  // The address, as the banner words it: host, shortened path, one ellipsis.
  const address = (): string => `${where().host}${shortenPath(where().pathname)}`;

  // 2. The address, once the document is parsed.
  const fill = (): void => {
    const text = doc.getElementById('kb-splash-text');
    if (text) text.textContent = `Opening ${address()}`.replace(/…?$/u, '…');
    /* The toolbar layout's Address well shows the page's address whole, as the real field does. */
    const well = doc.getElementById('kb-splash-tb-addr');
    if (well) well.textContent = where().href;
    /* The title bar says the document's title as it stands now, and wears the site's icon where the document has one (the bar's own test). */
    const title = doc.getElementById('kb-splash-titlebar-title');
    if (title) title.textContent = doc.title;
    const icon = doc.getElementById('kb-splash-titlebar-icon');
    const iconHref = doc.querySelector('link[rel~="icon"]')?.getAttribute('href');
    if (icon && iconHref) { icon.setAttribute('src', iconHref); icon.removeAttribute('hidden'); }
    /* The zone pane says what the real toolbar's does: Working Offline while the browser is offline, Internet zone otherwise. */
    const zone = doc.getElementById('kb-splash-tb-zone-text');
    if (zone && doc.defaultView?.navigator.onLine === false) zone.textContent = 'Working Offline';
    root.setAttribute('aria-busy', 'true');
  };
  if (doc.readyState !== 'loading') fill();
  else doc.addEventListener('DOMContentLoaded', fill, { once: true });

  // 3. The limit counts from the page's start, so the timer is what is left of it, never less than zero.
  env.setTimeout(() => {
    const splash = doc.getElementById('kb-splash');
    if (!splash || splash.hasAttribute('data-kb-claimed')) return;
    const h1 = doc.createElement('h1');
    h1.className = 'kb-splash-fail';
    h1.textContent = 'This page could not be displayed';
    const p = doc.createElement('p');
    p.className = 'kb-splash-fail-address';
    p.textContent = address();
    const a = doc.createElement('a');
    a.className = 'kb-splash-retry';
    a.setAttribute('href', where().href);
    a.textContent = 'Try again';
    splash.replaceChildren(h1, p, a);
    root.removeAttribute('aria-busy');
  }, Math.max(0, env.limitMs - env.now()));
}
