/**
 * Sign in: an address is asked for a code (and a link) by email, and the code is then entered. No password, and no login is made here:
 * only an application makes one (Application.tsx), so an address with no account is told by email how to apply. No invite, no box to check
 * and no version of the code of conduct is sent.
 *
 * At /register this screen stands only where the application cannot: an emailed link's panel (LinkPanel.tsx), and a session signed in
 * with no account (OpenAccount.tsx). It draws no form of its own there. Once the link is set aside or refused, the page is the
 * application again where this browser asked for its code there and the link was only set aside; else it moves to Sign in, which sends an
 * applicant's login a new code, with a refused link's sentence said there.
 *
 * A code asked for leaves a note in this browser (asked.ts), so the email's link needs no press here, and the page comes back at the code
 * where it was closed or dropped meanwhile.
 *
 * On the glass, in the Settings board's parts (the glass plan, section 8): its heading, its fields and its
 * buttons; signed out the menu bar holds Back to the board alone. The form stands in a 680px column and the
 * other ways in in an aside to its right (the backfill design, section 2; board 14): on Sign in "New
 * here?" with Register, on Register "Already playing?" with Sign in, and on both "Stuck?" with Reach a person.
 * On the phone the aside stacks under the form. The code's step is CodeStep.tsx.
 *
 * Every word about the address is the server's and is the same for every address: this screen
 * never says whether an address has an account and shows no different step ("A response never proves a
 * private fact").
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useKayfa } from '../context.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { addressOf, useLocation, useNavigate } from '../router.tsx';
import { CodeStep, NO_ANSWER, sentence, Stuck, waitForDoor, type Bar, type Sent } from './CodeStep.tsx';
import { useLanding } from './landing.ts';
import { LinkPanel } from './LinkPanel.tsx';
import { useLinkHand } from './LinkHand.tsx';
import { deviceStorage, askedOn, forgetAsked, noteAsked } from './asked.ts';
import { tokenHashOf } from './link.ts';
import { safeNext } from './next.ts';
import { Barred } from './Barred.tsx';
import { OpenAccount } from './OpenAccount.tsx';
import { useSession } from './session.ts';
import './account.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';

type Refusal = { readonly text: string; readonly field: 'email' | null };

export function SignInScreen({ mode, onLinkLeft }: {
  readonly mode: 'sign-in' | 'register';
  /** At /register: the emailed link is no longer in hand, and the page stays. */
  readonly onLinkLeft?: () => void;
}) {
  const { api, settings } = useKayfa();
  const session = useSession();
  const location = useLocation();
  const { query } = location;
  const navigate = useNavigate();
  const registering = mode === 'register';
  /* The "New here?" words say how registration works in this instance's mode. */
  const howToRegister = settings.registrationMode === 'open'
    ? 'Anyone can register. The same email code signs you in after.'
    : settings.registrationMode === 'closed'
      ? 'Registration is closed right now.'
      : 'Registering takes an invite from someone who plays. The same email code signs you in after.';
  const next = safeNext(query.get('next'));
  const toOther = (path: string) => (query.get('next') ? `${path}?next=${encodeURIComponent(next)}` : path);
  const errId = 'kb-sign-in-error';

  /* The emailed link's token, held in memory only: the address loses its fragment as the screen stands (the query stays, `next` with it), so no history entry holds it. A provider above (link hand, LinkHand.tsx) keeps it, and whether this page's press signed in, across the screen starting afresh under the account the press signed in; with none the screen's own state holds it. */
  const hand = useLinkHand();
  const [start] = useState(() => hand ? hand.read(location.hash, location.path) : { tokenHash: tokenHashOf(location.hash), pressed: false });
  /* The code this browser asked for here within the hour is still awaited: the screen opens at the code, for that address, which it never shows. */
  const [awaited, setAwaited] = useState(() => (start.tokenHash === null ? askedOn(deviceStorage(), api.now(), mode) : null));
  const [step, setStep] = useState<'email' | 'code'>(awaited === null ? 'email' : 'code');
  const [email, setEmail] = useState(awaited ?? '');
  const [busy, setBusy] = useState<'sending' | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  /* A code that signed in keeps the form as it was until the board is ready: the code's step shares this, so the address's form waits too. */
  const landing = useLanding();
  const [sent, setSent] = useState<Sent | null>(null);
  /* Set when Auth refused the sign-in because the login is barred: shown plainly, the bar's own screen, while signed out. */
  const [barred, setBarred] = useState<Bar | null>(null);
  const emailField = useRef<HTMLInputElement>(null);
  /* Set by a press that takes the code's form away, so the keyboard goes to the address and not to the top of the page. */
  const pressedBack = useRef(false);
  /* The ask under way, by number: going back to the form gives it up, and its answer is then nobody's. */
  const asking = useRef(0);
  /* The door's two quiet tells: when the form first rendered (set once), and what the hidden website field holds. A person never fills that field; the account function reads both. */
  const shownAt = useRef<number | null>(null);
  shownAt.current ??= Date.now();
  const [website, setWebsite] = useState('');
  const [link, setLinkState] = useState<string | null>(start.tokenHash);
  const setLink = (value: string | null) => { hand?.hold(value, location.path); setLinkState(value); };
  /* The panel gave the link up: set aside, or refused. */
  const [left, setLeft] = useState(false);
  const leaveLink = () => { setLink(null); setLeft(true); };
  useEffect(() => { hand?.hold(link, location.path); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once: the link this screen started with is held for this page
  useEffect(() => { if (link !== null && location.hash !== '') navigate(addressOf(location), { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as the screen stands: the fragment is read at mount and later changes of the address must not run it again
  /* A refusal of the link while a session already holds an account: the screen stays on the form with the sentence, and Stay signed in is the way on. */
  const [held, setHeld] = useState(false);
  /* Back to the form, without an address the browser kept: whoever is here now may not have typed it. */
  const toForm = () => {
    asking.current += 1;
    setBusy(null);
    if (awaited !== null) { setEmail(''); setAwaited(null); }
    setStep('email');
    setRefusal(null);
  };
  /* Leaving the page the link came to sets it aside, though the routes keep this same screen across Sign in and Register: the next page shows its ordinary form. The provider drops its hand on the same move. */
  const mountedAt = useRef(location.path);
  useEffect(() => {
    if (mountedAt.current === location.path) return;
    mountedAt.current = location.path;
    setLink(null);
    setLeft(false);
    setHeld(false);
    if (awaited !== null) toForm();
  }, [location.path]); // eslint-disable-line react-hooks/exhaustive-deps -- only a change of the page runs it

  /*
   * At /register, where a link given up leaves the page. A session with an account goes on, as below, and one with none keeps the page for
   * its invite. Signed out, the application opens at its code where this browser asked there and the link was only set aside; else, and
   * after any refusal, Sign in, with the refusal kept.
   */
  useEffect(() => {
    if (!registering || !left || session === null || (session.account && refusal === null)) return;
    if ((session.signedIn && !session.account) || (refusal === null && askedOn(deviceStorage(), api.now(), 'register') !== null)) { onLinkLeft?.(); return; }
    /* This move is the screen's own, so the effect above does not set aside what it carries; and the keyboard goes to the address. */
    mountedAt.current = '/sign-in';
    pressedBack.current = true;
    navigate(toOther('/sign-in'), { replace: true });
  }, [left, session, refusal]); // eslint-disable-line react-hooks/exhaustive-deps -- the link's end and who is signed in decide it
  /* While a link is held the screen stays: the link's panel says who is signed in, and its Continue is what moves on. */
  useEffect(() => { if (session?.account && link === null && !held) navigate(next, { replace: true }); }, [session?.account, link, held, navigate, next]);
  /* The session's first answer draws the form, so the address is only there to focus once it has come. */
  const waiting = session === null;
  useEffect(() => {
    if (step === 'email' && pressedBack.current) emailField.current?.focus();
    pressedBack.current = false;
  }, [step, waiting, mode]);

  const title = <PageHead title={registering ? 'Register' : 'Sign in'} />;
  if (session === null) return <div className="kb-acct" aria-busy="true" />;
  if (link === null && session.signedIn && !session.account) return <div className="kb-acct">{title}<CalmRegion className="kb-acct-panel"><OpenAccount /></CalmRegion></div>;

  const back = () => { pressedBack.current = true; toForm(); };
  /* The address is given up: nothing of it is come back to. */
  const leaveBar = () => { setBarred(null); forgetAsked(deviceStorage()); back(); setSent(null); };
  if (barred) return <Barred until={barred.until} signedIn={false} onLeave={leaveBar} />;

  /* Sends the ask. Null where it was given up: its answer is nobody's. It makes no login, so the door has no least time to wait out. */
  const send = async (): Promise<Sent | { readonly refusal: string; readonly field: Refusal['field'] } | null> => {
    const mine = ++asking.current;
    const givenUp = () => asking.current !== mine;
    try {
      const shownFor = await waitForDoor(shownAt.current!, false);
      const r = await api.requestCode(email.trim(), null, next === '/' ? null : next, null, { shownFor, website });
      if (givenUp()) return null;
      if (!r.ok) return { refusal: sentence(r.field, r.error), field: r.field === 'email' ? r.field : null };
      /* The same for every address: it says only what this browser typed. */
      noteAsked(deviceStorage(), email.trim(), api.now(), 'sign-in');
      return r.value;
    } catch {
      return givenUp() ? null : { refusal: NO_ANSWER, field: null };
    }
  };

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || landing.busy) return;
    setBusy('sending');
    setRefusal(null);
    const mine = asking.current + 1;
    const r = await send();
    if (asking.current !== mine) return;
    setBusy(null);
    if (r === null) return;
    if ('refusal' in r) { setRefusal({ text: r.refusal, field: r.field }); return; }
    setSent(r);
    setStep('code');
  };

  const alert = refusal && <RefusalLine id={errId} className="kb-acct-refusal">{refusal.text}</RefusalLine>;
  const stay = held && <GlassButton onClick={() => navigate(next, { replace: true })}>Stay signed in</GlassButton>;
  /* The other ways in: the other screen with why, and a person for the player who cannot get a code. */
  const aside = (
    <CalmRegion as="aside" aria-label="Other ways in" className="kb-door-aside">
      <section aria-labelledby="kb-door-other">
        <h2 id="kb-door-other" className="kb-door-heading">{registering ? 'Already playing?' : 'New here?'}</h2>
        <p className="kb-door-text">{registering ? 'Sign in with the email you registered.' : howToRegister}</p>
        <GlassButton to={toOther(registering ? '/sign-in' : '/register')}>{registering ? 'Sign in' : 'Register'}</GlassButton>
      </section>
      <Stuck />
    </CalmRegion>
  );

  if (link !== null) {
    return (
      <div className="kb-acct kb-sign-in">
        {title}
        <div className="kb-door">
          <CalmRegion className="kb-door-form">
            <LinkPanel tokenHash={link} signedIn={start.pressed} registering={registering} onAside={leaveLink} onRefused={(text) => { setHeld(session.account !== null); setRefusal({ text, field: null }); leaveLink(); }} onBarred={(bar) => { setLink(null); setBarred(bar); }} />
          </CalmRegion>
          {aside}
        </div>
      </div>
    );
  }
  /* Register has no form of its own: a moment with no link, on the way to the application or to Sign in. */
  if (registering) return <div className="kb-acct" aria-busy="true" />;
  return (
    <div className="kb-acct kb-sign-in">
      {title}
      <div className="kb-door">
        <CalmRegion className="kb-door-form">
        {step === 'email' ? (
          <form aria-label="Sign in" aria-busy={busy === 'sending'} onSubmit={(e) => void ask(e)} noValidate>
            <p className="kb-acct-lead">No password. We email you a code and a link; either one signs you in.</p>
            <label className="kb-acct-row kb-acct-field">
              <span className="kb-acct-row-label">Email address</span>
              <input ref={emailField} className="kb-acct-input" type="email" name="email" autoComplete="email" readOnly={busy === 'sending'} value={email} onChange={(e) => setEmail(e.target.value)}
                aria-invalid={refusal?.field === 'email' ? true : undefined} aria-describedby={refusal?.field === 'email' ? errId : undefined} />
            </label>
            {/* The honeypot: a field no player sees, reaches by Tab or hears. It is off-screen, not display:none, so a bot that fills every field fills it. Two risks, both held: a bot must fill it, and a password manager or browser autofill must not (it would refuse a real person without a word), so it is named kb_xq7 (a meaningless name: browsers and password managers key their autofill on names like website, url, company or address, so nothing recognizable is left to match; the wire key the door carries stays website), autocomplete is off, and the managers' ignore hints are set. */}
            <div aria-hidden="true" className="kb-door-pot">
              <input type="text" name="kb_xq7" tabIndex={-1} autoComplete="off" data-1p-ignore="" data-lpignore="true" data-bwignore="true" data-form-type="other" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>
            {alert}
            <ButtonRow><GlassButton type="submit" kind="primary" busy={busy !== null || landing.busy}>Send a code</GlassButton>{stay}</ButtonRow>
          </form>
        ) : (
          <CodeStep email={email} sent={sent} landing={landing} onResend={send} onBack={back} onBarred={setBarred} onSignedIn={() => setHeld(false)} stay={stay} />
        )}
        </CalmRegion>
        {aside}
      </div>
    </div>
  );
}
