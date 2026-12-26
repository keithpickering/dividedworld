/**
 * What the page says of a play after its form was left (issue #2573), and the sentences the form and its notices share: a press with no answer is
 * safe to make again, and what came of it is said once the page has asked (docs/plans/2026-12-24-one-press-design.md, D5). It says no more than the
 * open form would: a caught cast says a trap caught it and never whose or which. Out of character, plain and true.
 */

import type { Notice } from '../alerts/Toasts.tsx';
import type { PlayTarget } from './play.tsx';

/** The target as the screen names it: "Gloomba's post #41", or what a play beyond a post went on. */
export const whereOf = (target: PlayTarget): string => (target.reach ? target.reach.name : `${target.author}'s post #${target.post?.seq ?? ''}`);

/** How a play ended, as a notice tells it once its form is gone. */
export type PlayFailure =
  /** The server refused it: why, in the form's sentence. */
  | { readonly how: 'refused'; readonly why: string }
  /** A trap caught a card that replies. */
  | { readonly how: 'caught' }
  /** No answer came back, then what the page was told when it asked. `why` is the server's sentence where the press has no id to ask after it by. */
  | { readonly how: 'unanswered'; readonly why?: string } | { readonly how: 'landed' } | { readonly how: 'nothing' };

export const KEPT = 'What you filled in is kept.';
export const SAFE = "Playing it again is safe: it won't go through twice.";
export const SECOND = 'That play landed, so playing this makes a second one.';
export const noAnswer = (card: string): string => `No answer came back for your ${card}`;
export const didNot = (card: string): string => `Your ${card} didn't go through`;
export const went = (card: string): string => `Your ${card} went through`;
/** A line as a sentence: with its period, unless a card's own name ends it. */
export const full = (line: string): string => (/[.!?]$/u.test(line) ? line : `${line}.`);
/** The sentences that are there, one after the other. */
export const sentences = (...all: readonly (string | false)[]): string => all.filter((s) => s !== false && s !== '').join(' ');

/** `held` is whether the player holds the card now, since one refused may have been spent elsewhere; `kept` is whether what the form held is kept (left-form.ts). A caught play did not work: the card did nothing. */
export function leftWords(failure: PlayFailure, card: string, held: boolean, kept: boolean): Pick<Notice, 'outcome' | 'line' | 'detail'> {
  switch (failure.how) {
    case 'refused': return { outcome: 'didNot', line: didNot(card), detail: sentences(held && 'You still have the card.', failure.why, kept && KEPT) };
    /* "Cost you the card" and not "spent": some traps take the card for their setter, which the form does not say. */
    case 'caught': return { outcome: 'didNot', line: `Your ${card} was caught by a trap`, detail: `It did nothing, and it cost you the card. Your reply was not posted${kept ? ', but what you filled in is kept' : ''}.` };
    case 'unanswered': return { outcome: 'unknown', line: noAnswer(card), detail: failure.why === undefined ? sentences(kept && KEPT, SAFE) : sentences(failure.why, kept && KEPT) };
    /* Kept there: the form was left with other words in it than the play that landed. */
    case 'landed': return { outcome: 'worked', line: went(card), detail: kept ? KEPT : '' };
    case 'nothing': return { outcome: 'didNot', line: didNot(card), detail: kept ? KEPT : '' };
  }
}

/** What the form says when it opens with what was kept: the build before kept presses it cannot ask after (`unheard`), and says to look first. */
export const backWords = (where: string, unheard: boolean): string => `What you filled in last time is back.${unheard ? ` Look on ${where} first: that play may have landed.` : ''}`;
