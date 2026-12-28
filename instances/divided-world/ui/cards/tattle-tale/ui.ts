/** Tattle-Tale's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { tattleTale } from '../../../cards/tattle-tale.ts';
import tattleTaleCanvas from './art.webp?url';
import tattleTaleCanvas324 from './art-324.webp?url';
import tattleTaleCanvas648 from './art-648.webp?url';
import tattleTaleMark from './mark.svg?url';
import tattleTaleArt from './art.json';
import { spanWords, weighted } from '../words.ts';

export const ui: CardUi = {
  key: 'tattle-tale',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: tattleTaleCanvas, canvasSet: [{ src: tattleTaleCanvas324, width: 324 }, { src: tattleTaleCanvas648, width: 648 }], mark: tattleTaleMark, credit: tattleTaleArt.credit, tagline: 'Point the Mod Bots at someone.' },
  summary: () => `For ${spanWords(tattleTale.lasts!)}, Mod Bot patrols weigh a character's posts ${weighted(tattleTale)} when picking what to look at.`,
  status: 'Told on to the Mod Bots',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Mod Bot patrols weigh a character's posts ${weighted(tattleTale)} when picking what to look at. A look is likelier, never a ruling.`,
};
