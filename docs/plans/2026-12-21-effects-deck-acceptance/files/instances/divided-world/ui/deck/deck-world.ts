/** Stub (acceptance pack): seedDeck has the right shape and seeds nothing. */
import type { Fake } from '../../../../engine/ui/data/fake.ts';

export interface DeckPlay { readonly id: string; readonly post: string; readonly caster: string; readonly card: string; readonly config: Readonly<Record<string, unknown>>; readonly seed: unknown }
export interface DeckWorld { readonly threads: readonly string[]; readonly seats: Readonly<Record<string, { readonly account: string; readonly character: string }>>; readonly others: string; readonly plays: readonly DeckPlay[] }

export function seedDeck(fake: Fake, snapshot: unknown): DeckWorld {
  return { threads: [], seats: {}, others: '', plays: [] };
}
