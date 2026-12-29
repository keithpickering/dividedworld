/**
 * Cut to Pieces (Salty, rare, a Move on a post): the post's row is cut into a jigsaw, and each reader puts it back together to read it
 * (docs/plans/2026-12-28-cut-to-pieces-design.md, sections 2 and 9; the plan's Task 6). The puzzle is the screens' (ui/cut-to-pieces/);
 * this file owns what a play buys, what a configuration may hold, and where the play lands.
 *
 * - **The sizes** are 12, 24 and 48 pieces, fixed here. A play that names none is 12.
 * - **Its price** is the machine's, plus `cutToPieces.add24` for 24 pieces and `cutToPieces.add48` for 48. No length price and no author clear.
 * - **Set face down** it is always 12 pieces (`setAs`): a set is free, so a size that costs Aura cannot be kept for it.
 * - **A Mod Bot** plays it, always in 12 pieces: a provider's schema holds the options of eight cards (`optionalPerObject`,
 *   engine/system/schema.ts), and eight have them, so it offers none.
 */
import { economyOf, landsOn, ok, refuse, type CardRules } from '../../../engine/rules/cards.ts';
import type { Hundredths } from '../../../engine/rules/types.ts';
import { field, who } from './seen-words.ts';

/** How many pieces a post may be cut into (the screens' `PIECES`, ui/cut-to-pieces/puzzle.ts, is this list). */
export const SIZES = [12, 24, 48] as const;
export type Size = (typeof SIZES)[number];

const isSize = (n: unknown): n is Size => (SIZES as readonly unknown[]).includes(n);

export const cutToPieces: CardRules<{ pieces: Size }> = {
  key: 'cut-to-pieces',
  name: 'Cut to Pieces',
  alignment: 'salty',
  rarity: 'rare',
  stack: 1,
  /** Its effect is drawn on the post, so the play counts toward the post's limit of drawn effects (`postEffects`). */
  drawsEffect: {},
  reads: [
    { key: 'cutToPieces.add24', whole: true, min: 0 },
    { key: 'cutToPieces.add48', whole: true, min: 0 },
  ],
  seen: (p) => {
    const pieces = field(p.config, 'pieces');
    return `${who(p)} cut this post into ${isSize(pieces) ? `${pieces} pieces` : 'pieces'}, ${p.ago}. Each reader puts it back together, and it stays whole for them.`;
  },
  /** A configuration that names no size, as a card's face asks (`extraOf`, engine/ui/cards/faces.ts), is quoted the most a play could add. */
  playPrice: (settings, _target, config) => {
    const pieces = field(config, 'pieces');
    if (pieces === 12) return 0;
    if (pieces === 24) return economyOf(settings, 'cutToPieces.add24');
    if (pieces === 48) return economyOf(settings, 'cutToPieces.add48');
    return Math.max(economyOf(settings, 'cutToPieces.add24'), economyOf(settings, 'cutToPieces.add48'));
  },
  canApply: (target, effects, _config, now) => landsOn(cutToPieces, target, effects, now),
  /** The size is the caster's; a missing one is 12, and anything else is refused. Nothing else is kept. */
  validateConfig: (config) => {
    const pieces = field(config, 'pieces');
    if (pieces === undefined) return ok({ pieces: 12 });
    return isSize(pieces) ? ok({ pieces }) : refuse(`a post is cut into ${SIZES[0]}, ${SIZES[1]} or ${SIZES[2]} pieces`);
  },
  setAs: () => ({ pieces: 12 }),
};

/** What the Vending Machine sells it for, in hundredths of an orb. */
export const price: Hundredths = 300;
