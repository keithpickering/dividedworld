/**
 * A sign-in screen moves an open account on to the page it came for. Where a session's arrival was not held (a sign-in over another account,
 * docs/plans/2026-12-29-one-move-in-design.md, section 3; a page of these opened while signed in) nothing has said yet whether the account
 * has seen the welcome, so a move to a board page asks first: a new account goes straight to the welcome and no board is drawn on the way
 * (#3070). The answer is boot's where it is in hand, else the preferences', whichever comes first; the page is read ahead meanwhile. Where
 * neither can be read, or LOAD_LIMIT_MS passes, the move is made as asked, and the board page decides (welcome/Welcome.tsx, SendToWelcome).
 */
import { createContext, useContext, useEffect, useRef } from 'react';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { useBoot } from '../boot.tsx';
import { useKayfa } from '../context.tsx';
import type { Id } from '../data/api.ts';
import { welcomeFirst } from '../data/arrive.ts';
import { useNavigate, useNavigation, usePrefetch } from '../router.tsx';
import { decidedFor } from '../welcome/decided.ts';

/** Which paths are board pages: the app's word (engine code names no glass list). With none given no page is, and every move is made at once. */
export const BoardPaths = createContext<(path: string) => boolean>(() => false);

/** Moves to `next`, once for each `account` and `next` given, and again if that is stopped; no account moves nowhere. */
export function useMoveOn(account: Id | null, next: string): void {
  const { api } = useKayfa();
  const isBoard = useContext(BoardPaths);
  const boot = useBoot();
  const navigate = useNavigate();
  const prefetch = usePrefetch();
  const { pending } = useNavigation();
  const moving = pending !== null && !pending.silent;
  /* The move made, so boot landing once it has landed does not make it again (this screen may be held for its exit); `out` once its page is seen loading. */
  const made = useRef<{ readonly move: string; out: boolean } | null>(null);
  useEffect(() => {
    if (account === null) { made.current = null; return; }
    const move = `${account} ${next}`;
    const mine = made.current?.move === move ? made.current : null;
    /* A move that is loading stands, this one's or the player's own; one that was stopped leaves this screen shown, so the move is made again. */
    if (moving) { if (mine) mine.out = true; return; }
    if (mine && !mine.out) return;
    const go = (to: string) => { made.current = { move, out: false }; navigate(to, { replace: true }); };
    /* Decided already on this page (it was shown, or was not due): boot does not know, and the welcome shows once. */
    if (decidedFor(api).has(account)) { go(next); return; }
    if (boot) { go(welcomeFirst(next, boot.preferences, isBoard)); return; }
    /* No answer could send this move elsewhere. */
    if (welcomeFirst(next, { welcomedAt: null }, isBoard) === next) { go(next); return; }
    let live = true;
    const once = (to: string) => { if (live) { live = false; clearTimeout(limit); go(to); } };
    const limit = setTimeout(() => once(next), LOAD_LIMIT_MS);
    prefetch(next, { now: true });
    api.preferences().then((p) => once(welcomeFirst(next, p, isBoard)), () => once(next));
    return () => { live = false; clearTimeout(limit); };
  }, [api, account, next, boot, moving, isBoard, navigate, prefetch]);
}
