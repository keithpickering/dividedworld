/**
 * The Address's recent pages (docs/plans/2026-12-06-browser-toolbar-design.md, section 3): the last ten board paths
 * opened on this device, newest first, kept in the browser's own storage and never sent anywhere. Pure: the storage is
 * passed in, so a test hands it a map and a throwing one. Storage can throw (private mode, a blocked site), so every
 * call is guarded; and what is read back is never trusted: only a JSON array of strings that each start with a single
 * `/`, at most ten, or nothing. A stored `javascript:` or `//host` string is therefore never offered to a reader.
 */
export const RECENT_KEY = 'kb-recent';
const LIMIT = 10;

export type RecentStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * A path on this site: one leading slash, not the `//host` a browser reads as another origin, and no backslash (a
 * browser reads `\` as `/`, so `/\host` is `//host`) and no control character.
 */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\\\u0000-\u001f\u007f]/u;
const isPath = (v: unknown): v is string =>
  typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !UNSAFE.test(v);

/** The page's own storage, or null where reading the property throws or there is none. */
export function safeStorage(): RecentStorage | null {
  try { return (globalThis as { localStorage?: RecentStorage }).localStorage ?? null; } catch { return null; }
}

export function readRecent(storage: RecentStorage | null): string[] {
  try {
    const text = storage?.getItem(RECENT_KEY);
    if (typeof text !== 'string') return [];
    const raw: unknown = JSON.parse(text);
    if (!Array.isArray(raw) || raw.length > LIMIT || !raw.every(isPath)) return [];
    return raw;
  } catch { return []; }
}

export function pushRecent(storage: RecentStorage | null, path: string): void {
  if (!isPath(path)) return;
  try {
    const next = [path, ...readRecent(storage).filter((p) => p !== path)].slice(0, LIMIT);
    storage?.setItem(RECENT_KEY, JSON.stringify(next));
  } catch { /* storage refused: the list is a convenience */ }
}

export function clearRecent(storage: RecentStorage | null): void {
  try { storage?.removeItem(RECENT_KEY); } catch { /* nothing to clear if storage will not answer */ }
}
