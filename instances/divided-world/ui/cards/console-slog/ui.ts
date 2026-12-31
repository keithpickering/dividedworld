/** Console Slog's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import consoleSlogCanvas from './art.webp?url';
import consoleSlogCanvas324 from './art-324.webp?url';
import consoleSlogCanvas648 from './art-648.webp?url';
import consoleSlogMark from './mark.svg?url';
import consoleSlogArt from './art.json';
import { orbs } from '../words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const ConsoleSlogEffect = lazy(() => loadTwice(() => import('../../console-slog/Effect.tsx').then((m) => ({ default: m.ConsoleSlogEffect }))));

/*
 * Console Slog (docs/plans/2026-11-27-season-two-cards-design.md, section 3): Salty's pink. The post's content area is an empty command prompt, and a reader
 * mashes keys, or taps, to type it out; their place is kept in their browser and the last character out releases them on every device. Nothing about it
 * is saved on the play or sent.
 */
export const ui: CardUi = {
  key: 'console-slog',
  Effect: ConsoleSlogEffect,
  /** It draws the post's words itself, in plain text, so every card's form of its words is read by it (engine/ui/bbcode/layers.tsx, `TextRun.plain`). */
  redraws: true,
  art: { color: '#ff3d7f', ink: '#14030a', canvas: consoleSlogCanvas, canvasSet: [{ src: consoleSlogCanvas324, width: 324 }, { src: consoleSlogCanvas648, width: 648 }], mark: consoleSlogMark, credit: consoleSlogArt.credit, tagline: 'Make them type it out.' },
  summary: 'Turns a post into a command prompt. Each reader mashes keys to type it out.',
  status: 'Typed out by key presses',
  cue: { words: 'Type it yourself!', gesture: 'type' },
  surcharge: (settings: Settings) => {
    const e = settings.economy;
    return `Long post, +${orbs(e['consoleSlog.perLength'] ?? 0)} per ${e['consoleSlog.lengthStep'] ?? 0} characters`;
  },
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'Turns the post into a blank command prompt. Each reader types it out by mashing keys or tapping; a steady rhythm types faster. Once they finish, it stays typed out for them on every device.',
  lasts: () => 'Until each reader types it out',
  extra: (settings: Settings) => `On a long post: +${orbs(settings.economy['consoleSlog.perLength'] ?? 0)} per ${settings.economy['consoleSlog.lengthStep'] ?? 0} characters, ${orbs(settings.economy['consoleSlog.mostAdded'] ?? 0)} at most`,
};
