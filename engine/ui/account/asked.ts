/**
 * The note a browser keeps of the code it asked for (docs/plans/2026-12-29-one-move-in-design.md, section 4): the address and when. Where
 * it stands, the emailed link's panel (LinkPanel.tsx) uses the link with no press. It counts for an hour, as the code does, and a read of
 * one that is older, dated ahead or not of the shape removes it. `now` is the backend's time (`api.now()`). Storage that throws is no note.
 */
export const ASKED_MS = 60 * 60_000;
const KEY = 'kb-asked';

/** This browser's storage, or null where even reading it throws. */
export function deviceStorage(): Storage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function noteAsked(storage: Storage | null, address: string, now: number): void {
  try { storage?.setItem(KEY, JSON.stringify({ address, at: now })); } catch { /* nothing kept: the link asks for its press */ }
}

type Kept = { readonly address?: unknown; readonly at?: unknown } | null;
const parsed = (raw: string): Kept => {
  try { return JSON.parse(raw) as Kept; } catch { return null; }
};

export function askedFor(storage: Storage | null, now: number): string | null {
  try {
    const raw = storage?.getItem(KEY);
    if (raw == null) return null;
    const note = parsed(raw);
    const address = note?.address;
    const at = note?.at;
    if (typeof address === 'string' && address !== '' && typeof at === 'number' && at <= now && now - at <= ASKED_MS) return address;
    storage!.removeItem(KEY);
  } catch { /* storage that throws is no note */ }
  return null;
}

export function forgetAsked(storage: Storage | null): void {
  try { storage?.removeItem(KEY); } catch { /* nothing to forget with */ }
}

export const sameAddress = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
