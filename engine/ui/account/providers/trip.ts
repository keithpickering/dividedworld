/**
 * A trip to a provider, as this browser began it (docs/plans/2027-01-01-connected-accounts-plan.md, Task 6): the secret `finish` needs,
 * and where to go back to. It is kept as asked.ts keeps its note: it counts for ten minutes, as the attempt does on the server, one that
 * is older, dated ahead or not of the shape is removed, and storage that throws is no note. `now` is the backend's time (`api.now()`).
 */
import { sameSitePath } from '../../../rules/next.ts';
import { PROVIDERS, type ProviderKey } from '../../../rules/providers.ts';

export const TRIP_MS = 10 * 60_000;
const KEY = 'kb-connect-trip';

export interface Trip {
  readonly hold: string;
  readonly provider: ProviderKey;
  readonly purpose: 'sign-in' | 'connect';
  /** Where it was begun: the path, with its query. */
  readonly page: string;
  readonly next: string | null;
  readonly at: number;
}

export function noteTrip(storage: Storage | null, trip: Trip): void {
  try { storage?.setItem(KEY, JSON.stringify(trip)); } catch { /* nothing kept: /connect says it did not finish */ }
}

/* A path read from storage is followed only where it is one on this site. */
const path = (given: unknown): string | null => (typeof given === 'string' ? sameSitePath(given, globalThis.location.origin) : null);

function shaped(raw: string, now: number): Trip | null {
  let kept: Partial<Record<keyof Trip, unknown>> | null;
  try { kept = JSON.parse(raw) as typeof kept; } catch { return null; }
  const { hold, provider, purpose, at } = kept ?? {};
  if (typeof hold !== 'string' || hold === '' || typeof provider !== 'string' || !Object.hasOwn(PROVIDERS, provider)) return null;
  if ((purpose !== 'sign-in' && purpose !== 'connect') || typeof at !== 'number' || at > now || now - at > TRIP_MS) return null;
  return { hold, provider: provider as ProviderKey, purpose, page: path(kept!.page) ?? '/', next: path(kept!.next), at };
}

export function tripKept(storage: Storage | null, now: number): Trip | null {
  try {
    const raw = storage?.getItem(KEY);
    if (raw == null) return null;
    const trip = shaped(raw, now);
    if (trip) return trip;
    storage!.removeItem(KEY);
  } catch { /* storage that throws is no note */ }
  return null;
}

export function forgetTrip(storage: Storage | null): void {
  try { storage?.removeItem(KEY); } catch { /* nothing to forget with */ }
}

/** Goes to the provider: by the router for an address on this site (the fake's is), by the browser for any other. False for no http(s) address, and nothing moves. */
export function leave(url: string, navigate: (to: string) => void): boolean {
  const here = globalThis.location;
  let to: URL;
  try { to = new URL(url, here.href); } catch { return false; }
  if (to.protocol !== 'https:' && to.protocol !== 'http:') return false;
  if (to.origin === here.origin) navigate(to.pathname + to.search + to.hash);
  else here.assign(to.href);
  return true;
}
