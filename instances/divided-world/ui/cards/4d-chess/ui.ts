/** 4D Chess's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { ConfigForm as FourDChessConfigForm } from '../../../cards/4d-chess/ConfigForm.tsx';
import { fourDChess } from '../../../cards/4d-chess.ts';
import fourDChessCanvas from './art.webp?url';
import fourDChessCanvas324 from './art-324.webp?url';
import fourDChessCanvas648 from './art-648.webp?url';
import fourDChessMark from './mark.svg?url';
import fourDChessArt from './art.json';
import { rideShare } from '../words.ts';

export const ui: CardUi = {
  key: '4d-chess',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: fourDChessCanvas, canvasSet: [{ src: fourDChessCanvas324, width: 324 }, { src: fourDChessCanvas648, width: 648 }], mark: fourDChessMark, credit: fourDChessArt.credit, tagline: 'Get paid for the Move you saw coming.' },
  summary: () => `Set face down. Name a Move (${fourDChess.rarity} or lower) and a reaction; matching votes on it here earn the card's player ${rideShare()}.`,
  /* As every Reversal's: the same words, so none can be told from another. */
  status: 'Set, face down to everyone else',
  ConfigForm: FourDChessConfigForm,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Pick a Move (${fourDChess.rarity} or lower) and a reaction type. When that Move is played on your post, each matching vote on it earns you ${rideShare()}. If one of your own characters plays it, it still springs and pays nothing.`,
};
