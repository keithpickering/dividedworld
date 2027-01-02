/** The session as this screen needs it: null until it is known, then whether signed in and whether an account is open. */
import { useEffect, useSyncExternalStore } from 'react';
import type { Session } from '../data/api.ts';
import { usePlayer } from '../player.tsx';
import { sameAddress } from './asked.ts';

/*
 * Why the account did not open (the server's words after a code), kept where it outlives the
 * sign-in screen: the session changing mounts the gate's open-account form and unmounts that screen.
 */
let why: string | null = null;
const listeners = new Set<() => void>();
export function setWhy(next: string | null): void {
  why = next;
  for (const l of [...listeners]) l();
}
export const clearWhy = (): void => setWhy(null);
export function useWhy(): string | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => why);
}

/*
 * The address this browser asked for, from a link its panel used by itself until the address that signed in is known to be it (asked.ts), or
 * the player goes on from the notice that says whose it is. It is kept here, as the reason is, because the session the link brings can take
 * the sign-in screen away before the two are compared: the gate (OpenAccount.tsx) then compares them, before any page it would show.
 */
let unchecked: string | null = null;
/** In place of the address asked for, where the player pressed a link this browser knows no address for: it is no address's, so whose it is is always said. */
export const NOT_ASKED = '';
export function setUnchecked(asked: string | null): void {
  if (asked !== null) wentOn = undefined;
  unchecked = asked;
  for (const l of [...listeners]) l();
}
export const clearUnchecked = (): void => setUnchecked(null);
/* The address (null where it could not be read) the player went on with from the gate's notice, so the link's own late answer asks nothing again. */
let wentOn: string | null | undefined;
export function goOnAs(address: string | null): void {
  wentOn = address;
  clearUnchecked();
}
/** A link used with nothing pressed answered after its panel had gone: `address` is compared again where nothing is waiting to be, since a code typed meanwhile settled another sign-in. */
export function answeredLate(asked: string, address: string | null): void {
  if (unchecked === null && address !== wentOn && !(address !== null && sameAddress(address, asked))) setUnchecked(asked);
}
export function useUnchecked(): string | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => unchecked);
}

/**
 * The session as the player's provider holds it (engine/ui/player.tsx), which the first load read: null until it is known, so the screens that
 * ask are drawn from it on their first frame and read nothing of their own. A reason is cleared as it always was: when the session has no
 * sign-in, or has an account (it belongs to a sign-in with no account to open).
 */
export function useSession(): Session | null {
  const { session, sessionKnown } = usePlayer();
  useEffect(() => {
    if (sessionKnown && (!session.signedIn || session.account)) clearWhy();
  }, [sessionKnown, session.signedIn, session.account]);
  return sessionKnown ? session : null;
}
