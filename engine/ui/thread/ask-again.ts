/**
 * A quiet read the thread screen asks again, later and less often, when it fails (CLAUDE.md, "Three unrelated timeouts are not a poison
 * pill"). A read that never reached the server is asked for as long as the screen wants it. One the server answered with an error is asked
 * three times in a row and then left, as the catch-up's reads are: `server` is a refusal and a server that is down alike, so one more ask
 * may help and asking without end never does.
 */
import { failureKind } from '../data/api.ts';

/** How long a live Act waits for the one before it before the gap is read from the server, and the wait after a read's first failure. */
export const GAP_FILL_MS = 1500;
/** The longest wait between two tries at a read that will not come. */
export const GAP_RETRY_MAX_MS = 30_000;
/** How many times in a row a read may fail with the server's own answer before it is left. */
const REFUSED_MOST = 3;

/** Asks until `ask` answers true (false: answered, and not yet with what is wanted) or is left. The first ask is after `wait` ms, 0 for at once. The answer returned stops it. */
export function askAgain(ask: () => Promise<boolean>, wait = 0): () => void {
  let live = true;
  let tries = 0;
  let refused = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = () => { timer = setTimeout(attempt, Math.min(GAP_FILL_MS * 2 ** tries, GAP_RETRY_MAX_MS)); tries += 1; };
  const attempt = () => {
    ask().then((done) => {
      if (!live || done) return;
      refused = 0;
      later();
    }, (error: unknown) => {
      if (!live) return;
      const kind = failureKind(error);
      refused = kind === 'silent' || kind === 'offline' ? 0 : refused + 1;
      if (refused < REFUSED_MOST) later();
    });
  };
  if (wait > 0) timer = setTimeout(attempt, wait);
  else attempt();
  return () => { live = false; clearTimeout(timer); };
}
