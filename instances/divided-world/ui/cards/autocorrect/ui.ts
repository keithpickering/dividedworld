/** Autocorrect's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { ConfigForm as AutocorrectConfigForm } from '../../../cards/autocorrect/ConfigForm.tsx';
import type { Settings } from '../../../../../engine/rules/types.ts';
import autocorrectCanvas from './art.webp?url';
import autocorrectCanvas324 from './art-324.webp?url';
import autocorrectCanvas648 from './art-648.webp?url';
import autocorrectMark from './mark.svg?url';
import autocorrectArt from './art.json';
import { orbs, afterHours, hoursWords } from '../words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const AutocorrectEffect = lazy(() => loadTwice(() => import('../../../cards/autocorrect/Effect.tsx').then((m) => ({ default: m.AutocorrectEffect }))));

/*
 * Autocorrect (docs/plans/2026-11-03-autocorrect-design.md): Pepperoni's color, as Glitter Bomb is. Its effect is masking
 * tape, written on in marker.
 */
export const ui: CardUi = {
  key: 'autocorrect',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: autocorrectCanvas, canvasSet: [{ src: autocorrectCanvas324, width: 324 }, { src: autocorrectCanvas648, width: 648 }], mark: autocorrectMark, credit: autocorrectArt.credit, tagline: 'Tape over a word, everywhere.' },
  summary: (settings: Settings) => {
    const hold = settings.economy['autocorrect.holdHours'];
    return `Tapes new words over a phrase all through a post. Anyone can peek under; ${hold ? `after ${hoursWords(hold)} ` : ''}the author can peel it.`;
  },
  cue: { words: 'Peel the tape!', gesture: 'peel' },
  status: 'Words taped over',
  Effect: AutocorrectEffect,
  coversWords: true,
  sounds: [
    'autocorrect.peek-start', 'autocorrect.peek-fast-1', 'autocorrect.peek-fast-2', 'autocorrect.peek',
    'autocorrect.settle', 'autocorrect.corner', 'autocorrect.pick', 'autocorrect.peel', 'autocorrect.unroll', 'autocorrect.tear', 'autocorrect.pop',
  ],
  ConfigForm: AutocorrectConfigForm,
  surcharge: (settings: Settings) => {
    const e = settings.economy;
    return `Covers a lot, +${orbs(e['autocorrect.perVolume'] ?? 0)} per ${e['autocorrect.volumeStep'] ?? 0} characters covered`;
  },
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: (settings: Settings) => `Find and replace a word or phrase within a post, anywhere it occurs, with a magic marker and masking tape. The tape can be lifted, allowing anybody to peek underneath. ${afterHours(settings.economy['autocorrect.holdHours'])} author can choose to peel the tape off permanently.`,
  lasts: () => 'Until the author peels it',
  extra: (settings: Settings) => `+${orbs(settings.economy['autocorrect.perVolume'] ?? 0)} per ${settings.economy['autocorrect.volumeStep'] ?? 0} characters it covers, ${orbs(settings.economy['autocorrect.mostAdded'] ?? 0)} at most`,
  setNote: 'A set one waits for a quote whose own words hold its phrase.',
  logPlay: (config) => (typeof config.phrase === 'string' && typeof config.replacement === 'string' ? `It covers “${config.phrase}” with “${config.replacement}”.` : undefined),
  logSave: (state: unknown) => {
    const { peeled, clean, stuck } = (typeof state === 'object' && state !== null ? state : {}) as { peeled?: unknown; clean?: unknown; stuck?: unknown };
    if (clean === true) return { what: 'Peeled clean', said: 'You peeled every strip it had then.' };
    const n = Array.isArray(peeled) ? peeled.length : 0;
    const m = typeof stuck === 'object' && stuck !== null && !Array.isArray(stuck) ? Object.keys(stuck).length : 0;
    if (!m) return n ? { what: 'Strips peeled', said: `You peeled ${n} of its strips.` } : undefined;
    if (!n) return { what: 'Strips peeled', said: `You started peeling ${m} of its strips.` };
    return { what: 'Strips peeled', said: `You peeled ${n} of its strips, and started on ${m} more.` };
  },
};
