/**
 * Divided World's prose icons: the pictures its committed prose names with `{{icon:<name>}}` (engine/ui/guide/markdown.ts), today the
 * four on the front door's note, one for each line of how the game is played. They are Phosphor's (MIT, a dependency like any other),
 * drawn in the words' own color at a little over their size, so each sits on the line it marks and follows a theme's ink.
 *
 * - `masks`: anonymous characters with a secret class.
 * - `megaphone`: a posting style, played up for the crowd.
 * - `cards`: Aura spent on booster packs, and the Cards in them.
 * - `robot`: the Mod Bots, and the Boss behind them.
 */
import type { ReactNode } from 'react';
import { Cards, MaskHappy, Megaphone, Robot } from '@phosphor-icons/react';

const SIZE = '1.25em';

export const proseIcons: Readonly<Record<string, ReactNode>> = Object.freeze({
  masks: <MaskHappy size={SIZE} weight="duotone" />,
  megaphone: <Megaphone size={SIZE} weight="duotone" />,
  cards: <Cards size={SIZE} weight="duotone" />,
  robot: <Robot size={SIZE} weight="duotone" />,
});
