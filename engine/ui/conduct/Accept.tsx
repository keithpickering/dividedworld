/**
 * What an account that has not accepted the current code of conduct sees in place of every page (the conduct plan, Task 4): the code, and
 * "I agree". Agreeing records the version (accept_conduct), the session is read again, and the gate lets the player through. A refusal is
 * said in the server's words and the button stays, so the player is never stuck; Sign out is always on the screen too. Plain, never in
 * character.
 */
import { useEffect, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER, SIGN_OUT_FAILED } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import '../account/account.css';
import './conduct.css';
import { usePlayerIfAny } from '../player.tsx';
import { useLanding } from '../account/landing.ts';
import { ConductSections } from './Conduct.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { PageHead } from '../glass/PageHead.tsx';

export function Accept() {
  const { api, ui } = useKayfa();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  /* Agreeing keeps the code on the screen until the board is ready; Sign out stays usable. */
  const landing = useLanding();
  const player = usePlayerIfAny();
  const page = useRef<HTMLDivElement>(null);
  /* The page's heading takes the focus on arrival: it is the lockup's own h1, so it is found in the page and made focusable here. */
  useEffect(() => { const heading = page.current?.querySelector<HTMLElement>('h1'); heading?.setAttribute('tabindex', '-1'); heading?.focus(); }, []);

  const agree = async () => {
    if (busy || landing.busy) return;
    setBusy(true);
    setRefusal(null);
    const landed = landing.press();
    try {
      const r = await api.acceptConduct(ui.conduct.version);
      if (!r.ok) setRefusal(r.error);
      else landed();
      /* Accepted: the session is read again and the gate moves on; there is nothing more to do here. */
    } catch {
      setRefusal(LOST_ANSWER);
    } finally {
      setBusy(false);
    }
  };
  const leave = async () => {
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    try { await api.signOut(); player?.dropArrival(); } catch { setRefusal(SIGN_OUT_FAILED); } finally { setBusy(false); }
  };

  return (
    <div className="kb-acct kb-conduct" ref={page}>
      <PageHead title="Code of conduct" />
      <CalmRegion className="kb-acct-panel">
        <section aria-label="Code of conduct">
          <p className="kb-acct-lead">Before you play on, read the code everyone here plays by and agree to it.</p>
          <ConductSections />
          {refusal && <RefusalLine className="kb-acct-refusal">{refusal}</RefusalLine>}
          <ButtonRow>
            <GlassButton type="button" kind="primary" busy={busy || landing.busy} onClick={() => void agree()}>I agree</GlassButton>
            <GlassButton busy={busy} onClick={() => void leave()}>Sign out</GlassButton>
          </ButtonRow>
        </section>
      </CalmRegion>
    </div>
  );
}
