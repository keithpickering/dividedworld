/**
 * What the page says of a play that did not land after its form was left (issue #2573): what the form would have said, standing alone, since the form
 * is gone. It says no more than the open form would have: a caught cast says a trap caught it and never whose or which, and a play whose answer never
 * came says only what was read of its target, as what was read then, since the notice stands while the play may still land. Out of character, plain and true.
 */

/** How a play ended without landing, as PlayForm knows it. */
export type PlayFailure =
  /** The server refused it: why, in the form's sentence. */
  | { readonly how: 'refused'; readonly why: string }
  /** A trap caught a card that replies. */
  | { readonly how: 'caught' }
  /** Whether it landed is not known, and it was not found on its target (`looked`), or the target could not be read. `why` is the server's sentence where one came (a failure that may have done it), null where no answer did. */
  | { readonly how: 'unanswered'; readonly looked: boolean; readonly why: string | null };

/** `where` is the target as "Played … on …" names it ("Gloomba's post #41"); `kept` is whether the player holds the card now, since one refused may have been spent elsewhere. */
export function leftWords(failure: PlayFailure, card: string, where: string, kept: boolean): { readonly line: string; readonly detail: string } {
  switch (failure.how) {
    case 'refused': return { line: `Your ${card} didn't go through`, detail: `${kept ? 'You still have the card. ' : ''}${failure.why}` };
    /* "Cost you the card" and not "spent": some traps take the card for their setter, which the form does not say. */
    case 'caught': return { line: `Your ${card} was caught by a trap`, detail: 'It did nothing, and it cost you the card. Your reply was not posted.' };
    case 'unanswered': return { line: failure.why === null ? `No answer came back for your ${card}` : `Your ${card} may not have gone through`, detail: `${failure.why === null ? '' : `${failure.why} `}${failure.looked ? `Your play was not on ${where} when it was checked.` : `${where} could not be checked for it.`} Look there before you play it again.` };
  }
}
