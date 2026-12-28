/** What the glass asks about the Pound, said once for every screen that asks. */
import type { MyCharacter } from '../data/api.ts';

/** Whether a character is drawn as waiting in the Pound: it takes no slot, and nothing acts through it. */
export const waits = (c: MyCharacter) => c.inPoundSince !== undefined;

/** A full roster, and its way out; `here` on My characters itself, where one is given up. */
export const fullRosterWords = (n: number, per: number, here = false) =>
  `You play ${n} of ${per} characters, the most there are. Giving up a character${here ? '' : ' on My characters'} frees a slot at once, so you can make another.`;
