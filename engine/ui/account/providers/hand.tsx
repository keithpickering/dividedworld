/**
 * What the trip back from a provider carries in memory above the routed screen, as LinkHand.tsx carries an emailed link: what the
 * provider sent (the address loses it at once), the one `finish` asked of it, and the sentence the page it goes on to says once. No
 * history entry, no storage and no address holds them, and they are dropped on a move to any other page. Both belong to the account
 * that was signed in when `finish` was asked: another that signs in meanwhile (another tab) is told neither.
 */
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { ProviderKey } from '../../../rules/providers.ts';
import { CONNECT_PATH } from '../../../rules/providers.ts';
import { useLocation } from '../../router.tsx';

export interface Word { readonly kind: 'status' | 'alert'; readonly words: string }

export interface Arrival {
  readonly params: Readonly<Record<string, string>>;
  readonly provider: ProviderKey | null;
  /** Whose finish it is, once asked. */
  account: string | null;
  /** The one finish of this arrival, which every mount of the page waits on. Null is "did not finish". */
  outcome: Promise<Word | null> | null;
}

export interface ConnectHand {
  readonly held: () => Arrival | null;
  readonly hold: (arrival: Arrival) => void;
  readonly say: (word: Word, account: string | null) => void;
  /** The sentence waiting for this account; whoever asks, it is then gone. */
  readonly takeSaid: (account: string | null) => Word | null;
}

function createHand(): ConnectHand & { drop(path: string): void } {
  let arrival: Arrival | null = null;
  let said: { readonly word: Word; readonly account: string | null } | null = null;
  return {
    held: () => arrival,
    hold: (next) => { arrival = next; },
    say: (word, account) => { said = { word, account }; },
    takeSaid: (account) => { const held = said; said = null; return held?.account === account ? held.word : null; },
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
