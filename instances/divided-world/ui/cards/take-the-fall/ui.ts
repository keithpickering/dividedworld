/** Take the Fall's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import takeTheFallCanvas from './art.webp?url';
import takeTheFallCanvas324 from './art-324.webp?url';
import takeTheFallCanvas648 from './art-648.webp?url';
import takeTheFallMark from './mark.svg?url';
import takeTheFallArt from './art.json';

export const ui: CardUi = {
  key: 'take-the-fall',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: takeTheFallCanvas, canvasSet: [{ src: takeTheFallCanvas324, width: 324 }, { src: takeTheFallCanvas648, width: 648 }], mark: takeTheFallMark, credit: takeTheFallArt.credit, tagline: 'Take the blame for a post.' },
  summary: "The next Mod Bot filing on another character's post lands on the card's character instead.",
  /* A fall waits as a live play; once a filing spends it the play is no longer live, and the Lens heads the mark with what it did. */
  status: (plays) => (plays.length > 0 ? 'Waiting to take the fall' : 'Took the fall'),
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'The next time a Mod Bot visit to the post files, its warn points and any ban hit your character instead of the author. Can be played mid-visit, and your character can appeal the filing.',
  landsOn: "Another character's post",
  lasts: () => 'Until a Mod Bot visit files',
};
