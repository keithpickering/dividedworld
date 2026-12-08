/**
 * One shortening of an address, shared by the browser toolbar (Toolbar.tsx) and the first load's splash
 * (splash/boot.ts), so the two never show the same address two ways. It imports nothing from React or
 * the DOM: the splash bundles it into a classic script that runs before the app.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** An address's path for the toolbar and the splash: each UUID segment cut to eight characters and `…`; no query, no fragment. */
export function shortenPath(to: string): string {
  const path = new URL(to, 'http://x.invalid').pathname;
  return path.split('/').map((s) => (UUID.test(s) ? `${s.slice(0, 8)}…` : s)).join('/');
}
