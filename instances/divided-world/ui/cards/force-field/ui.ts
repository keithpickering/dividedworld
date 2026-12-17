/** Force Field's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { forceField } from '../../../cards/force-field.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import forceFieldCanvas from './art.webp?url';
import forceFieldMark from './mark.svg?url';
import forceFieldArt from './art.json';
import { spanWords } from '../words.ts';

export const ui: CardUi = {
  key: 'force-field',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: forceFieldCanvas, mark: forceFieldMark, credit: forceFieldArt.credit, tagline: 'Turn away cards from your post.' },
  summary: `Used on one of its player's own posts. Turns away cards up to ${forceField.rarity} for ${spanWords(forceField.lasts!)}.`,
  status: `Turning away cards up to ${forceField.rarity}`,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Turns away every card played on the post, ${forceField.rarity} or lower. Rarer cards still get through, and it never stops a trap.`,
  describe: (settings: Settings) =>
    `A Sweet card, ${forceField.rarity}, used on one of your own posts. For ${spanWords(forceField.lasts!)}, every card cast there that is ${forceField.rarity} or commoner is turned away before it lands, and its caster is told so; a rarer card lands as usual. It never stops a card set face down. It costs nothing more to use.`,
};
