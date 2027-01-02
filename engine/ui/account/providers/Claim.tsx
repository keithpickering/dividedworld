/**
 * Sends the waiting claim (waiting.ts) once a sign-in has marked it: drawn once, under the session (web/src/App.tsx). It is sent when the
 * session taken has the account it was marked for, that account has no bar and no emailed link is still unchecked, and only by the page that
 * marked it or one that loaded with it marked. The session is asked once more as it goes, since another tab may have signed in another, and
 * the send names the account, which the server holds its session to: one refused for that is told nothing and waits for its account. It is
 * tried again only once the page has heard the account change, never two at once. A lost answer keeps it for the next load; that one,
 * refused, asks whether the first send connected after all: by the connection read before it, or by the time where that was not read.
 * What came of it stands in the toasts' column (notices.ts).
 */
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { PROVIDERS, type ProviderKey } from '../../../rules/providers.ts';
import type { Notice } from '../../alerts/Toasts.tsx';
import { useKayfa } from '../../context.tsx';
import type { KayfaApi } from '../../data/api.ts';
import { sentence } from '../../glass/sentence.ts';
import { useRefusalNames } from '../../glass/RefusalLine.tsx';
import { usePlayer } from '../../player.tsx';
import { useLocation, useRouterInternals } from '../../router.tsx';
import { NOT_FINISHED, sessionRead } from '../said.ts';
import { useUnchecked } from '../session.ts';
import { retell, tellClaim } from './notices.ts';
import { forgetWaiting, markedHere, returnClaim, sendingClaim, subscribeWaiting, unmarkClaim, waitingKept, type Waiting } from './waiting.ts';

export { useClaimNotices } from './notices.ts';

/** The longest a send waits to read what was connected before it goes without knowing. */
const BEFORE_WAIT_MS = 3_000;

/** When the signed-in account's connection to the provider was made: null for none, undefined where it cannot be read. */
async function connectedAt(api: KayfaApi, provider: ProviderKey): Promise<string | null | undefined> {
  let limit: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => { limit = setTimeout(() => resolve(undefined), BEFORE_WAIT_MS); });
  try {
    return await Promise.race([api.myConnections().then((held) => held.find((c) => c.provider === provider)?.at ?? null), late]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(limit);
  }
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
  /* The page's changes of account, counted. */
  const turn = useRef(0);
  const seen = useRef(account);
  if (seen.current !== account) { seen.current = account; turn.current += 1; }
  /*
   * The claims it has tried, each with the count it was tried at. `free`: that try sent nothing the server took, for a session that was not
   * the page's, so it may go again once the count has moved. Any other is not tried again here, nor one still out, so a second effect
   * (StrictMode's) or a later render never sends one twice.
   */
  const tried = useRef(new Map<string, { readonly turn: number; free: boolean }>());
  const [freed, free] = useReducer((n: number) => n + 1, 0);
  const raw = useSyncExternalStore(subscribeWaiting, () => JSON.stringify(waitingKept(api)));

  const latest = useRef({ account, path, names, retry });
  latest.current = { account, path, names, retry };

  /* "Not you? Sign out": the session this page heard is gone again. */
  const signedIn = heard?.signedIn ?? session.signedIn;
  const was = useRef(signedIn);
  useEffect(() => {
    if (was.current && !signedIn) {
      unmarkClaim(api);
      retell(api, (all) => all.filter((t) => t.account !== undefined));
    }
    was.current = signedIn;
  }, [api, signedIn]);

  /* A notice goes with its account. */
  useEffect(() => { retell(api, (all) => all.filter((t) => t.account === undefined || t.account === account)); }, [api, account]);

  useEffect(() => {
    const kept = JSON.parse(raw) as Waiting | null;
    if (!kept?.marked || account === null || kept.for !== account || barred || unchecked !== null) return;
    const loaded = found?.claim === kept.claim && found.marked;
    if (!loaded && !markedHere(api, kept.claim)) return;
    const last = tried.current.get(kept.claim);
    if (last && (!last.free || last.turn === turn.current)) return;
    const attempt = { turn: turn.current, free: false };
    tried.current.set(kept.claim, attempt);
    const again = () => { attempt.free = true; free(); };
    const resend = kept.sent;
    const name = PROVIDERS[kept.provider].name;

    const tell = (line: string, outcome: Notice['outcome']) => {
      forgetWaiting(api, kept.claim);
      if (latest.current.account !== account) return;
      tellClaim(api, account, kept.claim, line, outcome);
    };
    const connected = () => {
      tell(`${name} is connected.`, 'worked');
      if (latest.current.path === '/settings') latest.current.retry();
    };
    void (async () => {
      /* Read before the session is asked, so that stays nearest the send. */
      const before = resend ? kept.before : await connectedAt(api, kept.provider);
      const { session: now } = await sessionRead(api);
      if (now === null) {
        /* Said rather than left waiting unsaid; unless it may have been sent, by this page before or by another since, or the page is another's by now. */
        const still = waitingKept(api);
        if (still?.claim !== kept.claim || still.sent || latest.current.account !== account) again();
        else tell(NOT_FINISHED, 'didNot');
        return;
      }
      /* Not its own, or no longer, or another page's send: it may go when that account is back, or marks it again. */
      if (now.account !== account || !sendingClaim(api, kept.claim, account, resend, before)) { again(); return; }
      const r = await api.claimProvider(kept.claim, account);
      if (r.ok) { connected(); return; }
      if (r.field === 'account') { returnClaim(api, kept.claim, account, resend); again(); return; }
      if (r.uncertain) return;
      if (resend) {
        const held = await api.myConnections();
        if (held.some((c) => c.provider === kept.provider && (before === undefined ? Date.parse(c.at) >= kept.at : c.at !== before))) { connected(); return; }
      }
      tell(sentence(r.error, latest.current.names), 'didNot');
    })().catch(() => { /* no answer: the marked claim stands for the next load */ });
  }, [api, raw, account, barred, unchecked, found, freed]);
  return null;
}
