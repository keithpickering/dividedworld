/** Overreaction's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { OverreactionForm } from '../../overreaction/ConfigForm.tsx';
import overreactionCanvas from './art.webp?url';
import overreactionCanvas324 from './art-324.webp?url';
import overreactionCanvas648 from './art-648.webp?url';
import overreactionMark from './mark.svg?url';
import overreactionArt from './art.json';
import { quadrantNames, quadrantOf } from '../words.ts';
import { addedWords } from './added.ts';

export const ui: CardUi = {
  key: 'overreaction',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: overreactionCanvas, canvasSet: [{ src: overreactionCanvas324, width: 324 }, { src: overreactionCanvas648, width: 648 }], mark: overreactionMark, credit: overreactionArt.credit, tagline: 'Bring your own emoji.' },
  summary: "Adds a chosen emoji to a post's reactions, scored the way the card's player says.",
  status: addedWords,
  ConfigForm: OverreactionForm,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Adds an emoji of your choice to the post's reactions, any one the forum doesn't already use. Faces, gestures and hearts score the way they read; for anything else, you pick ${quadrantNames()}. Anyone can then react with it, on this post only.`,
  lasts: () => 'No limit',
  logPlay: (config) => {
    const emoji = typeof config.emoji === 'string' ? config.emoji : undefined;
    const label = quadrantOf(config);
    return emoji === undefined || label === undefined ? undefined : `It adds ${emoji} to the post's reactions, scored as ${label}.`;
  },
};
