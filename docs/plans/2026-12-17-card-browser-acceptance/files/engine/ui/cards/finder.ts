import type { Alignment } from '../../rules/types.ts';
import type { Play, Rarity } from '../../rules/cards.ts';
import type { CardFace } from './faces.ts';

/** What the finder narrows by. Every list is in canonical order with no repeats. */
export interface Finder {
  readonly q: string;
  readonly flavors: readonly Alignment[];
  readonly plays: readonly Play[];
  readonly rarities: readonly Rarity[];
  readonly onSale: boolean;
  readonly hideOutOfPrint: boolean;
}
export const NO_FINDER: Finder = { q: '', flavors: [], plays: [], rarities: [], onSale: false, hideOutOfPrint: false };

/** A card as the finder sees it. */
export interface Findable { readonly face: CardFace; readonly onSale: boolean; readonly inPrint: boolean }

export function finderFrom(_query: string): Finder { throw new Error('not built'); }
export function finderQuery(_finder: Finder): string { throw new Error('not built'); }
export function findCards(_cards: readonly Findable[], _finder: Finder): readonly Findable[] { throw new Error('not built'); }
