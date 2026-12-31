/** Stub: what an alert's icon is, from its rows and the public Acts they name (docs/plans/2026-12-30-alert-icons-plan.md, Task 1). */
import type { Alert } from '../data/api.ts';
import type { InstanceUi } from '../types.ts';
import type { WordsContext } from './words.ts';

/** How it went for the player: against them, their way, neither, or news and real moderation. */
export type AlertInk = 'neon' | 'salty' | 'ready' | 'pale';

export const ALERT_GLYPHS = [
  'chats', 'quotes', 'arrow-bend-up-left', 'at', 'user-sound', 'cards-three', 'paint-brush', 'arrow-u-up-left', 'lightning', 'arrow-arc-right', 'trap-card',
  'warning', 'prohibit', 'shield-check', 'flag', 'scales', 'identification-badge', 'signpost', 'lock-simple', 'trophy-slash', 't-shirt', 'user-plus', 'envelope-simple',
  'user-check', 'user-minus', 'user-switch', 'gavel', 'trophy', 'title-belt', 'title-belt-slash', 'gift', 'handshake', 'hourglass-medium', 'coins', 'lightbulb',
  'newspaper', 'megaphone', 'eye-slash', 'eye', 'seal-check', 'shield-warning', 'check-circle', 'x-circle', 'question',
] as const;
export type AlertGlyph = (typeof ALERT_GLYPHS)[number];

/** A drawing, or the mark of the card the alert's words name (`over`: an admin ended it). */
export type AlertLook =
  | { readonly ink: AlertInk; readonly glyph: AlertGlyph }
  | { readonly ink: AlertInk; readonly card: string; readonly over: boolean };

export type LookContext = Pick<WordsContext, 'instance' | 'acts'> & { readonly ui: Pick<InstanceUi, 'cards'> };

/** The look of one alert, or of the rows of a batch, newest first. */
export function lookOf(_rows: readonly Alert[], _ctx: LookContext): AlertLook {
  return { ink: 'pale', glyph: 'question' };
}
