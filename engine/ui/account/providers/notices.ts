/**
 * What became of a waiting claim, for the toasts' column: Claim.tsx says what a send came to, and said.ts that a claim was dropped unsent.
 * Each is one account's and goes with it; one told where the account could not be read is the first one's it is drawn for.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { Notice } from '../../alerts/Toasts.tsx';
import type { Id, KayfaApi } from '../../data/api.ts';

/** `account` undefined: not known as it was told. */
interface Told { readonly account: Id | undefined; readonly notice: Notice }
interface Column { told: readonly Told[]; readonly listeners: Set<() => void> }

const columns = new WeakMap<KayfaApi, Column>();
const column = (api: KayfaApi): Column => {
  const found = columns.get(api) ?? { told: [], listeners: new Set<() => void>() };
  columns.set(api, found);
  return found;
};
export function retell(api: KayfaApi, next: (told: readonly Told[]) => readonly Told[]): void {
  const c = column(api);
  c.told = next(c.told);
  for (const l of [...c.listeners]) l();
}

export function tellClaim(api: KayfaApi, account: Id | undefined, claim: string, line: string, outcome: Notice['outcome']): void {
  retell(api, (all) => [...all, { account, notice: { id: `claim-${claim}`, line, detail: '', outcome } }]);
}

/** What became of the account's claim, for the toasts' column. */
export function useClaimNotices(api: KayfaApi, account: Id | null): { readonly notices: readonly Notice[]; readonly dismiss: (id: string) => void } {
  const c = column(api);
  const told = useSyncExternalStore((l) => { c.listeners.add(l); return () => { c.listeners.delete(l); }; }, () => c.told);
  useEffect(() => {
    if (account !== null && told.some((t) => t.account === undefined)) retell(api, (all) => all.map((t) => (t.account === undefined ? { ...t, account } : t)));
  }, [api, account, told]);
  const mine = told.filter((t) => t.account === account || t.account === undefined).map((t) => t.notice);
  return { notices: mine, dismiss: (id) => retell(api, (all) => all.filter((t) => t.notice.id !== id)) };
}
