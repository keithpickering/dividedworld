/**
 * The memory of which bans this browser has already slammed (docs/plans/2026-11-27-ban-stamp-design.md, section 3): one `localStorage` key
 * holding a JSON list of `${character}|${until}`, so a later visit, a second place or a reload shows a ban already landed, and a new ban on the
 * same mask (a new end) slams again. It is a per-viewer convenience, so every read and write is in try/catch: where the store throws, a ban reads
 * as not seen and nothing is written, and the stamp slams again, which harms nothing. A write keeps only the entries whose end is still ahead,
 * so the list cannot grow past the player's live bans.
 */
import type { Id } from '../data/api.ts';

const KEY = 'kb-ban-stamps';

const entry = (character: Id, until: string): string => `${character}|${until}`;

/** The stored list, or empty where there is none, it is corrupt or the store throws. */
function read(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Whether this browser has already slammed this character's ban that ends at `until`. */
export function seenStamp(character: Id, until: string): boolean {
  return read().includes(entry(character, until));
}

/**
 * Remember that this ban has been slammed, dropping every entry whose end has passed at `now` (the page's clock, `api.now()`, which the caller
 * passes: this file reads no clock). A ban whose end is not ahead of `now` is not stored, since it would draw no stamp to remember.
 */
export function markStamp(character: Id, until: string, now: number): void {
  try {
    const live = read().filter((e) => Date.parse(e.slice(e.indexOf('|') + 1)) > now);
    const mine = entry(character, until);
    if (Date.parse(until) > now && !live.includes(mine)) live.push(mine);
    localStorage.setItem(KEY, JSON.stringify(live));
  } catch {
    /* The store is unavailable: the ban is not remembered and slams again next time. */
  }
}

/** Forget every slammed ban on this browser: the list names the viewer's own banned masks and is not kept per account, so it leaves with the account's sign-out or switch. */
export function clearStamps(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* The store is unavailable: nothing was kept that this can reach. */
  }
}
