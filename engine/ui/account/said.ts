/**
 * The one place a sign-in takes this browser's waiting claim (providers/waiting.ts): a code, Continue under the name of whoever an emailed
 * link signed in, and an account opened. A link may be anybody's, and the session can change under any of them, so the claim is marked only
 * where the one signed in now is the one the player named or was shown, and for that account alone. Any other is named in its turn, by the
 * gate (WhoseSignIn.tsx).
 */
import type { KayfaApi } from '../data/api.ts';
import { sameAddress } from './asked.ts';
import { markClaim, waitingKept } from './providers/waiting.ts';
import { NOT_ASKED, setUnchecked } from './session.ts';

/** The longest a sign-in waits to read its address before it says so without it. */
const ADDRESS_WAIT_MS = 3_000;

/** The address signed in, or null where it cannot be read within ADDRESS_WAIT_MS. */
export async function addressSignedIn(api: KayfaApi): Promise<string | null> {
  let limit: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { limit = setTimeout(() => resolve(null), ADDRESS_WAIT_MS); });
  try { return await Promise.race([api.signInAddress(), late]); } catch { return null; } finally { clearTimeout(limit); }
}

/** `named` is the address the page said, null where it said it could not be read, and undefined where it had said nothing yet. */
export async function goOnNamed(api: KayfaApi, named: string | null | undefined): Promise<void> {
  if (waitingKept(api) === null) return;
  const session = await api.session().catch(() => null);
  if (!session?.signedIn) return;
  const now = await addressSignedIn(api);
  const same = named !== undefined && (named === null || now === null ? named === now : sameAddress(named, now));
  if (!same) { setUnchecked(NOT_ASKED); return; }
  /* A login with no account marks it as it opens one (OpenAccount.tsx). */
  if (session.account !== null) markClaim(api, session.account);
}
