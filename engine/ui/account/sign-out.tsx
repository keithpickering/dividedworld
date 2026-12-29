/**
 * Signing out, shared by Settings, Account and the HUD's account menu, so the two cannot drift (docs/plans/2026-12-28-account-menu-design.md,
 * sections 3 and 5). A sign-out deletes the account's unsent work from this device (player.tsx), so where there is any it asks first, and says
 * what goes; where there is none, one press signs out. The check reads this device alone, on the press alone.
 */
import { useCallback, useEffect, useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useIsPresent } from 'motion/react';
import { hasLeft } from '../cards/left-form.ts';
import { hasDrafts } from '../composer/draft.ts';
import { useKayfa } from '../context.tsx';
import { SIGN_OUT_FAILED, type KayfaApi } from '../data/api.ts';
import { presses } from '../data/unanswered.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Layers } from '../glass/layer.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { asksToLeave } from '../release.ts';
import { useNavigate } from '../router.tsx';
import { useSession } from './session.ts';
import './account.css';

/**
 * What the page's one sign-out has come to, kept by the api and not by a control: the menu goes with the board while its sign-out is out,
 * and Settings then shows it is out, sends no second one, and tells its failure. A failure that comes where neither is drawn (My characters,
 * say) waits for the next that is. It is told once: the control that told it takes it down as it leaves.
 */
interface State {
  readonly out: boolean;
  /** Kept with the account that pressed: another account never reads it. */
  readonly failed: { readonly account: string | null } | null;
}
const IDLE: State = { out: false, failed: null };
interface Store { state: State; readonly heard: Set<() => void> }
const byApi = new WeakMap<KayfaApi, Store>();
function storeOf(api: KayfaApi): Store {
  const kept = byApi.get(api);
  if (kept) return kept;
  const made: Store = { state: IDLE, heard: new Set() };
  byApi.set(api, made);
  return made;
}
function put(store: Store, change: Partial<State>) {
  store.state = { ...store.state, ...change };
  for (const hear of [...store.heard]) hear();
}
function useStore(api: KayfaApi): readonly [Store, State] {
  const store = storeOf(api);
  const subscribe = useCallback((hear: () => void) => { store.heard.add(hear); return () => { store.heard.delete(hear); }; }, [store]);
  const read = () => store.state;
  return [store, useSyncExternalStore(subscribe, read, read)];
}

export interface SignOut {
  /** The control's press: signs out, or opens the question. It does nothing while a sign-out is out. */
  readonly press: () => void;
  /** A sign-out is out: the auth client may retry for half a minute before it answers. */
  readonly busy: boolean;
  /** Why the last sign-out failed, for the caller to show wherever it is drawn; null while the question is open, which shows it itself. */
  readonly refusal: string | null;
  /** The question, rendered by the caller whether or not it is open, and apart from any popup the press closes. */
  readonly question: ReactNode;
  /** The question is open: a popup that asked for the sign-out puts itself away. */
  readonly asking: boolean;
  /** Takes the refusal down. */
  readonly clear: () => void;
  /** Puts away the question and the refusal, for a caller whose control has left the page. A sign-out that is out stays out, and guarded. */
  readonly end: () => void;
}

/** `returnFocusTo` is where the question gives focus back when the control that opened it has gone, as a menu's item has. */
export function useSignOut({ returnFocusTo }: { readonly returnFocusTo?: () => HTMLElement | null } = {}): SignOut {
  const { api } = useKayfa();
  const account = useSession()?.account ?? null;
  const navigate = useNavigate();
  const said = useId();
  const [store, { out: busy, failed }] = useStore(api);
  /* What the open question is about, and whose: it is nobody else's to answer. */
  const [asked, setAsked] = useState<{ readonly account: string; readonly unsent: boolean; readonly unanswered: boolean } | null>(null);
  const open = asked !== null && asked.account === account ? asked : null;
  /* A page that is leaving is still drawn beside the one that came (glass/Held.tsx): it tells nothing, so what comes then is the new page's. */
  const present = useIsPresent();
  const refused = present && failed !== null && failed.account === account ? SIGN_OUT_FAILED : null;
  const clear = useCallback(() => put(store, { failed: null }), [store]);
  const end = useCallback(() => { setAsked(null); clear(); }, [clear]);
  useEffect(() => (refused === null ? undefined : clear), [refused, clear]);

  const signOut = async () => {
    /* Read from the store and not from the render, so that two presses before the page draws again send one. */
    if (store.state.out) return;
    put(store, { out: true, failed: null });
    try {
      await api.signOut();
      setAsked(null);
      /* The move to the index is the signed-out session's: the router may hear of the account's end after this call (engine/ui/router.tsx). */
      navigate('/', { afterAccountChange: true });
    } catch {
      put(store, { failed: { account } });
    } finally {
      put(store, { out: false });
    }
  };

  const press = () => {
    if (store.state.out) return;
    clear();
    /* A session with no account keeps nothing on the device. */
    if (account !== null) {
      /* The browser's own question (release.ts) is how a card being played on a post with work in it answers. */
      const unsent = [hasDrafts(account), hasLeft(account), asksToLeave(window)].some(Boolean);
      const unanswered = presses(api).any(account);
      if (unsent || unanswered) { setAsked({ account, unsent, unanswered }); return; }
    }
    void signOut();
  };

  const close = () => {
    if (!store.state.out) end();
  };

  const question = (
    <Layers>
      {open && (
        <Overlay title="Sign out?" surface="account" className="kb-sign-out" describedBy={said} onClose={close} returnFocusTo={returnFocusTo}>
          <div className="kb-sign-out-body">
            <div id={said} className="kb-sign-out-said">
              {open.unsent && <p>You have unsent words on this device. Signing out deletes them.</p>}
              {open.unanswered && <p>Something you sent has had no answer yet. If you sign out now, you won&apos;t be told what came of it.</p>}
            </div>
            {refused && <RefusalLine className="kb-acct-refusal">{refused}</RefusalLine>}
            <ButtonRow align="end">
              {/* Stay is first, so focus starts on it: the way that loses nothing. */}
              <GlassButton kind="primary" disabled={busy} onClick={close}>Stay signed in</GlassButton>
              <GlassButton busy={busy} onClick={() => void signOut()}>Sign out</GlassButton>
            </ButtonRow>
          </div>
        </Overlay>
      )}
    </Layers>
  );

  return { press, busy, refusal: open ? null : refused, question, asking: open !== null, clear, end };
}
