/**
 * AdFlock (Salty, rare, a Move on a post, one to a post): every load of the post covers its row with a fresh flock of pop-up windows
 * (docs/plans/2026-11-27-season-two-cards-design.md, section 5). A Minus World callback: a reader drags the windows aside by their title bars or closes them, and some
 * of an ad's own writing gives its close a decoy.
 *
 * Its rules are its place and its price: nothing is configured, nothing more is paid, and it has no author clear (the flock is closable by every reader, so a clear is
 * never what makes the post readable). The deal, the windows and the decoys are the screens' (`ui/adflock/`), and the four numbers they read are `screenReads`:
 *
 * - `cover`: the flock covers this share of the words' box (0.2 to 1.6; a share over 1 counts the overlap windows will have).
 * - `most`: the most windows a load deals (whole, 2 to 16).
 * - `overhang`: how far, px, a window may hang over the row's border, clipped there (whole, 0 to 40).
 * - `spawns`: how many windows a load's hydra closes may open (whole, 0 to 8); a reader's own presses (a call to action, a toy's) always open one.
 */
import { landsOn, ok, type CardRules } from '../../../engine/rules/cards.ts';
import type { Hundredths } from '../../../engine/rules/types.ts';
import { who } from './seen-words.ts';

export const adflock: CardRules<Record<string, never>> = {
  key: 'adflock',
  /** Its effect is drawn on the post, so each play counts toward the post's limit of drawn effects (`postEffects`). */
  drawsEffect: {},
  name: 'AdFlock',
  alignment: 'salty',
  rarity: 'rare',
  stack: 1,
  screenReads: [
    { key: 'adFlock.cover', min: 0.2, max: 1.6 },
    { key: 'adFlock.most', whole: true, min: 2, max: 16 },
    { key: 'adFlock.overhang', whole: true, min: 0, max: 40 },
    { key: 'adFlock.spawns', whole: true, min: 0, max: 8 },
  ],
  seen: (p) => `${who(p)} let a flock of pop-up ads loose on this post, ${p.ago}. They come back on every load; a reader drags them aside or closes them.`,
  playPrice: () => 0,
  canApply: (target, effects, _config, now) => landsOn(adflock, target, effects, now),
  /** A persona plays it as it is: there is nothing to choose. */
  staffConfigs: [{}],
  validateConfig: () => ok({}),
};

/** What the Vending Machine sells it for, in hundredths of an orb. */
export const price: Hundredths = 300;
