/** Hot Box's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { HOT_BOX_THINS, hotBox } from '../../../cards/hot-box.ts';
import { inkName } from '../../../cards/whoops/names.ts';
import { rgbOf } from '../../../cards/whoops/splat.ts';
import { ConfigForm as HotBoxConfigForm } from '../../hot-box/ConfigForm.tsx';
import hotBoxCanvas from './art.webp?url';
import hotBoxMark from './mark.svg?url';
import hotBoxArt from './art.json';
import { setMoveWords, spanWords, afterHours } from '../words.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const HotBoxEffect = lazy(() => import('../../hot-box/Effect.tsx').then((m) => ({ default: m.HotBoxEffect })));

/*
 * Hot Box (docs/plans/2026-11-15-wave-1-cards-design.md, section 2.2): Salty's smoke over a post's row (its content area where there is no row), in the caster's color,
 * cleared by a reader on their own screen (ui/hot-box/Effect.tsx); the form picks the color (ui/hot-box/ConfigForm.tsx).
 */
export const ui: CardUi = {
  key: 'hot-box',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: hotBoxCanvas, mark: hotBoxMark, credit: hotBoxArt.credit, tagline: 'Smoke out a post.' },
  summary: 'Fills a post with smoke. Readers wave it away, and it rolls back in until the author airs it out.',
  status: 'Smoke on this post',
  cue: { words: 'Part the smoke!', gesture: 'sweep' },
  Effect: HotBoxEffect,
  /* In a thread's post the smoke is drawn over the post's whole row, postbit included (the engine's row layer); elsewhere it fills the content area. */
  fillsRow: true,
  ConfigForm: HotBoxConfigForm,
  /* Each play's tag takes the color of its smoke, as the hex the effect draws (a Mod Bot's may be a color's name). */
  tag: (play) => {
    const smoke = play.config.color;
    if (typeof smoke !== 'string') return undefined;
    try {
      return `#${rgbOf(smoke).map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    } catch {
      return undefined;
    }
  },
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: (settings: Settings) => `Fills the post with smoke in a color you choose. Readers wave it away to read, but it rolls back in. Over ${spanWords(HOT_BOX_THINS)} it thins to a haze. ${afterHours(settings.economy['hotBox.holdHours'])} author can air it out permanently.`,
  lasts: () => 'Until the author airs it out',
  describe: (settings: Settings) => {
    const hours = settings.economy['hotBox.holdHours'];
    const airs = `the post's author can hold Air it out to clear it for good, and once it is all aired out the post can be smoked again.`;
    const air = hours ? `${hours === 1 ? '1 hour' : `${hours} hours`} after it lands, ${airs}` : `The ${airs.slice(4)}`;
    return `A Salty card, ${hotBox.rarity}. It fills a post with smoke in the color you choose. Under the smoke the post can't be read until a reader waves it away, and the smoke rolls back in. It is the same for every reader, the post's author and you included. Over ${spanWords(HOT_BOX_THINS)} it thins to a haze, and the haze stays. ${air} One fits on a post at a time. ${setMoveWords('the quoting post')} It costs nothing more to play.`;
  },
  /* A color the card cannot read says nothing, rather than the name `inkName` gives it ("ink"). */
  logPlay: (config) => {
    const smoke = (config as { color?: unknown }).color;
    if (typeof smoke !== 'string') return undefined;
    try {
      rgbOf(smoke);
    } catch {
      return undefined;
    }
    return `It smoked the post in ${inkName(smoke)}.`;
  },
  /* Only the author's last save is a line of its own, as You Were Saying?'s "Tail erased" is: a share aired out says nothing. */
  logSave: (state: unknown) => (typeof state === 'object' && state !== null && (state as { clean?: unknown }).clean === true ? { what: 'Smoke aired out', verb: 'aired out' } : undefined),
};
