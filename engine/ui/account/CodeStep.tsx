/**
 * The code step of Sign in, Register and the fighter application: the emailed code is entered, a new one may be asked for, and another
 * address may be used. It is the step SignInScreen has always drawn, factored out so the application page shows the same one in the same words
 * and with the same behavior. It holds its own code, busy and refusal; what differs between its callers is how a new code is asked for
 * (`onResend`), where "Use another address" goes (`onBack`), and what a barred login or a signed-in one does to the page.
 *
 * Every word about the address is the server's, the same for every address ("A response never proves a private fact").
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { setWhy } from './session.ts';
import type { ReactNode } from 'react';
import './account.css';

export type Sent = { readonly message: string; readonly invite?: string };
export type Barring = { readonly until: string | null | undefined };

const errId = 'kb-sign-in-error';

export function CodeStep({ email, sent, onResend, onBack, onBarred, onSignedIn, stay }: {
  readonly email: string;
  readonly sent: Sent | null;
  /** Asks for a new code; answers the refusal's words where it was refused, else the new answer to show. */
  readonly onResend: () => Promise<{ readonly ok: true; readonly sent: Sent } | { readonly ok: false; readonly text: string }>;
  readonly onBack: () => void;
  readonly onBarred: (bar: Barring) => void;
  /** The code opened a session (an account or not): the caller's page moves on through the session. */
  readonly onSignedIn?: () => void;
  readonly stay?: ReactNode;
}) {
  const { api } = useKayfa();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'sending' | 'checking' | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const [shown, setShown] = useState(sent);
  const codeField = useRef<HTMLInputElement>(null);
  useEffect(() => { codeField.current?.focus(); }, []);

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy('checking');
    setRefusal(null);
    try {
      const r = await api.verifyCode(email.trim(), code);
      if (!r.ok) {
        setRefusal(r.error);
        /* The wrong digits are selected, so the next try replaces them. */
        codeField.current?.focus();
        codeField.current?.select();
        return;
      }
      if (r.value.barred) { onBarred(r.value.barred); return; }
      /* An open account moves the page on through the session; one that is not open shows the way on, with its reason. */
      if (!r.value.account) setWhy(r.value.why ?? null);
      onSignedIn?.();
    } catch {
      setRefusal(LOST_ANSWER);
    } finally {
      setBusy(null);
    }
  };

  const again = async () => {
    if (busy) return;
    setBusy('sending');
    setRefusal(null);
    try {
      const r = await onResend();
      if (!r.ok) { setRefusal(r.text); return; }
      setShown(r.sent);
      setCode('');
      setAsked((n) => n + 1);
    } finally {
      setBusy(null);
    }
  };

  const tie = refusal === null ? {} : { 'aria-invalid': true as const, 'aria-describedby': errId };
  return (
    <form aria-label="Enter the code" aria-busy={busy !== null} onSubmit={(e) => void verify(e)} noValidate>
      <p className="kb-acct-notice">{shown?.message}</p>
      {shown?.invite && <p className="kb-acct-notice">{shown.invite}</p>}
      <label className="kb-acct-row kb-acct-field">
        <span className="kb-acct-row-label">Code from the email</span>
        <input ref={codeField} className="kb-acct-input kb-acct-code" name="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} {...tie} />
      </label>
      <RefusalLine id={errId} className="kb-acct-refusal">{refusal}</RefusalLine>
      <ButtonRow>
        <GlassButton type="submit" kind="primary" busy={busy !== null}>Sign in</GlassButton>
        <GlassButton busy={busy !== null} onClick={() => void again()}>Send a new code</GlassButton>
        <GlassButton onClick={onBack}>Use another address</GlassButton>
        {stay}
      </ButtonRow>
      <p role="status" className="kb-acct-note">
        {asked > 0 ? <span key={asked}>Another code was asked for.</span> : ''}
      </p>
    </form>
  );
}
