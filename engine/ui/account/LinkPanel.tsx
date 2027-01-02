/**
 * The emailed link's panel, where the form would stand while a link is in hand (on Sign in, and on Register). Opening a page never spends the link for a
 * mail scanner, which is not the browser that asked for the code: there, and anywhere else with no note (asked.ts), only a press does.
 * In the browser that asked, signed out, the panel uses the link by itself, once, when the page is on show, and goes on where the address
 * it signed in is the note's (docs/plans/2026-12-29-one-move-in-design.md, section 4). Each state is one sentence in a status region that
 * takes focus when it stands, so a screen reader hears what changed; the way out of each is a button on the panel, which a sign-in the
 * panel made itself gains after LOAD_LIMIT_MS with no answer.
 *
 * The panel does not leave the screen: it asks the screen to set the link aside (`onAside`, which shows the form, or lets the
 * screen's own move on to `next` run) or to show the form with the server's refusal (`onRefused`).
 *
 * The press holds the arrival (player.tsx, holdArrival), so the page stays signed out around the "You are signed in as …" notice while
 * the board is read behind it; Continue releases it, and stays busy on the notice until the board is shown.
 */
import { useEffect, useRef, useState } from 'react';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { usePlayerIfAny } from '../player.tsx';
import { useLocation } from '../router.tsx';
import { waitsLit } from '../wait.ts';
import { askedFor, deviceStorage, forgetAsked, sameAddress } from './asked.ts';
import { useLanding } from './landing.ts';
import { useLinkHand } from './LinkHand.tsx';
import { waitingKept } from './providers/waiting.ts';
import { addressSignedIn, goOnNamed } from './said.ts';
import { answeredLate, clearUnchecked, NOT_ASKED, setUnchecked, setWhy, useSession } from './session.ts';

type Props = {
  readonly tokenHash: string;
  /** The press already signed in: the screen started afresh under the account it signed in, and says so rather than asking again. */
  readonly signedIn?: boolean;
  readonly registering: boolean;
  readonly onAside: () => void;
  readonly onRefused: (sentence: string) => void;
  /** Auth refused the link because the login is barred: the screen shows the bar, plainly, as it does after a code. */
  readonly onBarred: (bar: { readonly until: string | null | undefined }) => void;
};
/** `auto`: the panel presses for itself, in the browser that asked for the code. */
type Phase = 'auto' | 'ready' | 'done';

export function LinkPanel({ tokenHash, signedIn = false, registering, onAside, onRefused, onBarred }: Props) {
  const { api } = useKayfa();
  const session = useSession();
  const hand = useLinkHand();
  const markPressed = (pressed: boolean) => hand?.setPressed(pressed);
  /* Whether a session was here before the press: it says who the link would sign out. Read as the panel stands, and again as it would press for itself. */
  const [wasSignedIn, setWasSignedIn] = useState(() => session?.signedIn === true);
  const [phase, setPhase] = useState<Phase>(() => (signedIn ? 'done' : session?.signedIn !== true && askedFor(deviceStorage(), api.now()) !== null ? 'auto' : 'ready'));
  /* The address this browser asked for, read again as the panel presses for itself; none where the player presses. */
  const asked = useRef<string | null>(null);
  /* The panel's own press has had no answer for LOAD_LIMIT_MS. */
  const [slow, setSlow] = useState(false);
  /* The session as it is now: a press made by the panel goes on after its awaits. */
  const latest = useRef(session);
  latest.current = session;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [address, setAddress] = useState<string | null>(null);
  /* The address could not be read: the states then say their sentence without it. */
  const [unread, setUnread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  /* A sign-out that did not work: said in the alert, with the address the browser is still signed in as. */
  const [stillIn, setStillIn] = useState(false);
  const { path } = useLocation();
  const player = usePlayerIfAny();
  const playerNow = useRef(player);
  playerNow.current = player;
  const landing = useLanding();
  const landed = useRef<() => void>(() => {});
  const release = useRef<(() => void) | null>(null);
  const free = () => { release.current?.(); release.current = null; };
  /* Leaving the panel lets the arrival go on. */
  useEffect(() => free, []); // eslint-disable-line react-hooks/exhaustive-deps -- once: `free` reads a ref
  /* Continue was pressed with the page still signed out: the notice stands until the board is shown, or the arrival is dropped. */
  const [continuing, setContinuing] = useState(false);
  useEffect(() => { if (continuing && !landing.busy) onAside(); }, [continuing, landing.busy]); // eslint-disable-line react-hooks/exhaustive-deps -- only the end of the wait sets the link aside
  const proceed = (named: string | null | undefined) => {
    if (continuing) return;
    /* Read before the release: a session taken already (a switch from a signed-in account) moves on as it always did. */
    const taken = latest.current !== null && latest.current.account !== null;
    clearUnchecked();
    /* Only now is the sign-in known to be this player's: a page left or loaded again at the notice connects nothing. */
    void goOnNamed(api, named);
    free();
    if (taken) { onAside(); return; }
    landed.current();
    setContinuing(true);
  };
  const lead = useRef<HTMLParagraphElement>(null);

  /* The address a session is signed in as is read from the backend, for the one who holds it. */
  useEffect(() => {
    let live = true;
    if (wasSignedIn || phase === 'done') void api.signInAddress().then((a) => { if (live) setAddress(a); }, () => { if (live) setUnread(true); });
    return () => { live = false; };
  }, [api, wasSignedIn, phase]);

  /* Focus follows each state: the first sentence, once there are words in it. */
  const waiting = address === null && !unread;
  const stateKey = phase === 'auto' ? 'auto' : phase === 'done' ? (waiting ? 'pending' : 'done') : wasSignedIn ? (waiting ? 'pending' : 'already') : 'ready';
  useEffect(() => { if (stateKey !== 'pending') lead.current?.focus(); }, [stateKey]);

  const press = async () => {
    if (busy || continuing) return;
    setBusy(true);
    setLost(false);
    /*
     * The gate compares the address where the session takes this panel away first (WhoseSignIn.tsx). A link the player presses may be anybody's,
     * so with a provider's account waiting to be connected it is the gate's too, and its address always said. Over a session the gate would
     * stand at once and say the address of the one the link is about to sign out, so there it is asked only after the answer: for a login
     * with no account, for an account yet to agree to the code of conduct (whose page takes this panel away), or where the player has left.
     * Any other with an account has its notice here, and connects nothing if that is left.
     */
    const check = asked.current ?? (waitingKept(api) !== null ? NOT_ASKED : null);
    if (check !== null && !wasSignedIn) setUnchecked(check);
    /* Marked before the answer: it changes the session, and the screen may start afresh before this function resumes. */
    markPressed(true);
    free();
    release.current = player?.holdArrival() ?? null;
    landed.current = landing.press();
    const limit = phase === 'auto' ? setTimeout(() => setSlow(true), LOAD_LIMIT_MS) : undefined;
    try {
      const r = await api.verifyLink(tokenHash);
      clearTimeout(limit);
      if (r.ok && !r.value.barred) forgetAsked(deviceStorage());
      if (!r.ok || r.value.barred) clearUnchecked();
      else if (!r.value.account) {
        setWhy(r.value.why ?? null);
        if (check !== null && wasSignedIn) setUnchecked(check);
      } else if (check !== null && wasSignedIn) {
        /*
         * Asked after the answer, so the gate says the address the link signed in and never the one it signed out. Not waited for: the
         * panel goes on at once, as the session the link brought starts the screen afresh.
         */
        void api.session().then((now) => { if (!now.conductAccepted) setUnchecked(check); }, () => undefined);
      }
      /* The player took the way out, or the screen started afresh: what is here now is not this press's to change. */
      if (!mounted.current) {
        if (r.ok && !r.value.barred && check !== null) answeredLate(check, await addressSignedIn(api));
        return;
      }
      if (!r.ok) { free(); markPressed(false); onRefused(r.error); return; }
      if (r.value.barred) { free(); markPressed(false); onBarred(r.value.barred); return; }
      if (!r.value.account) { free(); markPressed(false); onAside(); return; }
      let read: string | null = null;
      if (asked.current !== null) {
        read = await addressSignedIn(api);
        if (!mounted.current) return;
        if (read !== null && sameAddress(read, asked.current)) { proceed(read); return; }
      }
      setAddress(read);
      setUnread(asked.current !== null && read === null);
      setPhase('done');
    } catch {
      clearTimeout(limit);
      if (!mounted.current) return;
      free();
      markPressed(false);
      setLost(true);
      setPhase('ready');
    } finally {
      setBusy(false);
    }
  };

  /*
   * The panel's own press: once for its life, on a page on show (one a browser opens ahead of time is not). It is made a tick after the
   * effect, so StrictMode's first run, cleaned up at once, neither spends the link nor has the hold its press takes let go.
   */
  const pressNow = useRef(press);
  pressNow.current = press;
  const began = useRef(false);
  useEffect(() => {
    if (phase !== 'auto' || began.current) return;
    let tick: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(tick);
      tick = setTimeout(() => {
        began.current = true;
        document.removeEventListener('visibilitychange', start);
        /* Another tab may have signed in while this one was not looked at (taken already, or still arriving): the link would sign that account out, so it asks as it does in any signed-in browser. */
        if (latest.current?.signedIn || playerNow.current?.heard?.signedIn) { setWasSignedIn(true); setPhase('ready'); return; }
        /* Read again: another tab may have asked for another address. */
        asked.current = askedFor(deviceStorage(), api.now());
        if (asked.current === null) setPhase('ready');
        else void pressNow.current();
      }, 0);
    };
    document.addEventListener('visibilitychange', start);
    start();
    return () => { clearTimeout(tick); document.removeEventListener('visibilitychange', start); };
  }, [api, phase]);
  /* The sign-out is out. The ref is the guard, since a second press in one tick comes before the state is drawn. */
  const [leaving, setLeaving] = useState(false);
  const signingOut = useRef(false);
  const signOut = async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    setLeaving(true);
    /* The hand is cleared first: signing out changes the account, the screen may start afresh before this call answers, and it must not start in the signed-in phase of a link whose session is gone. The screen's own link is set aside after, so its move on to `next` does not run while the account is still there. */
    hand?.hold(null, '');
    setStillIn(false);
    try {
      await api.signOut();
    } catch {
      /* Nobody is moved on believing they are out: the panel stays, says so, and the press can be made again. The hand holds the link as it did. */
      hand?.hold(tokenHash, path);
      hand?.setPressed(true);
      setStillIn(true);
      return;
    } finally {
      signingOut.current = false;
      setLeaving(false);
    }
    player?.dropArrival();
    clearUnchecked();
    free();
    onAside();
  };

  const names = phase === 'auto' ? 'Signing you in…' : phase === 'done'
    ? (address !== null ? `You are signed in as ${address}.` : unread ? 'You are signed in.' : '')
    : wasSignedIn
      ? (address !== null ? `This browser is signed in as ${address}. Using the link signs that account out.` : unread ? 'This browser is already signed in. Using the link signs that account out.' : '')
      : registering ? 'This link signs you in, and finishes signing you up if you are new. It works once.' : 'This link signs you in. It works once.';

  return (
    <div aria-busy={phase !== 'auto' && busy}>
      <p role="status" ref={lead} tabIndex={-1} className="kb-acct-lead">{names}</p>
      {lost && <RefusalLine className="kb-acct-refusal">{LOST_ANSWER}</RefusalLine>}
      {/* refusal-line: the screen's own sentence, never server text */}
      {stillIn && <p role="alert" className="kb-acct-refusal">{address !== null ? `Signing out did not work. You are still signed in as ${address}.` : 'Signing out did not work. You are still signed in.'}</p>}
      {phase === 'auto' ? (
        slow && !continuing && <ButtonRow><GlassButton onClick={onAside}>Use a code instead</GlassButton></ButtonRow>
      ) : phase === 'done' ? (
        <ButtonRow>
          <GlassButton kind="primary" busy={continuing} held={waitsLit() && leaving} onClick={() => proceed(waiting ? undefined : address)}>Continue</GlassButton>
          <GlassButton busy={waitsLit() && leaving} onClick={() => void signOut()}>Not you? Sign out</GlassButton>
        </ButtonRow>
      ) : wasSignedIn ? (
        <ButtonRow>
          <GlassButton kind="primary" busy={busy || continuing} onClick={() => void press()}>{lost ? 'Try again' : 'Sign in with the link'}</GlassButton>
          <GlassButton onClick={onAside}>Stay signed in</GlassButton>
        </ButtonRow>
      ) : (
        <ButtonRow>
          <GlassButton kind="primary" busy={busy || continuing} onClick={() => void press()}>{lost ? 'Try again' : 'Sign in'}</GlassButton>
          <GlassButton onClick={onAside}>Use a code instead</GlassButton>
        </ButtonRow>
      )}
    </div>
  );
}
