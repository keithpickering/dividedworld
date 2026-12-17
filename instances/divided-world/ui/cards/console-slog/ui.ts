/** Console Slog's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import { consoleSlog } from '../../../cards/console-slog.ts';
import consoleSlogCanvas from './art.webp?url';
import consoleSlogMark from './mark.svg?url';
import consoleSlogArt from './art.json';
import { orbs, setMoveWords } from '../words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const ConsoleSlogEffect = lazy(() => import('../../console-slog/Effect.tsx').then((m) => ({ default: m.ConsoleSlogEffect })));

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
  art: { color: '#ff3d7f', ink: '#14030a', canvas: consoleSlogCanvas, mark: consoleSlogMark, credit: consoleSlogArt.credit, tagline: 'Make them type it out.' },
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
  describe: (settings: Settings) => {
    const e = settings.economy;
    return `A Salty card, ${consoleSlog.rarity}. It turns a post into an empty command prompt, and a reader types the post out by pressing keys or tapping. A steady rhythm types faster. Each reader works through the post once on their own screen, the post's author and whoever played the card among them, and then has it as written for good, on every device. A reader's place is kept in their browser. Links work once all of it is typed. One fits on a post. ${setMoveWords('the quoting post')} Playing it on a long post costs ${orbs(e['consoleSlog.perLength'] ?? 0)} more for every ${e['consoleSlog.lengthStep'] ?? 0} characters, ${orbs(e['consoleSlog.mostAdded'] ?? 0)} at most.`;
  },
};
