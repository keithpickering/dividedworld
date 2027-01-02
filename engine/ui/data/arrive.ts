/**
 * The pure part of a sign-in's arrival (docs/plans/2026-12-29-one-move-in-design.md, section 3): which session plays, so that its board is
 * read behind the screen before anything changes, and which address it lands on. The engine is told what a board page is and how a `next`
 * is made safe; it names no instance and no glass list.
 */
import type { Boot, Preferences, Session } from './api.ts';

/** The welcome page's address (engine/ui/welcome/Welcome.tsx). */
export const WELCOME_PATH = '/welcome';

/** Whether a bar still holds: a ban always, a suspension until its date on the caller's clock (`api.now()`). The server ends a suspension by itself, so a stale bar is never trusted. */
export const barHolds = <B extends { readonly until: string | null }>(bar: B | null, now: number): bar is B =>
  bar !== null && (bar.until === null || Date.parse(bar.until) > now);

/** A session that gets the board: an account that has agreed to the current code and that no bar holds. Any other is shown its own screen at once. */
export const playsNow = (session: Session, now: number): boolean => session.account !== null && session.conductAccepted && !barHolds(session.bar, now);

const pathOf = (address: string): string => address.split(/[?#]/u)[0]!;

/** Where a move to `to` goes: the welcome in place of a board page for an account that has not seen it, so no board is drawn first. `preferences` is null where they are not read. */
export const welcomeFirst = (to: string, preferences: Pick<Preferences, 'welcomedAt'> | null, isBoard: (path: string) => boolean): string =>
  preferences !== null && preferences.welcomedAt === null && isBoard(pathOf(to)) ? WELCOME_PATH : to;

/* `/connect` is a way in too: a sign-in by a provider arrives there (account/Connect.tsx). */
const SIGN_IN = new Set(['/sign-in', '/register', '/connect']);

/**
 * Where an arriving session lands. From a sign-in page it is the page it came from (`next`, made safe by `safe`), else the index, and
 * never another sign-in page; from anywhere else it is that address. A player who has not seen the welcome, with a character or without, is
 * sent there in place of a board page, so no board is drawn first. `boot` is null until it is read, or where its read failed.
 */
export function destination(shown: string, boot: Boot | null, isBoard: (path: string) => boolean, safe: (next: string | null) => string): string {
  let to = shown;
  if (SIGN_IN.has(pathOf(shown))) {
    const query = new URLSearchParams(shown.slice(pathOf(shown).length).split('#')[0]);
    const next = safe(query.get('next'));
    to = SIGN_IN.has(pathOf(next)) ? '/' : next;
  }
  return welcomeFirst(to, boot && boot.preferences, isBoard);
}
