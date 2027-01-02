/**
 * A session with no account yet: the emailed link landed (Auth itself signed the player in) or a
 * code was entered without a valid invite. It says why, in the server's words, and offers the way
 * on: an invite while the instance asks for one, or the wait while registration is closed. It
 * always offers the way out too: sign out, or use another address ("No player is ever stuck").
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { CONTACT_PATH } from '../contact/Contact.tsx';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER, SIGN_OUT_FAILED } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { waitOf } from '../glass/press.tsx';
import { useLocation, useNavigate } from '../router.tsx';
import { useSession, useUnchecked, useWhy } from './session.ts';
import { WhoseSignIn } from './WhoseSignIn.tsx';
import './account.css';
import { usePlayer, usePlayerIfAny } from '../player.tsx';
import { useLanding } from './landing.ts';
import { useWaiting } from './providers/waiting.ts';
import { addressSignedIn, goOnNamed } from './said.ts';
import { CalmRegion } from '../glass/Calm.tsx';
import { Accept } from '../conduct/Accept.tsx';
import { Barred } from './Barred.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';

export function OpenAccount() {
  const { api, settings } = useKayfa();
  const navigate = useNavigate();
  const why = useWhy();
  const [invite, setInvite] = useState('');
  const [out, setOut] = useState<'open' | 'out' | 'other' | null>(null);
  const busy = out !== null;
  const [refusal, setRefusal] = useState<string | null>(null);
  /* Opening the account keeps this form until the board is ready; the ways out stay usable. */
  const landing = useLanding();
  const player = usePlayerIfAny();
  const closed = settings.registrationMode === 'closed';
  /*
   * Whose account this would open, said on the form while a provider's account waits, since opening it connects that: after a reload nothing
   * else here says. Null while it is read, or where it cannot be. Read again as the page hears a session.
   */
  const [address, setAddress] = useState<string | null>(null);
  const heard = player?.heard;
  const waits = useWaiting(api) !== null;
  useEffect(() => {
    if (!waits) return;
    let live = true;
    void addressSignedIn(api).then((read) => { if (live) setAddress(read); });
    return () => { live = false; };
  }, [api, heard, waits]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || landing.busy) return;
    setOut('open');
    setRefusal(null);
    const landed = landing.press();
    /* The address the form showed as it was pressed: the session may be another's by the time it answers. */
    const named = address ?? undefined;
    try {
      const r = await api.openAccount(invite.trim() === '' ? null : invite.trim());
      if (!r.ok) setRefusal(`${r.error}${closed ? '' : '; open the account with another invite'}`);
      else if (r.value.opened) { void goOnNamed(api, named); landed(); }
      /* Opened: the session listener moves every screen on; there is nothing more to do here. */
    } catch {
      setRefusal(LOST_ANSWER);
    } finally {
      setOut(null);
    }
  };

  const leave = async (then?: string) => {
    if (busy) return;
    setOut(then ? 'other' : 'out');
    setRefusal(null);
    try {
      await api.signOut();
      player?.dropArrival();
      /* The move is the signed-out reader's: the router keeps it through the account change it hears next. */
      if (then) navigate(then, { afterAccountChange: true });
    } catch {
      setRefusal(SIGN_OUT_FAILED);
    } finally {
      setOut(null);
    }
  };

  return (
    <form className="kb-open-account" aria-labelledby="kb-open-account-title" onSubmit={(e) => void submit(e)}>
      <h2 id="kb-open-account-title" className="kb-acct-section-title kb-glass-display">You are signed in, with no account yet</h2>
      {waits && address !== null && <p className="kb-acct-text">You are signed in as {address}.</p>}
      {why && <p className="kb-acct-notice">{why}</p>}
      {closed ? (
        <p className="kb-acct-text">Registration is closed. When an admin opens it, your next sign-in opens your account.</p>
      ) : (
        <>
          <label className="kb-acct-row kb-acct-field">
            <span className="kb-acct-row-label">Invite</span>
            <input className="kb-acct-input" value={invite} onChange={(e) => setInvite(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          <ButtonRow><GlassButton type="submit" kind="primary" {...waitOf(landing.busy ? 'open' : out, 'open', 'busy')}>Open the account</GlassButton></ButtonRow>
        </>
      )}
      {refusal && <RefusalLine className="kb-acct-refusal">{refusal}</RefusalLine>}
      <ButtonRow>
        <GlassButton {...waitOf(out, 'out', 'busy')} onClick={() => void leave()}>Sign out</GlassButton>
        <GlassButton {...waitOf(out, 'other', 'busy')} onClick={() => void leave('/sign-in')}>Use another address</GlassButton>
      </ButtonRow>
    </form>
  );
}

/**
 * Shows the bar, whose sign-in the emailed link was, or the code to accept, in place of every page for an account that has one; and the open-account path in place of a page while the player is signed in with no account; the sign-in pages are let through, and so is Reach a person
 * (/contact), since a player stuck here is the one who most needs a way to reach an admin.
 */
export function AccountGate({ children }: { readonly children: ReactNode }) {
  const session = useSession();
  const { path } = useLocation();
  const { barred } = usePlayer();
  const unchecked = useUnchecked();
  /* A bar comes first, then the code; neither lets any page through, and a stale suspension (its date passed on this clock) is no bar. */
  if (path !== CONTACT_PATH && session && (!session.signedIn || session.account !== null) && barred && session.bar) return <Barred until={session.bar.unknown ? undefined : session.bar.until} signedIn={session.signedIn} />;
  /* A sign-in the emailed link's panel made by itself, or made while a provider's account waits to be connected, is no one's to go on with until its address is the one asked for, or is said. */
  if (session?.signedIn && unchecked !== null && path !== CONTACT_PATH) return <WhoseSignIn key={session.account ?? ''} asked={unchecked} />;
  if (session?.signedIn && session.account && !session.conductAccepted) return <Accept />;
  if (session?.signedIn && !session.account && path !== '/sign-in' && path !== '/register' && path !== CONTACT_PATH) {
    return <div className="kb-acct"><CalmRegion className="kb-acct-panel"><OpenAccount /></CalmRegion></div>;
  }
  return <>{children}</>;
}
