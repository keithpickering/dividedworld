/**
 * Overreaction (Pepperoni, common, a Move on a post, three to a post): the caster names an emoji and the quadrant it scores in, and
 * that reaction joins this post's picker alone, for as long as the post stands. The emoji must be one the forum does not already have;
 * that the post does not already hold it is the database's to refuse, since an effect carries no configuration for the rules to read
 * (docs/plans/2026-11-11-card-notes-part-3-plan.md, Task 9).
 *
 * The emoji may also be a codeword: the codewords are a pool kept as hashes (secret-emoji.ts; docs/plans/2026-11-29-secret-emoji-design.md,
 * section 2), and a codeword in it scores where its entry says. The map (emoji-quadrants.ts) lists the quadrants a plain emoji may score in: a list of one fixes it, whatever the caster sends, and a
 * longer list is a whitelist the sent quadrant must be on. Only this validator reads the pool and the map, so a play already on a post never changes quadrant on read.
 */
import { landsOn, type CardRules } from '../../../engine/rules/cards.ts';
import { localReaction } from '../../../engine/rules/emoji.ts';
import type { Quadrant, Hundredths } from '../../../engine/rules/types.ts';
import { reactions } from '../reactions.ts';
import { secretEmoji } from '../secret-emoji.ts';
import { emojiQuadrants } from '../emoji-quadrants.ts';
import { textField, who } from './seen-words.ts';

export const overreaction: CardRules<{ emoji: string; quadrant: Quadrant }> = {
  key: 'overreaction',
  name: 'Overreaction',
  alignment: 'pepperoni',
  rarity: 'common',
  stack: 3,
  reaction: true,
  seen: (p) => {
    const emoji = textField(p.config, 'emoji', 16);
    return `${who(p)} added ${emoji !== null ? `a ${emoji} reaction` : 'a reaction of their own'} to this post's picker, ${p.ago}; it is on offer here and nowhere else.`;
  },
  playPrice: () => 0,
  canApply: (target, effects, _config, now) => landsOn(overreaction, target, effects, now),
  validateConfig: (config) => localReaction(config, reactions, { secret: secretEmoji, quadrants: emojiQuadrants }),
};

/** What the Vending Machine sells it for, in hundredths of an orb. */
export const price: Hundredths = 100;
