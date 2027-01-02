/**
 * Continue, pressed under the name of whoever an emailed link signed in, lets this browser's waiting claim (providers/waiting.ts) go to that
 * sign-in, and to no other. A link may be anybody's, and the session can change between the name and the press or while the link is still
 * out, so the claim is marked only once the link has answered and only where the one signed in then is the one that was named. Any other is
 * named in its turn, by the gate (WhoseSignIn.tsx). Every such press comes here, so no order of the two is a case of its own.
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

/* The last link this page used, settled once it has answered or its answer is lost. */
let out: Promise<unknown> = Promise.resolve();
export function linkOut<T>(answer: Promise<T>): Promise<T> {
  out = answer.catch(() => undefined);
  return answer;
}

/** `named` is the address the page said, null where it said it could not be read, and undefined where it had said nothing yet. */
export async function goOnNamed(api: KayfaApi, named: string | null | undefined): Promise<void> {
  if (waitingKept(api) === null) return;
  await out;
  const session = await api.session().catch(() => null);
  if (!session?.signedIn) return;
  const now = await addressSignedIn(api);
  const same = named !== undefined && (named === null || now === null ? named === now : sameAddress(named, now));
  if (!same) { setUnchecked(NOT_ASKED); return; }
  /* A login with no account marks it as it opens one (OpenAccount.tsx). */
  if (session.account !== null) markClaim(api);
}
