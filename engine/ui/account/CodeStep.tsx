/**
 * The code's step: the emailed code is entered, a new one may be asked for, and another address may be used. Sign in and the application
 * page (Register) draw the same one, in the same words. Its callers differ in how a new code is asked for, and where the page goes after.
 * The words about the address are the server's, the same for every address ("A response never proves a private fact").
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { DEFAULT_DOOR } from '../../rules/instance.ts';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER } from '../data/api.ts';
import { ReachAPerson } from '../contact/Contact.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { waitOf } from '../glass/press.tsx';
import { deviceStorage, forgetAsked } from './asked.ts';
import type { useLanding } from './landing.ts';
import { goOnNamed } from './said.ts';
import { clearUnchecked, setWhy } from './session.ts';
import './account.css';

export type Sent = { readonly message: string };
export type Bar = { readonly until: string | null | undefined };

/**
 * The least time the form is open before an ask that may make a login goes out. The account function drops a sooner one and still answers that a
 * code is on its way (supabase/functions/account/core.ts), so the form waits out the rest rather than lose a person whose browser filled the
 * address in. The engine's default: the screens are not told an instance's own `door.minSeconds`.
 */
const DOOR_MS = DEFAULT_DOOR.minSeconds * 1000;

/** Waits out the rest of the door's time where the ask is `timed`, and answers how long the form has been open, to send with it. */
export async function waitForDoor(shownAt: number, timed: boolean): Promise<number> {
  const openFor = () => Math.max(0, Math.floor(Date.now() - shownAt));
  const shownFor = openFor();
  const wait = timed ? DOOR_MS - shownFor : 0;
  if (wait <= 0) return shownFor;
  await new Promise((done) => { setTimeout(done, wait); });
  /* At least what was waited for, whatever the device's clock did meanwhile. */
  return Math.max(DOOR_MS, openFor());
}

export const NO_ANSWER = 'No answer came back; ask again in a moment.';

/** A refusal on the address or the name that continues "The address" or "The name" ("is longer than 40 characters", "can hold letters ...") takes it as its prefix; any other is a sentence of its own. */
export function sentence(field: string | null | undefined, error: string): string {
  const what = field === 'email' ? 'The address' : field === 'name' ? 'The name' : null;
  if (what === null) return error;
  return /^(?:is|can) /u.test(error) ? `${what} ${error}` : error.charAt(0).toUpperCase() + error.slice(1);
}

/** A person for the player who cannot get a code, in the aside of both pages. */
export function Stuck() {
  return (
    <section aria-labelledby="kb-door-stuck">
      <h2 id="kb-door-stuck" className="kb-door-heading">Stuck?</h2>
      <p className="kb-door-text">No code arrived, or the link has expired. The admins can help.</p>
      <ReachAPerson />
    </section>
  );
}

const errId = 'kb-sign-in-error';

export function CodeStep({ email, sent, landing, onResend, onBack, onBarred, onSignedIn, stay }: {
  /** The address the code was asked for. */
  readonly email: string;
  /** The server's answer to the ask; null where the page came back at the code after a reload. */
  readonly sent: Sent | null;
  /** The page's own `useLanding()`: a code that signed in keeps the step, and the page's form behind it, busy until the board is ready. */
  readonly landing: ReturnType<typeof useLanding>;
  /** Asks for a new code. Answers the new `Sent`, a refusal to show, or null where the caller took the page elsewhere (back to its form, or gave the ask up). */
  readonly onResend: () => Promise<Sent | { readonly refusal: string } | null>;
  /** Use another address: the note is already forgotten; the caller shows its form. */
  readonly onBack: () => void;
  readonly onBarred: (bar: Bar) => void;
  /** A code that signed in (with an account or not), after the note is forgotten. */
  readonly onSignedIn?: () => void;
  /** A further button for the row. */
  readonly stay?: ReactNode;
}) {
  const { api } = useKayfa();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'sending' | 'checking' | null>(null);
  const [refusal, setRefusal] = useState<{ readonly text: string; readonly onCode: boolean } | null>(null);
  const [fresh, setFresh] = useState<Sent | null>(null);
  const [asked, setAsked] = useState(0);
  const codeField = useRef<HTMLInputElement>(null);
  useEffect(() => { codeField.current?.focus(); }, []);

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || landing.busy) return;
    setBusy('checking');
    setRefusal(null);
    const landed = landing.press();
    try {
      const r = await api.verifyCode(email.trim(), code);
      if (!r.ok) {
        setRefusal({ text: r.error, onCode: true });
        /* The wrong digits are selected, so the next try replaces them. */
        codeField.current?.focus();
        codeField.current?.select();
        return;
      }
      if (r.value.barred) { onBarred(r.value.barred); return; }
      forgetAsked(deviceStorage());
      clearUnchecked();
      if (r.value.account) void goOnNamed(api, email.trim());
      /* An open account moves the page on through the session; one that is not open shows the way on, with its reason. */
      if (!r.value.account) setWhy(r.value.why ?? null);
      else landed();
      onSignedIn?.();
    } catch {
      setRefusal({ text: LOST_ANSWER, onCode: false });
    } finally {
      setBusy(null);
    }
  };

  const again = async () => {
    if (busy || landing.busy) return;
    setBusy('sending');
    setRefusal(null);
    try {
      const r = await onResend();
      if (r === null) return;
      if ('refusal' in r) { setRefusal({ text: r.refusal, onCode: false }); return; }
      setFresh(r);
      setCode('');
      setAsked((n) => n + 1);
    } finally {
      setBusy(null);
    }
  };

  /* The address is given up: nothing of it is come back to. */
  const another = () => { forgetAsked(deviceStorage()); onBack(); };
  const shown = fresh ?? sent;
  /* The button whose work is out; a page that is landing is the code's still. */
  const out = busy === 'checking' ? 'sign-in' : busy === 'sending' ? 'again' : landing.busy ? 'sign-in' : null;

  return (
    <form aria-label="Enter the code" aria-busy={busy !== null} onSubmit={(e) => void verify(e)} noValidate>
      {shown && <p className="kb-acct-notice">{shown.message}</p>}
      <label className="kb-acct-row kb-acct-field">
        <span className="kb-acct-row-label">Code from the email</span>
        <input ref={codeField} className="kb-acct-input kb-acct-code" name="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={refusal?.onCode ? true : undefined} aria-describedby={refusal?.onCode ? errId : undefined} />
      </label>
      {refusal && <RefusalLine id={errId} className="kb-acct-refusal">{refusal.text}</RefusalLine>}
      <ButtonRow>
        <GlassButton type="submit" kind="primary" {...waitOf(out, 'sign-in', 'busy')}>Sign in</GlassButton>
        <GlassButton {...waitOf(out, 'again', 'busy')} onClick={() => void again()}>Send a new code</GlassButton>
        <GlassButton onClick={another}>Use another address</GlassButton>
        {stay}
      </ButtonRow>
      <p role="status" className="kb-acct-note" data-kb-enter="none">
        {asked > 0 ? <span key={asked}>Another code was asked for.</span> : ''}
      </p>
    </form>
  );
}
