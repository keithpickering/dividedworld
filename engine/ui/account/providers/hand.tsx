/**
 * What the trip back from a provider carries in memory above the routed screen, as LinkHand.tsx carries an emailed link: what the
 * provider sent (the address loses it at once), the one `finish` asked of it, and the sentence the page it goes on to says once. No
 * history entry, no storage and no address holds them, and they are dropped on a move to any other page.
 */
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { ProviderKey } from '../../../rules/providers.ts';
import { CONNECT_PATH } from '../../../rules/providers.ts';
import { useLocation } from '../../router.tsx';

export interface Word { readonly kind: 'status' | 'alert'; readonly words: string }

export interface Arrival {
  readonly params: Readonly<Record<string, string>>;
  readonly provider: ProviderKey | null;
  /** The one finish of this arrival, which every mount of the page waits on. Null is "did not finish". */
  outcome: Promise<Word | null> | null;
}

export interface ConnectHand {
  readonly held: () => Arrival | null;
  readonly hold: (arrival: Arrival) => void;
  readonly say: (word: Word) => void;
  /** The sentence waiting, which is then gone. */
  readonly takeSaid: () => Word | null;
}

function createHand(): ConnectHand & { drop(path: string): void } {
  let arrival: Arrival | null = null;
  let said: Word | null = null;
  return {
    held: () => arrival,
    hold: (next) => { arrival = next; },
    say: (word) => { said = word; },
    takeSaid: () => { const word = said; said = null; return word; },
    drop: (path) => {
      if (path === CONNECT_PATH) return;
      arrival = null;
      /* The sentence is for Settings, where the trip goes on to. */
      if (path !== '/settings') said = null;
    },
  };
}

const ConnectHandContext = createContext<ConnectHand | null>(null);

/** The hand of the provider above, or one of the caller's own where there is none (a test or a story of one screen). */
export function useConnectHand(): ConnectHand {
  const above = useContext(ConnectHandContext);
  const own = useRef<ConnectHand | null>(null);
  return above ?? (own.current ??= createHand());
}

export function ConnectHandProvider({ children }: { readonly children: ReactNode }) {
  const { path } = useLocation();
  const hand = useMemo(createHand, []);
  useEffect(() => { hand.drop(path); }, [hand, path]);
  return <ConnectHandContext.Provider value={hand}>{children}</ConnectHandContext.Provider>;
}
