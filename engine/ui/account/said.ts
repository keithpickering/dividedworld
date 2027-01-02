/**
 * The one place a sign-in takes this browser's waiting claim (providers/waiting.ts): a code, Continue under the name of whoever an emailed
 * link signed in, and an account opened. A link may be anybody's, and the session can change under any of them, so the claim is marked only
 * where the one signed in now is the one the player named or was shown, and for that account alone. Any other is named in its turn, by the
 * gate (WhoseSignIn.tsx). Where the session cannot be read at all the claim is dropped, and said to be, so it does not wait unsaid.
 */
import type { KayfaApi, Session } from '../data/api.ts';
import { sameAddress } from './asked.ts';
import { tellClaim } from './providers/notices.ts';
import { forgetWaiting, markClaim, waitingKept } from './providers/waiting.ts';
import { NOT_ASKED, setUnchecked } from './session.ts';

/** The longest a sign-in waits to read its address before it says so without it. */
const ADDRESS_WAIT_MS = 3_000;

/** The address signed in, or null where it cannot be read within ADDRESS_WAIT_MS. */
export async function addressSignedIn(api: KayfaApi): Promise<string | null> {
  let limit: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { limit = setTimeout(() => resolve(null), ADDRESS_WAIT_MS); });
  try { return await Promise.race([api.signInAddress(), late]); } catch { return null; } finally { clearTimeout(limit); }
}

/** Said of a claim that could not be sent, which is then dropped. */
export const NOT_FINISHED = 'That did not finish. Connect it from Settings.';

/** The waits before a session read that failed is tried again. */
const READ_AGAIN_MS = [500, 1_500];

/** The session, read again where that fails; null where it cannot be read. `changed`: a sign-out, or another account's session, was heard meanwhile. */
export async function sessionRead(api: KayfaApi): Promise<{ readonly session: Session | null; readonly changed: boolean }> {
  let changed = false;
  let heard: string | null = null;
  const stop = api.onSession((s) => {
    if (!s.signedIn || (heard !== null && s.account !== heard)) changed = true;
    heard = s.account ?? heard;
  });
  try {
    for (let tries = 0; ; tries += 1) {
      const session = await api.session().catch(() => null);
      if (session || tries === READ_AGAIN_MS.length) return { session, changed };
      await new Promise((resolve) => setTimeout(resolve, READ_AGAIN_MS[tries]));
    }
  } finally {
    stop();
  }
}

/** `named` is the address the page said, null where it said it could not be read, and undefined where it had said nothing yet. */
export async function goOnNamed(api: KayfaApi, named: string | null | undefined): Promise<void> {
  const kept = waitingKept(api);
  if (kept === null) return;
  const { session, changed } = await sessionRead(api);
  if (session === null) {
    /* Whose sign-in this is cannot be told now: after a change of session nothing is done or said. */
    const still = waitingKept(api);
    if (changed || still?.claim !== kept.claim || still.marked) return;
    forgetWaiting(api, kept.claim);
    tellClaim(api, undefined, kept.claim, NOT_FINISHED, 'didNot');
    return;
  }
  if (!session.signedIn) return;
  const now = await addressSignedIn(api);
  const same = named !== undefined && (named === null || now === null ? named === now : sameAddress(named, now));
  if (!same) { setUnchecked(NOT_ASKED); return; }
  /* A login with no account marks it as it opens one (OpenAccount.tsx). */
  if (session.account !== null) markClaim(api, session.account);
}
