/** Force Field's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { forceField } from '../../../cards/force-field.ts';
import forceFieldCanvas from './art.webp?url';
import forceFieldCanvas324 from './art-324.webp?url';
import forceFieldCanvas648 from './art-648.webp?url';
import forceFieldMark from './mark.svg?url';
import forceFieldArt from './art.json';
import { spanWords } from '../words.ts';

export const ui: CardUi = {
  key: 'force-field',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: forceFieldCanvas, canvasSet: [{ src: forceFieldCanvas324, width: 324 }, { src: forceFieldCanvas648, width: 648 }], mark: forceFieldMark, credit: forceFieldArt.credit, tagline: 'Turn away cards from your post.' },
  summary: () => `For ${spanWords(forceField.lasts!)}, turns away cards played on the post, ${forceField.rarity} or lower.`,
  status: `Turning away cards up to ${forceField.rarity}`,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Turns away every card played on the post, ${forceField.rarity} or lower. Rarer cards still get through, and it never stops a trap.`,
};
