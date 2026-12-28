/**
 * The short ad's two lengths (docs/plans/2026-12-26-short-ad-script.md), as lists `cut.mjs` lays end to end.
 *
 * A cut says the second of the opening it starts from, the stretches of the song it plays one after another, when it fades, and its
 * pieces: each a take of `close.mjs`, the second of the song's own playing it comes on, the second of the take it starts from, and how long it is up.
 */
import { SHOTS } from './shots.mjs';

const whole = Object.entries(SHOTS).filter(([, shot]) => !shot.short).map(([id, shot]) => ({ id, at: shot.at, from: 0, length: shot.length })).sort((a, b) => a.at - b.at);

/** [take, how long, from]: the short cut in order. The song's crashes fall every 6 s: Perform for Aura, the rainbow, the BANNED stamp, the name. */
const SHORT = [
  ['card0', 1.5], ['zombie1', 1.5], ['cardSix', 1.5], ['roster', 1.5],
  ['card2', 1.5], ['insultShort', 3], ['cardBoth', 1.5],
  ['burn', 1.5], ['chair0', 0.75], ['fold', 1.5], ['card7', 1.5], ['warnings', 2.25, 0.75],
  ['card11', 1.5], ['storm2', 1.5], ['storm4', 1.5],
  ['end', 7],
];
let clock = 0;
const short = SHORT.map(([id, length, from = 0]) => { const piece = { id, at: clock, from, length }; clock += length; return piece; });

/**
 * Where the portrait film differs, by take: the seven hotels are up half a bar more, from the front of the payout after them (its orbs still fill on the
 * bar), and the rainbow half a bar less, for the glitter after it to open on its own card.
 */
const TIMES = { cheers: { length: 2.25 }, paid: { at: 24.75, from: 0.75, length: 2.25 }, burn: { length: 2.25 }, glam: { at: 38.25, length: 2.25 } };
const tall = whole.map((p) => ({ ...p, ...TIMES[p.id] }));
const WHOLE = { opening: 0, song: [[0, 84], [0, 8]], fade: [86.2, 91.7] };

export const CUTS = {
  /** 1:44. The whole opening and the whole song, which comes round again on the name. */
  whole: { ...WHOLE, pieces: whole },
  /** The same for a phone. */
  tall: { ...WHOLE, pieces: tall },
  /** 0:40. The cursor already between the two icons; the song's first 12 s, then the 12 s that lead back round to its beginning. They meet on a crash. */
  short: { opening: 3, song: [[0, 12], [72, 84], [0, 7]], fade: [26, 30.7], pieces: short },
};
