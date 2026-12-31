/**
 * A quiet read the thread screen asks again, later and less often, when it fails (CLAUDE.md, "Three unrelated timeouts are not a poison
 * pill"). A read that never reached the server is asked for as long as the screen wants it. One the server answered with an error is asked
 * three times in a row and then left, as the catch-up's reads are: `server` is a refusal and a server that is down alike, so one more ask
 * may help and asking without end never does. A read that was left is asked for again only when something says it may do better: the channels
 * joining again (`again`), or something new that needs it (`once`).
 */
import { failureKind } from '../data/api.ts';

/** How long a live Act waits for the one before it before the gap is read from the server, and the wait after a read's first failure. */
export const GAP_FILL_MS = 1500;
/** The longest wait between two tries at a read that will not come. */
export const GAP_RETRY_MAX_MS = 30_000;
/** How many times in a row a read may fail with the server's own answer before it is left. */
const REFUSED_MOST = 3;

/** A read being asked for (`askAgain`). None of these does anything to one that was answered or stopped. */
export interface Asking {
  /** No more asks, and an answer still out is ignored. */
  readonly stop: () => void;
  /** The refusals so far no longer count; if the read was left it is asked for now. */
  readonly again: () => void;
  /** If the read was left, one more ask, no sooner than the wait the next would have had: many calls close together make one. */
  readonly once: () => void;
}

/**
 * Asks until `ask` answers true (false: answered, and not yet with what is wanted) or is left, which `onLeft` hears each time. The first ask
 * is after `wait` ms, 0 for at once.
 */
export function askAgain(ask: () => Promise<boolean>, wait = 0, onLeft?: () => void): Asking {
  let live = true;
  let left = false;
  let tries = 0;
  let refused = 0;
  /* When the ask after the last failure is due, on the page's own timer (`performance.now()`). */
  let due = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const failed = () => {
    due = performance.now() + Math.min(GAP_FILL_MS * 2 ** tries, GAP_RETRY_MAX_MS);
    tries += 1;
    left = refused >= REFUSED_MOST;
    if (left) onLeft?.();
    else later();
  };
  const later = () => { timer = setTimeout(attempt, Math.max(0, due - performance.now())); };
  const attempt = () => {
    ask().then((done) => {
      if (!live || done) return;
      refused = 0;
      failed();
    }, (error: unknown) => {
      if (!live) return;
      const kind = failureKind(error);
      refused = kind === 'silent' || kind === 'offline' ? 0 : refused + 1;
      failed();
    });
  };
  if (wait > 0) timer = setTimeout(attempt, wait);
  else attempt();
  return {
    stop: () => { live = false; clearTimeout(timer); },
    again: () => {
      refused = 0;
      if (!live || !left) return;
      left = false;
      tries = 0;
      attempt();
    },
    once: () => {
      if (!live || !left) return;
      left = false;
      later();
    },
  };
}
