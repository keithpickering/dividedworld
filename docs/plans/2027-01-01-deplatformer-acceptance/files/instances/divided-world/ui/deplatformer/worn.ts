/** What else a post wears, as Deplatformer reads it (docs/plans/2027-01-01-deplatformer-plan.md, Task 9). A stub: nothing here is built yet. */
import type { CardPlay } from '../../../../engine/ui/cards/types.ts';

export interface Worn {
  /** Hot Box's fog: its color, and how thick it is, 1 as it lands. */
  readonly fog: { readonly color: string; readonly thick: number } | null;
  readonly fab: 0 | 1 | 2 | 3;
  readonly glam: 0 | 1 | 2 | 3;
  readonly chairs: 0 | 1 | 2 | 3;
  readonly tape: boolean; readonly goop: boolean; readonly glitter: boolean; readonly heads: boolean; readonly ads: boolean;
  /** Laugh Track's phrases, in the order its caster gave them, and THIS's, in the order they were played. */
  readonly laughs: readonly string[]; readonly points: readonly { readonly phrase: string; readonly words: string }[];
}
export function wornBy(_wearing: readonly CardPlay[], _released: ReadonlySet<string>, _now: number): Worn { throw new Error('not built'); }
