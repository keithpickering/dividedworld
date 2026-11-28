/**
 * The first load's splash script: the whole body of a classic script that runs in the head, before the app. It
 * imports nothing from React or the app, because it is bundled into an IIFE; only the pure address shortener and
 * the stored shape are shared. Every environment it touches is passed in, so a test can control it.
 */
import { shortenPath } from '../address.ts';
import { SPLASH_KEY, SPLASH_TOKENS, parseStored } from './stored.ts';

export type SplashEnv = {
  doc: Document;
  storage: Pick<Storage, 'getItem'> | null;
  /** True while the device prefers a dark color scheme. */
  dark: boolean;
  /** Milliseconds since the page's navigation started (`performance.now()`). */
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  limitMs: number;
};

export function bootSplash(env: SplashEnv): void {
  const { doc } = env;
  const root = doc.documentElement;
  const where = (): Location => (doc.defaultView?.location ?? doc.location);

  // 1. Colors, before first paint. Stored values that followed the device apply only while it is in the mode they were read in.
  root.classList.add('kb-splash-js');
  try {
    const stored = parseStored(env.storage ? env.storage.getItem(SPLASH_KEY) : null);
    if (stored && (stored.fixed || (stored.mode === 'dark') === env.dark)) {
      for (const token of SPLASH_TOKENS) root.style.setProperty(`--kb-splash-${token.slice('--kb-'.length)}`, stored.tokens[token]);
      if (stored.motion !== null) root.setAttribute('data-kb-motion', stored.motion);
    }
  } catch { /* blocked storage: the stylesheet's fallback holds */ }

  // The address, as the banner words it: host, shortened path, one ellipsis.
  const address = (): string => `${where().host}${shortenPath(where().pathname)}`;

  // 2. The address, once the document is parsed.
  const fill = (): void => {
    const text = doc.getElementById('kb-splash-text');
    if (text) text.textContent = `Opening ${address()}`.replace(/…?$/u, '…');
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
