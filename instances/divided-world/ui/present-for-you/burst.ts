/**
 * What an opened box sets off (docs/plans/2026-12-05-present-renders-design.md, section 3, step 4): confetti for a sweet card and for any gear, Steel Chair's puff for a salty one, both for
 * pepperoni, a small gray fizzle for a gift that came back, and nothing for what the instance cannot name.
 *
 * It is a function of the open's outcome (`did`) and what the open Act says was inside (`inside`) and of the instance's card list, which is public: never of who is looking, of the box's colors,
 * or of anything that was known before the answer (CLAUDE.md, "A response never proves a private fact"). A card the instance no longer lists, or an `inside` the answer did not carry, is `none`:
 * a pop with no burst is honest, and a guess is not.
 */
import type { Inside } from './memory.ts';

export type Burst = 'confetti' | 'smoke' | 'both' | 'fizzle' | 'none';

/** What an open came to, as the open Act says it. */
export type Did = 'landed' | 'returned' | 'given';

/** The part of a card's rules the burst reads: its key and its printed flavor (the rules call it `alignment`). */
export interface Flavored { readonly key: string; readonly alignment: string }

export function burstOf(did: Did, inside: Inside | null, cards: readonly Flavored[]): Burst {
  if (did === 'returned') return 'fizzle';
  if (inside === null) return 'none';
  if ('gear' in inside) return 'confetti';
  const flavor = cards.find((c) => c.key === (inside.became ?? inside.card))?.alignment;
  return flavor === 'sweet' ? 'confetti' : flavor === 'salty' ? 'smoke' : flavor === 'pepperoni' ? 'both' : 'none';
}
