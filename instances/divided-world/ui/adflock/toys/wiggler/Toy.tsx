/**
 * The Wiggler toy (docs/plans/2026-12-19-adflock-toys-plan.md, Task 7; design section 5.1): a stage, its floor, and the owner's Wiggler walking it, drawn from the sprite sheet by background position at
 * 2x. The model (model.ts) says what he looks like at a time and where his body stands on his folded path; this file draws it, runs the clock, plays the sounds and, at the end, hands his flight to the effect.
 *
 * The clock. One `requestAnimationFrame` loop per toy, which stops when the toy unmounts, when he is launched, and never starts in a version's still. Each frame (and each press or release) calls `tick`, which reads the model
 * at `performance.now()`, advances his walk (`walkOf` his mood, a step faster for each pink segment, and `CHARGE` while charging), and plays the sound of each phase he has entered: the growl at the turn, the stomping loop through the
 * charge (stopped at the launch and on unmount), the whoosh at the launch and, `LANDING_MS` later, the can-settle take that is his landing out of sight (a timer the toy clears if it goes first).
 *
 * The breakout (#2122). The model's charge ends on its clock, but he breaks out only at a wall: from the charge's end he charges on, past the other wall, to the wall on the side of the stage with more of the screen beside it
 * (`roomier`, chosen once), and leaves through it the way he is going, rightward through the right wall and leftward through the left. Out of view no frame runs, so at the charge's end he breaks out at once at that wall.
 *
 * The stage. The floor is the stage's width less the head's; the body stands where `placesOf(s, floor)` puts it, on the model's path (`fold`). Each segment is a button (`aria-label` "Wiggler segment k of 4", `aria-pressed` its toggle), pressed by a pointer down or Space or
 * Enter down and released by the pointer up or the key up; a pointer cancel, a lost pointer capture and a blur cancel the press (the press captures its pointer, so a segment that walks out from under a still cursor stays held), so nothing leaves a segment held. While charging the stage shakes by a 2 px jitter.
 * At the launch he leaves through `props.launch` (the effect's air layer, which flies what he is handed), and his flower, the calm head's top ten rows, falls to the floor and stays.
 *
 * Reduced motion. He stands on one frame at the floor's middle and does not walk, shake or pulse; his colors still change as the model says; when he is launched he is removed with no flight (`launch` is not called); the
 * sounds are the same. A version's still draws him at the middle and runs no clock.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useSound } from '../../../../../../engine/ui/audio/sound.ts';
import type { Toy } from '../../ads.ts';
import { squeakRate } from '../../sounds.ts';
import { seeded } from '../../../seeded.ts';
import type { ToyProps } from '../types.ts';
import { ANNOYED_HEAD, CALM_HEADS, FEET_H, FEET_W, FEET_Y, FLOWER, LEGS, SILHOUETTE, LIT_HEAD, MAD_HEAD, SEGMENT_BOX, SHEET_URL, feetBox, type Box } from './sprites.ts';
import { ANNOYED_MS, CHARGE, CHARGE_MS, SEGMENTS, SPACING, TURNING_MS, TURN_STEP_MS, fold, look, press, release, wallBetween, walkOf, wiggler, type Color, type Fold, type Look, type Wiggler } from './model.ts';
import './wiggler.css';

/** The sheet is drawn at 2x. */
const Z = 2;
/** The widest head, px at 2x: the floor is the stage's width less this, so every part stays on the stage. */
const HEAD_W = 23 * Z;
/** A segment's width, px at 2x (each color's box is 12 columns), and half of what the widest head is wider: how far right of a head-wide part's left edge a segment's left edge stands when the two share a middle. */
const SEG_W = SEGMENT_BOX.yellow[2] * Z;
const GAP = (HEAD_W - SEG_W) / 2;
/** The floor's height, px. */
const FLOOR_H = 12;
/** How far a leg's top reaches into the part standing on it, px: the body's bottom stands this far under the leg's top, so the leg touches the body. */
const OVERLAP = 2;
/** The jitter of the stage while he charges, px, and how far his walk goes for each frame of his feet, px. */
const SHAKE = 2;
const FOOT_PX = 6;
/**
 * The jiggle: part k (the head is 0) stands where the legs would have put it `k * LAG_PX` px of walk ago, half a frame of the feet for each place down the body, so a rise of the legs travels down the body as a small wave. The part stands at the
 * lower of that and where its legs put it now, so the delay can only ever let it down, never hold it above a leg that has already come up under it.
 */
const LAG_PX = FOOT_PX / 2;
/** How often the calm head's two frames change, ms. */
const HEAD_FRAME_MS = 250;

const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** One part of the picture: its sheet box, where it stands on the stage (left, and bottom over the stage's floor), and which way it faces. */
interface Part { readonly key: string; readonly box: Box; readonly left: number; readonly bottom: number; /** The way it walks: 1 right, -1 left (the model's `facing`); the sheet's art faces left, which `ART_FACES` turns into the flip. */ readonly facing: 1 | -1; readonly pulse: boolean; readonly z: number; /** The sheet columns of its box that are drawn, when not all of them (the feet, when a leg has no body over it). */ readonly clip?: readonly [number, number] | undefined }

function headBoxOf(l: Look, now: number, reduced: boolean): Box {
  if (l.head === 'annoyed') return ANNOYED_HEAD;
  if (l.head === 'mad') return l.pulsing.includes(0) ? LIT_HEAD : MAD_HEAD;
  return CALM_HEADS[reduced ? 0 : Math.floor(now / HEAD_FRAME_MS) % 2]!;
}

/** The feet's frame after `d` px of walk (any `d`, a delayed one may be before the start). */
const frameAt = (d: number): number => { const n = FEET_Y.length; return ((Math.floor(d / FOOT_PX) % n) + n) % n; };

/** What `contactBottoms` needs of a body part: its box, where its left edge stands on the stage and the way it faces (the model's `facing`). */
interface Stand { readonly box: Box; readonly left: number; readonly facing: 1 | -1 }

/**
 * Where each part stands over the floor so that every leg under it reaches the body. The feet at `feetLeft` show frame `frame`, flipped as they are drawn when `facing` is 1.
 * First by span: a part stands `OVERLAP` under the lowest top of the legs whose columns lie under its box, so the leg that is up (a lifted foot, or the hop of the whole body) lifts the parts that stand over only it, and a part over a leg that is
 * down stands on that. A part with no leg under it takes the level of the nearest part that has one (the nearer the head if two are as near), so no gap opens in the body.
 * Then, when `byPixel` (the legs as they are now), by pixel: a segment is a circle and the head has a snout, so a leg under a part's edge can still find no art over it. For each leg that has any part's art over it and that no part's art reaches, the part that needs the least
 * lowering is lowered to reach it (`SILHOUETTE` says where its art ends in the leg's columns). Lowering only ever helps another leg, so one pass over the legs holds for all.
 * `over` says, for each leg of the frame in the sheet's order, whether any part's art is over it at all: the feet are wider than a body bunched at a wall, and a leg with nothing over it is not drawn (`partsOf` clips it). Without `byPixel` the pixel pass is not run, and `over` is all false.
 */
function contactBottoms(frame: number, parts: readonly Stand[], feetLeft: number, facing: 1 | -1, byPixel: boolean): { readonly bottoms: number[]; readonly over: boolean[] } {
  const at = Math.round(feetLeft);
  const legs = LEGS[frame]!.map((g) => {
    /* The sheet's art faces left; walking right flips the feet, which turns a leg's columns about the box's middle. */
    const x = facing === 1 ? FEET_W - g.x - g.w : g.x;
    return { x0: at + x * Z, x1: at + (x + g.w) * Z, top: FLOOR_H + (FEET_H - g.top) * Z };
  });
  const span = parts.map((p) => [Math.round(p.left), Math.round(p.left) + p.box[2] * Z] as const);
  const own = span.map(([from, to]): number | null => {
    const under = legs.filter((g) => g.x0 < to && g.x1 > from);
    return under.length > 0 ? Math.min(...under.map((g) => g.top)) - OVERLAP : null;
  });
  /* Where a part stands when no part has a leg under it at all (never in a walk, whose feet are centered on a body that fills the middle; a body spread wide enough can do it): as if on the lowest leg top of the frame. */
  const bare = Math.min(...legs.map((g) => g.top)) - OVERLAP;
  const bottoms = own.map((v, k) => {
    for (let d = 0; v === null && d < own.length; d++) v = own[k - d] ?? own[k + d] ?? null;
    return v ?? bare;
  });
  /* How far above its bottom edge part `k`'s art ends in the columns of a leg, in px (null: no art over the leg). */
  const reach = (k: number, g: { x0: number; x1: number }): number | null => {
    const p = parts[k]!, w = p.box[2], left = span[k]![0], art = SILHOUETTE[`${p.box[0]},${p.box[1]}`]!;
    let best: number | null = null;
    for (let i = 0; i < w; i++) {
      const x = left + (p.facing === 1 ? w - 1 - i : i) * Z;
      if (art[i]! >= 0 && x < g.x1 && x + Z > g.x0 && (best === null || art[i]! * Z < best)) best = art[i]! * Z;
    }
    return best;
  };
  const over = legs.map((): boolean => false);
  /* The lag only reads the bottoms from the spans: the pixel pass, and which legs have art over them, is for the frame as it is now. */
  if (!byPixel) return { bottoms, over };
  for (const [i, g] of legs.entries()) {
    const ends = parts.map((_, k) => { const r = reach(k, g); return r === null ? null : bottoms[k]! + r; });
    const lowest = Math.min(...ends.map((e) => e ?? Infinity));
    over[i] = lowest !== Infinity;
    /* The leg's top row is [top - Z, top): the art's lowest pixel is in that row or the one directly above it, or lower. */
    if (lowest === Infinity || lowest < g.top + Z) continue;
    let pick = -1;
    ends.forEach((e, k) => { if (e !== null && (pick < 0 || e < ends[pick]!)) pick = k; });
    bottoms[pick] = bottoms[pick]! - (ends[pick]! - (g.top - Z));
  }
  return { bottoms, over };
}

/**
 * Where the five parts stand on a floor `floor` px long after `s` px of walk: each part's left edge, and the way it faces. The head's left edge is its point on the path, `fold(s)`, as the model's `bodyAt` has it. A segment stands by its
 * middle: segment k's middle is where a head-wide part's would be at `fold(s - k * SPACING - GAP)`, so it trails the head's middle by `k * SPACING + GAP` px of path, and its outer edge trails the widest head's back edge by `k * SPACING` px
 * whichever way he walks (a narrower head, drawn from its left edge, shows 2 px more of the first segment walking left): the body walking left is the body walking right in a mirror. (Read as left edges, as `bodyAt` gives them, a segment walking left would stand `k * SPACING` px ahead of the head's left edge, inside the head,
 * which is wider than that and drawn over it: the first segment was hidden whole, the owner's "only 3 body segments when going to the left".) A middle on the path does not jump when its sprite turns at a wall.
 */
export function placesOf(s: number, floor: number): readonly Fold[] {
  return Array.from({ length: SEGMENTS + 1 }, (_, k): Fold => {
    if (k === 0) return fold(s, floor);
    const at = fold(s - k * SPACING - GAP, floor);
    return { x: at.x + GAP, facing: at.facing };
  });
}

/**
 * The body's parts, from the head's box and look, where `placesOf` puts the five, and the walk `s` the feet's frame and the jiggle follow: the segments, the head, the feet under them. Each part's bottom is where the legs under it put it
 * (`contactBottoms`) and, below the head, no higher than where the legs put it `LAG_PX` earlier for each place down the body. Reduced motion and a still stand on frame 0 with no delay, whatever `s`.
 */
export function partsOf(body: readonly Fold[], l: Look, head: Box, s: number, reduced: boolean): readonly Part[] {
  const pulse = (p: number): boolean => !reduced && l.pulsing.includes(p);
  const boxes: Box[] = [head, ...Array.from({ length: SEGMENTS }, (_, i) => SEGMENT_BOX[l.segments[i]!])];
  /* The feet are centered on the body as drawn: from the leftmost edge of any part to the rightmost, whichever way he faces and however he is folded at a wall. */
  const mid = (Math.min(...boxes.map((_, k) => body[k]!.x)) + Math.max(...boxes.map((b, k) => body[k]!.x + b[2] * Z))) / 2;
  const feetLeft = mid - (FEET_W * Z) / 2;
  const stands = boxes.map((box, k): Stand => ({ box, left: body[k]!.x, facing: body[k]!.facing }));
  const walked = Math.abs(s);
  const frame = reduced ? 0 : frameAt(walked);
  const { bottoms: now, over } = contactBottoms(frame, stands, feetLeft, body[0]!.facing, true);
  /* The head (k = 0) has no delay: its lagged bottom is the frame as it is now, which the pixel pass can only have lowered. */
  const bottoms = now.map((b, k) => (reduced || k === 0 ? b : Math.min(b, contactBottoms(frameAt(walked - k * LAG_PX), stands, feetLeft, body[0]!.facing, false).bottoms[k]!)));
  const parts: Part[] = [];
  /* In the order a keyboard meets them (segment 1 to 4); each is drawn over the one behind it by its level: the head over the first segment, that over the second, and the feet under all. */
  for (let k = 1; k <= SEGMENTS; k++) parts.push({ key: `s${k}`, box: boxes[k]!, left: body[k]!.x, bottom: bottoms[k]!, facing: body[k]!.facing, pulse: pulse(k), z: SEGMENTS + 1 - k });
  /* A leg with no body over it is not drawn: the feet are clipped, in the art's own columns (so the flip does not swap the sides), to the outermost legs that have some. The clip is only on a side that loses a leg. */
  const first = over.indexOf(true), last = over.lastIndexOf(true);
  const clip: readonly [number, number] | undefined = first < 0 || (first === 0 && last === over.length - 1) ? undefined : [first > 0 ? LEGS[frame]![first]!.x : 0, last < over.length - 1 ? LEGS[frame]![last]!.x + LEGS[frame]![last]!.w : FEET_W];
  parts.unshift({ key: 'feet', box: feetBox(frame), clip, left: feetLeft, bottom: FLOOR_H, facing: body[0]!.facing, pulse: false, z: 0 });
  parts.push({ key: 'head', box: head, left: body[0]!.x, bottom: bottoms[0]!, facing: body[0]!.facing, pulse: pulse(0), z: SEGMENTS + 1 });
  return parts;
}

/** `ART_FACES`, the way the sheet's sprites face: LEFT (-1). The model's `facing` is the way he walks (1 right, -1 left), so a part is flipped by `facing * ART_FACES`: walking right flips the art (-1), walking left leaves it (1). It is read where a part is drawn, not as the file loads. */
const sprite = (p: Part, dx = 0, dy = 0): CSSProperties => ({
  left: p.left - dx, bottom: p.bottom - dy, width: p.box[2] * Z, height: p.box[3] * Z, backgroundPosition: `${-p.box[0] * Z}px ${-p.box[1] * Z}px`,
  zIndex: p.z, ['--dw-wig-flip' as string]: p.facing * -1 /* ART_FACES */,
  ...(p.clip ? { clipPath: `inset(0 ${(p.box[2] - p.clip[1]) * Z}px 0 ${p.clip[0] * Z}px)` } : {}),
} as CSSProperties);

const SHEET = `url(${SHEET_URL})`;

/**
 * The side he breaks out by: 1 the right, -1 the left, whichever has more of the screen beside the stage, so more of his flight is seen (the owner on #2122: "check which side of the window has more empty space on it and pick that
 * one ... especially on a smaller screen"); the right when they are even.
 */
function roomier(el: HTMLElement | null): 1 | -1 {
  if (!el) return 1;
  const r = el.getBoundingClientRect();
  return window.innerWidth - r.right >= r.left ? 1 : -1;
}

/** What he is handed to the effect to fly at the launch: the box his body fills on the page, and the body drawn as it stands, in a box of that size. */
function flightOf(el: HTMLElement, parts: readonly Part[]): [DOMRect, ReactNode] {
  const left = Math.min(...parts.map((p) => p.left)), bottom = Math.min(...parts.map((p) => p.bottom));
  const right = Math.max(...parts.map((p) => p.left + p.box[2] * Z)), top = Math.max(...parts.map((p) => p.bottom + p.box[3] * Z));
  const width = right - left, height = top - bottom;
  const r = el.getBoundingClientRect();
  /* The parts stand in the stage's padding box: inside its border. */
  const x = r.left + el.clientLeft + left, y = r.bottom - (r.height - el.clientHeight - el.clientTop) - top;
  const from = { x, y, left: x, top: y, right: x + width, bottom: y + height, width, height, toJSON: () => ({}) } as DOMRect;
  const draw = (
    <div className="dw-wig-flight" style={{ position: 'relative', width, height, ['--dw-wig-sheet' as string]: SHEET } as CSSProperties}>
      {parts.map((p) => <div key={p.key} className="dw-wig-part" aria-hidden="true" style={sprite(p, left, bottom)} />)}
    </div>
  );
  return [from, draw];
}

/** What a frame shows. */
interface Snap {
  readonly look: Look;
  readonly on: readonly boolean[];
  readonly parts: readonly Part[];
  readonly shake: { readonly x: number; readonly y: number };
  /** Set once he is launched: where his flower stands, and how far it falls. */
  readonly flower: { readonly x: number; readonly fall: number } | null;
}

export default function WigglerToy({ reduced, random, still, launch }: ToyProps<Extract<Toy, { kind: 'wiggler' }>>) {
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const stage = useRef<HTMLDivElement>(null);
  const w = useRef<Wiggler>(wiggler());
  const along = useRef(0);
  /** The wall he breaks out by, chosen at the charge's end; and whether the frame loop runs now. */
  const side = useRef<1 | -1 | null>(null);
  const looping = useRef(false);
  const last = useRef<number | null>(null);
  const rank = useRef(0);
  const stomp = useRef<{ stop(ms?: number): void } | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const shaker = useRef<(() => number) | null>(null);
  const refocus = useRef(false);
  const gone = useRef(false);
  const unmounted = useRef(false);
  const id = useId();
  const latest = useRef({ reduced, random, still, launch });
  latest.current = { reduced, random, still, launch };
  const [snap, setSnap] = useState<Snap>(() => ({ look: look(w.current, 0), on: [false, false, false, false], parts: [], shake: { x: 0, y: 0 }, flower: null }));

  /** Reads him at `now` after `dt` seconds, plays the sound of a phase he has entered, and draws the frame. */
  const tick = useCallback((now: number, dt: number): void => {
    if (gone.current || unmounted.current) return;
    const { reduced, still: held, random: rand, launch: fly } = latest.current;
    /* The shake has a generator of its own, seeded from one draw of the screen's random when it first shakes, so no later draw of anyone's moves with the frame rate. */
    const shakeOf = (r: () => number): { x: number; y: number } => {
      const own = (shaker.current ??= seeded(String(r())));
      return { x: (own() * 2 - 1) * SHAKE, y: (own() * 2 - 1) * SHAKE };
    };
    /* A version's still stands as reduced motion does: one frame at the middle of the floor. */
    const calmed = reduced || held;
    const el = stage.current;
    const floor = Math.max(0, (el?.clientWidth ?? 0) - HEAD_W);
    const model = w.current;
    const l = look(model, now);
    /* Past the charge's time he charges on to the wall he leaves by, and is out once he meets it; with no frame to run him there, or no floor to run, at once. A still and reduced motion are out on time, where they stand. */
    const over = l.phase === 'launched';
    const way = over ? (side.current ??= roomier(el)) : 1;
    let out = over && (calmed || !(floor > 0));
    if (!calmed && !out) {
      const from = along.current, step = dt * (l.phase === 'charging' || over ? CHARGE : walkOf(model));
      const at = over ? wallBetween(from, looping.current ? from + step : Infinity, floor, way) : null;
      out = at !== null;
      along.current = at ?? from + step;
    }
    const phase = over && !out ? 'charging' : l.phase;
    const s = calmed ? floor / 2 : along.current;
    /* At the wall he leaves by the head stands on the turn, where the path already faces back: it faces the way he is going. */
    const body = placesOf(s, floor).map((p, k) => (k === 0 && out && !calmed ? { ...p, facing: way } : p));
    const head = headBoxOf(l, now, calmed);
    const parts = partsOf(body, l, head, s, calmed);
    const now1 = ({ calm: 0, turning: 1, charging: 2, launched: 3 } as const)[phase];
    const before = rank.current;
    rank.current = Math.max(before, now1);
    if (before < 1 && now1 >= 1) void soundRef.current.play('adflock.growl');
    if (before < 2 && now1 === 2) { const loop = soundRef.current.loop('adflock.stomp', { id: `adflock-wiggler-stomp-${id}` }); loop.setGain(1); stomp.current = loop; }
    let flower: Snap['flower'] = null;
    if (before < 3 && now1 === 3) {
      gone.current = true;
      stomp.current?.stop(60);
      stomp.current = null;
      void soundRef.current.play('adflock.whoosh');
      refocus.current = el !== null && el.contains(document.activeElement);
      flower = { x: body[0]!.x, fall: parts.find((p) => p.key === 'head')!.bottom + CALM_HEADS[0]![3] * Z - FLOWER[3] * Z - FLOOR_H };
      /* The effect owns what follows the launch (the flight, and the landing out of sight, which it plays whatever becomes of this window); under reduced motion it is told there is no flight. */
      if (fly && el) { const [from, draw] = flightOf(el, parts); fly(from, calmed ? null : draw, way); }
    }
    setSnap({ look: l, on: model.rest.map((c) => c === 'pink'), parts: flower ? [] : parts, shake: phase === 'charging' && !calmed ? shakeOf(rand) : { x: 0, y: 0 }, flower });
  }, [id]);

  /* Measure once drawn, so the first picture stands on the real floor. */
  useLayoutEffect(() => { tick(clock(), 0); }, [tick]);

  /* Whether the stage is on screen (an IntersectionObserver on it; off screen until it first reports, and a page without one counts it in view, as the music windows do). */
  const animated = !reduced && !still;
  const [inView, setInView] = useState(() => typeof IntersectionObserver !== 'function');
  useEffect(() => {
    const el = stage.current;
    if (!animated || !el || typeof IntersectionObserver !== 'function') return;
    const watch = new IntersectionObserver((seen) => { const r = seen[seen.length - 1]; if (r) setInView(r.isIntersecting); });
    watch.observe(el);
    return () => watch.disconnect();
  }, [animated]);

  /* The clock: one frame loop for this toy, only while he walks (motion allowed, not a still) and the stage is in view; it ends with the toy and when he is launched. Under reduced motion, in a still and out of view
     nothing is drawn each frame: the changes of time (the turn's parts, the charge, the launch, the head's calm) are timers keyed off the model's times (`later`). */
  useEffect(() => {
    if (!animated || !inView) return;
    let raf = 0;
    looping.current = true;
    last.current = clock();
    const frame = (): void => {
      const now = clock();
      const dt = Math.max(0, (now - (last.current ?? now)) / 1000);
      last.current = now;
      tick(now, dt);
      if (!gone.current && !unmounted.current) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    /* When the loop stops (out of view) a run to the wall past the charge's time has no frame to finish it: one tick, with no frame to come, takes him to his wall at once. A timer, so that an unmount clears it unrun. */
    return () => {
      looping.current = false;
      cancelAnimationFrame(raf);
      const t = setTimeout(() => { timers.current.delete(t); tick(clock(), 0); }, 0);
      timers.current.add(t);
    };
  }, [animated, inView, tick]);

  /** A tick at `at` (the model's time), for the changes that happen with no frame to see them. */
  const later = useCallback((at: number): void => {
    const t = setTimeout(() => { timers.current.delete(t); tick(clock(), 0); }, Math.max(0, at - clock()));
    timers.current.add(t);
  }, [tick]);

  /* The toy goes: the stomping stops and every timer is cleared (the landing is the effect's, and plays on). */
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      stomp.current?.stop(60);
      stomp.current = null;
      for (const t of timers.current) clearTimeout(t);
      timers.current.clear();
    };
  }, []);

  /* Focus that was on a segment when he launched (the buttons go with him) moves to the stage, so a keyboard reader is not dropped to the page's top. */
  useLayoutEffect(() => {
    if (snap.flower && refocus.current) { refocus.current = false; stage.current?.focus({ preventScroll: true }); }
  }, [snap.flower]);

  const input = (k: number, to: 'down' | 'up' | 'cancel'): void => {
    if (still || gone.current || unmounted.current) return;
    const now = clock();
    const was = w.current;
    if (to === 'down') {
      const pink = was.rest.filter((c) => c === 'pink').length;
      const next = press(was, k, now);
      if (next === was) return;
      w.current = next;
      void soundRef.current.play('adflock.squeak', { rate: squeakRate(pink) });
    } else {
      /* An event of a segment that is not the one held is not its press to end: another's blur, key up or pointer leaving does nothing. */
      if (was.held !== k) return;
      const next = release(was, to === 'up' ? k : -1, now);
      if (next === was) return;
      w.current = next;
      later(now + ANNOYED_MS);
      if (next.madAt !== null) for (const t of [...Array.from({ length: SEGMENTS }, (_, p) => (p + 1) * TURN_STEP_MS), TURNING_MS, TURNING_MS + CHARGE_MS]) later(next.madAt + t);
    }
    tick(now, 0);
  };
  /* A held segment walks out from under a still cursor: the press captures its pointer, so leaving the segment does not end it; where capture is missing or failed, leaving the segment ends the press as it did. jsdom and old engines lack the call, or throw on a pointer that is gone. */
  const capture = (e: ReactPointerEvent<HTMLElement>): void => { try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* the press is still a press */ } };
  const key = (e: ReactKeyboardEvent): boolean => e.key === ' ' || e.key === 'Enter';

  const shaken = snap.shake.x !== 0 || snap.shake.y !== 0;
  return (
    <div ref={stage} className="dw-ad-stage dw-wig-stage" role="group" aria-label="Wiggler" tabIndex={-1} style={{ ['--dw-wig-sheet' as string]: SHEET, ...(shaken ? { transform: `translate(${snap.shake.x}px, ${snap.shake.y}px)` } : {}) } as CSSProperties}>
      <div className="dw-wig-floor" aria-hidden="true" />
      {snap.parts.map((p) => {
        const k = /^s(\d)$/.exec(p.key)?.[1];
        const className = `dw-wig-part${p.pulse ? ' dw-wig-pulse' : ''}`;
        if (k === undefined) return <div key={p.key} className={className} aria-hidden="true" style={sprite(p)} />;
        const i = Number(k) - 1;
        return (
          <button key={p.key} type="button" className={className} aria-label={`Wiggler segment ${k} of ${SEGMENTS}`} aria-pressed={snap.on[i] === true} disabled={still}
            style={sprite(p)}
            onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; capture(e); input(i, 'down'); }}
            onPointerUp={() => input(i, 'up')} onPointerLeave={(e) => { if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) input(i, 'cancel'); }} onPointerCancel={() => input(i, 'cancel')} onLostPointerCapture={() => input(i, 'cancel')} onBlur={() => input(i, 'cancel')}
            onKeyDown={(e) => { if (!key(e)) return; e.preventDefault(); /* Space would scroll the page; a held key repeats and presses once. */ if (!e.repeat) input(i, 'down'); }} onKeyUp={(e) => { if (key(e)) input(i, 'up'); }} />
        );
      })}
      {snap.flower
        ? <div className={`dw-wig-part${reduced ? '' : ' dw-wig-flower'}`} aria-hidden="true" data-wig-flower="" style={{ ...sprite({ key: 'flower', box: FLOWER, left: snap.flower.x, bottom: FLOOR_H, facing: -1, /* the way the art faces, so it is drawn as the sheet has it */ pulse: false, z: 0 }), ['--dw-wig-fall' as string]: `${snap.flower.fall}px` } as CSSProperties} />
        : null}
    </div>
  );
}
