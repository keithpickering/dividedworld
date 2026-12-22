/** Happy Heart's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import happyHeartCanvas from './art.webp?url';
import happyHeartCanvas324 from './art-324.webp?url';
import happyHeartCanvas648 from './art-648.webp?url';
import happyHeartMark from './mark.svg?url';
import happyHeartArt from './art.json';
import { warnPoints } from '../words.ts';

/*
 * The discipline cards (docs/plans/2026-11-11-card-notes-part-5-plan.md, Task 9): Moves only ever cast face up, so none holds a face-down sentence, and none draws or
 * configures anything. Sweet's cyan, and Salty's pink for Tattle-Tale. Their words are the glass's: plain and true, never in character. The warn points a Happy Heart
 * takes are the lightest band's, the targeting cap is the settings', and "twice" is said only while the rules' weight is 2.
 */
export const ui: CardUi = {
  key: 'happy-heart',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: happyHeartCanvas, canvasSet: [{ src: happyHeartCanvas324, width: 324 }, { src: happyHeartCanvas648, width: 648 }], mark: happyHeartMark, credit: happyHeartArt.credit, tagline: 'Take a notch off a warn bar.' },
  summary: (settings: Settings) => `Takes the oldest ${warnPoints(settings)} off a character's warn bar.`,
  status: 'Took points off a warn bar',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: (settings: Settings) => `Takes the oldest ${warnPoints(settings)} off a character's warn bar.`,
};
