/**
 * Divided World's play landing sounds (docs/plans/2026-12-16-play-landing-design.md, section 1, item 2): each flavor's throw and hit, and a card thrown face down's, to the key of its
 * slot in sounds.ts (the files are sounds/landing/, written by make.mjs).
 */
import type { InstanceUi } from '../../../engine/ui/types.ts';

/**
 * The ink of a pepperoni card's hit caption: the color Divided World's pepperoni cards are drawn in (each one's `art.color` in cards/<card>/ui.ts, and the themes' `--kb-pepperoni`).
 * The glass has no pepperoni token, as it has for sweet and salty, and the caption bar is the glass's.
 */
export const PEPPERONI_INK = '#d24a2c';

const FLAVORS = ['sweet', 'salty', 'pepperoni', 'back'] as const;
const keys = (kind: 'throw' | 'hit') => Object.freeze(Object.fromEntries(FLAVORS.map((f) => [f, `landing.${kind}-${f}`])));

export const landing: NonNullable<InstanceUi['landing']> = Object.freeze({ throws: keys('throw'), hits: keys('hit') });
