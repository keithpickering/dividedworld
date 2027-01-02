/**
 * What the trip back from a provider carries in memory above the routed screen, as LinkHand.tsx carries an emailed link: what the
 * provider sent (the address loses it at once), the one `finish` asked of it, and the sentence the page it goes on to says once. No
 * history entry, no storage and no address holds them, and they are dropped on a move to any other page. The outcome and the sentence
 * belong to the account that was signed in when `finish` was asked (none, for a sign-in): another that signs in meanwhile is told neither.
 */
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { CONNECT_PATH, type ProviderKey } from '../../../rules/providers.ts';
import { useLocation } from '../../router.tsx';
import type { Trip } from './trip.ts';

export interface Word { readonly kind: 'status' | 'alert'; readonly words: string }

/** What a finished trip came to: a sentence for Settings, or what a sign-in does next. */
export type Outcome =
  | { readonly did: 'connect'; readonly word: Word }
  | { readonly did: 'signed-in' }
  | { readonly did: 'unknown' }
  | { readonly did: 'barred'; readonly until: string | null | undefined }
  | { readonly did: 'refused'; readonly words: string };

export interface Arrival {
  readonly params: Readonly<Record<string, string>>;
  /** The trip this browser had begun as the provider's answer arrived. */
  readonly trip: Trip | null;
  /** Whose finish it is, once asked. */
  account: string | null;
  /** The one finish of this arrival, which every mount of the page waits on. Null is "did not finish". */
  outcome: Promise<Outcome | null> | null;
}

/* Where a sentence goes that names no page. */
const SETTINGS = '/settings';
const pathOf = (page: string) => page.split(/[?#]/u)[0]!;

export interface ConnectHand {
  readonly held: () => Arrival | null;
  readonly hold: (arrival: Arrival) => void;
  /** `page` is the one that says it. */
  readonly say: (word: Word, account: string | null, page?: string) => void;
  /** The sentence waiting on this page for this account; whoever of this page asks, it is then gone. */
  readonly takeSaid: (account: string | null, page?: string) => Word | null;
}

function createHand(): ConnectHand & { drop(path: string): void } {
  let arrival: Arrival | null = null;
  let said: { readonly word: Word; readonly account: string | null; readonly path: string } | null = null;
  return {
    held: () => arrival,
    hold: (next) => { arrival = next; },
    say: (word, account, page = SETTINGS) => { said = { word, account, path: pathOf(page) }; },
    takeSaid: (account, page = SETTINGS) => {
      const held = said;
      if (held?.path !== pathOf(page)) return null;
      said = null;
      return held.account === account ? held.word : null;
    },
    drop: (path) => {
      if (path === CONNECT_PATH) return;
      arrival = null;
      if (said?.path !== path) said = null;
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
