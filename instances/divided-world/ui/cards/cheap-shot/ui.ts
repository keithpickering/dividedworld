/** Cheap Shot's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { cheapShot } from '../../../cards/cheap-shot.ts';
import cheapShotCanvas from './art.webp?url';
import cheapShotCanvas324 from './art-324.webp?url';
import cheapShotCanvas648 from './art-648.webp?url';
import cheapShotMark from './mark.svg?url';
import cheapShotArt from './art.json';
import { spanWords } from '../words.ts';

/** The rarity the pierce reaches, read from the card's rules. Every sentence below names it, so this throws rather than let a card with no pierce stand. */
const upTo = (() => {
  if (cheapShot.gimmick?.kind !== 'pierce') throw new Error('Cheap Shot has no pierce in its rules');
  return cheapShot.gimmick.upTo;
})();

export const ui: CardUi = {
  key: 'cheap-shot',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: cheapShotCanvas, canvasSet: [{ src: cheapShotCanvas324, width: 324 }, { src: cheapShotCanvas648, width: 648 }], mark: cheapShotMark, credit: cheapShotArt.credit, tagline: 'Your next Move slips past defenses.' },
  summary: () => `The character's next Move within ${spanWords(cheapShot.lasts!)} gets past cards that would turn it away or catch it, ${upTo} or lower.`,
  status: 'Lining up a cheap shot',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Your character's next Move gets past any card that would turn it away or catch it, ${upTo} or lower. A trap it slips past stays face down, and only you find out. Doesn't work for a Move that springs from a quote.`,
  lasts: () => `Your next Move, within ${spanWords(cheapShot.lasts!)}`,
  logPlay: () => `That character's next Move can't be turned away or caught by a card up to ${upTo}.`,
};
