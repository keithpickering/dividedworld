/**
 * What the page says of a play that did not land after its form was left (issue #2573): what the form would have said, standing alone, since the form
 * is gone. It says no more than the open form would have: a caught cast says a trap caught it and never whose or which, and a play whose answer never
 * came says only what was read of its target, as what was read then, since the notice stands while the play may still land. Out of character, plain and true.
 */

import { upperFirst } from '../copy-words.ts';
import type { PlayTarget } from './play.tsx';

/** The target as the screen names it: "Gloomba's post #41", or what a play beyond a post went on. */
export const whereOf = (target: PlayTarget): string => (target.reach ? target.reach.name : `${target.author}'s post #${target.post?.seq ?? ''}`);

/** How a play ended without landing, as PlayForm knows it. */
export type PlayFailure =
  /** The server refused it: why, in the form's sentence. */
  | { readonly how: 'refused'; readonly why: string }
  /** A trap caught a card that replies. */
  | { readonly how: 'caught' }
  /** Whether it landed is not known, and it was not found on its target (`looked`), or the target could not be read; `looked` is null where a play was found there that may be this one or another of the player's. `why` is the server's sentence where one came (a failure that may have done it), null where no answer did. */
  | { readonly how: 'unanswered'; readonly looked: boolean | null; readonly why: string | null };

/** What is said where a play of the player's may have landed. */
const lookFirst = (where: string): string => `Look on ${where} first: that play may have landed.`;

/** `where` is the target as "Played … on …" names it (`whereOf`); `held` is whether the player holds the card now, since one refused may have been spent elsewhere; `kept` is whether what the form held is kept (left-form.ts). */
export function leftWords(failure: PlayFailure, card: string, where: string, held: boolean, kept: boolean): { readonly line: string; readonly detail: string } {
  const filled = 'What you filled in is kept';
  switch (failure.how) {
    case 'refused': return { line: `Your ${card} didn't go through`, detail: `${held ? 'You still have the card. ' : ''}${failure.why}${kept ? ` ${filled}.` : ''}` };
    /* "Cost you the card" and not "spent": some traps take the card for their setter, which the form does not say. */
    case 'caught': return { line: `Your ${card} was caught by a trap`, detail: `It did nothing, and it cost you the card. Your reply was not posted${kept ? ', but what you filled in is kept' : ''}.` };
    /* That the words are kept comes before the advice, which stands last: they are no reason to play again unlooked. */
    case 'unanswered': {
      const why = failure.why === null ? '' : `${failure.why} `;
      const advice = failure.looked === null ? `${kept ? `${filled}. ` : ''}${lookFirst(where)}`
        : `${failure.looked ? `Your play was not on ${where} when it was checked.` : `${upperFirst(where)} could not be checked for it.`} ${kept ? `${filled}, but look` : 'Look'} there before you play it again.`;
      return { line: failure.why === null ? `No answer came back for your ${card}` : `Your ${card} may not have gone through`, detail: `${why}${advice}` };
    }
  }
}

/** What the form says when it opens with what was kept. A play with no answer may have landed since it was looked for (`unsure`), or be seen to while the form is open (`landed`). */
export function backWords(where: string, state: 'failed' | 'unsure' | 'landed'): string {
  const line = 'What you filled in last time is back.';
  return state === 'failed' ? line : state === 'unsure' ? `${line} ${lookFirst(where)}` : `${line} That play did land, so playing this makes a second one.`;
}
