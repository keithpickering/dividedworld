/** Stub: the acceptance pack's stand-in for the card info module, until the build writes it. Every function throws. */
import type { CardRules } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import type { CardKinds } from './faces.ts';
import type { CardUi } from './types.ts';

export type FactKey = 'rarity' | 'alignment' | 'type' | 'landsOn' | 'lasts' | 'max' | 'faceDown' | 'extra';
export interface Fact {
  readonly key: FactKey;
  readonly label: string;
  readonly value: string;
  readonly gem?: string;
  readonly explain?: string;
}
export interface CardFacts { readonly rows: readonly Fact[]; readonly effect: string }
export const FACT_LABELS = {} as Readonly<Record<FactKey, string>>;
export function cardFacts(_rules: CardRules, _ui: CardUi, _settings: Settings, _kinds?: CardKinds): CardFacts { throw new Error('not built'); }
export function factsWords(_info: CardFacts): string { throw new Error('not built'); }
