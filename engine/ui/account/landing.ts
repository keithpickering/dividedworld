/**
 * A screen that signed someone in, opened their account or recorded their agreement stays as it was until the board is ready
 * (docs/plans/2026-12-29-one-move-in-design.md, section 3), its button busy. The busy ends by itself where the screen is not going to
 * go: the arrival is dropped (the session ended, or changed), a session heard since the press started none, or no session is heard within
 * LOAD_LIMIT_MS of the answer ("No player is ever stuck"). Auth's first word on a page, that no one is signed in, may come after a press the
 * page makes by itself (LinkPanel.tsx): where nothing had been heard at the press it ends nothing. On success the screen goes, so nothing ends it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import type { Session } from '../data/api.ts';
import { usePlayerIfAny } from '../player.tsx';

export function useLanding(): { readonly busy: boolean; /** Call at the press, and call what it returns once the answer says the session is coming. */ readonly press: () => () => void } {
  const player = usePlayerIfAny();
  const arriving = player?.arriving ?? false;
  const heard = player?.heard ?? null;
  const latest = useRef(heard);
  latest.current = heard;
  /* The session heard last when the press was made, held while the screen waits. */
  const [waiting, setWaiting] = useState<{ readonly before: Session | null } | null>(null);
  const sawArrival = useRef(false);
  useEffect(() => {
    if (!waiting) return;
    if (arriving) { sawArrival.current = true; return; }
    const firstWord = waiting.before === null && heard?.signedIn === false;
    if (sawArrival.current || (heard !== waiting.before && !firstWord)) { setWaiting(null); return; }
    const limit = setTimeout(() => setWaiting(null), LOAD_LIMIT_MS);
    return () => clearTimeout(limit);
  }, [waiting, arriving, heard]);
  const press = useCallback(() => {
    const before = latest.current;
    return () => { sawArrival.current = false; setWaiting({ before }); };
  }, []);
  return { busy: waiting !== null, press };
}
