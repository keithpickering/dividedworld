/**
 * Signing out, shared by Settings, Account and the HUD's account menu, so the two cannot drift (docs/plans/2026-12-28-account-menu-design.md,
 * sections 3 and 5). A sign-out deletes the account's unsent work from this device (player.tsx), so where there is any it asks first, and says
 * what goes; where there is none, one press signs out. The check reads this device alone, on the press alone.
 */
import { useId, useRef, useState, type ReactNode } from 'react';
import { hasLeft } from '../cards/left-form.ts';
import { hasDrafts } from '../composer/draft.ts';
import { useKayfa } from '../context.tsx';
import { presses } from '../data/unanswered.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Layers } from '../glass/layer.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { asksToLeave } from '../release.ts';
import { useNavigate } from '../router.tsx';
import { useSession } from './session.ts';
import './account.css';

const FAILED = 'Signing out could not be done right now; try again.';

export interface SignOut {
  /** The control's press: signs out, or opens the question. It does nothing while a sign-out is out. */
  readonly press: () => void;
  /** A sign-out is out: the auth client may retry for half a minute before it answers. */
  readonly busy: boolean;
  /** Why the last sign-out failed, for the caller to show; null while the question is open, which shows it itself. */
  readonly refusal: string | null;
  /** The question, rendered by the caller whether or not it is open, and apart from any popup the press closes. */
  readonly question: ReactNode;
  /** Takes the refusal down. */
  readonly clear: () => void;
}

/** `returnFocusTo` is where the question gives focus back when the control that opened it has gone, as a menu's item has. */
export function useSignOut({ returnFocusTo }: { readonly returnFocusTo?: () => HTMLElement | null } = {}): SignOut {
  const { api } = useKayfa();
  const account = useSession()?.account ?? null;
  const navigate = useNavigate();
  const said = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  /* What the open question is about, and whose: it is nobody else's to answer. */
  const [asked, setAsked] = useState<{ readonly account: string; readonly unsent: boolean; readonly unanswered: boolean } | null>(null);
  /* A ref, so that two presses before the page draws again send one. */
  const out = useRef(false);
  const open = asked !== null && asked.account === account ? asked : null;

  const signOut = async () => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    setFailed(null);
    try {
      await api.signOut();
      setAsked(null);
      /* The move to the index is the signed-out session's: the router may hear of the account's end after this call (engine/ui/router.tsx). */
      navigate('/', { afterAccountChange: true });
    } catch {
      setFailed(FAILED);
    } finally {
      out.current = false;
      setBusy(false);
    }
  };

  const press = () => {
    if (out.current) return;
    setFailed(null);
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
    if (out.current) return;
    setAsked(null);
    setFailed(null);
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
            {failed && <RefusalLine className="kb-acct-refusal">{failed}</RefusalLine>}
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

  return { press, busy, refusal: open ? null : failed, question, clear: () => setFailed(null) };
}
