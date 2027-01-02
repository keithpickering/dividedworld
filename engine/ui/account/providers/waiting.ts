/**
 * The claim that waits for a sign-in (docs/plans/2027-01-01-connected-accounts-plan.md, Task 7): what `/connect` was told of a provider's
 * account nobody holds, kept beside the trip (trip.ts) for an hour by the backend's time. It is written unmarked and for nobody, and the
 * pages show only an unmarked one. The sign-in itself marks it, for its own account in the same write, and it is sent only for that account,
 * which the send names and the server holds the session to (Claim.tsx), in any tab and after a reload. Nothing ties it to an address. A lapsed or misshapen one is removed, and storage that
 * throws is no note.
 */
import { useSyncExternalStore } from 'react';
import { PROVIDERS, type ProviderKey } from '../../../rules/providers.ts';
import type { Id, KayfaApi } from '../../data/api.ts';
import { deviceStorage } from '../asked.ts';

export const WAITING_MS = 60 * 60_000;
const KEY = 'kb-connect-waiting';

export interface Waiting {
  readonly claim: string;
  readonly provider: ProviderKey;
  readonly at: number;
  readonly marked: boolean;
  readonly for: Id | null;
  /** It has gone out once, and its answer may be lost. */
  readonly sent: boolean;
  /** When that account's connection to this provider was made, as read before the first send: null for none, absent where it could not be read. */
  readonly before?: string | null;
}

const listeners = new Set<() => void>();
const changed = () => { for (const l of [...listeners]) l(); };
/* The claims each backend's page marked itself: an open tab sends none that another marked. */
const marks = new WeakMap<KayfaApi, Set<string>>();

export function subscribeWaiting(listener: () => void): () => void {
  const heard = (e: StorageEvent) => { if (e.key === null || e.key === KEY) listener(); };
  listeners.add(listener);
  window.addEventListener('storage', heard);
  return () => { listeners.delete(listener); window.removeEventListener('storage', heard); };
}

function shaped(raw: string, now: number): Waiting | null {
  let kept: Partial<Record<keyof Waiting, unknown>> | null;
  try { kept = JSON.parse(raw) as typeof kept; } catch { return null; }
  const { claim, provider, at, marked, for: account, sent, before } = kept ?? {};
  if (typeof claim !== 'string' || claim === '' || typeof provider !== 'string' || !Object.hasOwn(PROVIDERS, provider)) return null;
  if (typeof at !== 'number' || at > now || now - at > WAITING_MS) return null;
  if (typeof marked !== 'boolean' || typeof sent !== 'boolean' || (account !== null && typeof account !== 'string')) return null;
  if (before !== undefined && before !== null && typeof before !== 'string') return null;
  return { claim, provider: provider as ProviderKey, at, marked, for: account, sent, ...(before === undefined ? {} : { before }) };
}

export function waitingKept(api: KayfaApi): Waiting | null {
  const storage = deviceStorage();
  try {
    const raw = storage?.getItem(KEY);
    if (raw == null) return null;
    const kept = shaped(raw, api.now());
    if (kept) return kept;
    storage!.removeItem(KEY);
  } catch { /* storage that throws is no note */ }
  return null;
}

function keep(waiting: Waiting): void {
  try { deviceStorage()?.setItem(KEY, JSON.stringify(waiting)); } catch { /* nothing kept: nothing waits */ }
  changed();
}

export function writeWaiting(api: KayfaApi, claim: string, provider: ProviderKey): void {
  keep({ claim, provider, at: api.now(), marked: false, for: null, sent: false });
}

/** A sign-in the player just made takes the claim for its own account. One not sent yet may be taken by a later sign-in of theirs. */
export function markClaim(api: KayfaApi, account: Id): void {
  const kept = waitingKept(api);
  if (!kept || kept.sent) return;
  const own = marks.get(api) ?? new Set<string>();
  marks.set(api, own.add(kept.claim));
  keep({ ...kept, marked: true, for: account });
}

export const markedHere = (api: KayfaApi, claim: string): boolean => marks.get(api)?.has(claim) === true;

/** That sign-in was undone before anything was sent: the claim waits for the right one. */
export function unmarkClaim(api: KayfaApi): void {
  const kept = waitingKept(api);
  if (kept?.marked && !kept.sent) keep({ ...kept, marked: false, for: null });
}

/** Says the claim is going out for this account. False where it is no longer this account's to send, or another page sent it since this one read it (`resend`: it was sent already then). */
export function sendingClaim(api: KayfaApi, claim: string, account: Id, resend: boolean, before?: string | null): boolean {
  const kept = waitingKept(api);
  if (kept?.claim !== claim || kept.for !== account || (kept.sent && !resend)) return false;
  keep({ ...kept, sent: true, before });
  return true;
}

/** The server did not take that send, another account being signed in: the claim stands as it did before it, for the same account. */
export function returnClaim(api: KayfaApi, claim: string, account: Id, sent: boolean): void {
  const kept = waitingKept(api);
  if (kept?.claim === claim && kept.for === account) keep({ ...kept, sent });
}

/** Drops what waits; with a claim named, only that one. */
export function forgetWaiting(api: KayfaApi, claim?: string): void {
  const kept = waitingKept(api);
  if (!kept || (claim !== undefined && kept.claim !== claim)) return;
  try { deviceStorage()?.removeItem(KEY); } catch { /* nothing to forget with */ }
  changed();
}

/** The provider whose account waits to be connected, as a page says it: a marked claim is the sign-in's, and no page's. */
export function useWaiting(api: KayfaApi): ProviderKey | null {
  return useSyncExternalStore(subscribeWaiting, () => {
    const kept = waitingKept(api);
    return kept && !kept.marked ? kept.provider : null;
  });
}
