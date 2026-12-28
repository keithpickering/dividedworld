/**
 * Steel Chair's effect (docs/plans/2026-11-15-steel-chair-plan.md, Task 5, as amended: the world is the post's content area): a folding
 * chair is thrown at the post from any direction, dents it (the words bend into a displacement filter's dent, shaded over them), shakes it
 * once and falls to the floor as a rigid box (body.ts), where it tips, slides and sleeps. Up to three at once, each its own throw 0.35 s
 * of the world's own time after the last (see Frames). Nothing is seeded, saved or sent: each run draws its throws from a generator seeded
 * freshly from the context's chance (`useKayfa().chance.seed()`: real chance on a player's screen, a seeded source in tests and the end-to-end build), so every run and every reader sees a different one, and the effect reads neither who wrote the post nor who
 * played the card. A play's moment (`moment`) is the live run: the engine hands it the plays as they stood at the moment's time, and the post
 * is thrown at as a live post's is, but its plays' ends are not judged (a moment draws every play handed).
 *
 * Where. The chairs (with the can's lid and the solids' tiles) are drawn in the content area's `thrown` band and the extinguisher's smoke in its `air` band
 * (docs/plans/2026-12-18-effect-bands-design.md; engine/ui/cards/effect-bands.ts `useBand`): each band's slot fills the area's padding box, so the effect places
 * nothing for them, and the band's z-index puts the chairs over a splat or a sign on the post's face and the smoke over everything solid. The dents' shading
 * stays on the words and fills the post's content area border to border, placed the way Feelin' Fab's foil and Whoops!'s ink are (engine/ui/cards/body.ts:
 * `bodyOf`, `bodyBox`, `placeLayer`, the bare `data-kb-effect-ink` mark the thread's CSS lifts above the words). That box is the physics world: its left and right borders are the walls and its bottom border the floor; chair.ts draws
 * the world in an oblique view (the floor recedes up the screen), so a chair at rest is drawn inside the box, never past a border. Where
 * there is no body (no content area above the effect) the effect's own box is the world. A `ResizeObserver` on the box (and the host) resizes the world and
 * places the layers again. The words are the engine's words box (`wordsBoxOf`, engine/ui/cards/body.ts: `data-kb-words-box`) inside the host, and the
 * effect draws no wrapper of its own; the throw aims at the box the text really takes (a Range's client rects: a short post's words box is as wide as
 * the content area), and the words' filter is in the words box's coordinates, not the content area's: `geo` holds the measured offset between the two,
 * and the area's own size. The floor's room is the content area's own
 * last `roomHeightOf` px (chair.ts, the height of the tallest rest of the objects the plays rolled, set on the area as `--dw-chair-room`), so a resting chair reaches neither the reactions row nor the words: the
 * effect marks the body it found (`data-dw-chair-room`, the nearest content area, so a chair in a spun thread's ORIGIN box makes room in the
 * box and not in the opening post's body around it) and steel-chair.css draws the room at the foot of whatever is marked; only where there
 * is no content area is it a strip in the host (`.dw-chair-room`, hidden where the host is `data-kb-bleed`). Nothing
 * here assumes the content area is as tall as its words plus the room: the world, the layers and the dents' coordinates are all measured boxes
 * (`bodyBox`, the words box's client rect against the host's, the text's client rects), the room is the content area's last child so it stays at the floor however tall
 * the body is, and the floor is the area's bottom border.
 *
 * Where the filter stands (docs/plans/2026-11-23-dent-bend-design.md, 1 and 2). A CSS filter on an element clips everything inside it to its region
 * and makes it a stacking context, so a filter on the words' wrapper clipped and trapped every layer that fills the content area (a foil under the
 * words) when a chair was played after it. So no element of the effect's carries a filter. The effect builds two filters from the same dents and gives
 * them to the engine with `setBend`: one in the content area's coordinates, which each layer marked `data-kb-bend` wears (a layer is bent whether its
 * card was played before the chair or after it), and one in the words box's coordinates, which the words box wears. Where there is no content area
 * (Stick Around's view) only the words' filter is set, on the host. The hit's shake is an attribute on the content area (`data-dw-chair-shake`), or on
 * the host where there is none, so the whole post shakes, layers and all.
 *
 * The dents. Each is a pressed-in plate of metal: a height map made from its play's id alone (dent.ts `dentShape`, `dentHeight`), the same
 * for every reader and on every replay, while where it lands is the run's, in an ellipse's box (within 15% of round). One light, fixed in the
 * world, falls on every dent from the upper left (dent.ts `LIGHT`), and the map is drawn as three images (`dentImages`): the bend, which the
 * displacement's `feImage` takes (stretched to the box), and a shade and a light, which the two shading layers lay over the words (a dark
 * side and a bright rim and glint). There is nothing else to a dent: no crease, no turned shading. The shade is black and the light white, each
 * with its own alpha and laid on plainly, with no blend (steel-chair.css): a blend takes its backdrop from the nearest stacking context, which a
 * place that shows a post may leave empty. So that overlapping dents are still as dark as the darkest and as bright as the brightest of them, not
 * their sum, a dent is drawn from an image corrected against the dents before it in the order they landed (`dentImages`' `earlier`, dent.ts
 * `capped`), all in the content area's px. Where the text is shorter than a dent the throw aims at a box grown around it (dent.ts `hitZone`),
 * so three dents do not stack on one line. A dent is sized and aimed in the zone it may land in (dent.ts `zoneHeight`, `Geo.zone`): the content
 * area less the chairs' room where that leaves at least LEAST_ZONE, else the whole area. So its box is never larger than that and never leaves
 * the area, and the marked area is at least a full dent and the room tall (steel-chair.css), so a one-line post's box grows to hold a dent.
 *
 * When. A run starts once the post is framed and has stayed framed for 300 ms, and is cleared when the post has wholly left the view, so
 * coming back starts a new one. Framed is the engine's (`engine/ui/cards/framed.ts`, `watchFramed`), judged on the content area the chairs
 * land in (the post's body, or the ORIGIN box's area): 85% of the area is in the clear view, or the part in the clear view is 85% of the clear
 * view. A tall post therefore does not wait for its floor: once it fills the screen the chairs are thrown, and the reader hears them land and
 * scrolls down to see them, which the owner wants as a gag. A post that only creeps in from a screen edge starts nothing, and one scrolled out
 * of frame inside the 300 ms starts the wait again. While a run is up a second observer, without a margin, watches for the departure, and a size
 * observer watches the box; out of view a post holds only the arming watch. A play that lands while the run stands is thrown alone into the
 * standing world (after its landing: below), and one that ends (`useAt`) loses its chair and dent while the others stay where they lie. Reduced motion has no flight, no
 * shake and no wait (there is nothing to time): the world is built, run to rest and drawn at once, without sound, and on any sight of the content
 * area (plain `watchInView`, no margin), so the pile is not seen popping in while the reader looks.
 *
 * A live landing (issue #2376). The card has `CardUi.entrance`, so while the engine's landing of a play covers the post (`EffectProps.landing` at `covered`) that play waits:
 * the room it needs is made under the cover, the chairs already there lie where they are, and nothing of it is thrown, so its hit is never hidden. It is thrown the moment it no longer
 * waits, which is the landing's end however it ends (`opened`, a press, a beat that came under a curtain, whose opening starts a run of every play). The post's next landing is held back
 * (`holdLandings`) from under that cover until the run it was thrown into is at rest, so the next card's flood never covers this one's hit; a run that is cleared or never starts
 * lets it go at once. With motion off or reduced no phase is given and nothing waits. A run started by a scroll or by Throw again holds nothing.
 *
 * Frames. The loop runs on `requestAnimationFrame` only while a body is awake, a dent is growing or a throw is still due, runs at most 4
 * steps a frame (a slow frame or a tab coming back drops the rest of the time it owes), and sets each chair's and each piece's style straight on the DOM nodes
 * through refs; React renders only when a chair or a dent comes or goes. The shade of a piece is taken from its normal after the body's
 * orientation turns it, since the light is fixed in the world. A dent's depth grows by moving its map's pixels from neutral (128) to full,
 * so each dent has its own growth in each of the two filters (both move together), and the others keep their depth when a new one lands.
 *
 * The throws' clock is the world's. The run counts the steps it has run, and chair n enters the world when that count reaches n times
 * STAGGER_STEPS (0.35 s of simulated time), checked after every step, so a chair may enter between two steps of one frame. A wall-clock timer
 * would enter it at a step that depends on the frame rate (the cap above drops time on a slow frame), and the same seed would pile the
 * chairs differently on a slow machine and a fast one. With the count, a run's whole simulation is a pure function of its seed and the
 * content area's measured size; the reduced picture (`placeAll`) steps the same STAGGER_STEPS between their throws, so it is
 * the pile the animated run ends in for the same seed.
 *
 * Sound. Every animated run plays a hit on each hit and one settle sound on each body's first floor contact, in the group `steel-chair`, whether it
 * started from a scroll, from Throw again or from a new play landing; a reduced draw does not sound. The chair, the can and the ladder all hit with
 * the chair's `steel-chair.hit`; the chair and the can land with one of the chair's four settles, the ladder with one of its own two, and the
 * extinguisher has its own hit and two settles (and its hiss). The can's own `can-settle` takes are its lid landing out of sight, the only
 * important sounds among the chair's (their captions show at Important; the rest are incidental, seen as they happen). One of the two is
 * played LID_LANDS_MS (900 ms) after the lid's launch, at the slot's own normalized gain, and not at all if the run is cleared first; the lid has
 * no sound of its own beyond that. (The owner's tuning of 2026-11-25: the can-hit and ladder-hit takes were struck.) Three limits keep a thread from being a wall of clangs: the group's cap of `VOICES` sounds at once across the page (a newer clang
 * fades out the oldest past it), the limiter the engine puts on every sound, and the 300 ms a post must be in view before a run starts. A
 * sound that would start later than `LATE_MS` after its hit or settle is skipped.
 *
 * The can's lid (lid.ts; docs/plans/2026-11-23-steel-chair-objects-design.md, section 3). A can is drawn with its lid among its pieces (the list's
 * last) and, at its hit, the lid's nodes leave the can's group for a group of their own (`.dw-chair-lid`) on the chairs' layer, which follows `lidAt`
 * on the same frame loop (the loop stays up while one flies) from where the lid stood on the can, turned as the can was, and is removed when the arc
 * is done; the can is the lidless list from the hit on. A can drawn at rest under reduced motion is the lidless list from the start (`BARE`), and
 * throws no lid. The lid's generator is its own, seeded from the run's seed and the play's id, so that no number any throw draws is moved by it. The
 * nodes of a spent lid go back into their can's group when the run is cleared, so React's group is whole for the next run.
 *
 * What clips the lid on its way out of the content area. The lid leaves the area, which is the joke, so every ancestor between the chairs' layer
 * (overflow visible) and the page was walked in a thread post (`.kb-act-main`) and in an ORIGIN box (`.kb-origin-area`), looking for `overflow` other
 * than visible, `contain: paint` and `clip-path` (e2e/steel-chair.spec.ts walks the same ancestors in the browser, on the can's stories, and prints
 * them). Neither the post's content area, its post, the thread's list, the ORIGIN box nor the box's area clips; the only two that do are the page's
 * own: `.kb-frame` (`overflow-x: clip`, engine/ui/frame/frame.css, so that a phone does not widen) and `body`, which cut the lid where the screen's
 * left and right edges are, as they cut everything. So the lid needs no layer of its own placed from the area's rect: it is drawn on the chairs'
 * layer, and the spec holds that a frame has it wholly outside the area and seen (red with `KB_POISON=lidclip`, an `overflow: hidden` on the area).
 */
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { useGameSound } from '../../../../engine/ui/audio/useGameSound.ts';
import { bodyBox, bodyOf, placeLayer, sameBox, setBend, unturned, wordsBoxOf, type Bend, type BodyBox } from '../../../../engine/ui/cards/body.ts';
import { useBand, useSharedBand } from '../../../../engine/ui/cards/effect-bands.ts';
import { endsWords } from '../../../../engine/ui/cards/marks.ts';
import { useAt } from '../../../../engine/ui/cards/plays.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { dayAndTime } from '../../../../engine/ui/characters/format.ts';
import { watchFramed } from '../../../../engine/ui/cards/framed.ts';
import { makeTileLayer, type TileDraw, type TileLayer } from '../../../../engine/ui/cards/tiles.ts';
import { watchInView } from '../../../../engine/ui/shine/inView.ts';
import {
  addThrow, bodies, createWorld, remove, resize, rng, settle, SETTLE_S, SHAPES, STAGGER_STEPS, step, STEP, throwOf, type Box, type Event as BodyEvent, type World,
} from './body.ts';
import { advance, frameTime } from './clock.ts';
import { depthOf, INSET, K, LID_TOP, piecesFor, project, roomHeightOf, shadeOf, transformOf, Z_FRONT, type Piece } from './chair.ts';
import { drawingOf, type Drawing } from './drawing.ts';
import { rigOf } from './mesh.ts';
import { coversOf, groupCovers, type Cover } from './placing.ts';
import { peekSolids, piecesForced, softwareAllowed, solids, watchSoftware, type SolidBody } from './solid.ts';
import { useForcedColors } from '../hot-box/paint.ts';
import { lidArcOf, lidAt, type LidArc } from './lid.ts';
import { DENT_SCALE, dentImages, dentPrimitives, dentShape, filterTrusted, hitZone, seedOfIds, zoneHeight, type DentShape } from './dent.ts';
import { objectOf, type ThrownObject } from './objects.ts';
import { dentedBy } from '../cards/steel-chair/dented.ts';
import { Puff, type PuffSpout } from './Puff.tsx';
import './steel-chair.css';

/**
 * A play's dent shape (its box's proportions, which `dentPrimitives` sizes the dent's box from), computed once per play id: `dentShape` is a
 * pure function of the id (the same for every reader and replay), so the answer is kept and not recomputed on each render. The height map
 * and its three images are made from the same shape by `dentImages`, which keeps its own cache. Cleared when it grows past a few hundred
 * plays, which only costs a recomputation.
 */
const shapes = new Map<string, DentShape>();
function shapeOf(play: string, object: ThrownObject = objectOf(play)): DentShape {
  const key = `${play}|${object}`;
  let shape = shapes.get(key);
  if (!shape) {
    if (shapes.size > 300) shapes.clear();
    shape = dentShape(play, object);
    shapes.set(key, shape);
  }
  return shape;
}

/**
 * The attribute the effect puts on the body it found, where steel-chair.css draws the floor's room. There is one Steel Chair effect per content
 * area (one host per post-reach card per post; a moment replaces the live effect, never joins it), so the mark is a plain attribute and is not counted.
 */
const ROOM_MARK = 'data-dw-chair-room';
/** The custom property that is the room's height, set on the marked content area and on the host (steel-chair.css reads it). */
const ROOM_VAR = '--dw-chair-room';
/** The attribute the hit's shake is: on the content area (or the host where there is none), where steel-chair.css runs the 4 px shake. */
const SHAKE_MARK = 'data-dw-chair-shake';
/** The most chairs one post draws (the card's stack). */
const MOST = 3;
/** How long the post stays framed before a run starts. */
const ARM_MS = 300;
/** How long a dent takes to reach its full depth (wall time). */
const GROW_MS = 90;
/**
 * Each object's sounds: the key of its hit and how many settle sounds it has, `<settle>-1` to `-n`; its first floor contact plays one of them.
 * The chair's keys are the original `steel-chair.hit` and `steel-chair.settle-1` to `-4`, so they stay as they were; the can has the chair's.
 */
/** The can's lid lands out of sight this long after it leaves (the owner's bench, 2026-11-25), with one of this many takes (`steel-chair.can-settle-1` and `-2`). */
export const LID_LANDS_MS = 900;
const LID_LANDS = 'steel-chair.can-settle';
const LID_TAKES = 2;
/** The extinguisher's hiss, played with its puff at its first floor contact. */
const HISS = 'steel-chair.extinguisher-hiss';
/** An object that borrows another's takes says its own words for them: `hitCaption` and `settleCaption` replace the slot's caption (the slot's ink stays). */
const SOUNDS: Readonly<Record<ThrownObject, { readonly hit: string; readonly settle: string; readonly settles: number; readonly hitCaption?: string; readonly settleCaption?: string }>> = Object.freeze({
  chair: { hit: 'steel-chair.hit', settle: 'steel-chair.settle', settles: 4 },
  can: { hit: 'steel-chair.hit', settle: 'steel-chair.settle', settles: 4, hitCaption: 'Can bangs' },
  ladder: { hit: 'steel-chair.hit', settle: 'steel-chair.ladder-settle', settles: 2, hitCaption: 'Ladder clangs' },
  extinguisher: { hit: 'steel-chair.extinguisher-hit', settle: 'steel-chair.extinguisher-settle', settles: 2 },
});
/**
 * How late a hit's or a settle's sound may start and still be heard as that hit's, in milliseconds; later, it is skipped and its caption
 * shows (docs/plans/2026-11-17-sound-preload-design.md, 2.3).
 */
export const LATE_MS = 120;
/** How many of Steel Chair's sounds may sound at once on the page; a newer one fades out the oldest past this (docs/plans/2026-11-20-sound-stack-design.md, 2.6). */
export const VOICES = 6;
const GROUP = 'steel-chair';

/**
 * The one ref callback kept in `cache` for `key`: it stores the node when attached, and drops its entry (and itself) when the node is gone.
 */
function keptRef<N>(
  cache: Map<string, (node: N | null) => void>, key: string, put: (node: N) => void, drop: () => void,
): (node: N | null) => void {
  let ref = cache.get(key);
  if (!ref) {
    ref = (node) => { if (node) put(node); else { drop(); cache.delete(key); } };
    cache.set(key, ref);
  }
  return ref;
}

/** A dent: where it landed in the content area's px, and whether it is drawn at full depth from the start (reduced motion). */
interface Dent { readonly play: string; readonly x: number; readonly y: number; readonly full: boolean }
/**
 * Where the words box stands in the content area, and how big it is: what the words' filter's coordinates are converted by; `w` and `h`, the content area's
 * own size (the area's filter's region); and `zone`, the height a dent may land in (dent.ts `zoneHeight` of the content area's height).
 */
interface Geo { readonly left: number; readonly top: number; readonly width: number; readonly height: number; readonly w: number; readonly h: number; readonly zone: number }
/** What the run offers the views: another run, and the plays' list having changed. */
interface Control { replay(): void; sync(): void; rebend(): void; redraw(): void }
/** What a chair's group remembers between frames, so a style is written only when it changed. */
interface Cache {
  pieces: HTMLElement[]; object: ThrownObject; list: readonly Piece[]; fold: number; transform: string; depth: string; nudges: number; matrices: string[]; applied: string[]; shades: string[];
  /** Whether the can still has its lid on its group (the lid's pieces are the list's last). */
  lidOn: boolean;
  /** Each piece's matrix by name, from the list as it stands (the solids' parts take theirs from it). */
  byName: Map<string, readonly number[]>;
  /** The solids' parts for this chair (each part and its matrix), kept while `byName` and `lidOn` are the ones they were made from. */
  parts: { readonly list: SolidBody['parts']; readonly pieces: Map<string, readonly number[]>; readonly lidOn: boolean } | null;
}

/** A can's lid in flight (or just spent): its own group on the chairs' layer, the nodes it took from the can's group, and where they go back. */
interface Lid { group: HTMLElement; nodes: HTMLElement[]; list: readonly Piece[]; home: HTMLElement; arc: LidArc; m0: number[]; age: number; shades: string[]; pose: { x: number; y: number; matrix: number[]; opacity: number } | null }

/** How far a dent's circle (center in the content area's px, `radius`) reaches past the box's borders, in px: 0 where it lies inside. */
const overshoot = (d: { x: number; y: number }, radius: number, b: BodyBox): number =>
  Math.max(0, radius - d.x, d.x + radius - b.w, radius - d.y, d.y + radius - b.h);

const sameGeo = (a: Geo | null, b: Geo): boolean => {
  const near = (x: number, y: number) => Math.abs(x - y) < 0.01;
  return a !== null && near(a.left, b.left) && near(a.top, b.top) && near(a.width, b.width) && near(a.height, b.height) && near(a.w, b.w) && near(a.h, b.h) && near(a.zone, b.zone);
};

/**
 * The box the words really occupy, in the content area's px: the union of the client rects of a `Range` over each text node under the
 * words box (a line of text is as wide as its words, not as the box), from the content area's top left corner at (`originX`, `originY`)
 * in the window. A range over the box's contents would not do: it also reports the border box of every element inside, as wide as the
 * box. Null where there is nothing to measure (no layout, as in jsdom), and the caller falls back to the words box's own.
 */
function textBox(words: HTMLElement, originX: number, originY: number): Box | null {
  if (typeof document.createRange !== 'function') return null;
  const range = document.createRange();
  if (typeof range.getClientRects !== 'function') return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue?.trim()) continue;
    range.selectNodeContents(node);
    for (const r of Array.from(range.getClientRects())) {
      if (!(r.width > 0 && r.height > 0)) continue;
      left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
    }
  }
  if (!(right > left && bottom > top)) return null;
  return { left: left - originX, top: top - originY, width: right - left, height: bottom - top };
}

/** A unit quaternion as `matrix3d()`'s 16 numbers (column-major). */
function rotation(q: { w: number; x: number; y: number; z: number }): number[] {
  const { w, x, y, z } = q;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
}
/** A chair-frame normal turned into the world by that rotation. */
const turned = (m: readonly number[], n: readonly [number, number, number]): [number, number, number] => [
  m[0]! * n[0] + m[4]! * n[1] + m[8]! * n[2],
  m[1]! * n[0] + m[5]! * n[1] + m[9]! * n[2],
  m[2]! * n[0] + m[6]! * n[1] + m[10]! * n[2],
];

/**
 * The pieces each object is drawn from: their size and place are fixed (the order is `piecesFor`'s at every fold), their transform and shade are
 * the frame loop's.
 */
const OPEN: Record<ThrownObject, readonly Piece[]> = {
  chair: piecesFor('chair', 1, true),
  can: piecesFor('can', 1, true),
  ladder: piecesFor('ladder', 1, true),
  extinguisher: piecesFor('extinguisher', 1, true),
};
/** The same without the can's lid: what a can drawn at rest is (reduced motion), and what it is after its hit. The other objects have no lid. */
const BARE: Record<ThrownObject, readonly Piece[]> = { ...OPEN, can: piecesFor('can', 1, false) };

/** The lid's z-index: over every chair, since it leaves the post. */
const LID_Z = '1000000';
/** Two 3 by 3 rotations as column-major matrix3d numbers, `a` applied after `b`. */
function compose(a: readonly number[], b: readonly number[]): number[] {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]!;
  return out;
}
/**
 * The px the oblique view draws a chair at the hit (z = 0) above its world y: the throw aims this much lower so the drawn chair meets the
 * dent.
 */
const HIT_LIFT = -project({ x: 0, y: 0, z: 0 }).y;

export function SteelChairEffect(props: EffectProps) {
  const { plays, show, children } = props;
  const inMoment = props.moment !== null;
  const ends = useMemo(() => plays.flatMap((p) => (p.ends !== undefined ? [Date.parse(p.ends)] : [])), [plays]);
  const clock = useAt(inMoment ? [] : ends);
  /* In a moment the way out is worded at the moment's time, not the page's. */
  const now = props.moment ? props.moment.at : clock;
  /* A moment draws every play it is handed, as they stood; a live post drops the plays whose end has passed (the engine goes on handing them over). */
  const live = useMemo(
    () => (inMoment ? plays : plays.filter((p) => p.ends === undefined || Date.parse(p.ends) > now)).slice(0, MOST),
    [plays, inMoment, now],
  );
  return live.length > 0 ? <Chairs {...props} live={live} now={now} /> : <Bare show={show}>{children}</Bare>;
}

/** No live play: the words alone, and nothing to show. */
function Bare({ show, children }: { show: EffectProps['show']; children: EffectProps['children'] }) {
  useEffect(() => { show(null); return () => show(null); }, [show]);
  return <>{children}</>;
}

function Chairs(props: EffectProps & { live: readonly CardPlay[]; now: number }) {
  const { chance } = useKayfa();
  const { live, show, settling, children, now, covered, place, landing, holdLandings } = props;
  const inMoment = props.moment !== null;
  const reduced = useMotionReduced();
  const forced = useForcedColors();
  const [, bump] = useState(0);
  const sound = useSound();
  const gameSound = useGameSound();
  const filterId = useId();
  const trusted = useMemo(() => filterTrusted(), []);
  const host = useRef<HTMLDivElement>(null);
  /*
   * It says it is settling (`EffectProps.settling`) while it moves the post's layout or its words, for two reasons that may hold together: `room`, from the commit that draws it until the floor's room is
   * made on the content area, and `run`, from the moment a throw is due (the post is framed and the arming wait is running) until every body is asleep and nothing else is due,
   * growing or in flight. A post that is not in view, is covered, or has no box to throw in moves nothing and says so; every way a run ends (asleep, left the view, a curtain, the post going away) says it.
   */
  const why = useRef(new Set<'room' | 'run'>());
  /* The play whose landing covers the post now: drawn (it has its room), and not thrown until the landing has ended. */
  const waiting = landing?.phase === 'covered' && live.some((p) => p.id === landing.play) ? landing.play : null;
  const ready = useMemo(() => (waiting === null ? live : live.filter((p) => p.id !== waiting)), [live, waiting]);
  /* Whether this effect holds the post's next landing back: from a play's wait until the run it is thrown into is at rest. */
  const hold = useRef<{ on: boolean; waiting: string | null; say: (held: boolean) => void }>({ on: false, waiting, say: holdLandings });
  hold.current.waiting = waiting;
  hold.current.say = holdLandings;
  const letGo = useCallback((): void => {
    if (!hold.current.on) return;
    hold.current.on = false;
    hold.current.say(false);
  }, []);
  const say = useCallback((reason: 'room' | 'run', on: boolean): void => {
    if (on) why.current.add(reason); else why.current.delete(reason);
    settling(why.current.size > 0);
    if (reason === 'run' && !on && hold.current.waiting === null) letGo();
  }, [settling, letGo]);
  const layer = useRef<HTMLDivElement>(null);
  /* The chairs and the solids' tiles are one piece of the effect's band `thrown`, and the extinguisher's smoke is a piece of `air` (docs/plans/2026-12-18-effect-bands-design.md, section 2; engine/ui/cards/effect-bands.ts).
     One effect draws all of a post's chairs in one world, so the chairs are in one slot shared by all its plays (`useSharedBand`, design section 3.2), placed by the earliest of them as this effect first drew it and kept
     for as long as it draws, so a play that runs out or is reversed never moves the slot, which would draw every chair again; the order of one chair over another is the group's own z-index (`depthOf`), inside the layer.
     The slot is the content area's padding box (or the host's own where there is none), the box the world is. */
  const thrown = useSharedBand(host, 'thrown', props.plays);
  const shading = useRef<HTMLDivElement>(null);
  const glows = useRef<HTMLDivElement>(null);
  const [chairs, setChairs] = useState<readonly string[]>([]);
  /* The puff that stands, if one does: each is its own (a new throw of the same play starts a new one in its place, by its key). */
  const [puff, setPuff] = useState<{ readonly key: number; readonly spout: PuffSpout; readonly play: string; readonly at: string } | null>(null);
  const puffs = useRef(0);
  const air = useBand(host, 'air', puff === null ? null : { play: puff.play, at: puff.at });
  const [dents, setDents] = useState<readonly Dent[]>([]);
  const [geo, setGeo] = useState<Geo | null>(null);
  /* What the frame loop writes to: each chair's group, and each dent's two transfer functions (its depth), by play. */
  const groups = useRef(new Map<string, HTMLElement>());
  const depths = useRef(new Map<string, SVGElement[]>());
  const fnsOf = (play: string): SVGElement[] => [...(depths.current.get(`${play}|area`) ?? []), ...(depths.current.get(`${play}|words`) ?? [])];
  /*
   * The ref callbacks, one per play and kept: a function made afresh in each render makes React detach and attach the node on every render.
   */
  const refs = useRef({
    group: new Map<string, (node: HTMLElement | null) => void>(),
    depth: new Map<string, (node: SVGElement | null) => void>(),
  });
  const groupRef = (play: string) => keptRef(
    refs.current.group, play, (node) => groups.current.set(play, node), () => groups.current.delete(play),
  );
  /* Each play has a transfer node in each of the two filters (`which`: the area's and the words'); the frame loop moves both. */
  const depthRef = (play: string, which: 'area' | 'words') => keptRef(
    refs.current.depth, `${play}|${which}`, (node) => depths.current.set(`${play}|${which}`, [...node.children] as SVGElement[]), () => depths.current.delete(`${play}|${which}`),
  );
  const control = useRef<Control | null>(null);
  const paintNow = useRef<() => void>(() => {});
  /* The one decision: which drawing the post's objects have (drawing.ts), made again whenever the page's solids or a story's allowance change (the effect's `redecide`).
     A render only looks at the page's solids (`peekSolids` makes nothing, so a post under forced colors never starts the renderer or the art fetch); the effect asks for them. A story that forces the pieces gives no GPU. */
  const decide = (isForced: boolean): Drawing => {
    const page = peekSolids();
    return drawingOf({ gpu: piecesForced() ? 'none' : page.gpu, art: page.art, forced: isForced, software: softwareAllowed() });
  };
  const drawing = decide(forced);
  const latest = useRef<{ live: readonly CardPlay[]; ready: readonly CardPlay[]; sound: typeof sound; bend: Bend | null; drawing: Drawing; forced: boolean; decide: (forced: boolean) => Drawing }>({ live, ready, sound, bend: null, drawing, forced, decide });
  latest.current = { live, ready, sound, bend: latest.current.bend, drawing, forced, decide };
  /* The room's height now, from the live plays' objects. */
  const roomNow = useCallback((): number => roomHeightOf(latest.current.live.map((p) => objectOf(p.id))), []);

  const key = live.map((p) => p.id).join('|');
  /* The room is the body's, marked on it and on the host (steel-chair.css): the nearest content area the host is in, so a chair in the ORIGIN
     box makes room in the box and not in the opening post's body around it. It is layout and shows nothing early, so it is made whether or
     not the post is covered: the post is its full height before a curtain opens, and the room is there from the moment a play is live, so the
     post does not grow when a run starts. Its height is the tallest rest of the objects the live plays rolled (chair.ts `roomHeightOf`). One
     effect draws all of a post's chairs, so the mark has one owner, and this cleanup takes both marks off. */
  useLayoutEffect(() => { say('room', true); return () => say('room', false); }, [key, say]);
  useEffect(() => {
    const el = host.current;
    if (!el) { say('room', false); return; }
    let area: HTMLElement | null = null;
    const give = (next: HTMLElement | null): void => {
      if (area && area !== next) { area.removeAttribute(ROOM_MARK); area.style.removeProperty(ROOM_VAR); }
      area = next;
      const px = `${roomNow()}px`;
      next?.setAttribute(ROOM_MARK, '');
      next?.style.setProperty(ROOM_VAR, px);
      el.toggleAttribute('data-kb-bleed', next !== null);
      el.style.setProperty(ROOM_VAR, px);
    };
    give(bodyOf(el));
    say('room', false);
    /* A host moved under another content area (covered or not) is noticed here, not by the run: a host removed and put back changes its size and
       so wakes this observer, whose one `closest` lookup finds the area again. It watches the host alone, never the document. */
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { const next = bodyOf(el); if (next !== area) give(next); }) : null;
    watch?.observe(el);
    return () => {
      watch?.disconnect();
      give(null);
      el.removeAttribute('data-kb-bleed');
      el.style.removeProperty(ROOM_VAR);
    };
  }, [key, roomNow, say]);

  /* The page's solids are asked for as soon as a post holds a play (the owner's decision, issue #1714), so the art is fetched as the page loads and the first throw a reader sees is solid
     from its start: not when a run starts, and not held back by a curtain that has the post covered. Never under forced colors (they draw no solids), and never for a post with no live
     play (this component is not drawn then). Only public plays reach here, so nothing is computed from a private fact. The front door draws its staged plays through this same component. */
  useEffect(() => { if (!forced) solids(); }, [forced]);

  useEffect(() => {
    const el = host.current, chairLayer = layer.current, dentLayer = shading.current;
    const glowLayer = glows.current;
    /* A post under a curtain is out of view: nothing arms or throws, and a run that stood is cleared by this effect's cleanup. Opening the
       curtain runs the effect again, and the arming observer reports the post as it would one that had just scrolled in. */
    /* The chairs' layer arrives with the slot, a render after the first: the effect is made again then (`thrown` is a dependency). */
    if (covered || !el || !chairLayer || !dentLayer || !glowLayer) return;
    let world: World | null = null;
    let running = false;
    let loud = false;
    let rand: () => number = rng(0);
    /* The settle sound's pick has a generator of its own: a floor event comes at a real time, and drawing it from the throws' generator would
       move where a later throw lands with the timing of an earlier one's settle (and so with the machine), which a pinned seed cannot allow. */
    let soundRand: () => number = rng(0);
    let box: BodyBox = { left: 0, top: 0, w: 0, h: 0 };
    let geoNow: Geo | null = null;
    let body: HTMLElement | null = null;
    /* Where the bend is set (the content area, or null for the host's own where there is none), while one is; and the element the shake's attribute is on. */
    let bentOn: { area: HTMLElement | null } | null = null;
    let shaken: HTMLElement | null = null;
    let found = false;
    let target: Box = { left: 0, top: 0, width: 0, height: 0 };
    let size: ResizeObserver | null = null;
    let stopLeave: () => void = () => {};
    let armTimer: ReturnType<typeof setTimeout> | undefined;
    let raf = 0;
    let lastT = 0;
    let acc = 0;
    const bodyOfPlay = new Map<string, number>();
    const playOfBody = new Map<number, string>();
    /* The throws still due, in the order they enter, each at the count of steps run (`steps`) it waits for. */
    let due: { play: CardPlay; at: number }[] = [];
    let steps = 0;
    const growing = new Map<string, number | null>();
    const caches = new Map<string, Cache>();
    /* The lids in flight, and the ones spent: a spent lid's nodes wait outside the DOM to go back to their can's group when the run is cleared, so
       that the group React drew is whole for the next run (React's own children are never left out of the group it put them in). */
    const lids = new Map<string, Lid>();
    const spent = new Map<string, Lid>();
    /* The timers of the lids that have not yet landed, by play: each is cleared with its lid, so a cleared run makes no sound. */
    const landings = new Map<string, ReturnType<typeof setTimeout>>();
    /* The lid's own generator: from the run's seed and the play's id, so that none of the numbers a throw draws (this can's or any other's) is moved. */
    let lidSeed = 0;

    /* The bend (engine `setBend`) is given up first where the body it stands on is not the one found now, or is no longer wanted. */
    const unbend = (): void => {
      if (!bentOn) return;
      setBend(bentOn.area, el, null);
      bentOn = null;
    };
    const rebend = (): void => {
      const want = latest.current.bend;
      if (bentOn && (!want || bentOn.area !== body)) unbend();
      if (want && !bentOn) { setBend(body, el, want); bentOn = { area: body }; }
    };

    /*
     * The box to paint and its words: the content area's padding box (or the host's own), the layers placed over it, and where the words
     * stand in it.
     */
    const measure = (): boolean => {
      const next = bodyOf(el);
      if (next !== body || !found) {
        found = true;
        if (body) size?.unobserve(body);
        if (next) size?.observe(next);
        body = next;
        rebend();
        /* A shake still running on the old area ends with it (a quarter second at most); the next hit shakes the new one. */
        if (shaken && shaken !== (next ?? el)) { shaken.removeAttribute(SHAKE_MARK); shaken = null; }
      }
      /* The words box (the engine's, where the effect's children draw the words); where there is none the host is measured, and nothing bends the words. */
      const wordsEl = wordsBoxOf(el) ?? el;
      const b = bodyBox(el, body);
      /* The words, the host and the text's own box, with the row laid flat, as the area is read (a fold may be swinging it open). */
      const { w, h, text } = unturned(el, () => {
        const host = el.getBoundingClientRect();
        return { w: wordsEl.getBoundingClientRect(), h: host, text: textBox(wordsEl, host.left + b.left, host.top + b.top) };
      });
      /* Where the words box stands is read from the client rects of the box and the host, whose difference a transform on both leaves alone: the
         hit's shake is on the content area (or the host), which moves every rect in the post by the same few px, so a size callback that fires
         mid-shake stores the place a callback at rest would, changes no coordinate and wakes nothing. Its size is its layout size (`offset*`), as
         the filter's coordinates are the box's own untransformed px; a rect's size would be scaled by a scaled ancestor. Left and top are rect
         differences and so are in the window's px: a scaled ancestor is not supported for them (as `bodyBox` does not support one). */
      const g: Geo = {
        left: w.left - h.left - b.left, top: w.top - h.top - b.top, width: wordsEl.offsetWidth, height: wordsEl.offsetHeight, w: b.w, h: b.h, zone: zoneHeight(b.h, roomNow()),
      };
      const moved = !sameBox(b, box) || !sameGeo(geoNow, g);
      box = b;
      /* The throw aims at the box the text takes, which on a short post is far narrower than the words box (as wide as the content area). */
      target = text ?? { left: g.left, top: g.top, width: g.width, height: g.height };
      placeLayer(dentLayer, b);
      placeLayer(glowLayer, b);
      if (moved) { geoNow = g; setGeo(g); }
      return moved;
    };

    const cacheOf = (play: string): Cache | null => {
      let c = caches.get(play);
      if (c) return c;
      const group = groups.current.get(play);
      if (!group) return null;
      c = {
        pieces: [...group.children] as HTMLElement[], object: objectOf(play), list: (reduced ? BARE : OPEN)[objectOf(play)], fold: -1, transform: '', depth: '', nudges: -1, matrices: [], applied: [], shades: [], lidOn: !reduced, byName: new Map(), parts: null,
      };
      caches.set(play, c);
      return c;
    };

    /* While the drawing is solid the pieces are laid out and not painted (visibility: hidden): their group's place and each piece's matrix are still written, and no shade is. A change of drawing to the pieces writes every shade again, in the frame it is made. */
    let tiles: TileLayer | null = null;
    /* A lid in flight, shaded as it is turned (a lid has no shade written while the drawing is solid). */
    const shadeLid = (l: Lid, m: readonly number[]): void => {
      l.list.forEach((p, i) => {
        const shade = shadeOf(turned(m, p.normal), p.color);
        if (l.shades[i] === shade) return;
        l.shades[i] = shade;
        if (p.kind === 'frame') l.nodes[i]!.style.borderColor = shade; else l.nodes[i]!.style.background = shade;
      });
    };
    let shadedFor: Drawing | null = null;
    /* Writes every chair's transform and shades straight onto its nodes; true while any body is awake. */
    const paint = (): boolean => {
      if (!world) return false;
      let awake = false;
      const solid = latest.current.drawing === 'solid';
      if (shadedFor !== latest.current.drawing) {
        shadedFor = latest.current.drawing;
        for (const c of caches.values()) c.shades = [];
        for (const l of lids.values()) { l.shades = []; if (!solid && l.pose) shadeLid(l, l.pose.matrix); }
      }
      for (const v of bodies(world)) {
        if (!v.asleep) awake = true;
        const play = playOfBody.get(v.id);
        const group = play === undefined ? undefined : groups.current.get(play);
        const c = play === undefined ? null : cacheOf(play);
        if (!group || !c) continue;
        const m = rotation(v.quaternion);
        /*
         * The world the body simulates is the content area less INSET at each side and at the floor (chair.ts `INSET`), so a drawn x is a
         * world x plus INSET.
         */
        const transform = transformOf({ x: v.position.x + INSET, y: v.position.y, z: v.position.z }, v.scale, m);
        if (transform !== c.transform) { group.style.transform = transform; c.transform = transform; }
        /* Chairs are siblings, each a stacking context: the nearer one is painted over the farther by its z-index. */
        const depth = String(depthOf(v.position.z));
        if (depth !== c.depth) { group.style.zIndex = depth; c.depth = depth; }
        if (Math.abs(v.fold - c.fold) > 0.002) {
          /* Only a hinged object (the chair, the ladder) has a different list at each fold; the others' lists are the ones the cache holds (OPEN, BARE, less a lid thrown). */
          if (SHAPES[c.object].hinge) c.list = piecesFor(c.object, v.fold, c.lidOn);
          c.fold = v.fold;
          c.matrices = c.list.map((p) => `matrix3d(${p.matrix.map((n) => +n.toFixed(5)).join(', ')})`);
          c.byName = new Map(c.list.map((p) => [p.name, p.matrix]));
        }
        c.list.forEach((p, i) => {
          const node = c.pieces[i];
          if (!node) return;
          if (c.applied[i] !== c.matrices[i]) { c.applied[i] = c.matrices[i]!; node.style.transform = c.matrices[i]!; }
          if (solid) return;
          const shade = shadeOf(turned(m, p.normal), p.color);
          if (c.shades[i] !== shade) {
            c.shades[i] = shade;
            if (p.kind === 'frame') node.style.borderColor = shade; else node.style.background = shade;
          }
        });
        /* How many nudges the body took (body.ts): a rest alone does not show that a chair stood up and was tipped over, and the browser tests find that pose by it. */
        if (c.nudges !== v.nudges) { group.setAttribute('data-nudges', String(v.nudges)); c.nudges = v.nudges; }
      }
      return awake;
    };
    /* A chair or a dent that was just rendered: its group is there now, so the solids (which take the pieces' matrices from it) can be painted, once. */
    paintNow.current = () => { paint(); tiles?.stale(); };

    /*
     * The solids' tile layer (the Steel Chair solids design, sections 2 and 4): made only while the drawing is solid and a run stands, in the effect's host as Puff.tsx makes its own,
     * painted from the world as it stands (the bodies, the pieces' cached matrices, a lid in flight) by the page's renderer, a tile at a time, and only where the bodies' pictures and
     * their shown shadows lie (placing.ts `coversOf`), grouped so that none meets another (`groupCovers`) and cut to the tile: a body is drawn in a small rectangle of its own, never in
     * one that spans the post between it and another body or its own shadow on a floor far below. The layer loops while the frame loop does and is stale once when it stops, so a rest
     * is painted once and held.
     */
    const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    /* A lid's pieces are modeled in the can's frame; in flight it turns about the point it stood at (the group's transform origin), so its part is moved to put that point at the middle. */
    const LID_PART = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -LID_TOP, 0, 1];
    /* Where it is drawn in depth: nearer than any body, with the lift of the oblique view taken back out so its middle is where the arc has it. */
    const LID_NEAR = 50;
    /* How far a lid reaches from its middle, px: its radius, its handle and the rim's antialiasing, with room to spare. */
    const LID_REACH = 44;
    /*
     * One frame's bodies and what they cover are the same for every tile held, so they are made once a frame, keyed on the frame's time (a paint outside a frame has no key and makes its own).
     * The covers and their groups come first and are cheap; a group no tile meets builds nothing, and a group's list is built at the first tile that needs it and handed to every tile it
     * meets. A group's list holds only the bodies whose picture or shadow lies in it, each casting its shadow there only where the shadow lies in it, so neither a body's vertices nor its
     * eight shadow passes are spent on a rectangle it does not reach. Each chair keeps its parts array while its pieces' matrices and its lid are the ones it was made from.
     */
    const partsOf = (c: Cache): SolidBody['parts'] => {
      if (!c.parts || c.parts.pieces !== c.byName || c.parts.lidOn !== c.lidOn) {
        c.parts = { pieces: c.byName, lidOn: c.lidOn, list: rigOf(c.object, c.lidOn).map((r) => ({ part: r.part, matrix: (r.piece === null ? undefined : c.byName.get(r.piece)) ?? IDENTITY })) };
      }
      return c.parts.list;
    };
    const LID_PARTS: SolidBody['parts'] = [{ part: 'can-lid', matrix: LID_PART }];
    /** One body or lid of a frame: what its picture covers, what its shadow covers where the shadow shows, and the body to draw, made at most once a frame. */
    interface Drawn { readonly body: Cover; readonly shadow: Cover | null; readonly make: () => SolidBody; made: SolidBody | null }
    /** One rectangle of a frame's (placing.ts `groupCovers`: none meets another) and the bodies drawn in it, made at the first tile that needs it. */
    interface Group { readonly cover: Cover; list: SolidBody[] | null }
    interface Framed { readonly frame: number | null; readonly pieces: readonly Drawn[]; readonly groups: readonly Group[] }
    /* No frame has a null key that a keyed paint could match, so the first keyed paint makes its own. */
    let framed: Framed = { frame: null, pieces: [], groups: [] };
    const framedFor = (frame: number | null, w: World): Framed => {
      if (frame !== null && framed.frame === frame) return framed;
      const pieces: Drawn[] = [];
      for (const v of bodies(w)) {
        const play = playOfBody.get(v.id);
        const c = play === undefined ? null : cacheOf(play);
        if (!c) continue;
        const { body, shadow } = coversOf(v, c.object, w.floorY);
        pieces.push({
          body, shadow, made: null,
          make: () => ({ object: c.object, parts: partsOf(c), rotation: rotation(v.quaternion), scale: v.scale, position: v.position, opacity: 1, shadow: shadow !== null }),
        });
      }
      for (const l of lids.values()) {
        const pose = l.pose;
        if (!pose) continue;
        pieces.push({
          body: { left: Math.floor(pose.x - LID_REACH), top: Math.floor(pose.y - LID_REACH), right: Math.ceil(pose.x + LID_REACH), bottom: Math.ceil(pose.y + LID_REACH) },
          shadow: null, made: null,
          make: () => ({ object: 'can', parts: LID_PARTS, rotation: pose.matrix, scale: 1, opacity: pose.opacity, shadow: false, position: { x: pose.x - INSET, y: pose.y - K * LID_NEAR, z: Z_FRONT + LID_NEAR } }),
        });
      }
      const covers = pieces.flatMap((p) => (p.shadow ? [p.body, p.shadow] : [p.body]));
      framed = { frame, pieces, groups: groupCovers(covers).map((cover) => ({ cover, list: null })) };
      return framed;
    };
    const inside = (a: Cover, g: Cover): boolean => a.left >= g.left && a.top >= g.top && a.right <= g.right && a.bottom <= g.bottom;
    /* The bodies drawn in a group: each whose picture or shadow lies in it, in the world's order (the depth buffer, not the order, puts the nearer in front), its shadow cast only where the shadow lies in it. */
    const listOf = (f: Framed, g: Group): SolidBody[] => {
      if (g.list) return g.list;
      const list: SolidBody[] = [];
      for (const p of f.pieces) {
        const shadowIn = p.shadow !== null && inside(p.shadow, g.cover);
        if (!shadowIn && !inside(p.body, g.cover)) continue;
        const b = (p.made ??= p.make());
        list.push(b.shadow && !shadowIn ? { ...b, shadow: false } : b);
      }
      g.list = list;
      return list;
    };
    const paintSolid = (d: TileDraw): void => {
      const renderer = solids().renderer;
      if (!world || !renderer || latest.current.drawing !== 'solid') return;
      const f = framedFor(d.frame, world);
      for (const g of f.groups) {
        const c = g.cover;
        const rect: Cover = { left: Math.max(0, c.left), top: Math.max(d.top, c.top), right: Math.min(d.box.w, c.right), bottom: Math.min(d.top + d.h, c.bottom) };
        if (rect.right <= rect.left || rect.bottom <= rect.top) continue;
        const list = listOf(f, g);
        if (list.length > 0) renderer.draw(d.ctx, rect, d.density, list, world.floorY);
      }
    };
    /* The layer exists exactly while the drawing is solid and a run stands. */
    const syncTiles = (): void => {
      if (!world || latest.current.drawing !== 'solid') { tiles?.stop(); tiles = null; return; }
      if (tiles) return;
      tiles = makeTileLayer(chairLayer.parentElement ?? el, { place, className: 'dw-chair-solid', paint: paintSolid });
      if (raf) tiles.loop(true);
    };
    /* The drawing the layer and the pieces are showing now: written on the layer, the tiles made or dropped, and the pieces shaded again where they are shown. */
    let applied: Drawing | null = null;
    const apply = (): void => {
      const next = latest.current.drawing;
      if (next === applied) return;
      applied = next;
      chairLayer.setAttribute('data-dw-chair-drawing', next);
      syncTiles();
      paint();
    };
    /* The page's solids changed (a context lost or restored, the art arrived) or a story allowed software: decided again, here and now, so the frame that stops the solids shades the pieces. */
    const redecide = (): void => {
      const before = latest.current.drawing;
      latest.current.drawing = latest.current.decide(latest.current.forced);
      apply();
      if (latest.current.drawing !== before) bump((n) => n + 1);
    };
    /* The page's solids are asked for here, in the effect and never in a render, and not at all under forced colors; the answer comes by `watch`, and once now (made, they are decided at once). */
    let stopPage: (() => void) | null = null;
    const engage = (): boolean => {
      if (stopPage || latest.current.forced) return false;
      stopPage = solids().watch(redecide);
      return true;
    };
    const stopSoftware = watchSoftware(redecide);
    const stopWatching = [stopSoftware, () => { stopPage?.(); stopPage = null; }];
    if (engage()) redecide(); else apply();

    /* A dent's depth, 0 to 1: the transfer functions of its map move each pixel's push toward neutral (128), so 0 draws nothing. */
    const grow = (t: number): void => {
      for (const [play, t0] of growing) {
        const fns = fnsOf(play);
        if (fns.length === 0) continue;
        const start = t0 ?? t;
        growing.set(play, start);
        const a = Math.min(1, (t - start) / GROW_MS);
        for (const fn of fns) { fn.setAttribute('slope', String(a)); fn.setAttribute('intercept', String(0.5 * (1 - a))); }
        if (a >= 1) growing.delete(play);
      }
    };

    /* The hit's shake: 4 px, and the ladder's 1.5 times that (6 px: steel-chair.css, `heavy`). */
    const shake = (heavy: boolean): void => {
      if (reduced) return;
      const at = body ?? el;
      if (shaken && shaken !== at) shaken.removeAttribute(SHAKE_MARK);
      at.removeAttribute(SHAKE_MARK);
      void at.offsetWidth;
      at.setAttribute(SHAKE_MARK, heavy ? 'heavy' : '');
      shaken = at;
    };

    const onEvent = (e: BodyEvent): void => {
      const play = playOfBody.get(e.id);
      if (play === undefined) return;
      if (e.kind === 'hit') {
        setDents((d) => (d.some((x) => x.play === play) ? d : [...d, { play, x: e.at.x + INSET, y: e.at.y - HIT_LIFT, full: false }]));
        growing.set(play, null);
        shake(objectOf(play) === 'ladder');
        if (objectOf(play) === 'can') throwLid(play, e);
        if (loud) {
          const sounds = SOUNDS[objectOf(play)];
          void latest.current.sound.play(sounds.hit, { group: GROUP, voices: VOICES, lateMs: LATE_MS, ...(sounds.hitCaption ? { caption: sounds.hitCaption } : {}) });
        }
      } else if (e.kind === 'floor' && loud) {
        const sounds = SOUNDS[objectOf(play)];
        if (objectOf(play) === 'extinguisher') startPuff(e.id);
        void latest.current.sound.play(`${sounds.settle}-${1 + Math.floor(soundRand() * sounds.settles)}`, { group: GROUP, voices: VOICES, lateMs: LATE_MS, ...(sounds.settleCaption ? { caption: sounds.settleCaption } : {}) });
      }
    };

    /* The extinguisher's first floor contact: its puff starts at its spout, where the oblique view draws it now (the spout's local point turned and placed as the group's transform places the body), and it hisses. */
    const startPuff = (id: number): void => {
      const v = world ? bodies(world).find((b) => b.id === id) : undefined, spout = SHAPES.extinguisher.spout;
      if (!v || !spout) return;
      const m = rotation(v.quaternion), d = turned(m, spout);
      const at = project({ x: v.position.x + INSET + d[0] * v.scale, y: v.position.y + d[1] * v.scale, z: v.position.z + d[2] * v.scale });
      const by = playOfBody.get(id);
      const played = by === undefined ? undefined : latest.current.live.find((p) => p.id === by);
      if (!played) return;
      setPuff({ key: ++puffs.current, spout: at, play: played.id, at: played.playedAt });
      void latest.current.sound.play(HISS, { group: GROUP, voices: VOICES, lateMs: LATE_MS });
    };

    /* The lid comes off at the can's hit: its pieces (the list's last) leave the can's group for one of their own on the chairs' layer, which
       follows `lidAt` from where the lid stood on the can, turned as the can was. The can's list is the lidless one from here on. */
    const throwLid = (play: string, e: Extract<BodyEvent, { kind: 'hit' }>): void => {
      const home = groups.current.get(play), c = cacheOf(play), v = world ? bodies(world).find((b) => b.id === e.id) : undefined;
      if (!home || !c || !v || !c.lidOn || lids.has(play)) return;
      const list = c.list.filter((p) => p.lid);
      if (list.length === 0) return;
      const nodes = c.pieces.splice(c.list.length - list.length, list.length);
      c.list = c.list.filter((p) => !p.lid);
      c.matrices.length = c.applied.length = c.shades.length = c.list.length;
      c.lidOn = false; c.fold = -1;
      list.forEach((p, i) => { nodes[i]!.style.transform = `matrix3d(${p.matrix.map((n) => +n.toFixed(5)).join(', ')})`; });
      const group = document.createElement('div');
      group.className = 'dw-chair-lid';
      group.style.transformOrigin = `0px ${LID_TOP}px`;
      group.style.zIndex = LID_Z;
      for (const n of nodes) group.appendChild(n);
      chairLayer.appendChild(group);
      const m0 = rotation(v.quaternion);
      const lidRand = rng(seedOfIds([String(lidSeed), play, 'lid']));
      /* The lid stands LID_TOP up the can's own y axis, turned as the can is: the arc starts there. */
      const at = { x: e.at.x + INSET + m0[4]! * LID_TOP, y: e.at.y - HIT_LIFT + m0[5]! * LID_TOP };
      const arc = lidArcOf(lidRand, at, { width: box.w, height: box.h });
      lids.set(play, { group, nodes, list, home, arc, m0, age: 0, shades: [], pose: null });
      if (loud) {
        /* The lid lands where nobody sees it, a beat later: one of the can-settle takes (the pick has a generator of its own, so no other draw moves). */
        const take = 1 + Math.floor(rng(seedOfIds([String(lidSeed), play, 'lid-lands']))() * LID_TAKES);
        clearTimeout(landings.get(play));
        landings.set(play, setTimeout(() => {
          landings.delete(play);
          void latest.current.sound.play(`${LID_LANDS}-${take}`, { group: GROUP, voices: VOICES, lateMs: LATE_MS });
        }, LID_LANDS_MS));
      }
    };
    const putLidsBack = (play?: string): void => {
      for (const [id, timer] of [...landings]) if (play === undefined || id === play) { clearTimeout(timer); landings.delete(id); }
      for (const from of [lids, spent]) {
        for (const [id, l] of [...from]) {
          if (play !== undefined && id !== play) continue;
          l.group.remove();
          if (l.home.isConnected) for (const n of l.nodes) l.home.appendChild(n);
          from.delete(id);
        }
      }
    };
    /* One frame of every lid in flight: where `lidAt` has it, its shade turned with it, and gone (its group removed) once the arc is done. */
    const flyLids = (dt: number): void => {
      for (const [play, l] of lids) {
        l.age += dt;
        const s = lidAt(l.arc, l.age);
        if (s.done) { l.group.remove(); lids.delete(play); spent.set(play, l); continue; }
        const m = compose(s.matrix, l.m0);
        l.group.style.transform = `translate3d(${s.position.x.toFixed(2)}px, ${(s.position.y - LID_TOP).toFixed(2)}px, 0px) matrix3d(${m.map((n) => n.toFixed(5)).join(', ')})`;
        l.group.style.opacity = s.opacity.toFixed(3);
        l.pose = { x: s.position.x, y: s.position.y, matrix: m, opacity: s.opacity };
        if (latest.current.drawing !== 'solid') shadeLid(l, m);
      }
    };

    const tick = (t: number): void => {
      raf = 0;
      if (!world) return;
      const dt = lastT ? frameTime((t - lastT) / 1000) : STEP;
      lastT = t;
      acc = advance(world, acc, dt, (events) => { for (const e of events) onEvent(e); steps++; release(); });
      grow(t);
      flyLids(dt);
      const awake = paint();
      if (awake || growing.size > 0 || due.length > 0 || lids.size > 0) raf = requestAnimationFrame(tick);
      else { lastT = 0; say('run', false); tiles?.loop(false); tiles?.stale(); }
    };
    const wake = (): void => { if (!raf && world) { say('run', true); raf = requestAnimationFrame(tick); tiles?.loop(true); } };

    /*
     * The box a throw aims at (throwOf aims inside it, 15% in from its sides): the text's, where the text is a dent's diameter tall or more;
     * where it is shorter, one line or a few, grown around the text within the content area (dent.ts `hitZone`), so that three throws do not
     * stack on one line and a dent may land beside it, as far as the dent's own circle (its shape, from its play's id) fits the zone. Then lowered
     * by the lift of the oblique view at the hit, so the drawn chair meets the dent drawn at the text. Where it lands inside the box is the
     * run's own generator's, as before.
     */
    const aim = (play: string): Box => {
      /* A dent is sized and aimed in the height it may land in (dent.ts `zoneHeight`: the area less the room where that is at least LEAST_ZONE, else
         the whole area), so its box stays inside the area and, where there is room, above the chairs' floor. */
      const zone = zoneHeight(box.h, roomNow());
      const dent = dentPrimitives([{ x: 0, y: 0, shape: shapeOf(play) }], { width: geoNow?.width ?? box.w, height: zone })[0]!;
      const aimed = hitZone(target, { width: box.w, height: zone }, dent);
      return { left: aimed.left - INSET, top: aimed.top + HIT_LIFT, width: aimed.width, height: aimed.height };
    };

    /* A chair into the standing world, in flight. */
    const addPlay = (play: CardPlay): void => {
      if (!world || bodyOfPlay.has(play.id)) return;
      const id = addThrow(world, throwOf(rand, aim(play.id), objectOf(play.id)));
      bodyOfPlay.set(play.id, id);
      playOfBody.set(id, play.id);
      setChairs((c) => (c.includes(play.id) ? c : [...c, play.id]));
    };
    /* The throws whose step has come. Called after every step, so a chair may enter between two steps of one frame. */
    const release = (): void => {
      while (due.length > 0 && due[0]!.at <= steps) addPlay(due.shift()!.play);
    };
    /* Reduced motion: every new throw placed and settled with the rest at once, its dent at full depth. Each throw after the
       first waits STAGGER_STEPS of the world's steps, as the animated run's do, so the pile is the one that run ends in for the same seed. */
    const placeAll = (plays: readonly CardPlay[]): void => {
      if (!world) return;
      const added: { play: string; x: number; y: number }[] = [];
      for (const p of plays) {
        if (bodyOfPlay.has(p.id)) continue;
        if (added.length > 0) for (let k = 0; k < STAGGER_STEPS; k++) step(world, STEP);
        const th = throwOf(rand, aim(p.id), objectOf(p.id));
        const id = addThrow(world, th);
        bodyOfPlay.set(p.id, id);
        playOfBody.set(id, p.id);
        added.push({ play: p.id, x: th.target.x + INSET, y: th.target.y - HIT_LIFT });
      }
      settle(world, SETTLE_S);
      if (added.length > 0) {
        setChairs((c) => [...c, ...added.map((a) => a.play).filter((id) => !c.includes(id))]);
        setDents((d) => [...d, ...added.filter((a) => !d.some((x) => x.play === a.play)).map((a) => ({ ...a, full: true }))]);
      }
      paint();
      tiles?.stale();
    };

    /* The box's size is watched while a run stands, and also while the box measures nothing when the run arms (hidden, collapsed, a box not
       laid out yet): the run starts when the box gets a size. Kept from the one run to the next only by `clearRun`'s disconnect; a second
       call while an observer is bound binds nothing. */
    const watchSize = (): void => {
      if (size || typeof ResizeObserver !== 'function') return;
      size = new ResizeObserver(() => {
        if (!world) { if (measure()) startRun(); return; }
        const was = box;
        if (!measure()) return;
        resize(world, box.w - 2 * INSET, box.h - INSET, box.h - INSET);
        /* A dent keeps its px in the content area, and its shading is in an overflow-visible layer, so one the narrowed post no longer holds
           would poke out of it. Only the dent goes (it is decoration): its play, its chair and the Lens's count are unchanged. A dent that poked
           out as far before (it landed near a border) stays; only one that pokes out farther than it did is dropped. */
        const now = box;
        /* The plain dent's radius, or the dent's own where its shape is bigger (the can's and the ladder's may pass the cap). */
        const area = { width: geoNow?.width ?? 0, height: geoNow?.zone ?? 0 };
        const plain = dentPrimitives([{ x: 0, y: 0 }], area)[0]!.size / 2;
        const radiusOf = (play: string): number => Math.max(plain, dentPrimitives([{ x: 0, y: 0, shape: shapeOf(play) }], area)[0]!.size / 2);
        setDents((d) => {
          const kept = d.filter((x) => overshoot(x, radiusOf(x.play), now) <= overshoot(x, radiusOf(x.play), was) + 0.01);
          return kept.length === d.length ? d : kept;
        });
        if (reduced) { settle(world, SETTLE_S); paint(); tiles?.stale(); } else wake();
      });
      size.observe(el);
      if (body) size.observe(body);
    };
    /* While a run stands: the post wholly leaving the view clears the run, and the box's size is watched. */
    const startWatching = (): void => {
      stopLeave = watchInView(el, (showing) => { if (!showing) clearRun(true); });
      watchSize();
    };

    const startRun = (): void => {
      if (running) return;
      measure();
      if (box.w <= 0 || box.h <= 0) { say('run', false); watchSize(); return; }
      running = true;
      loud = !reduced;
      /* A fresh seed for each run: nothing about who the reader is, only what makes one run differ from the next. */
      const seed = chance.seed();
      lidSeed = seed;
      rand = rng(seed);
      soundRand = rng(seedOfIds([String(seed), 'settle']));
      world = createWorld(box.w - 2 * INSET, box.h - INSET, box.h - INSET);
      syncTiles();
      const plays = latest.current.ready;
      startWatching();
      if (reduced) { placeAll(plays); say('run', false); return; }
      steps = 0;
      due = plays.slice(1).map((p, i) => ({ play: p, at: (i + 1) * STAGGER_STEPS }));
      if (plays[0]) addPlay(plays[0]);
      wake();
    };

    const clearRun = (render: boolean): void => {
      say('run', false);
      stopLeave(); stopLeave = () => {};
      size?.disconnect(); size = null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0; lastT = 0; acc = 0;
      due = []; steps = 0;
      growing.clear();
      putLidsBack();
      tiles?.stop(); tiles = null;
      caches.clear();
      bodyOfPlay.clear(); playOfBody.clear();
      world = null;
      running = false;
      unbend();
      found = false; body = null;
      shaken?.removeAttribute(SHAKE_MARK); shaken = null;
      if (render) { setChairs([]); setDents([]); }
    };

    control.current = {
      rebend,
      redraw: () => { if (engage()) redecide(); else apply(); },
      replay: () => { clearRun(true); startRun(); },
      /* Plays that came or went while the run stands: the gone lose their chair and dent, the new are thrown alone into the world. */
      sync: () => {
        if (!running || !world) return;
        const plays = latest.current.ready;
        const ids = new Set(plays.map((p) => p.id));
        for (const [play, id] of [...bodyOfPlay]) {
          if (ids.has(play)) continue;
          putLidsBack(play);
          remove(world, id);
          bodyOfPlay.delete(play); playOfBody.delete(id); growing.delete(play); caches.delete(play);
        }
        due = due.filter((d) => ids.has(d.play.id));
        setChairs((c) => c.filter((id) => ids.has(id)));
        setDents((d) => d.filter((x) => ids.has(x.play)));
        const fresh = plays.filter((p) => !bodyOfPlay.has(p.id) && !due.some((d) => d.play.id === p.id));
        if (reduced) { placeAll(fresh); say('run', false); }
        else { for (const p of fresh) addPlay(p); wake(); }
      },
    };

    /* A post, live or in a moment, waits to be framed (reduced motion: to be seen at all, as it has no wait to time). */
    const arm = (framed: boolean): void => {
      clearTimeout(armTimer);
      armTimer = undefined;
      /* A post that left the frame before its box got a size waits for nothing: the arming watch starts it again. */
      if (!framed && !running) { size?.disconnect(); size = null; say('run', false); }
      if (!framed || running) return;
      if (reduced) startRun(); else { say('run', true); armTimer = setTimeout(startRun, ARM_MS); }
    };
    const watchArm = (on: HTMLElement): (() => void) => (reduced ? watchInView(on, arm) : watchFramed(on, arm));
    let armOn: HTMLElement = bodyOf(el) ?? el;
    let stopArm = watchArm(armOn);
    /* A host moved under another content area is followed here as the room effect follows it (above): a host removed and put back changes its
       size and so wakes this observer, whose one `closest` lookup finds the area again. An area the host left is detached and never reports
       framed, so a watch left on it would never start a run. The watch is made again on the new area, and a wait that was timing the old one is
       dropped as a not-framed report drops it; a run that stands is left to its own leave watch, which is on the host. */
    const follow = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      const next = bodyOf(el) ?? el;
      if (next === armOn) return;
      stopArm();
      clearTimeout(armTimer);
      armTimer = undefined;
      armOn = next;
      stopArm = watchArm(armOn);
    }) : null;
    follow?.observe(el);

    return () => {
      for (const stop of stopWatching) stop();
      follow?.disconnect();
      stopArm();
      clearTimeout(armTimer);
      /* The drawn chairs and dents go with the run that drew them: kept through a re-arm (reduced motion or the moment changing), an old
         dent would stand at its old place while the new run's chair is aimed elsewhere, and the reduced path skips a play that has a dent. */
      clearRun(true);
      /* The puff is a run's too: a curtain that shuts (or a motion or moment change) takes it, so it is never drawn over the post's cover. */
      setPuff(null);
      control.current = null;
      paintNow.current = () => {};
    };
  }, [inMoment, reduced, covered, say, place, thrown]);

  /* Held in the commit that sees the cover shut, so no landing starts between this one's end and the throw. */
  useLayoutEffect(() => {
    if (waiting === null) return;
    hold.current.on = true;
    hold.current.say(true);
  }, [waiting]);
  /* Plays that came, went or have waited out their landing, after the run's own effect has run. */
  const readyKey = ready.map((p) => p.id).join('|');
  useEffect(() => { control.current?.sync(); }, [readyKey]);
  /* A landing that ended with no run standing or about to start (the post is out of the frame, or covered) has nothing to wait for. */
  useEffect(() => { if (waiting === null && !why.current.has('run')) letGo(); }, [waiting, letGo]);
  useEffect(() => letGo, [letGo]);
  /* A chair or a dent that was just rendered is placed at once, never waiting for a frame. */
  useLayoutEffect(() => { paintNow.current(); }, [chairs, dents]);

  /* The Lens: the chairs' state, when the first dated one is gone (a play whose Act carries no ends stays), and the two controls. */
  const dated = live.filter((p) => p.ends !== undefined).length;
  const soonest = live.reduce<number | null>(
    (m, p) => (p.ends === undefined ? m : m === null ? Date.parse(p.ends) : Math.min(m, Date.parse(p.ends))),
    null,
  );
  const replay = useCallback(() => { control.current?.replay(); }, []);
  const view = useMemo<CardView>(() => {
    const at = soonest === null ? null : new Date(soonest).toISOString();
    const ends = at === null ? undefined
      : dated === 1 && live.length === 1 ? endsWords(at, now)
      : `The first one is gone ${dayAndTime(at)}.`;
    return {
      progress: null,
      state: dentedBy(live),
      ...(ends !== undefined ? { ends } : {}),
      yours: false,
      controls: [
        /* Under a curtain there is nothing to throw at, so the control is not offered rather than offered and idle. */
        ...(covered ? [] : [{ kind: 'press' as const, label: 'Throw again', run: replay }]),
        { kind: 'toggle', label: gameSound.label, on: gameSound.on, set: gameSound.set },
      ],
      notes: {},
    };
  }, [dated, live, soonest, now, replay, covered, gameSound.on, gameSound.set, gameSound.label]);
  useEffect(() => { show(view); }, [show, view]);
  useEffect(() => () => show(null), [show]);

  /* The filters and the shading, from the dents in the content area's px: the words' filter's coordinates are the words box's, the area's are the content area's. */
  const shown = dents.filter((d) => live.some((p) => p.id === d.play));
  const off = geo ?? { left: 0, top: 0, width: 0, height: 0, w: 0, h: 0, zone: 0 };
  /* Each dent's own shape comes from its play's id alone (dent.ts `dentShape`): the same for every reader and on every replay. */
  const shapesOf = shown.map((d) => shapeOf(d.play));
  const prims = dentPrimitives(shown.map((d, i) => ({ x: d.x - off.left, y: d.y - off.top, shape: shapesOf[i]! })), { width: off.width, height: off.zone });
  /* Each dent's three images (dent.ts `dentImages`: kept per play, box size and density, so a render makes them once): the bend for the filters,
     the shade and the light for the two shading layers. Where the images need a canvas that is not there each is '' and sets nothing. */
  const density = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2);
  const inArea = (p: { x: number; y: number; width: number; height: number; size: number }) => ({ ...p, x: p.x + off.left, y: p.y + off.top });
  const earlierOf = (i: number) => shown.slice(0, i).map((d, j) => ({ play: d.play, box: inArea(prims[j]!) }));
  /* The dents are capped against the ones before them in `shown` (the order they landed in), in one space: the content area's px. */
  const images = shown.map((d, i) => dentImages(d.play, inArea(prims[i]!), density, earlierOf(i)));
  const filterOn = trusted && shown.length > 0 && geo !== null && images.every((m) => m.bend !== '');
  /* What the engine is asked to bend with, from the two filters' ids. */
  const bend = useMemo<Bend | null>(
    () => (filterOn ? { area: `url("#${filterId}-area")`, words: `url("#${filterId}-words")` } : null),
    [filterOn, filterId],
  );
  latest.current.bend = bend;
  useLayoutEffect(() => { control.current?.rebend(); }, [bend]);
  /* A drawing that changed with the reader's colors (forced colors on or off) reaches the layer and the tiles at once. */
  useLayoutEffect(() => { control.current?.redraw(); }, [drawing]);
  /* A dent's box (the ellipse the displacement's `feImage` is stretched to), which each shading layer's image fills; the image carries the
     dent's whole shape, so the box is all the style needs besides the image's address. */
  const boxStyle = (i: number): CSSProperties => {
    const p = prims[i]!;
    return { left: `${p.x + off.left}px`, top: `${p.y + off.top}px`, width: `${p.width}px`, height: `${p.height}px` };
  };
  const shadeStyle = (i: number): CSSProperties => (
    images[i]!.shade ? { ...boxStyle(i), '--dw-dent-img': `url("${images[i]!.shade}")` } as CSSProperties : boxStyle(i)
  );
  const lightStyle = (i: number): CSSProperties => (
    images[i]!.light ? { ...boxStyle(i), '--dw-glow-img': `url("${images[i]!.light}")` } as CSSProperties : boxStyle(i)
  );
  const last = shown.length - 1;
  /*
   * One filter, built from the dents above: `which` names it (`${filterId}-words` or `-area`), `at` is where its coordinates' origin stands from the words
   * box's (0, 0 for the words' filter; the words box's place in the content area for the area's), and `region` is its box in its own px: the box plus
   * DENT_SCALE on every side, as the default region (-10% to 120% of the box) is too small for a one-line post, where a displacement of up to
   * DENT_SCALE / 2 px moves the glyphs out of it and clips them. The two differ in nothing else: the flood, each dent's `feImage`, growth transfer
   * and sum, and the displacement are the same.
   */
  const bendFilter = (which: 'words' | 'area', atX: number, atY: number, region: { x: number; y: number; width: number; height: number }) => (
    <filter id={`${filterId}-${which}`} colorInterpolationFilters="sRGB" primitiveUnits="userSpaceOnUse" filterUnits="userSpaceOnUse" {...region}>
      <feFlood floodColor="rgb(128,128,128)" result="neutral" />
      {shown.map((d, i) => (
        <Fragment key={d.play}>
          <feImage
            href={images[i]!.bend} x={prims[i]!.x + atX} y={prims[i]!.y + atY} width={prims[i]!.width} height={prims[i]!.height}
            preserveAspectRatio="none" result={`map-${i}`}
          />
          <feComponentTransfer in={`map-${i}`} result={`dent-${i}`} ref={depthRef(d.play, which)}>
            <feFuncR type="linear" slope={d.full ? 1 : 0} intercept={d.full ? 0 : 0.5} />
            <feFuncG type="linear" slope={d.full ? 1 : 0} intercept={d.full ? 0 : 0.5} />
          </feComponentTransfer>
          {/* The dent's square laid over neutral, so it is neutral (adds nothing) outside its circle; then its offset is added to the
              running map. */}
          <feComposite in={`dent-${i}`} in2="neutral" operator="over" result={`full-${i}`} />
          <feComposite
            in={i === 0 ? 'neutral' : `sum-${i - 1}`} in2={`full-${i}`} operator="arithmetic" k1="0" k2="1" k3="1" k4="-0.5"
            result={`sum-${i}`}
          />
        </Fragment>
      ))}
      <feDisplacementMap
        in="SourceGraphic" in2={last >= 0 ? `sum-${last}` : 'neutral'} scale={DENT_SCALE} xChannelSelector="R" yChannelSelector="G"
      />
    </filter>
  );
  return (
    <div ref={host} className="dw-chair">
      {trusted ? (
        <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
          {bendFilter('words', 0, 0, { x: -DENT_SCALE, y: -DENT_SCALE, width: off.width + 2 * DENT_SCALE, height: off.height + 2 * DENT_SCALE })}
          {bendFilter('area', off.left, off.top, { x: -DENT_SCALE, y: -DENT_SCALE, width: off.w + 2 * DENT_SCALE, height: off.h + 2 * DENT_SCALE })}
        </svg>
      ) : null}
      {children}
      <div className="dw-chair-room" aria-hidden="true" />
      {/* The dents' shading, in two layers that each fill the content area: the shade (black with an alpha) and the light (white with an alpha),
          laid on the words plainly with no blend, each dent's image already corrected against the dents before it (steel-chair.css). */}
      <div ref={shading} className="dw-chair-dents dw-chair-shading" data-kb-effect-ink="" aria-hidden="true">
        {shown.map((d, i) => <div key={d.play} className="dw-chair-dent" data-play={d.play} style={shadeStyle(i)} />)}
      </div>
      <div ref={glows} className="dw-chair-glows dw-chair-shading" data-kb-effect-ink="" aria-hidden="true">
        {shown.map((d, i) => <div key={d.play} className="dw-chair-glow" data-play={d.play} style={lightStyle(i)} />)}
      </div>
      {puff && air ? <Puff key={puff.key} host={air} place={props.place} spout={puff.spout} done={() => setPuff((p) => (p?.key === puff.key ? null : p))} /> : null}
      {thrown ? createPortal(
        <div ref={layer} className="dw-chair-layer" data-dw-chair-drawing={drawing} aria-hidden="true">
          {chairs.filter((id) => live.some((p) => p.id === id)).map((id) => (
            <div key={reduced ? `${id}|bare` : id} className="dw-chair-group" data-play={id} ref={groupRef(id)}>
              {(reduced ? BARE : OPEN)[objectOf(id)].map((p) => (
                <div
                  key={p.name} className="dw-chair-piece" data-kind={p.kind}
                  style={{ width: p.width, height: p.height, left: p.left, top: p.top, ...(p.clip ? { clipPath: p.clip } : {}) }}
                />
              ))}
            </div>
          ))}
        </div>, thrown) : null}
    </div>
  );
}
