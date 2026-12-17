/** Stub: the acceptance pack's stand-in for the card info module, until the build writes it. Every function throws. */
import type { CardRules } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import type { CardKinds } from './faces.ts';
import type { CardUi } from './types.ts';

export type InfoRowKey = 'rarity' | 'alignment' | 'type' | 'landsOn' | 'lasts' | 'max' | 'faceDown' | 'extra';
export interface InfoRow {
  readonly key: InfoRowKey;
  readonly label: string;
  readonly value: string;
  readonly gem?: string;
  readonly explain?: string;
}
export interface CardInfo { readonly rows: readonly InfoRow[]; readonly effect: string }
export const ROW_LABELS = {} as Readonly<Record<InfoRowKey, string>>;
export function cardInfo(_rules: CardRules, _ui: CardUi, _settings: Settings, _kinds?: CardKinds): CardInfo { throw new Error('not built'); }
export function infoWords(_info: CardInfo): string { throw new Error('not built'); }
