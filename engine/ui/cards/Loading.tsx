/**
 * What a card's lazy Effect or Cover draws while its code loads (engine/ui/cards/Effects.tsx, engine/ui/thread/cover.tsx): the same children (or the plain cover), and it says the post is busy
 * (settling.ts) from the commit that draws it until the real one replaces it, so a test that waits on the post's content area does not pass before the card has said anything. The mark is
 * set in a layout effect, so it is on in the commit that draws the fallback, and cleared in its cleanup.
 */
import { useLayoutEffect, type ReactNode } from 'react';
import type { Settling } from './settling.ts';

export function Loading({ settles, id, children }: { readonly settles: Settling; readonly id: string; readonly children?: ReactNode }) {
  useLayoutEffect(() => { settles.set(id, true); return () => { settles.set(id, false); }; }, [settles, id]);
  return <>{children}</>;
}
