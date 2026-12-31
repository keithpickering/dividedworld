/** Time Machine's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { timeMachine } from '../../../cards/time-machine.ts';
import timeMachineCanvas from './art.webp?url';
import timeMachineCanvas324 from './art-324.webp?url';
import timeMachineCanvas648 from './art-648.webp?url';
import timeMachineMark from './mark.svg?url';
import timeMachineArt from './art.json';
import { spanWords } from '../words.ts';
import { dayAndTime } from '../../../../../engine/ui/characters/format.ts';

/* Loaded the first time a post wears it, as every card's effect is (engine/ui/cards/Effects.tsx draws it inside a Suspense). */
const TimeMachineEffect = lazy(() => loadTwice(() => import('../../time-machine/Effect.tsx').then((m) => ({ default: m.TimeMachineEffect }))));

/*
 * Time Machine (docs/plans/2026-12-22-time-machine-moments-design.md): Pepperoni's color. The post shows as it was at an earlier moment its player
 * picked, under tape (Effect.tsx). The engine draws the words and the cards as they stood then, and hides the plays that came after; this entry says the card.
 */
export const ui: CardUi = {
  key: 'time-machine',
  Effect: TimeMachineEffect,
  art: { color: '#d24a2c', ink: '#0d0301', canvas: timeMachineCanvas, canvasSet: [{ src: timeMachineCanvas324, width: 324 }, { src: timeMachineCanvas648, width: 648 }], mark: timeMachineMark, credit: timeMachineArt.credit, tagline: 'Go back to better days.' },
  summary: () => `For ${spanWords(timeMachine.lasts!)}, shows a post as it was at a chosen point. No card ${timeMachine.rewind!.upTo} or lower can be played on it.`,
  status: 'Showing an earlier moment',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Shows the post as it was at an earlier moment you pick: its words, and every card on it as it looked then. Nothing you clean is saved. While this card is active, no card ${timeMachine.rewind!.upTo} or lower can be played on it.`,
  logPlay: (_config, recorded) => (recorded.rewindsTo === undefined ? undefined : `That post shows as it was on ${dayAndTime(recorded.rewindsTo)} until it ends.`),
};
