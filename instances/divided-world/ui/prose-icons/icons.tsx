/**
 * Divided World's prose icons: the pictures its committed prose names with `{{icon:<name>}}` (engine/ui/guide/markdown.ts), today the
 * four on the front door's note, one for each line of how the game is played. They are Phosphor's Duotone drawings, copied into
 * ./paths.ts under the MIT License beside them and credited on /license (../credits.ts, PROSE_ICONS_CREDIT), drawn in the words' own
 * color at a little over their size, so each sits on the line it marks and follows a theme's ink.
 *
 * - `masks`: anonymous characters with a secret class (Phosphor's mask-happy).
 * - `megaphone`: a posting style, played up for the crowd.
 * - `cards`: Aura spent on booster packs, and the Cards in them.
 * - `robot`: the Mod Bots, and the Boss behind them.
 */
import type { ReactNode } from 'react';
import { PHOSPHOR_DUOTONE, type PhosphorDuotoneName } from './paths.ts';

/** Who drew the prose icons and the terms they are used under; /license lists it (../credits.ts). */
export const PROSE_ICONS_CREDIT = Object.freeze({
  work: 'Prose icons (mask, megaphone, cards, robot)',
  maker: 'Phosphor Icons',
  terms: 'MIT License',
  termsUrl: 'https://github.com/phosphor-icons/react/blob/HEAD/LICENSE',
  source: 'https://phosphoricons.com',
});

const SIZE = '1.25em';

/** One drawing at the icon size, in the current color; its tint path keeps Phosphor's opacity. */
const drawn = (name: PhosphorDuotoneName): ReactNode => (
  <svg viewBox="0 0 256 256" width={SIZE} height={SIZE} fill="currentColor" focusable="false">
    {PHOSPHOR_DUOTONE[name].map((p, i) => <path key={i} d={p.d} {...('opacity' in p ? { opacity: p.opacity } : {})} />)}
  </svg>
);

export const proseIcons: Readonly<Record<string, ReactNode>> = Object.freeze({
  masks: drawn('mask-happy'),
  megaphone: drawn('megaphone'),
  cards: drawn('cards'),
  robot: drawn('robot'),
});
