/** So Very Happy's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { alignmentTag } from '../../../../../engine/ui/cards/faces.ts';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { ALIGNMENTS } from '../../../../../engine/rules/types.ts';
import { soVeryHappy } from '../../../cards/so-very-happy.ts';
import soVeryHappyCanvas from './art.webp?url';
import soVeryHappyCanvas324 from './art-324.webp?url';
import soVeryHappyCanvas648 from './art-648.webp?url';
import soVeryHappyMark from './mark.svg?url';
import soVeryHappyArt from './art.json';

/*
 * So Very Happy (docs/plans/2026-11-21-so-very-happy-plan.md, task 7): Salty's colors, as Steel Chair and the other Salty cards. A face-down
 * Reversal that springs on a Move up to a rarity that isn't Sweet, and locks the Move's player out of the post's thread for 24 hours. Its
 * face and sheet are the glass; the lockout is public on the post. It has no effect and no form: a face-down card is drawn as the engine's
 * card back.
 */
/* Read when the words are said, not when this module loads, so they follow the rules. */
const match = () => soVeryHappy.trap!.match!;
/**
 * The alignment the match leaves out, as the words say it ("Sweet"): the Move that springs it is not this one. The words name exactly one,
 * so a retuned match that leaves out none or several is a mistake in them, and throws as `cushionVote` does.
 */
const notWords = () => {
  const left = ALIGNMENTS.filter((a) => !match().flavors!.includes(a));
  if (left.length !== 1) throw new Error(`So Very Happy's match leaves out ${left.length} flavors, and its words name exactly one`);
  return alignmentTag(left[0]!);
};
/** How long the lockout lasts, in the rules' hours ("24 hours"). */
const lockedFor = (): string => {
  const outcome = soVeryHappy.trap?.outcome;
  return outcome?.kind === 'lockout' ? `${outcome.hours} ${outcome.hours === 1 ? 'hour' : 'hours'}` : 'a while';
};

export const ui: CardUi = {
  key: 'so-very-happy',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: soVeryHappyCanvas, canvasSet: [{ src: soVeryHappyCanvas324, width: 324 }, { src: soVeryHappyCanvas648, width: 648 }], mark: soVeryHappyMark, credit: soVeryHappyArt.credit, tagline: 'Play it Sweet or get locked out' },
  /* A getter, so the words are read from the rules when they are said, not when this module loads. */
  get summary() {
    return `Set face down. The first non-${notWords()} Move here (${match().upTo} or lower) lands, and locks its player out of the thread for ${lockedFor()}.`;
  },
  /* As every Reversal's: the same words, so none can be told from another. */
  status: 'Set, face down to everyone else',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `The first Move, ${match().upTo} or lower, played on your post that isn't ${notWords()} still lands, but locks its player out of that thread for ${lockedFor()}.`,
};
