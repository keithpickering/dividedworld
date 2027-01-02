/**
 * Sends the waiting claim (waiting.ts) once a sign-in has marked it: drawn once, under the session (web/src/App.tsx). It is sent when the
 * session taken has an account that no bar holds and no emailed link is still unchecked, and only by the page that marked it or one that
 * loaded with it marked. It goes to the account it was marked for alone, and the session is asked once more as it goes: another tab may have
 * signed in another. A lost answer keeps it for the next
 * load; that one, refused, asks whether the first send connected after all. What came of it stands in the toasts' column.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PROVIDERS } from '../../../rules/providers.ts';
import type { Notice } from '../../alerts/Toasts.tsx';
import { useKayfa } from '../../context.tsx';
import type { Id, KayfaApi } from '../../data/api.ts';
import { sentence } from '../../glass/sentence.ts';
import { useRefusalNames } from '../../glass/RefusalLine.tsx';
import { usePlayer } from '../../player.tsx';
import { useLocation, useRouterInternals } from '../../router.tsx';
import { useUnchecked } from '../session.ts';
import { forgetWaiting, markedHere, sendingClaim, subscribeWaiting, unmarkClaim, waitingKept, type Waiting } from './waiting.ts';

interface Told { readonly account: Id; readonly notice: Notice }
interface Column { told: readonly Told[]; readonly listeners: Set<() => void> }

const columns = new WeakMap<KayfaApi, Column>();
const column = (api: KayfaApi): Column => {
  const found = columns.get(api) ?? { told: [], listeners: new Set<() => void>() };
  columns.set(api, found);
  return found;
};
function retell(api: KayfaApi, next: (told: readonly Told[]) => readonly Told[]): void {
  const c = column(api);
  c.told = next(c.told);
  for (const l of [...c.listeners]) l();
}

/** What became of the account's claim, for the toasts' column. */
export function useClaimNotices(api: KayfaApi, account: Id | null): { readonly notices: readonly Notice[]; readonly dismiss: (id: string) => void } {
  const c = column(api);
  const told = useSyncExternalStore((l) => { c.listeners.add(l); return () => { c.listeners.delete(l); }; }, () => c.told);
  const mine = told.filter((t) => t.account === account).map((t) => t.notice);
  return { notices: mine, dismiss: (id) => retell(api, (all) => all.filter((t) => t.notice.id !== id)) };
}

export function Claim(): null {
  const { api } = useKayfa();
  const { session, barred, heard } = usePlayer();
  const account = session.account;
  const unchecked = useUnchecked();
  const names = useRefusalNames();
  const { path } = useLocation();
  const { retry } = useRouterInternals();
  /* The claim as this page loaded with it. */
  const [found] = useState(() => waitingKept(api));
  /* The claims it has sent: a second effect (StrictMode's) or a later render never sends one again. */
  const sent = useRef(new Set<string>());
  const raw = useSyncExternalStore(subscribeWaiting, () => JSON.stringify(waitingKept(api)));

  const latest = useRef({ account, path, names, retry });
  latest.current = { account, path, names, retry };

  /* "Not you? Sign out": the session this page heard is gone again. */
  const signedIn = heard?.signedIn ?? session.signedIn;
  const was = useRef(signedIn);
  useEffect(() => {
    if (was.current && !signedIn) unmarkClaim(api);
    was.current = signedIn;
  }, [api, signedIn]);

  /* A notice goes with its account. */
  useEffect(() => { retell(api, (all) => (all.every((t) => t.account === account) ? all : all.filter((t) => t.account === account))); }, [api, account]);

  useEffect(() => {
    const kept = JSON.parse(raw) as Waiting | null;
    if (!kept?.marked || account === null || barred || unchecked !== null) return;
    const loaded = found?.claim === kept.claim && found.marked;
    if (!loaded && !markedHere(api, kept.claim)) return;
    if (sent.current.has(kept.claim)) return;
    sent.current.add(kept.claim);
    const resend = loaded && found!.sent;
    const name = PROVIDERS[kept.provider].name;

    const tell = (line: string, outcome: Notice['outcome']) => {
      forgetWaiting(api, kept.claim);
      if (latest.current.account !== account) return;
      retell(api, (all) => [...all, { account, notice: { id: `claim-${kept.claim}`, line, detail: '', outcome } }]);
    };
    const connected = () => {
      tell(`${name} is connected.`, 'worked');
      if (latest.current.path === '/settings') latest.current.retry();
    };
    void (async () => {
      const now = await api.session();
      /* Not its own, or no longer: it may go when that account is back, or marks it again. */
      if (now.account !== account || !sendingClaim(api, kept.claim, account)) { sent.current.delete(kept.claim); return; }
      const r = await api.claimProvider(kept.claim);
      if (r.ok) { connected(); return; }
      if (r.uncertain) return;
      if (resend) {
        const held = await api.myConnections();
        if (held.some((c) => c.provider === kept.provider && Date.parse(c.at) >= kept.at)) { connected(); return; }
      }
      tell(sentence(r.error, latest.current.names), 'didNot');
    })().catch(() => { /* no answer: the marked claim stands for the next load */ });
  }, [api, raw, account, barred, unchecked, found]);
  return null;
}
