/**
 * What a barred account sees in place of every page (the conduct design, section 4; the conduct plan, Task 4): one plain screen and a way to
 * sign out. Plain and never in character: it speaks as the glass, truthfully ("The fiction may lie; the log never does"). A suspension says
 * the day it ends, which is its way out; a ban says the same without a date, and its way out, like a suspension's early end, is an admin,
 * reached by replying to the email if one came, and always through Reach a person (/contact), which the gate lets through. The words never
 * promise the email ("An admin may have emailed you"): mail waits where no admin address is set, or is refused. `until` undefined is a bar
 * whose end is not known (a sign-in Auth refused as banned, or a refresh it refused), said without a date. Signed out, the one button
 * is Use another address.
 */
import { useEffect, useRef, useState } from 'react';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { useKayfa } from '../context.tsx';
import { ReachAPerson } from '../contact/Contact.tsx';
import { SIGN_OUT_FAILED } from '../data/api.ts';
import { PageHead } from '../glass/PageHead.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import './account.css';

/** The moment as the email names it ("November 12, 2026 at 14:00 UTC", 0237_conduct_mail.sql), and as the server's refusal does: UTC, so the screen and the email name the same moment. */
const dateOf = (iso: string) => {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(d);
  return `${day} at ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
};

/** Whether a bar still holds: a ban always, a suspension until its date on the caller's clock (`api.now()`). The server ends a suspension by itself, so a stale bar is never trusted. */
export const barHolds = <B extends { readonly until: string | null }>(bar: B | null, now: number): bar is B =>
  bar !== null && (bar.until === null || Date.parse(bar.until) > now);

export function Barred({ until, signedIn = true, onLeave }: { readonly until: string | null | undefined; readonly signedIn?: boolean; readonly onLeave?: () => void }) {
  const { api } = useKayfa();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  /* The page's heading takes the focus on arrival: it is the lockup's own h1, so it is found in the page and made focusable here. */
  useEffect(() => { const heading = page.current?.querySelector<HTMLElement>('h1'); heading?.setAttribute('tabindex', '-1'); heading?.focus(); }, []);
  const leave = async () => {
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    try { await api.signOut(); onLeave?.(); } catch { setRefusal(SIGN_OUT_FAILED); } finally { setBusy(false); }
  };
  const lead = until === undefined ? 'This account is locked.' : until === null ? 'This account is banned.' : `This account is suspended until ${dateOf(until)}.`;
  const title = until === undefined ? 'This account is locked' : until === null ? 'This account is banned' : 'This account is suspended';
  return (
    <div className="kb-acct" ref={page}>
      <PageHead title={title} />
      <CalmRegion className="kb-acct-panel">
        <section aria-label={title}>
          <p className="kb-acct-text">{lead} An admin may have emailed you the details. To appeal, reply to that email, or reach a person through Contact.</p>
          {refusal && <RefusalLine className="kb-acct-refusal">{refusal}</RefusalLine>}
          <ButtonRow><ReachAPerson /><GlassButton busy={busy} onClick={() => void leave()}>{signedIn ? 'Sign out' : 'Use another address'}</GlassButton></ButtonRow>
        </section>
      </CalmRegion>
    </div>
  );
}
