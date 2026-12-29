/**
 * The emailed link's panel, where Sign in and Register hold the form while a link is in hand. Opening a page never spends the
 * link (a mail scanner opens links, too): only the press does. Each state is one sentence in a status region that takes focus when
 * it stands, so a screen reader hears what changed; the way out of each is a button on the panel (the design, section 3).
 *
 * The panel does not leave the screen: it asks the screen to set the link aside (`onAside`, which shows the form, or lets the
 * screen's own move on to `next` run) or to show the form with the server's refusal (`onRefused`).
 *
 * The press holds the arrival (player.tsx, holdArrival), so the page stays signed out around the "You are signed in as …" notice while
 * the board is read behind it; Continue releases it, and stays busy on the notice until the board is shown.
 */
import { useEffect, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { usePlayerIfAny } from '../player.tsx';
import { useLocation } from '../router.tsx';
import { useLanding } from './landing.ts';
import { useLinkHand } from './LinkHand.tsx';
import { setWhy, useSession } from './session.ts';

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
type Phase = 'ready' | 'done';

export function LinkPanel({ tokenHash, signedIn = false, registering, onAside, onRefused, onBarred }: Props) {
  const { api } = useKayfa();
  const session = useSession();
  const hand = useLinkHand();
  const markPressed = (pressed: boolean) => hand?.setPressed(pressed);
  /* Whether a session was here before the press: it says who the link would sign out. Read once, as the panel stands. */
  const [wasSignedIn] = useState(() => session?.signedIn === true);
  const [phase, setPhase] = useState<Phase>(signedIn ? 'done' : 'ready');
  const [address, setAddress] = useState<string | null>(null);
  /* The address could not be read: the states then say their sentence without it. */
  const [unread, setUnread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  /* A sign-out that did not work: said in the alert, with the address the browser is still signed in as. */
  const [stillIn, setStillIn] = useState(false);
  const { path } = useLocation();
  const player = usePlayerIfAny();
  const landing = useLanding();
  const landed = useRef<() => void>(() => {});
  const release = useRef<(() => void) | null>(null);
  const free = () => { release.current?.(); release.current = null; };
  /* Leaving the panel lets the arrival go on. */
  useEffect(() => free, []); // eslint-disable-line react-hooks/exhaustive-deps -- once: `free` reads a ref
  /* Continue was pressed with the page still signed out: the notice stands until the board is shown, or the arrival is dropped. */
  const [continuing, setContinuing] = useState(false);
  useEffect(() => { if (continuing && !landing.busy) onAside(); }, [continuing, landing.busy]); // eslint-disable-line react-hooks/exhaustive-deps -- only the end of the wait sets the link aside
  const proceed = () => {
    if (continuing) return;
    /* Read before the release: a session taken already (a switch from a signed-in account) moves on as it always did. */
    const taken = session !== null && session.account !== null;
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
  const stateKey = phase === 'done' ? (waiting ? 'pending' : 'done') : wasSignedIn ? (waiting ? 'pending' : 'already') : 'ready';
  useEffect(() => { if (stateKey !== 'pending') lead.current?.focus(); }, [stateKey]);

  const press = async () => {
    if (busy) return;
    setBusy(true);
    setLost(false);
    /* Marked before the answer: it changes the session, and the screen may start afresh before this function resumes. */
    markPressed(true);
    free();
    release.current = player?.holdArrival() ?? null;
    landed.current = landing.press();
    try {
      const r = await api.verifyLink(tokenHash);
      if (!r.ok) { free(); markPressed(false); onRefused(r.error); return; }
      if (r.value.barred) { free(); markPressed(false); onBarred(r.value.barred); return; }
      if (!r.value.account) { free(); markPressed(false); setWhy(r.value.why ?? null); onAside(); return; }
      setAddress(null);
      setUnread(false);
      setPhase('done');
    } catch {
      free();
      markPressed(false);
      setLost(true);
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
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
    }
    player?.dropArrival();
    free();
    onAside();
  };

  const names = phase === 'done'
    ? (address !== null ? `You are signed in as ${address}.` : unread ? 'You are signed in.' : '')
    : wasSignedIn
      ? (address !== null ? `This browser is signed in as ${address}. Using the link signs that account out.` : unread ? 'This browser is already signed in. Using the link signs that account out.' : '')
      : registering ? 'This link signs you in, and finishes signing you up if you are new. It works once.' : 'This link signs you in. It works once.';

  return (
    <div aria-busy={busy}>
      <p role="status" ref={lead} tabIndex={-1} className="kb-acct-lead">{names}</p>
      {lost && <RefusalLine className="kb-acct-refusal">{LOST_ANSWER}</RefusalLine>}
      {/* refusal-line: the screen's own sentence, never server text */}
      {stillIn && <p role="alert" className="kb-acct-refusal">{address !== null ? `Signing out did not work. You are still signed in as ${address}.` : 'Signing out did not work. You are still signed in.'}</p>}
      {phase === 'done' ? (
        <ButtonRow>
          <GlassButton kind="primary" busy={continuing} onClick={proceed}>Continue</GlassButton>
          <GlassButton onClick={() => void signOut()}>Not you? Sign out</GlassButton>
        </ButtonRow>
      ) : wasSignedIn ? (
        <ButtonRow>
          <GlassButton kind="primary" busy={busy} onClick={() => void press()}>{lost ? 'Try again' : 'Sign in with the link'}</GlassButton>
          <GlassButton onClick={onAside}>Stay signed in</GlassButton>
        </ButtonRow>
      ) : (
        <ButtonRow>
          <GlassButton kind="primary" busy={busy} onClick={() => void press()}>{lost ? 'Try again' : 'Sign in'}</GlassButton>
          <GlassButton onClick={onAside}>Use a code instead</GlassButton>
        </ButtonRow>
      )}
    </div>
  );
}
