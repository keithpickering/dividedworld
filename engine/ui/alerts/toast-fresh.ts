/**
 * Which arrivals still toast (the outbox kick design, section 5). An alert or news reaches the client by the outbox, and an outbox that
 * was not drained for a while delivers late: a toast for something that happened a quarter of an hour ago is a nudge about the past, and
 * a toast for something the player has already read on the Alerts page is a nudge about nothing. So an arrival toasts only if it waited
 * no more than `TOAST_FRESH_MS` in the outbox (`queuedMs`, measured on the server and sent with it; absent where unknown, which counts
 * as fresh) and came after the player's mark, the newest time the Alerts page showed them. It is still counted and still in Alerts;
 * only the nudge is dropped, and the player loses nothing.
 *
 * The Alerts page tells the HUD it marked alerts seen by one window event, `kb-alerts-seen`, as `toast-choice.ts` does for the choice
 * of kinds, so the HUD needs no reload to know.
 */
const EVENT = 'kb-alerts-seen';

/** The longest an arrival may have waited in the outbox and still toast: ten minutes. */
export const TOAST_FRESH_MS = 600_000;

/** True when the arrival may toast: not late, and after the mark (compared as instants). */
export function toastsNow(arrival: { readonly at: string; readonly queuedMs?: number | null }, mark: string | null | undefined): boolean {
  if (arrival.queuedMs != null && arrival.queuedMs > TOAST_FRESH_MS) return false;
  if (mark == null || !Number.isFinite(Date.parse(mark))) return true;
  return Date.parse(arrival.at) > Date.parse(mark);
}

/** The mark to keep when `next` is offered over `current`: `next` only if it is later (compared as instants); the mark never moves backward. */
export function laterMark(current: string | null, next: string | null): string | null {
  if (next === null) return current;
  if (current === null || !(Date.parse(current) >= Date.parse(next))) return next;
  return current;
}

/** Says the Alerts page showed the player everything up to `at`. */
export function announceAlertsSeen(at: string): void {
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: at }));
}

/** Hears every announcement until the returned function is called. */
export function onAlertsSeen(listener: (at: string) => void): () => void {
  const hear = (e: Event) => listener((e as CustomEvent<string>).detail);
  window.addEventListener(EVENT, hear);
  return () => window.removeEventListener(EVENT, hear);
}
