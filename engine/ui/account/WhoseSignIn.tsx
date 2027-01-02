/**
 * Whose sign-in the emailed link was, where its panel used it by itself (LinkPanel.tsx) and the session took the panel away before the two
 * addresses were compared: an account that has not agreed to the code of conduct, a login with no account, or an answer that came after the
 * player had gone on. So too for a link the player pressed while a provider's account waits to be connected, which has no address to be
 * compared with. The gate (OpenAccount.tsx) stands this in place of every page. The address asked for goes straight on; any other, or one
 * that cannot be read, is said, with Continue and "Not you? Sign out" (docs/plans/2026-12-29-one-move-in-design.md, section 4).
 */
import { useEffect, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { SIGN_OUT_FAILED, type KayfaApi } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { usePlayerIfAny } from '../player.tsx';
import { sameAddress } from './asked.ts';
import { markClaim } from './providers/waiting.ts';
import { clearUnchecked, goOnAs } from './session.ts';
import './account.css';

/** The longest a sign-in waits to read its address before it says so without it. */
const ADDRESS_WAIT_MS = 3_000;

/** The address signed in, or null where it cannot be read within ADDRESS_WAIT_MS. */
export async function addressSignedIn(api: KayfaApi): Promise<string | null> {
  let limit: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { limit = setTimeout(() => resolve(null), ADDRESS_WAIT_MS); });
  try { return await Promise.race([api.signInAddress(), late]); } catch { return null; } finally { clearTimeout(limit); }
}

export function WhoseSignIn({ asked }: { readonly asked: string }) {
  const { api } = useKayfa();
  const player = usePlayerIfAny();
  /* Undefined while it is read; null where it cannot be. */
  const [address, setAddress] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const lead = useRef<HTMLParagraphElement>(null);
  /* A claim waiting in this browser is this sign-in's only once its address is checked. A login with no account marks it as it opens one. */
  const account = useRef<string | null>(null);
  account.current = player?.session.account ?? null;
  const mark = () => { if (account.current !== null) markClaim(api); };
  useEffect(() => {
    let live = true;
    void addressSignedIn(api).then((read) => {
      if (!live) return;
      if (read !== null && sameAddress(read, asked)) { mark(); clearUnchecked(); }
      else setAddress(read);
    });
    return () => { live = false; };
  }, [api, asked]); // eslint-disable-line react-hooks/exhaustive-deps -- `mark` reads a ref
  useEffect(() => { lead.current?.focus(); }, [address]);
  /* A sign-out is told a moment after it answers: the notice stands until the gate takes it away, so nothing past it shows meanwhile. */
  const out = useRef(false);
  useEffect(() => () => { if (out.current) clearUnchecked(); }, []);

  const leave = async () => {
    if (busy) return;
    setBusy(true);
    setRefusal(null);
    try {
      await api.signOut();
      player?.dropArrival();
      out.current = true;
    } catch {
      setRefusal(SIGN_OUT_FAILED);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="kb-acct">
      <PageHead title="Sign in" />
      <CalmRegion className="kb-acct-panel">
        <p role="status" ref={lead} tabIndex={-1} className="kb-acct-lead">{address === undefined ? 'Signing you in…' : address === null ? 'You are signed in.' : `You are signed in as ${address}.`}</p>
        {refusal && <RefusalLine className="kb-acct-refusal">{refusal}</RefusalLine>}
        {address !== undefined && (
          <ButtonRow>
            <GlassButton kind="primary" onClick={() => { mark(); goOnAs(address); }}>Continue</GlassButton>
            <GlassButton busy={busy} onClick={() => void leave()}>Not you? Sign out</GlassButton>
          </ButtonRow>
        )}
      </CalmRegion>
    </div>
  );
}
