/** Card Collector's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { ConfigForm as CardCollectorConfigForm } from '../../../cards/card-collector/ConfigForm.tsx';
import { cardCollector } from '../../../cards/card-collector.ts';
import cardCollectorCanvas from './art.webp?url';
import cardCollectorCanvas324 from './art-324.webp?url';
import cardCollectorCanvas648 from './art-648.webp?url';
import cardCollectorMark from './mark.svg?url';
import cardCollectorArt from './art.json';

/*
 * The card mechanic's first plays (docs/plans/2026-11-01-card-mechanic-design.md, section 6). Pepperoni's color is the
 * board's --kb-pepperoni, with the dark ink the other faces set on theirs.
 */
export const ui: CardUi = {
  key: 'card-collector',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: cardCollectorCanvas, canvasSet: [{ src: cardCollectorCanvas324, width: 324 }, { src: cardCollectorCanvas648, width: 648 }], mark: cardCollectorMark, credit: cardCollectorArt.credit, tagline: 'Take a named card off your post.' },
  summary: () => `Set face down. Name a card (${cardCollector.rarity} or lower); if it's played here, the card's player takes it instead of it landing.`,
  /* Shown only for a play that names this card; a Set is a card back, whose words are the engine's ("Face down on this post"). */
  status: 'Set, face down to everyone else',
  ConfigForm: CardCollectorConfigForm,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Name one card played on posts, ${cardCollector.rarity} or lower. If that card is played on your post, it goes into your hand instead of landing.`,
};
