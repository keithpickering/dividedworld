/** What the glass asks about the Pound (engine/flags.ts `the-pound`), said once for every screen that asks. */
import { engineFlags } from '../../flags.ts';
import type { MyCharacter } from '../data/api.ts';
import { WHERE } from '../where.ts';

/** Whether the build shows the Pound at all. */
export const poundLit = () => engineFlags.lit('the-pound', WHERE);

/** Whether a character is drawn as waiting in the Pound: it takes no slot, and nothing acts through it. */
export const waits = (c: MyCharacter) => poundLit() && c.inPoundSince !== undefined;

/** A full roster, and its way out; `here` on My characters itself, where one is given up. */
export const fullRosterWords = (n: number, per: number, here = false) =>
  `You play ${n} of ${per} characters, the most there are. ${poundLit()
    ? `To make another, give one up${here ? '' : ' on My characters'}: its slot frees at once.`
    : 'There is no way to free a slot yet; an admin can retire a character on request, and keeps every Act it made.'}`;
