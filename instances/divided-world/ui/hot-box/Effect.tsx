/**
 * Hot Box's effect on a post (docs/plans/2026-11-15-hot-box-plan.md, Task 4, reworked by docs/plans/2026-11-15-hot-box-fog-plan.md, Task 5; design
 * docs/plans/2026-11-15-hot-box-fog-design.md): smoke over the words, in the caster's color, for three days, thinning as it goes. It is an obstacle read
 * through by clearing it: a mouse or pen moves the fog aside where it points, a finger where it touches or drags, and a held control in the Lens ("Wave the
 * smoke") sweeps the post line by line at the pace of a hand. It is the same for every reader, the post's author and the caster included, and what a reader
 * clears is the reader's own and on this screen only: nothing is saved, sent, counted or broadcast, so the effect reads neither who wrote the post nor who played
 * the card, and calls no `release`.
 *
 * The post's author alone can air it out for good (docs/plans/2026-11-27-lasting-gags-design.md, section 2): where `reader.author` is true, no moment is shown and the
 * hold (`hotBox.holdHours` after the play landed, `hold.ts`) is over, the same held control reads "Air it out" and its sweep, at the same pace, starts at the first
 * row below the band already aired. The sweep covers the whole box (the row's in a thread, the content area's elsewhere: see the container below), as a canvas (rows at the lines, then rows one line tall over the empty canvas
 * below them, to the bottom border). Each row it finishes is saved through `save` as `{ aired }`, the share of the box's height cleared from its top (the row's height in a thread, as the design's section 7 revised it; a play's `{ aired }` saved before that is read as a share of the row, with no migration; a
 * ten-thousandth), and the row that reaches the bottom border as `{ clean: true }`, debounced and one on its way at a time as Whoops!'s strokes are; a refusal is shown as Whoops!'s is and the
 * band stays where the server holds it (`states`). The band is the box's full width from its top border: no fog is painted in it, and the forced-colors
 * mask starts below it. A play aired out clean draws nothing and says so. During the hold the author's control reads Wave the smoke, saves nothing, and a minute's
 * timer moves the countdown and flips the label with no reload. Whether the reader is the author is the screen's own fact (`reader.author`); nothing is sent for it.
 *
 * A play that carries no `ends` is never over: its smoke thins over `HOT_BOX_THINS` to the floor (`SMOKE.least`) and stays; one that carries an `ends` (played before
 * this shipped) thins to it and ends there.
 *
 * Which play. The engine goes on handing an ended play to an effect, so this decides for itself whether its play is still up, against the page's clock, or `moment.at` in a moment
 * (`useAt` redraws when the soonest end passes, as Whodunnit?'s does). The newest play not over (an `ends` ahead, or none) whose saved state is not clean is the one drawn, so a
 * second Hot Box cast after the first ended or was aired out is the one that shows. With none, the words are drawn alone (a play aired out clean only says so).
 *
 * The row (docs/plans/2026-11-27-season-two-cards-design.md, sections 1.1 and 7; the owner, 2026-11-27: "I'd be fine making it one"). In a thread's post Hot Box fills the post's row (`CardUi.fillsRow`): the
 * engine draws this effect in a layer (`div.kb-row-layer`) inside the post's row (`[data-kb-post-row]`: a thread's `div.kb-act-grid`, the ORIGIN box's `div.kb-origin-row`, the front door's and a moment's, found with the engine's `rowOf` and `areaOfRow`), with no words (`children` is null), so the smoke is the row's, postbit included, and the layer is the box. "Air it out" sweeps the row's lines
 * (the postbit's and the words' together, `rowLines`), and its saved `{ aired }` is a share of the row's height. The layer takes no presses, so the pointer is read on the grid (which hears the postbit's and
 * the words' moves alike) and a press on a postbit control under the smoke is its own. The words are the engine's: this effect finds the post's words box in the row and, under forced colors, masks it on
 * the element, giving the mask up when it goes; what the smoke covers of them is said to the engine. Where the engine draws it around the words instead (the one place is the rewind's Present,
 * engine/ui/cards/Effects.tsx, which wraps the framed post in the cards that cover or fill the row; Stick Around's lifted view is the other such place by design, a takeover's own view) there is no row
 * layer, `rowOf` is null, and the effect wraps the words and fills the content area, as below.
 *
 * The container (the owner, 2026-11-15). Where it is drawn around the words the smoke fills the post's whole content area, border to border, as Feelin' Fab's foil and Whoops!'s ink do: the
 * post body (`.kb-act-main`) in the thread and the ORIGIN box's area (`.kb-origin-area`) in the box, found and measured with the engine's `bodyOf` and
 * `bodyBox` (engine/ui/cards/body.ts), and this effect's own element where there is none. Everything below that says "the box" means
 * that area: the fog's field, a clearing's radius, where a pointer clears. Only the words' own lines are the words': the held sweep travels them (offset
 * into the area), and under forced colors the mask is the words' (so its coordinates are theirs).
 *
 * The model is `smoke.ts`'s (numbers, strength, clearings, the trail, the sweep): it alone says what a reader can read, where and for how long. This file
 * draws it in one of four ways that cost a reader the same, since each reads that model and none has a radius or a timing of its own:
 *  - the full effect: the fog of `fog.ts`, a shaded body the pointer drags, that flows around it and closes in from its rim. It is painted through the
 *    engine's tiles (engine/ui/cards/tiles.ts): canvases 512 px tall over the content area, held only near the window, at a density of 1 (the fog is drawn a
 *    cell to a pixel and scaled up smooth, so a dense canvas buys nothing). The field is stepped once a frame, on the first tile painted in it, and only
 *    where it is disturbed. Nothing loops: a tile under moving fog (a clearing or trail that is moving, or fog still changing as one opens or closes) is marked stale each frame it is
 *    painted, so it is painted again in the next; fog at rest, and a clearing the reader holds still once it has settled, is marked stale 20 times a second by one timer for the page, which is how fast its drift needs; a tile out of view is not
 *    held, so nothing is painted for it. Where a tile is not yet painted its place shows a stand-in, the fog's flat color (`dw-hotbox-far`), so the words
 *    are never bare;
 *  - the ladder: the painter's own time is kept for the last 30 frames it ran in, for every smoked post on the page together, against `FOG_BUDGET_MS`.
 *    Over it, one post that is painting steps down a rung (one nobody is pointing at first): bigger cells, then fewer rounds of the pressure solve, then the fog drawn
 *    from the model with no field at all. A rung is given back only when the post leaves the view, so the fog never flickers between rungs. Every rung
 *    reads the same model, so no reader's device makes the post easier or harder to read. The rung is on the host as `data-dw-fog-level`, for tests;
 *  - reduced motion: the same shaded fog, still, drawn from the model directly (a clearing and each point of its trail is open or shut, with the fog's
 *    wispy edge), and drawn again only when something changes;
 *  - forced colors, where the fog cannot be drawn in system colors: the words themselves are masked, a flat layer at `maskAlpha` over the words, a
 *    hard-edged disc for each of the model's `hardDiscs` (a clearing more open than not, a trail point in the first half of its wake), a rectangle for each
 *    line the sweep has finished. No layer is made, so no tile and no stand-in is drawn and no frame is requested; the mask is moved on a 50 ms timer, or on
 *    the times things change under reduced motion. A ring (system colors) shows where each disc is, a sign says what the Lens says, and the smoke's box is
 *    outlined in `CanvasText`, because a smoked post would otherwise look blank. The outline and the rings are drawn by a frame laid over the smoke's box
 *    (`dw-hotbox-frame`), never by the words' own box, which its mask would take away with the rest.
 *
 * The control is the Lens's alone (the owner, 2026-11-16): the post holds no button. A card's control on the post could be covered under another
 * card's obstacle; its Lens control is always reachable (issue #721).
 *
 * Screen readers and the keyboard ("An obstacle blocks only what it sits on"). The words are never `inert`: the smoke blocks only what it sits on, and the engine holds the gate (engine/ui/cards/obscure.ts,
 * press-gate.ts, judge.ts), so this effect only says where it covers, as `obscure` (the cover, below the model). For a press, a copy and a quote every clearing counts (the mouse's and the touch's, the trail, the sweep's),
 * the waved window and the aired band are open, and a point is covered where `smoke.ts`'s `coveredForPress` says (the fog's share over `SMOKE.trailHard`, `hardOpen` under forced colors); what a press itself opened
 * (a first touch's clearing) is left out, so a first tap clears and a second one within `touchHold` lands. For Tab and a screen reader the pointer's clearings never count: the words open to them are those the held
 * "Wave the smoke" sweep has cleared (its clearing and its trail, and the lines it has finished), the waved window and the aired band, word by word. The sweep rests (issue #1356's answer): let go and the line it
 * stopped on and the last line it read out stay open across the box, with its clearing where it stopped, to a press, to reading and to the eye alike, until it is held again or the post goes. Each is held by its words, not by px (rest.ts), so when the
 * post is laid out again (the Lens narrows it at the desktop's width while the sweep is held, and it widens when the Lens closes) what rests open moves with its words and never comes to sit over others. A line in the body, hidden from sight and never inert, stands where the words are and says the way: the post's Hot Box mark opens the cards on the
 * post, and Wave the smoke is there. Each line the sweep finishes is put in a hidden live region, one at a time. A held sweep that reaches the end makes the post waved: for `SMOKE.waved` no fog is drawn and nothing is
 * covered, and then the smoke rolls back over `roll`. Focus is never thrown here: where the smoke comes to cover the words a focused control is in, the engine moves it to the post's Hot Box mark. The words box
 * carries `data-dw-smoked` while the smoke stands (not in the waved window): while it does nothing inside it is lifted above the fog (hot-box.css), so a fold's bar under smoke is under it like the words and is pressed
 * only where a clearing is open.
 *
 * Nothing here is stopped or prevented: the pointer is read passively on the row (the content area where there is no row), and a press reaches every listener above it. A finger's
 * vertical swipe scrolls the page as ever (`touch-action: pan-y` on the host); its drag across a line moves its clearing and leaves a wake.
 *
 * In a play's moment (`moment`, docs/plans/2026-11-16-playable-moments-design.md) the effect is the live one in every way but the clock of the smoke: the
 * standing play is the one up at `moment.at` and its strength is the strength then, fixed, so the fog does not thin as the page's time passes. The reader's
 * own pointer, hold, wave and the rest are as live (the engine gives a moment's reader no save, release or give, and a `followed` that does nothing). The
 * reader's clearings and the held sweep run on the page's clock, `api.now()`, never the page's own `Date`; the painter's own cost is a duration on the
 * page's timer (`performance.now`), compared with no time the data holds.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { areaOfRow, bodyBox, bodyOf, liftedOver, ROW_LAYERS, rowOf, unturned, wordsBoxOf, type BodyBox } from '../../../../engine/ui/cards/body.ts';
import { endsWords, spanMs } from '../../../../engine/ui/cards/marks.ts';
import { TIMER_MOST, useAt } from '../../../../engine/ui/cards/plays.ts';
import { makeTileLayer, type TileDraw, type TileLayer } from '../../../../engine/ui/cards/tiles.ts';
import type { CardPlay, CardView, EffectProps, Obscured } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { LOST_ANSWER, type Answer } from '../../../../engine/ui/data/api.ts';
import { economyNow } from '../../../../engine/ui/economy.ts';
import { watchInView } from '../../../../engine/ui/shine/inView.ts';
import { HOT_BOX_THINS } from '../../cards/hot-box.ts';
import { heldUntil, holdLeft } from '../../cards/hold.ts';
import { MAX_SAVE_RETRIES, RETRY_AFTER_MS } from '../../cards/wiping.ts';
import { readLines } from '../../cards/whoops/lines.ts';
import { SWEEP_PX_S } from '../../cards/whoops/scrub.ts';
import { rgbOf } from '../../cards/whoops/splat.ts';
import { forgetScratch, scratchFor, useForcedColors } from './paint.ts';
import { FOG, carryFog, cellOrigin, coverageOf, makeField, openFog, pageCloud, paintFog, rowsOf, stepField, type FogClearing, type FogField } from './fog.ts';
import { SMOKE, airedOut, airedTop, coveredForPress, extendTrail, fogAlpha, hardDiscs, holeRadius, maskAlpha, openness, strength, sweepAt, type Clearing, type SweepLine, type TrailPoint } from './smoke.ts';
import { FOG_BUDGET_MS, FOG_LEVEL_MOST, FOG_SHARE, RUNGS, forceFogLevel, forcedFogLevel, joinRest, ladder, nextPainterId, resetFogLadder, spend, type Rung } from './ladder.ts';
import { IDLE_MS, emptyPointer, openClearings, prunePointer, usePointerClearings, velocityOf, type PointerModel } from './pointer.ts';
import { bandsOf, lineOn, pointFrom, pointOf, pointOn, wordsOn, type Band, type Mark, type RestLine, type RestPoint, type RestWords } from './rest.ts';
import './hot-box.css';

/* The ladder, the forced-colors hook and the scratch canvas moved to ladder.ts and paint.ts when the puff came to share them; what this file's tests and stories import is still here. */
export { FOG_BUDGET_MS, FOG_SHARE, forceFogLevel, resetFogLadder, forgetScratch, useForcedColors };

/** The control's label and its hidden description, which the Lens is given. */
export const WAVE_LABEL = 'Wave the smoke';
export const WAVE_DESCRIBE = `Hold Space or Enter on this button to wave the smoke off line by line, at the pace of a hand. Let go and the lines you passed roll back in, but the line you stopped on and any line just read stay clear until you hold again. Hold to the end and the post stays clear for ${SMOKE.waved / 1000} seconds.`;
/** The line that stands where the words are for a screen reader while they are under smoke: the glass's voice, plain and true. It names the control the reader is given, `label` (the author is given Air it out once the hold is over). */
export const smokedWay = (label: string): string => `This post is under smoke. To read it, open Hot Box in the cards on this post and hold ${label}.`;
/** The same line for a post with a band aired from its top: it follows the aired lines' own words, and the smoke is over the rest. */
export const smokedRestWay = (label: string): string => `The rest of this post is under smoke. To read it, open Hot Box in the cards on this post and hold ${label}.`;

/** The author's held control, once the hold is over, and its hidden description. */
export const AIR_LABEL = 'Air it out';
export const AIR_DESCRIBE = `Hold Space or Enter on this button to air the smoke out line by line. Let go and you keep what you cleared. Hold to the end and the post is clear for good.`;

const STATE_SMOKE = 'Smoke over the post';
const STATE_PART = 'Smoke over part of the post';
const STATE_WAVING = 'Waving it away';
const STATE_AIRING = 'Airing it out';
const STATE_WAVED = 'Waved clear for you';
const STATE_AIRED = 'Aired out';
/** How the sweep's rest ends, said plainly (the design's section 3, as issue #1356's answer widened it): the line it stopped on and the last line it read out stay clear until it is held again or the reader leaves the page. "Any line just read" holds where the sweep was let go before it read one out. */
const REST_NOTE = `Let go and the line you stopped on, and any line just read, stay clear until you hold again or leave the page.`;
const ENDS_READER = `Point at the smoke, or hold ${WAVE_LABEL}, to read. ${REST_NOTE}`;
/* The author's sweep airs each line it finishes, so the last one it read out is among what is kept for good; only the line it stopped on rests until the next hold. "Any line just read" holds where none was read yet. */
const ENDS_AUTHOR = `Hold ${AIR_LABEL} to clear the smoke line by line, for good and for everyone. Let go and you keep what you cleared for good, any line just read with it, and the line you stopped on stays clear until you hold again or leave the page.`;
const ENDS_AIRED = 'Its author aired it out for good.';

/** How long after the last line the author's save waits for another, ms (Whoops!'s). */
const SAVE_AFTER_MS = 800;
/** A line's bottom within this many px of the saved band is inside it (a share is kept to a ten-thousandth). */
const BAND_SLOP_PX = 0.5;
const round4 = (n: number): number => Math.round(n * 10_000) / 10_000;
/** Two lines' bottoms this close are one row of a row's sweep. */
const ROW_MERGE_PX = 2;

/** How far the words' offset or size may change mid-hold before the hold is let go, px. */
const SHIFT_PX = 0.5;
/** How often the forced-colors mask is moved while something in it is changing, ms. */
const TICK_MS = 50;
/** A frame's worth: the gap between one tile's rest repaint and the next in the same post. */
const REST_STEP_MS = 16;
/** The color a smoke that names none the card can read is drawn in: `lightgray` (Whoops!'s table has no such name, so it is written out). */
const LIGHT_GRAY: readonly [number, number, number] = [211, 211, 211];

/* -------------------------------------------------------------------------------- the model's state ---- */

/**
 * A held sweep: where it began, the post's lines (in the smoke's box's px: the words' lines, offset by where the words stand in the box; in a row, the row's own lines)
 * and their words, and when the hold was let go (null while held). Around the words it travels the words' lines, so `x0` and `y0` are the words' corner in the box,
 * `width` the words' width and `height` their height, which a reflow is told by; in a row it travels the row's lines across the whole row, so they are the row's.
 */
interface Sweep {
  /** The author's: each line it finishes is saved. */
  readonly air: boolean;
  readonly startedAt: number;
  readonly lines: readonly SweepLine[];
  readonly texts: readonly string[];
  readonly x0: number;
  readonly y0: number;
  readonly width: number;
  readonly height: number;
  /** ms a line takes: the box's width at Whoops!'s pace. */
  readonly per: number;
  readonly releasedAt: number | null;
  /** The sweep travels the row's lines (the postbit's and the words' together), across the whole row: `x0`, `y0`, `width` and `height` are then the row's box, not the words'. */
  readonly row: boolean;
  /** Where the words stood and how big they were when the lines were read: a reflow of them lets the hold go in a row too. */
  readonly words: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  /** Once let go, the lines it keeps open, each held by its words (rest.ts): the line it stopped on and the last line it read out. None while held. */
  readonly rest: readonly RestLine[];
  /** Once let go, where its clearing stopped, held by the word nearest it (rest.ts); null while held. */
  readonly restAt: RestPoint | null;
}
/**
 * What this screen's reader has done to the smoke, in memory only: the mouse's clearing, the last touch's, the clearings left behind, the trail, the sweep,
 * and when the post was waved. `moves` is where the pointer last was (three of them, for its speed) and `mover` whose clearing it is moving.
 */
interface Model extends PointerModel {
  /** The sweep: held, or let go (`releasedAt` set) and resting on its lines (`rest`), until it is held again or the post goes. */
  sweep: Sweep | null;
  /** The points the sweep's clearing passed, kept for the keyboard's and the screen reader's reading (`reading`) apart from the pointer's: the fog's own trail (`trail`) has both. */
  sweepTrail: TrailPoint[];
  /** How many lines of the sweep have been read out. */
  said: number;
  wavedAt: number | null;
}
const emptyModel = (): Model => ({ ...emptyPointer(), sweep: null, sweepTrail: [], said: 0, wavedAt: null });

/** What is open: the clearings (the sweep's travelling one among them, and named as `lead`) and a band for each line the sweep has finished. */
interface Cuts { readonly clearings: readonly Clearing[]; readonly lead: Clearing | null; readonly rects: readonly { readonly top: number; readonly bottom: number; readonly o: number }[] }

const isWaved = (wavedAt: number | null, now: number): boolean => wavedAt !== null && now - wavedAt < SMOKE.waved;

/** How clear the whole post is from a wave: 1 while waved, then down to 0 over `roll` (under reduced motion, at once). */
function waveFactor(wavedAt: number | null, now: number, reduced: boolean): number {
  if (wavedAt === null) return 0;
  const over = now - wavedAt - SMOKE.waved;
  if (over < 0) return 1;
  return reduced ? 0 : Math.max(0, 1 - over / SMOKE.roll);
}

function prune(m: Model, now: number): void {
  prunePointer(m, now);
  if (m.sweepTrail.length > 0) m.sweepTrail = m.sweepTrail.filter((p) => now - p.leftAt < SMOKE.wake);
}

/**
 * Where the sweep's clearing is at `now`, while it travels (with motion only: under reduced motion a travelling clearing is drawn as the lines it has finished). Null otherwise: once let go, the
 * clearing rests where it stopped, held by its words, which the effect reads (`restsNow`).
 */
function leadOf(sw: Sweep | null, now: number, reduced: boolean): Clearing | null {
  if (!sw || sw.releasedAt !== null || reduced) return null;
  const s = sweepAt(sw.lines, now - sw.startedAt, sw.width, SWEEP_PX_S);
  return s.done ? null : { x: sw.x0 + s.x, y: s.y, openedAt: sw.startedAt, leftAt: null, hold: 0 };
}

/** The corner of `el` as measured in this task: kept in `kept` from the first ask and dropped in a microtask (see `coverAt`). */
function cornerOf(kept: { current: { el: HTMLElement; left: number; top: number } | null }, el: HTMLElement) {
  const was = kept.current;
  if (was && was.el === el) return was;
  const r = el.getBoundingClientRect();
  const corner = { el, left: r.left, top: r.top };
  kept.current = corner;
  queueMicrotask(() => { kept.current = null; });
  return corner;
}

/**
 * Whether the words have reflowed, or moved in the area, since the sweep read its lines (`frame` is the box as measured now): its lines are then the old layout's, so a hold is let go and nothing
 * more is taken from where its lines were. Within half a px is the same layout (a float's rounding, a sign that re-wraps by a sliver), not a move. A row's sweep is on the row's box (and on the words'
 * too, where they stand in it); around the words it is the words'.
 */
function movedFrom(sw: Sweep, frame: Frame): boolean {
  const off = (a: number, b: number) => Math.abs(a - b) > SHIFT_PX;
  const [bx, by, bw, bh] = sw.row ? [0, 0, frame.w, frame.h] : [frame.wx, frame.wy, frame.ww, frame.wh];
  return off(sw.width, bw) || off(sw.height, bh) || off(sw.x0, bx) || off(sw.y0, by)
    || (sw.row && (off(sw.words.w, frame.ww) || off(sw.words.h, frame.wh) || off(sw.words.x, frame.wx) || off(sw.words.y, frame.wy)));
}

/** The held sweep leaves a trail as a pointer does: where its clearing is now is added to it. */
function feedSweep(m: Model, now: number, reduced: boolean, radius: number): void {
  const sw = m.sweep;
  if (!sw || sw.releasedAt !== null) return;
  const lead = leadOf(sw, now, reduced);
  if (lead) {
    m.trail = extendTrail(m.trail, lead.x, lead.y, now, radius);
    m.sweepTrail = extendTrail(m.sweepTrail, lead.x, lead.y, now, radius);
  }
}

/** What a sweep let go keeps open (rest.ts), in the box's px as its words stand now: the lines it rests on, and its clearing where it stopped, open until it is held again. */
interface Rest { readonly bands: readonly Band[]; readonly disc: Clearing | null }
const NO_REST: Rest = { bands: [], disc: null };

/**
 * What is open at `now`: each clearing and, from the sweep, a band for each finished line, (with motion) the clearing travelling along the line, and once it is let go what it rests on (`rest`): the
 * lines, and the clearing (named as `lead` then).
 */
function cutsAt(m: Model, now: number, reduced: boolean, rest: Rest): Cuts {
  const clearings = openClearings(m, now, reduced);
  const cut = sweepCuts(m, now, reduced);
  const lead = cut.lead ?? rest.disc;
  if (lead) clearings.push(lead);
  return { clearings, lead, rects: rest.bands.length === 0 ? cut.rects : [...cut.rects, ...rest.bands.map((b) => ({ top: b.top, bottom: b.bottom, o: 1 }))] };
}

/** What the sweep alone has open at `now`: the bands of its finished lines (fading once it is let go) and its travelling clearing. The lines it rests on are `rests`'. */
function sweepCuts(m: Model, now: number, reduced: boolean): Pick<Cuts, 'lead' | 'rects'> {
  const rects: { top: number; bottom: number; o: number }[] = [];
  const sw = m.sweep;
  if (!sw) return { lead: null, rects };
  const s = sweepAt(sw.lines, (sw.releasedAt ?? now) - sw.startedAt, sw.width, SWEEP_PX_S);
  const o = openness({ x: 0, y: 0, openedAt: sw.startedAt, leftAt: sw.releasedAt, hold: 0 }, now, reduced);
  if (o > 0) for (let i = 0; i <= s.finished; i++) rects.push({ top: sw.lines[i]!.top, bottom: sw.lines[i]!.bottom, o });
  return { lead: leadOf(sw, now, reduced), rects };
}

/**
 * Until when the cover's `reading` may answer otherwise than its `at` with no press, somewhere in the post (issue #1949, option (b)): null where the two give the same answer at every point now, so the cover may say
 * `readingIsFasterAt` and the engine judges the post once, for Tab and a selection alike; otherwise the first ms from which time alone makes them agree, or Infinity where it cannot (a clearing a pointer still holds).
 * Each term is a place `coverAt` reads one thing for `at` and another for `reading`. What both read alike is not asked: the waved window, the aired band, the lines a sweep let go rests on and its resting clearing, the
 * sweep's travelling clearing (`lead`), forced colors and reduced motion. Forced colors changes no term's end: `at` then asks `hardDiscs`, which reads a clearing on the motion curve, but only among the clearings
 * `openClearings` gives it as `reduced` has them (as the mask draws them), so a clearing's term ends as without forced colors; a trail point is a hard disc only for the first `trailHard` of its wake, inside its
 * term; and a let-go sweep's lines are asked by their own openness from `sweepCuts`, on `reduced`'s curve, never as discs. A press's stamp is not asked either: it narrows `at` only at the press gate, which asks `at` whatever this says. A term counts from when it could
 * open a point to when it can open none, so it errs toward "they differ", which costs a post a second judgment and never lets a selection take a word `at` covers.
 */
export function readingDiffersUntil(m: Model, now: number, reduced: boolean): number | null {
  let until = Number.NEGATIVE_INFINITY;
  /*
   * The pointer's clearings (the mouse's, the touch's, those left behind): `at` has them and `reading` never does. One opens a point until its openness is 0 for good (smoke.ts `openness`): never while the pointer holds it
   * (no `leftAt`); after `closing` under reduced motion (one ms past it, as `nextWake` wakes); `roll` after it otherwise. One whose `openedAt` is still to come counts too, since time would open it.
   */
  for (const c of [m.mouse, m.touch, ...m.rest]) {
    if (!c) continue;
    const closing = c.leftAt === null ? Number.POSITIVE_INFINITY : c.leftAt + c.hold;
    until = Math.max(until, closing + (reduced ? 1 : SMOKE.roll));
  }
  const sw = m.sweep, held = sw !== null && sw.releasedAt === null;
  /*
   * The trail: `at` reads the fog's own (`trail`: the pointer's points and the sweep's), `reading` the sweep's alone while it is held (`sweepTrail`) and none once it is let go. A point opens nothing from `wake` after
   * it was left (`trailOpenness`; a hard disc goes sooner). Both are appended in the order their points are left, so the points both hold are a common tail, and the two agree once every point outside it is that old.
   * Points are compared by where and when they were left: who left them (`by`) matters only to a press.
   */
  const read = held ? m.sweepTrail : [];
  let i = m.trail.length - 1, j = read.length - 1;
  while (i >= 0 && j >= 0 && m.trail[i]!.x === read[j]!.x && m.trail[i]!.y === read[j]!.y && m.trail[i]!.leftAt === read[j]!.leftAt) { i--; j--; }
  for (let k = 0; k <= i; k++) until = Math.max(until, m.trail[k]!.leftAt + SMOKE.wake);
  for (let k = 0; k <= j; k++) until = Math.max(until, read[k]!.leftAt + SMOKE.wake);
  /*
   * A sweep let go: `at` still opens the lines it finished while they are at least `trailHard` open (`sweepCuts`), and `reading` does not (a held sweep's are open to both). They close from `releasedAt` as a clearing left
   * with no hold does: past `trailHard` once `roll * (1 - trailHard)` has gone, and at once under reduced motion; one ms past either, as above. A sweep that finished no line has none.
   */
  if (sw && sw.releasedAt !== null && sweepAt(sw.lines, sw.releasedAt - sw.startedAt, sw.width, SWEEP_PX_S).finished >= 0) {
    until = Math.max(until, sw.releasedAt + (reduced ? 0 : SMOKE.roll * (1 - SMOKE.trailHard)) + 1);
  }
  return until > now ? until : null;
}

/**
 * When the model next needs to be looked at (an epoch ms), or null: a line of the sweep finishing, a post's wave ending, a clearing closing, a trail point
 * shutting (where no frame draws the trail: `frames` is false), the cover's `reading` and its `at` coming to agree (whatever `frames` is), the strength moving a hundredth (none where `fixed`: the strength is taken at a fixed moment, so no wake is needed as it thins). `animate` is the forced-colors mask in view, which is moved by this timer and nothing else.
 */
export function nextWake(m: Model, now: number, o: { readonly reduced: boolean; readonly animate: boolean; readonly fixed: boolean; readonly frames: boolean; readonly playedAt: number; readonly ends: number }): number | null {
  const at: number[] = [];
  const ticks = o.animate && !o.reduced;
  const sw = m.sweep;
  if (sw && sw.releasedAt === null) {
    at.push(sw.startedAt + (Math.floor((now - sw.startedAt) / sw.per) + 1) * sw.per);
    if (ticks) at.push(now + TICK_MS);
  } else if (sw) {
    const end = sw.releasedAt! + SMOKE.roll;
    at.push(ticks && now < end ? now + TICK_MS : end);
  }
  for (const c of [m.mouse, m.touch, ...m.rest]) {
    if (!c || c.leftAt === null) continue;
    const closing = c.leftAt + c.hold;
    const end = closing + SMOKE.roll;
    /* A clearing is open through `closing` itself and gone after it, so under reduced motion the screen is drawn again one ms past it. */
    if (now <= closing) at.push(closing + 1);
    else if (now < end) at.push(ticks ? now + TICK_MS : end);
    /* The forced-colors disc is there through the moment the clearing is half closed, and gone after it. */
    const half = closing + SMOKE.roll * (1 - SMOKE.trailHard);
    if (o.animate && now <= half) at.push(half + 1);
  }
  /* Where frames repaint the trail (`frames`: the full effect), it needs no wake of its own: each point's end is drawn by the frame it passes in. */
  if (!o.frames) for (const p of m.trail) {
    /* A trail point is a hard disc, and open under reduced motion, until `trailHard` of its wake; then it is gone from both. */
    const shut = p.leftAt + SMOKE.wake * SMOKE.trailHard;
    if (now < shut) at.push(shut);
    else if (now < p.leftAt + SMOKE.wake) at.push(p.leftAt + SMOKE.wake);
  }
  if (m.wavedAt !== null) {
    const clear = m.wavedAt + SMOKE.waved;
    if (now < clear) at.push(clear);
    else if (now < clear + SMOKE.roll) at.push(ticks ? now + TICK_MS : clear + SMOKE.roll);
  }
  /*
   * The cover's reading and its `at` coming to agree by time alone (`readingDiffersUntil`), pushed whatever `frames` is: a frame that turns before it changes nothing the cover says, and where no frame turns (a post out of view,
   * or drawn with no frames) nothing else would say it.
   */
  const agree = readingDiffersUntil(m, now, o.reduced) ?? Number.POSITIVE_INFINITY;
  if (agree < Number.POSITIVE_INFINITY) at.push(agree);
  if (!o.fixed && Number.isFinite(o.ends) && o.ends > o.playedAt && now < o.ends) {
    const span = o.ends - o.playedAt;
    const s = strength(now, o.playedAt, o.ends);
    at.push(o.ends - (Math.floor(s * 100 - 1e-9) / 100) * span);
  }
  const ahead = at.filter((t) => t > now);
  return ahead.length === 0 ? null : Math.min(...ahead);
}

/* -------------------------------------------------------------------------------- small helpers ---- */

const a4 = (n: number): number => Number(n.toFixed(4));
const px = (n: number): number => Number(n.toFixed(2));

/** The play's color as a triple: `rgbOf` reads a named color (its table), `#rgb` and `#rrggbb`; anything it cannot read is light gray. */
function readColor(ink: unknown): readonly [number, number, number] {
  try {
    return typeof ink === 'string' ? rgbOf(ink) : LIGHT_GRAY;
  } catch {
    return LIGHT_GRAY;
  }
}

/** A seed from the play's id: the same smoke on every redraw of a screen, with no `Math.random`. */
function seedOf(id: string): number {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * The boxes the effect reads, in CSS px. The smoke's box (`w`, `h`, placed at `top` and `left` from the effect's element: the row in a row layer, else the content area) is the container: the fog's field
 * and a clearing's radius are its, and a clearing's coordinates are in it. The words stand in it at (`wx`, `wy`) and are `ww` by `wh`: the sweep's lines,
 * and the forced-colors mask's coordinates, are theirs.
 */
interface Frame { readonly w: number; readonly h: number; readonly top: number; readonly left: number; readonly wx: number; readonly wy: number; readonly ww: number; readonly wh: number }
const NO_FRAME: Frame = { w: 0, h: 0, top: 0, left: 0, wx: 0, wy: 0, ww: 0, wh: 0 };

/** The post's words in its row: the engine's words box in the post's own content area, or the area itself where there is none. The engine gives a row's effect no words to wrap, so this is where they are found. */
function rowWordsOf(grid: HTMLElement): HTMLElement | null {
  const area = areaOfRow(grid);
  return area ? wordsBoxOf(area) ?? area : null;
}

/**
 * The row's lines for the sweep, in the host's px: every line of every part of the row (the postbit, the post's line, the words, the actions: the grid's children but the layers), each ended by its bottom, so a
 * postbit's line and a words' line that end at different heights are different rows, and two that end together are one. A row runs from the last row's bottom (the first from the top border) to its bottom, and carries
 * the words of the lines that end in it, in the order they end.
 */
function rowLines(host: HTMLElement, grid: HTMLElement): { top: number; bottom: number; text: string }[] {
  return unturned(host, () => rowLinesDrawn(host, grid));
}

function rowLinesDrawn(host: HTMLElement, grid: HTMLElement): { top: number; bottom: number; text: string }[] {
  const base = host.getBoundingClientRect().top;
  const found: { bottom: number; text: string }[] = [];
  for (const child of grid.children) {
    if (!(child instanceof HTMLElement) || child.matches(ROW_LAYERS)) continue;
    const r = child.getBoundingClientRect();
    if (r.height <= 0 || r.width <= 0) continue;
    for (const l of readLines(child, { w: r.width, h: r.height })) found.push({ bottom: px(l.bottom * r.height + r.top - base), text: l.text });
  }
  found.sort((a, b) => a.bottom - b.bottom);
  const rows: { top: number; bottom: number; text: string }[] = [];
  for (const l of found) {
    const prev = rows[rows.length - 1];
    if (prev && l.bottom - prev.bottom < ROW_MERGE_PX) prev.text = `${prev.text} ${l.text}`;
    else rows.push({ top: prev ? prev.bottom : 0, bottom: l.bottom, text: l.text });
  }
  return rows;
}

const MASK_KEYS = ['maskImage', 'WebkitMaskImage', 'maskSize', 'WebkitMaskSize', 'maskPosition', 'WebkitMaskPosition', 'maskRepeat', 'WebkitMaskRepeat', 'maskComposite', 'WebkitMaskComposite'] as const;

/** Lays the forced-colors mask on (or takes it off) words this effect does not draw: the engine's own words box in the row. */
function maskWords(el: HTMLElement, mask: CSSProperties | undefined): void {
  const style = el.style as unknown as Record<string, string>;
  for (const key of MASK_KEYS) style[key] = (mask as Record<string, string> | undefined)?.[key] ?? '';
}

/**
 * The words' mask, forced colors only: the flat layer, a hard disc for each of the model's `hardDiscs`, a rectangle for each finished line; none while the
 * post is clear. The discs and bands are in the smoke's box's coordinates (the row's, or the content area's where there is no row) and the mask is the words' own, so each is moved by where the words stand in the
 * area (`ox`, `oy`); the radius is the area's.
 */
function maskFor(discs: readonly { readonly x: number; readonly y: number }[], rects: Cuts['rects'], s: number, g: number, r: number, ox: number, oy: number): CSSProperties | undefined {
  if (g >= 1) return undefined;
  const flat = maskAlpha(s) + (1 - maskAlpha(s)) * g;
  const images = [`linear-gradient(rgba(0, 0, 0, ${a4(flat)}), rgba(0, 0, 0, ${a4(flat)}))`];
  const sizes = ['100% 100%'];
  const positions = ['0 0'];
  for (const c of discs) {
    images.push(`radial-gradient(circle ${r}px at ${px(c.x - ox)}px ${px(c.y - oy)}px, rgba(0, 0, 0, 1) ${r}px, rgba(0, 0, 0, 0) ${r}px)`);
    sizes.push('100% 100%');
    positions.push('0 0');
  }
  for (const rect of rects) {
    images.push(`linear-gradient(rgba(0, 0, 0, ${a4(rect.o)}), rgba(0, 0, 0, ${a4(rect.o)}))`);
    sizes.push(`100% ${px(rect.bottom - rect.top)}px`);
    positions.push(`0 ${px(rect.top - oy)}px`);
  }
  const image = images.join(', ');
  return {
    maskImage: image, WebkitMaskImage: image,
    maskSize: sizes.join(', '), WebkitMaskSize: sizes.join(', '),
    maskPosition: positions.join(', '), WebkitMaskPosition: positions.join(', '),
    maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat',
    maskComposite: 'add', WebkitMaskComposite: 'source-over',
  };
}

/* -------------------------------------------------------------------------------- the effect ---- */

export function HotBoxEffect(props: EffectProps) {
  const { plays, states, moment, show, children } = props;
  /* A play an admin ended, or that did not take, or a trap caught, is no smoke. */
  const standing = plays.filter((p) => !p.reversed && !p.untaken && !p.caught && !p.faceDown);
  const endOf = (p: CardPlay): number => { const t = p.ends === undefined ? Number.NaN : Date.parse(p.ends); return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t; };
  const live = useAt(moment ? [] : standing.map(endOf).filter(Number.isFinite));
  /* A moment's time is fixed: the play drawn is the first whose end is after it, as at that time. */
  const now = moment ? moment.at : live;
  /* The newest play not over: a play with no `ends` is never over, and one aired out clean is smoke no more, so a second cast after it draws its own. */
  const up = standing.filter((p) => endOf(p) > now);
  const play = up.filter((p) => !airedOut(states[p.id]?.state)).at(-1);
  const aired = play ? undefined : up.at(-1);
  useEffect(() => { if (!play && !aired) show(null); }, [show, play, aired]);
  /* Keyed by the play: a second cast after the first ended starts with nothing cleared. */
  if (play) return <Smoke key={play.id} {...props} play={play} />;
  return aired ? <Aired show={show}>{children}</Aired> : <>{children}</>;
}

/** A play its author aired out for good: no smoke, and the Lens says so. */
function Aired({ show, children }: Pick<EffectProps, 'show' | 'children'>) {
  const view = useMemo<CardView>(() => ({ progress: 1, state: STATE_AIRED, ends: ENDS_AIRED, yours: false, controls: [], notes: {} }), []);
  useEffect(() => { show(view); }, [show, view]);
  useEffect(() => () => show(null), [show]);
  return <>{children}</>;
}

/**
 * What the painter keeps between frames: the field, whether the last picture was drawn from the model instead (`direct`), the rung, when it last stepped, which tiles it has painted in the frame it is in, and the rows of the
 * box something is still happening in this frame (`all` for every row, null for none), which each tile painted in the frame marks itself stale by, and the
 * ladder's count of frames as of the last one it painted in.
 */
interface Painter { field: FogField | null; direct: boolean; level: number; steppedAt: number; stamp: number | null; seen: Set<number>; live: { readonly top: number; readonly bottom: number } | 'all' | null; paintedIn: number }

function Smoke({ place, play, states, reader, moment, save, show, obscure, settling, followed, covered, children }: EffectProps & { readonly play: CardPlay }) {
  const { api, settings, instance } = useKayfa();
  const reduced = useMotionReduced();
  const forced = useForcedColors();
  const hostRef = useRef<HTMLDivElement>(null);
  /* The words this effect measures (and, in a row under forced colors, masks): its own div around `children`, or, in a row (the engine gives a row's effect no words), the post's own words box, found in the row. */
  const wordsRef = useRef<HTMLElement | null>(null);
  const ownWords = children != null;
  const setWords = useCallback((el: HTMLDivElement | null) => { wordsRef.current = el; }, []);
  const layerRef = useRef<TileLayer | null>(null);
  const model = useRef<Model>(emptyModel());
  const startedAt = useRef(api.now());
  const own = useMemo(() => nextPainterId(), []);
  const painter = useRef<Painter>({ field: null, direct: false, level: 0, steppedAt: api.now(), stamp: null, seen: new Set(), live: null, paintedIn: Number.NEGATIVE_INFINITY });
  /* What render shows is as of the last `refresh`: the page's clock then, and a count so a change always draws again. */
  const [at, setAt] = useState(() => api.now());
  const [tick, bump] = useReducer((n: number) => n + 1, 0);
  const [spoken, setSpoken] = useState('');
  const [frame, setFrame] = useState<Frame>(NO_FRAME);
  /* The content area's element as the last measure found it (the post body, the ORIGIN box's area, or the host where there is none): the observers and listeners are bound to it, and move when it is replaced. */
  const [areaEl, setAreaEl] = useState<HTMLElement | null>(null);
  /* Whether the post's content area is on screen, as the observer last said: the forced-colors mask's timer runs only while it is in view, and a post that leaves the view is given its rungs back. */
  const [areaSeen, setInView] = useState(false);
  /* A post under a curtain is out of view whatever the observer says: nothing is met, rested or animated until it opens, and then the post is seen as if it had just scrolled in. */
  const inView = areaSeen && !covered;

  const playedAt = Date.parse(play.playedAt);
  /* The end the smoke thins to: the play's own `ends` (a play from before this shipped), else the span, after which it holds at the floor. The play is over at `ends` only. */
  const parsedEnds = play.ends === undefined ? Number.NaN : Date.parse(play.ends);
  const ends = Number.isNaN(parsedEnds) ? playedAt + spanMs(HOT_BOX_THINS) : parsedEnds;
  /* What the server holds of the play's state, which the aired band is drawn from; and whether this screen's reader is the author, in a live post only. */
  const saved = states[play.id]?.state;
  const savedKey = JSON.stringify(saved ?? null);
  const author = reader.author && moment === null;
  /* The economy as the server holds it now over the compiled one: a screen that has not read the server's holds the compiled hours. */
  const economy = useMemo(() => ({ economy: economyNow(instance.settings, settings.economy) }), [instance, settings.economy]);
  const until = author ? heldUntil(economy, 'hotBox.holdHours', play.playedAt)?.getTime() : undefined;
  /* The author's clock moves on each minute while the hold runs, and once at the moment it ends; a reader's, and an author's with no hold running, sets no timer. */
  const [clock, setClock] = useState(() => api.now());
  useEffect(() => {
    if (until === undefined || until <= clock) return;
    const t = setTimeout(() => setClock(api.now()), Math.max(0, Math.min(60_000, until - api.now())));
    return () => clearTimeout(t);
  }, [until, clock, api]);
  const holding = until !== undefined && until > clock;
  const airing = author && !holding;
  const rgb = useMemo(() => readColor(play.config['color']), [play.config]);
  const seed = useMemo(() => seedOf(play.id), [play.id]);

  /* The fog moves with motion, off the forced-colors path (which has no layer), and not while the post is waved (nothing is drawn then; the render at the end of the wave draws again). The layer holds tiles only near the window, so whether the post is in view is not this flag's question. */
  const waved = isWaved(model.current.wavedAt, at);
  const loop = !reduced && !forced && !waved;
  /* The time the smoke's strength is taken at: a moment's, fixed, or null for the page's clock. */
  const fixedAt = moment ? moment.at : null;
  const latest = useRef({ frame, reduced, forced, fixedAt, loop, rgb, seed, playedAt, ends, inView, saved, airing, save, playId: play.id, areaEl });
  useLayoutEffect(() => { latest.current = { frame, reduced, forced, fixedAt, loop, rgb, seed, playedAt, ends, inView, saved, airing, save, playId: play.id, areaEl }; });
  /*
   * The parts of the post a resting line's words are found in (rest.ts): the words, or in a row each of the row's parts but the layers (the postbit's lines are the row's too), with the post's content area
   * given as its words box alone, so that a count or a label beside the words changing its text does not lose the words' place. Found afresh each time, as the words box is.
   */
  const restRoots = useCallback((): Element[] => {
    const here = hostRef.current, grid = here ? rowOf(here) : null;
    if (!grid) return wordsRef.current ? [wordsRef.current] : [];
    const area = areaOfRow(grid), words = rowWordsOf(grid);
    const parts = [...grid.children].filter((c) => c instanceof HTMLElement && c !== area && !c.matches(ROW_LAYERS));
    return words ? [...parts, words] : parts;
  }, []);
  /*
   * The bands the sweep let go rests open on, in the box's px as their words stand now. Read again when the box is measured anew (a new `frame`) or the sweep changes, and kept between: the cover asks
   * this for every point it judges, and the words cannot have moved without the box being measured again.
   */
  const restCache = useRef<{ sweep: Sweep; frame: Frame; rest: Rest } | null>(null);
  const restsNow = useCallback((): Rest => {
    const sw = model.current.sweep, L = latest.current;
    if (!sw || sw.releasedAt === null) return NO_REST;
    const c = restCache.current;
    if (c && c.sweep === sw && c.frame === L.frame) return c.rest;
    const roots = restRoots();
    const at = sw.restAt ? pointOf(sw.restAt, roots, L.areaEl) : null;
    const rest: Rest = { bands: sw.rest.flatMap((line) => bandsOf(line, roots, L.areaEl)), disc: at ? { x: at.x, y: at.y, openedAt: sw.startedAt, leftAt: null, hold: 0 } : null };
    restCache.current = { sweep: sw, frame: L.frame, rest };
    return rest;
  }, [restRoots]);
  /*
   * What the held sweep has taken of its lines as it reached them (rest.ts, `lineOn`): each line's words, and the words near the line it is on with their boxes, which its clearing is placed among
   * if it is let go there. Taken against the layout the sweep read its lines in, so a hold the post's laying out again lets go rests on the words it was on, never on the old px read against the new
   * layout. Only the line the sweep is on keeps its near words; a new sweep starts afresh.
   */
  const taken = useRef<{ sweep: Sweep | null; words: Map<number, readonly RestWords[]>; near: { line: number; marks: readonly Mark[] } | null }>({ sweep: null, words: new Map(), near: null });
  const reach = useCallback((sw: Sweep, from: number, to: number) => {
    const k = taken.current, box = latest.current.areaEl;
    if (k.sweep !== sw) { k.sweep = sw; k.words = new Map(); k.near = null; }
    /* Once the box is measured anew the layout is no longer the sweep's (the hold is about to be let go): nothing is taken from it. */
    if (!box || movedFrom(sw, latest.current.frame)) return;
    const roots = restRoots();
    for (let i = Math.max(0, from); i < Math.min(to, sw.lines.length); i++) if (!k.words.has(i)) k.words.set(i, wordsOn(roots, box, sw.lines[i]!));
    if (to < sw.lines.length && k.near?.line !== to) {
      const got = lineOn(roots, box, sw.lines[to]!);
      k.words.set(to, got.words);
      k.near = { line: to, marks: got.near };
    }
  }, [restRoots]);
  /* The band the server holds changed (this screen's own save came back, or another reader's of the author heard of it): the tiles are drawn again. */
  useLayoutEffect(() => { layerRef.current?.stale(); }, [savedKey]);

  /*
   * Time. One timer, set for the soonest thing the model needs looked at after the last time it was (`seen`): a line of the sweep finishing, the wave's end,
   * a clearing closing or a trail point shutting (every `TICK_MS` while the forced-colors mask is moving), the strength moving a hundredth. It sets the next
   * as it fires, so it never waits on a render, and a late timer catches up on what it missed. Every `refresh` sets it again.
   */
  const seen = useRef(api.now());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stepRef = useRef<() => void>(() => {});
  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const L = latest.current;
    const wake = nextWake(model.current, seen.current, { reduced: L.reduced, animate: L.forced && L.inView, fixed: L.fixedAt !== null, frames: L.loop, playedAt: L.playedAt, ends: L.ends });
    if (wake === null) return;
    timer.current = setTimeout(() => stepRef.current(), Math.min(TIMER_MOST, Math.max(1, Math.ceil(wake - api.now()))));
  }, [api]);
  /* The screen is rendered again as of now; with motion the tiles are painted in the next frame too, since no loop paints them. */
  /* What the cover says to the engine, said again (`syncCover`, below): a change to the model is said within the event that made it, so a clearing opening says at once that `reading` and `at` differ. */
  const syncRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => {
    seen.current = api.now();
    syncRef.current();
    setAt(seen.current);
    bump();
    schedule();
    if (latest.current.loop) layerRef.current?.stale();
  }, [api, schedule]);
  /* The reader changed something at `y` of the box (anywhere, when not given): draw it. With motion the tiles it reaches are painted in the next frame; the other ways need the screen rendered again. */
  const changed = useCallback((y?: number) => {
    prune(model.current, api.now());
    if (!latest.current.loop) { refresh(); return; }
    syncRef.current();
    const reach = holeRadius(latest.current.frame.w) * FOG.reach;
    layerRef.current?.stale(y === undefined ? undefined : { top: y - reach, bottom: y + reach });
  }, [api, refresh]);

  /* ---- what this covers, said to the engine ("An obstacle blocks only what it sits on") ---- */
  /*
   * The engine holds the gate; this says only where the smoke covers, as `smoke.ts` judges it. `at` is for a press, a copy and a quote: every clearing counts (the mouse's and the touch's, the trail, the sweep's), the waved window and the aired band
   * are open, and what the press itself opened (`by`) is left out. `reading` is for Tab and a screen reader: the waved window, the aired band and the sweep alone (never the pointer's clearings), with its
   * resting lines once it is let go (`restsNow`). Both read the live model through refs, so one cover object answers for the pointer as it is; a new object is said only when `version` is bumped (`syncCover`), since the engine measures every word of the post for each.
   */
  const said = useRef<{ version: number; waved: boolean; band: number; held: boolean; finished: number; lead: { x: number; y: number } | null; rests: string; faster: boolean } | null>(null);
  /*
   * The area is measured once per judgment, not once per point. The engine judges a post's words in one synchronous run (judge.ts `judgeWords`, a layout effect after a version bump), asking `at` or `reading` about
   * some 49 points of every word, so a long post is tens of thousands of asks, and a `getBoundingClientRect` in each forces a layout read each time. The corner is kept from the first ask and dropped in a microtask, so
   * everything asked in one run shares one measure and the next run (or a press, or a scroll or resize between them) measures anew: nothing is ever read from an earlier task, so there is no key to keep in step.
   */
  const areaCorner = useRef<{ el: HTMLElement; left: number; top: number } | null>(null);
  const coverAt = useCallback((reading: boolean, x: number, y: number, press?: number): boolean => {
    const L = latest.current, m = model.current, el = L.areaEl;
    if (!el) return false;
    const r = cornerOf(areaCorner, el), t = api.now();
    const bx = x - r.left - el.clientLeft, by = y - r.top - el.clientTop;
    if (isWaved(m.wavedAt, t) || by < airedTop(L.saved, L.frame.h)) return false;
    const rest = restsNow(), cut = sweepCuts(m, t, L.reduced), rects = cut.rects, lead = cut.lead ?? rest.disc;
    const held = m.sweep !== null && m.sweep.releasedAt === null;
    /* The lines a sweep let go rests on are open across the box, to a press and to reading alike, for as long as it rests. */
    if (rest.bands.some((b) => by >= b.top && by <= b.bottom)) return false;
    /* A finished line of a held sweep is open across the box; the other bands of a sweep let go are fading back to fog, and are not read. */
    if (rects.some((rc) => (!reading || held) && by >= rc.top && by <= rc.bottom && rc.o >= SMOKE.trailHard)) return false;
    const radius = holeRadius(L.frame.w);
    const clearings = reading ? (lead ? [lead] : []) : [...openClearings(m, t, L.reduced), ...(lead ? [lead] : [])];
    const trail = reading ? (held ? m.sweepTrail : []) : m.trail;
    return coveredForPress(bx, by, clearings, trail, radius, t, L.reduced, L.forced, press);
  }, [api, restsNow]);
  const syncCover = useCallback(() => {
    const L = latest.current, m = model.current, t = api.now();
    if (moment !== null) return;
    const waved = isWaved(m.wavedAt, t), band = airedTop(L.saved, L.frame.h);
    const sw = m.sweep, held = sw !== null && sw.releasedAt === null;
    const rest = restsNow(), cut = sweepCuts(m, t, L.reduced), rects = cut.rects, lead = cut.lead ?? rest.disc;
    /* Where the resting lines stand, to the px: their words moving (the post laid out again) says it anew, as the resting clearing's moving does (`moved`). */
    const rests = rest.bands.map((b) => `${Math.round(b.top)}:${Math.round(b.bottom)}`).join(' ');
    const was = said.current;
    /* The sweep's clearing moving a trail step of a radius since the last time says it, as does a line finishing (reduced motion draws no travelling clearing) and the sweep let go or held again. */
    const moved = was !== null && ((lead === null) !== (was.lead === null) || (lead !== null && was.lead !== null && Math.hypot(lead.x - was.lead.x, lead.y - was.lead.y) >= SMOKE.trailStep * holeRadius(L.frame.w)));
    /* Whether `reading` is only a faster `at` now (`readingDiffersUntil`): it flipping either way says it, so the engine judges the post once while they agree and twice while they differ. */
    const faster = readingDiffersUntil(m, t, L.reduced) === null;
    if (was !== null && !moved && was.waved === waved && was.band === band && was.held === held && was.finished === rects.length && was.rests === rests && was.faster === faster) return;
    const version = (was?.version ?? 0) + 1;
    said.current = { version, waved, band, held, finished: rects.length, lead: lead ? { x: lead.x, y: lead.y } : null, rests, faster };
    const cover: Obscured = { at: (x, y, press) => coverAt(false, x, y, press), reading: (x, y) => coverAt(true, x, y), ...(faster ? { readingIsFasterAt: true as const } : null), version };
    obscure(cover);
  }, [api, moment, obscure, coverAt, restsNow]);
  useEffect(() => { syncCover(); });
  useLayoutEffect(() => { syncRef.current = syncCover; });
  /* The play is not drawn any more (aired clean, or over): the engine is told it covers nothing, and a cover said again when the effect comes back (a strict render's second mount). */
  useEffect(() => () => { said.current = null; obscure(null); }, [obscure]);

  /* ---- the box ---- */
  /*
   * The container is the box Feelin' Fab's foil and Whoops!'s ink fill: the content area (a post's body in the thread, `.kb-act-main`, border to border (the engine's
   * `bodyOf` and `bodyBox`, engine/ui/cards/body.ts), and the ORIGIN box's area in the box; this effect's own element where there is none (Stick Around's view). The tile layer
   * finds it and tells `take` whenever it changes (`onBox`), and this effect finds it again at each of its own measures, which is how the forced-colors path (no layer) has it. The
   * words' own offset and size are measured here against that box.
   */
  const take = useCallback((b: BodyBox, found: HTMLElement | null) => {
    /* The canvas has its first size: the effect has stopped moving the post's layout (`EffectProps.settling`; the layer says the box whenever it changes, and the first size is the first that is not empty). */
    if (b.w > 0 && b.h > 0) settling(false);
    const words = wordsRef.current, host = hostRef.current;
    if (!host) return;
    const grid = rowOf(host);
    if (!words && !grid) return;
    /* In a row the pointer is read on the row (the layer takes none), which the box is: the post's grid. */
    setAreaEl(found ?? grid ?? host);
    /* The words' corner from the box's corner: both from the page's, with the row laid flat as `bodyBox` reads it (a fold may be swinging it open). */
    const [w, h] = unturned(host, () => [words?.getBoundingClientRect(), host.getBoundingClientRect()] as const);
    const wx = w ? w.left - (h.left + b.left) : 0, wy = w ? w.top - (h.top + b.top) : 0, ww = w?.width ?? 0, wh = w?.height ?? 0;
    setFrame((f) => (f.w === b.w && f.h === b.h && f.top === b.top && f.left === b.left && f.wx === wx && f.wy === wy && f.ww === ww && f.wh === wh
      ? f : { w: b.w, h: b.h, top: b.top, left: b.left, wx, wy, ww, wh }));
  }, [settling]);
  /* The layer is told too: a takeover can move the words with no change of size, and the layer re-places its tiles from what it measures. */
  const measure = useCallback(() => {
    const host = hostRef.current;
    if (!host) return;
    const grid = rowOf(host);
    if (grid && !ownWords) wordsRef.current = rowWordsOf(grid);
    const found = bodyOf(host);
    take(bodyBox(host, found), found);
    layerRef.current?.measure();
  }, [take, ownWords]);
  useLayoutEffect(() => {
    measure();
    const words = wordsRef.current, host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    /* The host and the area too: the words can move in them with no change of their own size, and the area can change with none of the words'. */
    const watch = new ResizeObserver(measure);
    if (words) watch.observe(words);
    watch.observe(host);
    if (areaEl && areaEl !== host) watch.observe(areaEl);
    return () => watch.disconnect();
  }, [measure, areaEl, forced]);

  /* ---- the tiles ---- */
  /**
   * A frame has turned: the model is caught up, the field is stepped once (never once a tile), and the tiles moving fog is under are marked stale, so the next
   * frame paints them again. Moving fog is where a clearing or trail is moving, or the field's last step changed something (`busy`); a clearing the reader holds
   * still has settled, and is as still as fog at rest. A tile nothing is moving under is left to the page's 20-a-second timer.
   */
  const turn = useCallback((t: number, field: FogField, radius: number, direct: boolean, rounds: number) => {
    const m = model.current, L = latest.current, p = painter.current, layer = layerRef.current;
    feedSweep(m, t, L.reduced, radius);
    prune(m, t);
    syncCover();
    const dt = t - p.steppedAt;
    p.steppedAt = t;
    const cuts = cutsAt(m, t, false, restsNow());
    if (!direct) {
      const v = velocityOf(m, t), mover = m.mover === 'mouse' ? m.mouse : m.mover === 'touch' ? m.touch : null;
      const clearings: FogClearing[] = cuts.clearings.map((c) => ({
        x: c.x, y: c.y,
        ...(c === mover ? { vx: v.x, vy: v.y } : c === cuts.lead && m.sweep?.releasedAt === null ? { vx: SWEEP_PX_S, vy: 0 } : {}),
        burst: c === m.touch && t - c.openedAt < FOG.burst.ms,
      }));
      /* Only what the layer holds is stepped: the rows of its tiles, which are the ones near the window. */
      let top = Number.POSITIVE_INFINITY, bottom = Number.NEGATIVE_INFINITY;
      for (const tile of layer?.held() ?? []) { top = Math.min(top, tile.top); bottom = Math.max(bottom, tile.top + tile.h); }
      /* A field at rest is not stepped: with no box disturbed and nothing open to disturb one, the step would do nothing. */
      if (field.box || clearings.length > 0 || m.trail.length > 0) stepField(field, dt, {
        clearings, trail: m.trail, radius, rounds, ...(bottom > top ? { view: { top, bottom } } : {}),
        target: coverageOf(cuts.clearings, radius, t, false, m.trail),
      });
    }
    /* What is still happening, as rows of the box. */
    let top = Number.POSITIVE_INFINITY, bottom = Number.NEGATIVE_INFINITY;
    const span = (a: number, b: number) => { if (a < top) top = a; if (b > bottom) bottom = b; };
    const reach = radius * FOG.reach, moved = m.moves.length > 0 && t - m.moves[m.moves.length - 1]!.t <= IDLE_MS;
    for (const point of m.trail) span(point.y - radius, point.y + radius);
    for (const c of cuts.clearings) {
      /* A clearing left behind is closing or (a tap) bursting; one a pointer holds is happening while the pointer moves; the sweep's travels while held (once let go it is no clearing: its lines rest as bands). */
      const live = c.leftAt !== null ? t > c.leftAt + c.hold || t - c.openedAt < FOG.burst.ms : c === cuts.lead ? m.sweep?.releasedAt === null : moved;
      if (live) span(c.y - reach, c.y + reach);
    }
    for (const rect of cuts.rects) if (rect.o < 1) span(rect.top, rect.bottom);
    if (!direct && field.box && field.busy) span(cellOrigin(field, 0, field.box.y0).y, cellOrigin(field, 0, field.box.y1).y);
    const g = waveFactor(m.wavedAt, t, L.reduced);
    p.live = g > 0 && g < 1 ? 'all' : bottom > top ? { top, bottom } : null;
    if (p.live === 'all') layer?.stale();
    else if (p.live) layer?.stale(p.live);
  }, [syncCover, restsNow]);

  /* A tile's canvas has been cleared, transformed to the box's px and clipped to the tile's rows by the layer (engine/ui/cards/tiles.ts), so this draws the fog's rows for the tile and one more at each end, and only the tile's rows are kept. */
  const paintTile = useCallback((draw: TileDraw) => {
    const { ctx, box } = draw, L = latest.current, p = painter.current;
    const { w, h } = box;
    if (w <= 0 || h <= 0) return;
    const began = performance.now();
    const t = api.now();
    const m = model.current;
    /* A moment draws the smoke at the strength it had then. */
    const s = strength(L.fixedAt ?? t, L.playedAt, L.ends);
    const g = waveFactor(m.wavedAt, t, L.reduced);
    if (g >= 1) return;
    const rung = RUNGS[forcedFogLevel() ?? p.level]!;
    /* Drawn from the model with no field: reduced motion (still), and the ladder's last rung (which drifts and fades as the full effect does). */
    const direct = L.reduced || rung.direct;
    const radius = holeRadius(w), was = p.field;
    if (!was || was.width !== w || was.height !== h || was.cell !== rung.cell || p.direct !== direct) {
      /* A new field has in it what is open already, so a clearing the reader holds never shuts and opens again (#2271): the fog as it stood in the field before it or, where the last picture had no field, the model's. */
      p.field = makeField(w, h, rung.cell);
      if (!direct && was && !p.direct) carryFog(was, p.field);
      else if (!direct) {
        const open = cutsAt(m, t, false, restsNow()).clearings;
        openFog(p.field, [...open, ...m.trail], radius, coverageOf(open, radius, t, false, m.trail));
      }
      p.direct = direct;
    }
    const field = p.field!;
    /* The first tile painted in a frame turns it. A paint outside a frame (a commit that must not show bare words) draws the fog as it stands. */
    if (draw.frame !== null && (draw.frame !== p.stamp || p.seen.has(draw.index))) {
      p.stamp = draw.frame;
      p.seen.clear();
      turn(t, field, radius, direct, rung.rounds);
    }
    p.seen.add(draw.index);
    const alpha = fogAlpha(s) * (1 - g);
    const [r, gr, b] = L.rgb;
    const swept: Cuts = cutsAt(m, t, L.reduced, restsNow());
    /* The band the author aired out is clear across the whole area from its top border: a band of its own, which the fog, a clearing's coverage and the picture's rows all start below. */
    const band = airedTop(L.saved, h);
    const cuts: Cuts = band > 0 ? { ...swept, rects: [{ top: 0, bottom: band, o: 1 }, ...swept.rects] } : swept;
    const trail = m.trail;
    const rows = rowsOf(field, draw.top, draw.top + draw.h), n = rows.y1 - rows.y0;
    const sc = scratchFor(field.gw, n);
    if (!sc) {
      /* No scratch canvas: the fog's flat color, with the model's hard discs and the finished lines cut out of it, so the post can still be read through. */
      ctx.fillStyle = `rgba(${r}, ${gr}, ${b}, ${a4(alpha)})`;
      ctx.fillRect(0, draw.top, w, draw.h);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 1)';
      for (const d of hardDiscs(cuts.clearings, trail, t)) { ctx.beginPath(); ctx.arc(d.x, d.y, radius, 0, Math.PI * 2); ctx.fill(); }
      for (const rect of cuts.rects) { ctx.fillStyle = `rgba(0, 0, 0, ${a4(rect.o)})`; ctx.fillRect(0, rect.top, w, rect.bottom - rect.top); }
      ctx.globalCompositeOperation = 'source-over';
    } else {
      let reach: { left: number; top: number; right: number; bottom: number } | null = null;
      if (direct) for (const c of [...cuts.clearings, ...trail]) {
        reach = reach
          ? { left: Math.min(reach.left, c.x - radius), top: Math.min(reach.top, c.y - radius), right: Math.max(reach.right, c.x + radius), bottom: Math.max(reach.bottom, c.y + radius) }
          : { left: c.x - radius, top: c.y - radius, right: c.x + radius, bottom: c.y + radius };
      }
      paintFog(field, pageCloud(), sc.img.data, rows, {
        color: L.rgb, alpha, t: L.reduced ? 0 : t - startedAt.current, phase: { x: L.seed % 4096, y: (L.seed >>> 12) % 4096 }, bands: cuts.rects,
        ...(direct ? { direct: { target: coverageOf(cuts.clearings, radius, t, L.reduced, trail), reach } } : {}),
      });
      sc.ctx.putImageData(sc.img, 0, 0);
      const o = cellOrigin(field, 0, rows.y0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sc.canvas, 0, 0, field.gw, n, o.x, o.y, field.gw * field.cell, n * field.cell);
    }
    /* A tile painted later in the frame than the one that turned it was marked stale before its paint, and painting clears that mark: it marks itself again, so it is painted in the next frame too. */
    const live = p.live, bottom = draw.top + draw.h;
    if (draw.frame !== null && live !== null && (live === 'all' || (live.top < bottom && live.bottom > draw.top))) layerRef.current?.stale({ top: draw.top, bottom });
    spend(`${own}:${draw.index}`, draw.frame, performance.now() - began);
    if (draw.frame !== null) p.paintedIn = ladder.frames;
  }, [api, turn, own, restsNow]);

  /* The layer is made in the commit that mounts the effect, and paints its first tiles in it (from the box and the window), so the words are never bare while an observer is awaited. Not on the forced-colors path, which draws no canvas. The fog asks for a density of 1. */
  useLayoutEffect(() => {
    const host = hostRef.current;
    /* Busy from the layer's making until its box has a size (`take`): a box not laid out yet, or hidden, gets it from the layer's observer. A box that is not rendered at all (a folded row, a hidden
       place) is not waited on, since nothing about it moves; forced colors draw no layer, and every way out below says it is done. */
    if (!host || forced) { settling(false); return; }
    settling(true);
    const layer = makeTileLayer(host, { place, density: 1, className: 'dw-hotbox-smoke', standIn: 'dw-hotbox-far', paint: paintTile, onBox: take });
    layerRef.current = layer;
    if ((host as { checkVisibility?: () => boolean }).checkVisibility?.() === false) settling(false);
    return () => { layer.stop(); layerRef.current = null; painter.current.field = null; settling(false); };
  }, [forced, place, paintTile, take, settling]);
  /* A commit that turns the fog's motion on paints once itself, so no frame shows the words bare while the frame it asked for waits; from then the page's timer marks the fog at rest stale. */
  useLayoutEffect(() => {
    if (loop) layerRef.current?.paintNow();
  }, [loop, forced, place, paintTile, take]);
  /* Only a post in view joins the page's rest timer: one out of view holds no tiles that need to be drawn again, and a page of smoked posts would otherwise wake every 50 ms for them all. */
  useLayoutEffect(() => {
    if (!loop || !inView) return;
    /* The rest repaint is spread over frames, a tile a frame: the tiled layer's own budget is measured a frame at a time, and marking every held tile stale at once paints three or four whole tiles in one frame, which is the frame that is measured. Each tile is still drawn again about 20 times a second; the drift does not need its tiles in step (at 7 px a second, 16 ms is a tenth of a pixel at a seam). A tile already waiting is not queued twice, so a post with more tiles than fit in a tick runs into the next tick's turn and the queue never outgrows the held set. Tiles something live is happening under are repainted every frame by `turn`, and a mark on them changes nothing. */
    const waiting: { index: number; top: number; bottom: number }[] = [];
    const queued = new Set<number>();
    const markedAt = new Map<number, number>();
    let chain: ReturnType<typeof setTimeout> | undefined;
    const step = (): void => {
      chain = undefined;
      const next = waiting.shift();
      if (!next) return;
      queued.delete(next.index);
      markedAt.set(next.index, Date.now());
      layerRef.current?.stale(next);
      if (waiting.length > 0) chain = setTimeout(step, REST_STEP_MS);
    };
    const leave = joinRest(() => {
      const layer = layerRef.current;
      if (!layer) return;
      for (const t of layer.held()) {
        if (queued.has(t.index)) continue;
        queued.add(t.index);
        waiting.push({ index: t.index, top: t.top, bottom: t.top + t.h });
      }
      /* The tile drawn longest ago goes first, so a post with more tiles than fit in a tick shares the frames fairly. */
      waiting.sort((a, b) => (markedAt.get(a.index) ?? -Infinity) - (markedAt.get(b.index) ?? -Infinity));
      /* A run begins a frame after its tick, so it never marks a tile for the frame the last run's final mark was made for. */
      if (chain === undefined && waiting.length > 0) chain = setTimeout(step, REST_STEP_MS);
    });
    return () => { leave(); if (chain !== undefined) clearTimeout(chain); chain = undefined; waiting.length = 0; queued.clear(); markedAt.clear(); };
  }, [loop, inView, forced, place, paintTile, take]);
  /* Without motion the tiles are drawn after every render: a render is how a change reaches them. */
  useLayoutEffect(() => { if (!loop) layerRef.current?.paintNow(); });

  /* ---- the ladder ---- */
  const setLevel = useCallback((level: number) => {
    painter.current.level = level;
    hostRef.current?.setAttribute('data-dw-fog-level', String(forcedFogLevel() ?? level));
  }, []);
  useEffect(() => {
    if (!loop) return;
    const rung: Rung = {
      level: () => painter.current.level,
      pointed: () => model.current.mouse !== null || model.current.touch !== null,
      paintedIn: () => painter.current.paintedIn,
      lower: (to) => setLevel(Math.min(FOG_LEVEL_MOST, Math.max(painter.current.level + 1, to))),
    };
    ladder.rungs.add(rung);
    return () => { ladder.rungs.delete(rung); };
  }, [loop, setLevel]);
  /* A post that has left the view has its rungs back for the next time it is seen, and its fog is made then from what is open then: the wake it left with would be drawn open where the model has closed. */
  const wasInView = useRef(false);
  useEffect(() => {
    if (wasInView.current && !inView) { setLevel(0); painter.current.field = null; }
    wasInView.current = inView;
  }, [inView, setLevel]);

  /* ---- in view ---- */
  useEffect(() => {
    if (!areaEl) return;
    /* The row (the content area where there is no row) is what the smoke covers, so it is what is watched, with a margin above and below. */
    return watchInView(areaEl, setInView, { rootMargin: '200px 0px' });
  }, [areaEl]);
  useEffect(() => { refresh(); }, [inView, fixedAt, refresh]);
  /* The smoke parting is the reader following the cue: a pointer swept across it (its trail has more than the point it came in at) or the sweep held. Said once, and never in a moment. */
  const followed1 = useRef(false);
  const followedNow = useRef(followed);
  followedNow.current = followed;
  const follow = useCallback(() => {
    if (followed1.current || moment !== null) return;
    followed1.current = true;
    followedNow.current();
  }, [moment]);
  /* ---- the pointer: on the row (the content area where there is none), passive, never prevented, never captured (pointer.ts) ---- */
  usePointerClearings(areaEl, {
    model,
    now: () => api.now(),
    radius: () => holeRadius(latest.current.frame.w),
    changed: (y) => { changed(y); if (model.current.trail.length >= 2) follow(); },
    /* Whatever the engine lifts over the ink inside this area (the reactions row, the ORIGIN box's History) is a way through of its own and not the words: a press on one clears nothing.
       The area is found again here, since a lifted thing that holds it (the ORIGIN box, lifted whole over the opening post's smoke) is no part of it. A thing lifted inside the words is not lifted while they are
       smoked (a fold's bar under smoke, hot-box.css): it is under the smoke like the words, and a press on it clears as a press on them does. */
    lifted: (e) => {
      const words = wordsRef.current;
      if (words && !isWaved(model.current.wavedAt, api.now()) && e.target instanceof Node && words.contains(e.target)) return false;
      const here = hostRef.current;
      /* In a row the post's content area is its body in the row's grid (the host's own box is the row's, and holds the postbit too). */
      const row = here ? rowOf(here) : null;
      return liftedOver(e.target, here ? (row ? areaOfRow(row) : bodyOf(here)) : null);
    },
  });

  /* ---- saving the author's band ---- */
  /*
   * Saved as Whoops!'s strokes are: debounced, one save on its way at a time, the latest state sent after it, a save that got no answer sent again a little later each
   * time and given up on after a few, and a refusal shown and not retried (it would be the same again). Each save is the whole state, so sending it twice is the same as once.
   */
  const [report, setReport] = useState('');
  const queue = useRef<{ want: Record<string, unknown> | null; sending: boolean; timer: ReturnType<typeof setTimeout> | undefined; gone: boolean }>({ want: null, sending: false, timer: undefined, gone: false });
  const send = useCallback(async function run(attempt = 0): Promise<void> {
    const q = queue.current;
    if (q.sending || !q.want) return;
    const state = q.want;
    q.want = null;
    q.sending = true;
    let answer: Answer<unknown>;
    try {
      answer = await latest.current.save(latest.current.playId, state);
    } catch {
      answer = { ok: false, error: LOST_ANSWER, uncertain: true };
    }
    q.sending = false;
    if (answer.ok) {
      if (!q.gone) setReport('');
      if (q.want) await run();
      return;
    }
    if (!q.gone) setReport(answer.error);
    if (answer.uncertain && attempt < MAX_SAVE_RETRIES && !q.gone) {
      q.want ??= state;
      q.timer = setTimeout(() => { void run(attempt + 1); }, RETRY_AFTER_MS * 2 ** attempt);
      return;
    }
    /* The server's answer to this state would be the same again, so it is not sent again; a newer state queued while it was in flight is another question, and stays queued to go after the debounce (Whoops! keeps its dirty mark the same way). */
    if (q.want) { clearTimeout(q.timer); q.timer = setTimeout(() => { void run(); }, q.gone ? 0 : SAVE_AFTER_MS); }
  }, []);
  const queueSave = useCallback((state: Record<string, unknown>) => {
    const q = queue.current;
    q.want = state;
    clearTimeout(q.timer);
    q.timer = setTimeout(() => { void send(); }, SAVE_AFTER_MS);
  }, [send]);
  /* The post is here (its going is below, after the hold is settled: cleanups run in the order the effects are written). */
  useEffect(() => { queue.current.gone = false; }, []);

  /* ---- the hold ---- */
  const start = useCallback(() => {
    const m = model.current, L = latest.current;
    if ((m.sweep && m.sweep.releasedAt === null) || isWaved(m.wavedAt, api.now())) return;
    const words = wordsRef.current, host = hostRef.current;
    const grid = host ? rowOf(host) : null;
    const { wx, wy, ww, wh } = L.frame;
    /* The sweep's box: in a row the row's whole box, which its lines cross; around the words, the words' own, offset into the content area. */
    const box = grid ? { x: 0, y: 0, w: L.frame.w, h: L.frame.h } : { x: wx, y: wy, w: ww, h: wh };
    if ((!words && !grid) || box.w <= 0 || box.h <= 0) return;
    const w = box.w;
    let all: { top: number; bottom: number; text: string }[];
    if (grid && host) {
      /* The row's lines, the postbit's and the words' together; a row of no readable line is one block. */
      const lines = rowLines(host, grid);
      all = lines.length > 0 ? lines : [{ top: 0, bottom: box.h, text: words?.textContent ?? '' }];
    } else {
      /* The words' lines, read once: shares of the words' height, scaled to px and moved to where the words stand in the content area. A browser that cannot measure a range gives none, and the post is one block. */
      const read = readLines(words!, { w: ww, h: wh });
      all = (read.length > 0 ? read : [{ top: 0, bottom: 1, text: words!.textContent ?? '' }]).map((l) => ({ top: px(l.top * wh + wy), bottom: px(l.bottom * wh + wy), text: l.text }));
    }
    /* The author's sweep covers the smoke's box (the row, or the content area) from the band already aired down to its bottom border, a row at a time: each text line below the band ends a
       row (the first starts at the band, so it takes in the padding above the first line), and below the last line rows one line tall go on until the last one
       ends exactly at the bottom border, so a short post in a tall area is cleared across all of it. A row that is empty canvas has no words to read out. */
    const rows = (() => {
      if (!L.airing) return all.map((l) => ({ top: l.top, bottom: l.bottom, text: l.text }));
      const H = L.frame.h, top = airedTop(L.saved, H);
      const out: { top: number; bottom: number; text: string }[] = [];
      let cursor = top;
      for (const l of all) {
        if (l.bottom <= top + BAND_SLOP_PX) continue;
        const bottom = l.bottom >= H - BAND_SLOP_PX ? H : l.bottom;
        if (bottom <= cursor) continue;
        out.push({ top: cursor, bottom, text: l.text });
        cursor = bottom;
      }
      /* A canvas row is one line pitch tall, as a text row is (bottom to bottom), so a px of empty canvas costs the sweep what a px of text does: the distance between the last two lines' bottoms, else the words' line height, else the glyph height, else 16. */
      const last = all[all.length - 1], before = all[all.length - 2];
      const css = parseFloat(getComputedStyle((words ?? host)!).lineHeight);
      const tall = last ? last.bottom - last.top : 0;
      const step = before && last && last.bottom - before.bottom > 0 ? last.bottom - before.bottom : css > 0 ? css : tall > 0 ? tall : 16;
      while (cursor < H - BAND_SLOP_PX) {
        const bottom = cursor + step > H - BAND_SLOP_PX ? H : cursor + step;
        out.push({ top: cursor, bottom, text: '' });
        cursor = bottom;
      }
      return out;
    })();
    m.sweep = {
      air: L.airing, startedAt: api.now(), lines: rows.map((l) => ({ top: l.top, bottom: l.bottom })), texts: rows.map((l) => l.text),
      x0: box.x, y0: box.y, width: box.w, height: box.h, per: (w / SWEEP_PX_S) * 1000, releasedAt: null,
      row: grid !== null, words: { x: wx, y: wy, w: ww, h: wh }, rest: [], restAt: null,
    };
    follow();
    reach(m.sweep, 0, 0);
    m.said = 0;
    setSpoken('');
    refresh();
  }, [api, refresh, reach, follow]);

  /**
   * Catches a held sweep up to `t`: the lines it finished are read out, and one that reached the end makes the post waved from the moment its last line finished. The words of each line it has reached
   * are taken (`reach`), unless the post has just been laid out again (`live` false), when they are no longer where the sweep read them.
   */
  const settle = useCallback((t: number, live = true) => {
    const m = model.current, sw = m.sweep;
    if (!sw || sw.releasedAt !== null) return;
    const s = sweepAt(sw.lines, t - sw.startedAt, sw.width, SWEEP_PX_S);
    if (s.finished + 1 > m.said) {
      if (live) reach(sw, m.said, s.finished + 1);
      const said = sw.texts.slice(m.said, s.finished + 1).filter((row) => row !== '').join(' ');
      if (said !== '') setSpoken(said);
      m.said = s.finished + 1;
      /* The author's lines are saved as they finish: how far down the area the last of them reaches, or clean once there is no line left. */
      if (sw.air && !s.done) {
        const share = round4(sw.lines[s.finished]!.bottom / latest.current.frame.h);
        if (share > 0 && share < 1) queueSave({ aired: share });
      }
    }
    if (s.done && sw.air) queueSave({ clean: true });
    if (s.done) {
      m.wavedAt = sw.startedAt + sw.lines.length * sw.per;
      m.sweep = null;
    }
  }, [queueSave, reach]);

  /*
   * The lines a sweep let go at `t` keeps open (issue #1356's answer): the line it stopped on, and the last line it read out (the last finished line with words: an author's row of empty canvas is read
   * out as nothing), each with the words that lay on it when the sweep reached it (`reach`), so that its band follows them (rest.ts). A line not yet taken is read now where the layout is still the
   * sweep's (`live`), and left out where the post has just been laid out again: its px are the old layout's, and read against the new one they would find other words.
   */
  const restOf = useCallback((sw: Sweep, t: number, live: boolean): Pick<Sweep, 'rest' | 'restAt'> => {
    const s = sweepAt(sw.lines, t - sw.startedAt, sw.width, SWEEP_PX_S);
    if (s.done) return { rest: [], restAt: null };
    let readOut = s.finished;
    while (readOut >= 0 && sw.texts[readOut] === '') readOut--;
    const k = taken.current.sweep === sw ? taken.current : null;
    const roots = restRoots(), box = latest.current.areaEl;
    const rest = [...(readOut >= 0 ? [readOut] : []), s.finished + 1].flatMap((i): RestLine[] => {
      const px = { top: sw.lines[i]!.top, bottom: sw.lines[i]!.bottom };
      const words = k?.words.get(i) ?? (live ? (box ? wordsOn(roots, box, px) : []) : null);
      return words ? [{ px, words }] : [];
    });
    /* The clearing where it stopped (under reduced motion too, where none travelled: a mouse's stays open there the same), placed among the words taken with its line, in that line's layout. */
    const at = { x: sw.x0 + s.x, y: s.y };
    const near = k?.near?.line === s.finished + 1 ? k.near.marks : null;
    const restAt = near ? pointFrom(near, at) : !live ? null : box ? pointOn(roots, box, at) : { px: at, word: null };
    return { rest, restAt };
  }, [restRoots]);
  /** Lets the hold go at once: by the reader (`live`), or because the post was laid out again (the words have already moved, so nothing is read from where they stand now). */
  const letGo = useCallback((live: boolean) => {
    const m = model.current;
    if (!m.sweep || m.sweep.releasedAt !== null) return;
    const t = api.now();
    /* A release handled before the timer for the last line fires (a late timer) still finds the hold at its end. */
    settle(t, live);
    const held = model.current.sweep;
    if (held && held.releasedAt === null) m.sweep = { ...held, releasedAt: t, ...restOf(held, t, live) };
    refresh();
  }, [api, refresh, settle, restOf]);
  const stop = useCallback(() => { letGo(true); }, [letGo]);
  /* Words that reflow, or move in the area, mid-hold leave the sweep on the old layout, so the hold is let go. */
  useEffect(() => {
    const sw = model.current.sweep;
    if (!sw) return;
    /* A sweep let go rests on its lines' words, which the new measure may have moved: the cover is said again and the tiles drawn again where they stand now. */
    if (sw.releasedAt !== null) { refresh(); return; }
    if (movedFrom(sw, frame)) letGo(false);
  }, [frame.w, frame.h, frame.ww, frame.wh, frame.wx, frame.wy, letGo, refresh]);
  /* The post has gone. The hold ends with the effect (nothing is drawn or timed after it), but the lines it finished since the last tick are settled first so their share is queued; then nothing more is set and nothing retried, and what waits on its debounce is sent at once. */
  useEffect(() => () => {
    const m = model.current, q = queue.current;
    if (m.sweep && m.sweep.releasedAt === null) {
      settle(api.now());
      if (m.sweep) m.sweep = { ...m.sweep, releasedAt: api.now(), rest: [], restAt: null };
    }
    q.gone = true;
    clearTimeout(q.timer);
    void send();
  }, [api, settle, send]);

  /* ---- time: what the timer does when it fires ---- */
  const step = useCallback(() => {
    const t = api.now(), L = latest.current;
    settle(t);
    /* Where no frame turns (the forced-colors mask), the sweep's trail is fed here. */
    if (L.forced) feedSweep(model.current, t, L.reduced, holeRadius(L.frame.w));
    prune(model.current, t);
    refresh();
  }, [api, refresh, settle]);
  useLayoutEffect(() => { stepRef.current = step; });
  useEffect(() => {
    schedule();
    return () => clearTimeout(timer.current);
  }, [schedule, reduced, forced, inView, fixedAt, playedAt, ends]);

  /* The lines already aired are not smoke: their words are read out beside the words, so a screen reader pays no more for them than a sighted reader. Read again whenever the band, the words or their size change; a browser that cannot measure a range gives none, and the whole-post line stands. */
  const [airedWords, setAiredWords] = useState('');
  const airedBand = airedTop(saved, frame.h);
  useLayoutEffect(() => {
    const words = wordsRef.current, here = hostRef.current, grid = here ? rowOf(here) : null;
    if (waved || airedBand <= 0) { setAiredWords(''); return; }
    /* In a row the postbit's lines inside the band are read out with the words': the row's own lines. */
    if (grid && here) {
      setAiredWords(rowLines(here, grid).filter((l) => l.bottom <= airedBand + BAND_SLOP_PX).map((l) => l.text).join(' '));
      return;
    }
    if (!words || frame.wh <= 0) { setAiredWords(''); return; }
    const read = readLines(words, { w: frame.ww, h: frame.wh });
    const lines = read.filter((l) => px(l.bottom * frame.wh + frame.wy) <= airedBand + BAND_SLOP_PX);
    setAiredWords(lines.map((l) => l.text).join(' '));
  }, [waved, airedBand, frame.w, frame.ww, frame.wh, frame.wy, children]);

  /* ---- what the reader is shown, and what the Lens is told ---- */
  const m = model.current;
  const held = m.sweep !== null && m.sweep.releasedAt === null;
  const s = strength(fixedAt ?? at, playedAt, ends);
  const g = waveFactor(m.wavedAt, at, reduced);
  const part = airedTop(saved, 1) > 0;
  const state = waved ? STATE_WAVED : held ? (m.sweep?.air ? STATE_AIRING : STATE_WAVING) : part ? STATE_PART : STATE_SMOKE;
  const endNote = play.ends === undefined ? '' : ` ${endsWords(play.ends, fixedAt ?? at)}.`;
  const endsText = `${!author ? ENDS_READER : holding ? `You can air it out for good in ${holdLeft(until! - clock)}. Until then, point at the smoke, or hold ${WAVE_LABEL}, to read. ${REST_NOTE}` : ENDS_AUTHOR}${endNote}`;
  const progress = Math.round((1 - s) * 100) / 100;
  /* The control the Lens is given, which the in-body line names. */
  const control = airing ? AIR_LABEL : WAVE_LABEL;
  const view = useMemo<CardView>(() => ({
    progress, state, ends: endsText, yours: !waved,
    controls: [airing ? { kind: 'hold', label: AIR_LABEL, describe: AIR_DESCRIBE, start, stop } : { kind: 'hold', label: WAVE_LABEL, describe: WAVE_DESCRIBE, start, stop }],
    notes: {}, ...(report ? { report } : null),
  }), [progress, state, endsText, waved, airing, report, start, stop]);
  useEffect(() => { show(view); }, [show, view]);
  useEffect(() => () => show(null), [show]);

  void tick;
  const radius = holeRadius(frame.w);
  const cuts = forced ? cutsAt(m, at, reduced, restsNow()) : null;
  const discs = cuts ? hardDiscs(cuts.clearings, m.trail, at) : [];
  /* The aired band is a rect of the mask like a finished line, from the area's top border: the words above its bottom show, and the mask starts below it. */
  const band = airedTop(saved, frame.h);
  const mask = cuts ? maskFor(discs, band > 0 ? [{ top: 0, bottom: band, o: 1 }, ...cuts.rects] : cuts.rects, s, g, radius, frame.wx, frame.wy) : undefined;

  /* The fog's color and alpha, for the stand-in of a band whose tile is not yet painted (hot-box.css): the same alpha the painter uses. */
  const standIn = forced ? undefined : { '--dw-hotbox-rgb': rgb.join(' '), '--dw-hotbox-fog': a4(fogAlpha(s) * (1 - g)) } as CSSProperties;

  /*
   * In a row the words are the engine's, outside this effect's tree, so under forced colors the mask is laid on the element. It is single-owner, as `markBrightInk` is,
   * and given up when the effect goes or finds the words elsewhere. The words are never made inert: the engine holds the gate for what the smoke covers (`obscure`). Nothing else of the post is touched: the postbit stays pressable under the smoke.
   */
  /* What was lent, and so what is taken back: the element, and whether it was masked. */
  const lent = useRef<{ el: HTMLElement; masked: boolean } | null>(null);
  const giveUp = useCallback(() => {
    const was = lent.current;
    lent.current = null;
    if (!was) return;
    if (was.masked) maskWords(was.el, undefined);
  }, []);
  /* Run after every render, because the engine may replace the words box between renders; it writes only what changed. */
  useLayoutEffect(() => {
    const here = hostRef.current, grid = here ? rowOf(here) : null;
    if (ownWords || !grid) return;
    const el = rowWordsOf(grid);
    if (lent.current && lent.current.el !== el) giveUp();
    wordsRef.current = el;
    if (!el) return;
    const mine = lent.current ?? (lent.current = { el, masked: false });
    if (mask || mine.masked) { maskWords(el, mask); mine.masked = mask !== undefined; }
  });
  useLayoutEffect(() => giveUp, [giveUp]);

  return (
    <div ref={hostRef} className="dw-hotbox" data-kb-hotbox data-dw-fog-level={forcedFogLevel() ?? 0} style={standIn}>
      {forced && <p className="dw-hotbox-sign"><strong>{state}.</strong> {endsText}</p>}
      {!waved && <p className="kb-visually-hidden dw-hotbox-way">{airedWords ? `${airedWords} ${smokedRestWay(control)}` : smokedWay(control)}</p>}
      {ownWords && <div ref={setWords} className="dw-hotbox-words" {...(waved ? null : { 'data-dw-smoked': '' })} style={mask}>{children}</div>}
      {forced && (
        <div className="dw-hotbox-frame" data-kb-effect-ink aria-hidden="true" style={{ top: frame.top, left: frame.left, width: frame.w, height: frame.h }}>
          {discs.map((c, i) => (
            <div key={i} className="dw-hotbox-ring" aria-hidden="true" style={{ left: px(c.x - radius), top: px(c.y - radius), width: radius * 2, height: radius * 2 }} />
          ))}
        </div>
      )}
      <p className="kb-visually-hidden" aria-live="polite">{spoken}</p>
      <p className="kb-visually-hidden" role="status" data-kb-report>{report}</p>
    </div>
  );
}
