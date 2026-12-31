/** Laugh Track's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { CUES } from '../../../cards/laugh-track.ts';
import { ConfigForm as LaughTrackConfigForm } from '../../laugh-track/ConfigForm.tsx';
import type { Settings } from '../../../../../engine/rules/types.ts';
import laughTrackCanvas from './art.webp?url';
import laughTrackCanvas324 from './art-324.webp?url';
import laughTrackCanvas648 from './art-648.webp?url';
import laughTrackMark from './mark.svg?url';
import laughTrackArt from './art.json';
import { orbs } from '../words.ts';
import { countWords } from '../../../../../engine/ui/number-words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const LaughTrackEffect = lazy(() => loadTwice(() => import('../../laugh-track/Effect.tsx').then((m) => ({ default: m.LaughTrackEffect }))));

/*
 * Laugh Track (docs/plans/2026-11-11-laugh-track-design.md): Pepperoni's color. Its effect is the audience, heard and captioned as a
 * reader points at, taps or presses Enter on each cued phrase, never one inside a link: a bare address is left out of the places
 * (#602), so every place drawn is a button (ui/laugh-track/Effect.tsx); the form picks the cues
 * (ui/laugh-track/ConfigForm.tsx).
 */
export const ui: CardUi = {
  key: 'laugh-track',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: laughTrackCanvas, canvasSet: [{ src: laughTrackCanvas324, width: 324 }, { src: laughTrackCanvas648, width: 648 }], mark: laughTrackMark, credit: laughTrackArt.credit, tagline: 'Give a post a studio audience.' },
  summary: () => `Cues a studio audience to laugh, cheer or boo at up to ${countWords(CUES.most)} phrases in a post.`,
  status: 'A studio audience on cue',
  Effect: LaughTrackEffect,
  ConfigForm: LaughTrackConfigForm,
  sounds: [
    'laugh-track.laugh-1', 'laugh-track.laugh-2', 'laugh-track.laugh-3',
    'laugh-track.cheer-1', 'laugh-track.cheer-2', 'laugh-track.cheer-3',
    'laugh-track.boo-1', 'laugh-track.boo-2', 'laugh-track.boo-3',
    'laugh-track.titter', 'laugh-track.ooh', 'laugh-track.grumble',
  ],
  surcharge: (s: Settings) => `Many places, +${orbs(s.economy['laughTrack.perPlace'] ?? 0)} per place past ${s.economy['laughTrack.freePlaces'] ?? 0}`,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Pick up to ${countWords(CUES.most)} phrases in the post and give each a laugh, cheer or boo. Readers set the audience off wherever a phrase appears. Captions show every sound unless a reader turns them off.`,
  lasts: () => 'No limit',
  extra: (settings: Settings) => `+${orbs(settings.economy['laughTrack.perPlace'] ?? 0)} per place past ${settings.economy['laughTrack.freePlaces'] ?? 0}`,
  setNote: 'A set one waits for a quote that says its first phrase.',
  logPlay: () => 'It gave the post a studio audience.',
};
