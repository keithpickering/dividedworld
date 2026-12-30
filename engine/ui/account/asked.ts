/**
 * The note a browser keeps of the code it asked for (docs/plans/2026-12-29-one-move-in-design.md, section 4): the address, when, and on
 * which page. Where it stands, the emailed link's panel (LinkPanel.tsx) uses the link with no press, and the page it was asked on opens
 * again at the code (SignIn.tsx): a phone often drops the tab while its player reads their mail. It counts for an hour, as the code does, and a read of
 * one that is older, dated ahead or not of the shape removes it. `now` is the backend's time (`api.now()`). Storage that throws is no note.
 */
export const ASKED_MS = 60 * 60_000;
const KEY = 'kb-asked';

/** This browser's storage, or null where even reading it throws. */
export function deviceStorage(): Storage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export type AskedOn = 'sign-in' | 'register';

export function noteAsked(storage: Storage | null, address: string, now: number, on?: AskedOn): void {
  try { storage?.setItem(KEY, JSON.stringify({ address, at: now, on })); } catch { /* nothing kept: the link asks for its press */ }
}

type Kept = { readonly address?: unknown; readonly at?: unknown; readonly on?: unknown } | null;
const parsed = (raw: string): Kept => {
  try { return JSON.parse(raw) as Kept; } catch { return null; }
};

function noted(storage: Storage | null, now: number): { readonly address: string; readonly on: unknown } | null {
  try {
    const raw = storage?.getItem(KEY);
    if (raw == null) return null;
    const note = parsed(raw);
    const address = note?.address;
    const at = note?.at;
    if (typeof address === 'string' && address !== '' && typeof at === 'number' && at <= now && now - at <= ASKED_MS) return { address, on: note?.on };
    storage!.removeItem(KEY);
  } catch { /* storage that throws is no note */ }
  return null;
}

export const askedFor = (storage: Storage | null, now: number): string | null => noted(storage, now)?.address ?? null;

/** The address, where the code was asked for on this page: the other page is another errand, and shows its own form. */
export function askedOn(storage: Storage | null, now: number, on: AskedOn): string | null {
  const note = noted(storage, now);
  return note?.on === on ? note.address : null;
}

export function forgetAsked(storage: Storage | null): void {
  try { storage?.removeItem(KEY); } catch { /* nothing to forget with */ }
}

export const sameAddress = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
