/**
 * The spray-on of one wall on one screen (docs/plans/2026-12-23-graffiti-spray-on-design.md; plan Task 1): which of its drawings are going on (arrival.ts), the frame loop that
 * takes them on one after another, the landing's first drawing, the can and its sound. Effect.tsx draws the wall with what `shown` says is on of each draw, and reads it through
 * `read` before every build of the wall, so a drawing that arrives is never painted whole before it starts.
 *
 * **Watched.** Drawings go on only while the frame is on the screen itself, no cover is shut over the post, the document is visible, draw mode is shut and motion is not reduced.
 * The moment one of those stops holding, what was queued is put up whole, and it is never taken back.
 *
 * **The landing** (`CardUi.entrance`). Under its cover the wall is not read, so the card's first drawing is not counted as seen; it is held off the wall until `opened`, and the
 * post's next landing is held until it is on. A wall read up to `FRESH_MS` after `opened` still has its first drawing arriving. Every way out of that lets the wall be whole and the
 * landings go: no `opened`, an empty wall, a wall nobody watches, or `FRESH_MS` with no wall to read.
 *
 * **What this page has shown.** The effect is remounted by a rewind, a takeover and the like, and its own memory goes with it. The ids it has put on are kept for the page too, so a
 * card's first drawing is not sprayed twice by a mount that finds its landing still `opened`.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { motionReduced } from '../../../../engine/ui/appearance.ts';
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import type { EffectProps } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { SurfaceAct } from '../../../../engine/ui/data/api.ts';
import { CANS, type Can } from '../graffiti.ts';
import { FRESH_MS, MOST_ARRIVING, NO_ARRIVALS, SPRAY_MS, finished, putUp, readWall, shareAt, type Arrivals } from './arrival.ts';
import { CAN_SHEET, canPosition, poseAt } from './can-sheet.ts';
import type { Nib } from './spray.ts';

/** The owner of every drawing of the reader's, whichever of their characters drew it: a comparison made on their own screen alone. */
const MINE = 'mine';
/** The ids of the drawings each page has had on a wall, by the backend it reads, which is one for the page. */
const shownBy = new WeakMap<object, Set<string>>();

/** Laying the group going on that takes longer than this is done every other frame (plan Task 1, "What it costs"). */
const LAY_MS = 6;

/** What the hook asks of the wall's painter: lay it as `shown` has it, paint it now, and say where the can is on a draw part way on. */
export interface SprayScreen {
  lay(): void;
  /** Says how many ms it spent drawing bitmaps again. */
  paint(): number;
  nib(id: string): Nib | null;
}

export interface SprayOptions {
  readonly acts: readonly SurfaceAct[] | null;
  readonly landing: EffectProps['landing'];
  /** A play's moment: nothing arrives in it but its own landing's drawing. */
  readonly moment: boolean;
  readonly covered: boolean;
  /** The reader is in draw mode on this wall. */
  readonly drawing: boolean;
  /** The reader's characters. */
  readonly mine: ReadonlySet<string>;
  /** The wall's box, `w` and `h` px: the can's pose is where its nozzle is in it. */
  readonly box: { readonly w: number; readonly h: number };
  readonly frame: RefObject<HTMLElement | null>;
  readonly holdLandings: (held: boolean) => void;
  readonly screen: RefObject<SprayScreen | null>;
}

export function useSpray(options: SprayOptions) {
  const { api, ui } = useKayfa();
  const sound = useSound();
  const latest = useRef({ ...options, api, ui, sound });
  latest.current = { ...options, api, ui, sound };

  /** The draw going on, for the root's mark and the can; the rest is in refs, since a frame renders nothing. */
  const [going, setGoing] = useState<string | null>(null);
  const canEl = useRef<HTMLDivElement | null>(null);
  const state = useRef({
    arrivals: NO_ARRIVALS as Arrivals,
    /** Under a covered landing: the draws held off the wall until it opens. */
    withheld: [] as readonly string[],
    /** The draw going on and the frame it started at. */
    front: null as { readonly id: string; readonly at: number } | null,
    share: 0,
    /** The last lay was slow, so the next frame is left out. */
    skip: false,
    /** Counts every change of what `shown` answers. */
    rev: 0,
    frame: 0,
    read: null as { readonly acts: readonly SurfaceAct[]; readonly covered: boolean } | null,
    phase: undefined as 'covered' | 'opened' | undefined,
    /** When the landing last stopped saying `opened`. */
    openedAt: null as number | null,
    /** The next read is the landing's: the first since `opened`. */
    landed: false,
    /** The landings are held, and for these drawings (null while the wall is still to be read). */
    holding: false,
    firsts: null as readonly string[] | null,
    timer: null as ReturnType<typeof setTimeout> | null,
    onScreen: true,
  });

  const shownIds = useCallback((): Set<string> => {
    let ids = shownBy.get(latest.current.api);
    if (!ids) shownBy.set(latest.current.api, (ids = new Set()));
    return ids;
  }, []);

  /** Whether a drawing could be watched going on, motion aside. */
  const inView = useCallback((): boolean => {
    const { covered, drawing } = latest.current;
    return state.current.onScreen && !covered && !drawing && document.visibilityState !== 'hidden';
  }, []);

  const release = useCallback((): void => {
    const s = state.current;
    if (s.timer) clearTimeout(s.timer);
    s.timer = null;
    s.firsts = null;
    if (!s.holding) return;
    s.holding = false;
    latest.current.holdLandings(false);
  }, []);

  const ring = useCallback((): void => {
    const { ui: instance, sound: play } = latest.current;
    /* An instance with no sounds has none to ask for. */
    if (instance.sounds) void play.play('graffiti.spray', { group: 'graffiti.spray', voices: MOST_ARRIVING });
  }, []);

  /** The can stands with its nozzle at the end of the paint, posed for where that is in the box, in the color of the line going on. Written to the element: no frame renders. */
  const place = useCallback((): void => {
    const el = canEl.current, front = state.current.front;
    if (!el) return;
    const nib = front ? latest.current.screen.current?.nib(front.id) ?? null : null;
    /* Nothing on to stand at the end of (whole, gone, or not started): out of sight with this paint, not left where it was until React renders. */
    if (!nib) { el.style.visibility = 'hidden'; return; }
    const { box } = latest.current;
    el.style.transform = `translate(${nib.x - CAN_SHEET.tip.x * CAN_SHEET.cell}px, ${nib.y - CAN_SHEET.tip.y * CAN_SHEET.cell}px)`;
    el.style.visibility = 'visible';
    const art = el.firstElementChild as HTMLElement | null;
    art?.style.setProperty('--kb-can-color', CANS[nib.can as Can]);
    art?.style.setProperty('--kb-can-pos', canPosition(poseAt(nib.x / box.w, nib.y / box.h)));
  }, []);

  /** After the queue changed: the landings go once the card's first drawings are on, and the can goes with the last drawing. */
  const settle = useCallback((): void => {
    const s = state.current;
    const { queue } = s.arrivals;
    if (s.holding && s.firsts && !s.firsts.some((id) => queue.includes(id))) release();
    if (queue.length > 0) return;
    if (s.frame) cancelAnimationFrame(s.frame);
    s.frame = 0;
    s.front = null;
    place();
    setGoing(null);
  }, [place, release]);

  /** Everything queued is put up, and painted. */
  const giveUp = useCallback((): void => {
    const s = state.current;
    const next = putUp(s.arrivals);
    if (next === s.arrivals) return;
    for (const id of s.arrivals.queue) shownIds().add(id);
    s.arrivals = next;
    s.rev += 1;
    settle();
    latest.current.screen.current?.paint();
  }, [settle, shownIds]);

  const begin = useCallback((id: string, at: number): void => {
    state.current.front = { id, at };
    state.current.share = 0;
    shownIds().add(id);
    setGoing(id);
    ring();
  }, [ring, shownIds]);

  const tick = useCallback((time: number): void => {
    const s = state.current;
    s.frame = 0;
    if (!inView() || motionReduced()) { giveUp(); return; }
    let id = s.arrivals.queue[0];
    if (id === undefined) return;
    if (s.skip && s.front?.id === id && time - s.front.at < SPRAY_MS) {
      s.skip = false;
      s.frame = requestAnimationFrame(tick);
      return;
    }
    if (s.front?.id !== id) begin(id, time);
    s.share = shareAt(time - s.front!.at);
    if (s.share >= 1) {
      s.arrivals = finished(s.arrivals, id);
      id = s.arrivals.queue[0];
      if (id !== undefined) begin(id, time);
      settle();
    }
    s.rev += 1;
    const from = performance.now();
    latest.current.screen.current?.lay();
    const laid = performance.now() - from;
    s.skip = laid + (latest.current.screen.current?.paint() ?? 0) > LAY_MS;
    place();
    if (s.arrivals.queue.length > 0) s.frame = requestAnimationFrame(tick);
  }, [begin, giveUp, inView, place, settle]);

  const run = useCallback((): void => {
    const s = state.current;
    if (!s.frame && s.arrivals.queue.length > 0) s.frame = requestAnimationFrame(tick);
  }, [tick]);

  /** Reads the wall's Acts as they are now, if they have not been read. A wall not yet read (null) is no empty wall: nothing is made of it. */
  const read = useCallback((): void => {
    const s = state.current;
    const { acts, landing, moment, mine } = latest.current;
    const covered = landing?.phase === 'covered';
    if (acts === null || (!s.landed && s.read?.acts === acts && s.read.covered === covered)) return;
    s.read = { acts, covered };
    /* A draw washed all off has no paint to spray. */
    const draws = acts.flatMap((a) => (a.kind === 'draw' && a.id !== undefined && a.share !== 0 ? [{ id: a.id, character: a.character !== null && mine.has(a.character) ? MINE : a.character }] : []));
    const was = s.arrivals;
    const first = was.seen === null;
    const page = shownIds();
    if (covered) {
      const withheld = draws.filter((d) => !was.seen?.has(d.id) && !(!moment && page.has(d.id))).map((d) => d.id);
      if (withheld.join() !== s.withheld.join()) { s.withheld = withheld; s.rev += 1; }
      return;
    }
    /* This read is of a card that just landed: the first of the wall, or the first since `opened`, and in time. */
    const arrivedNow = (first || s.landed) && (landing?.phase === 'opened' || (s.openedAt !== null && performance.now() - s.openedAt <= FRESH_MS));
    const landed = first && arrivedNow;
    s.landed = false;
    const view = inView();
    const reduced = motionReduced();
    /* In a moment only its own landing's drawing arrives: any other that is new is seen and no more. */
    const quiet = moment && !arrivedNow;
    let next = readWall(was, quiet ? draws.map((d) => (was.seen?.has(d.id) ? d : { ...d, character: MINE })) : draws, { watched: view && !reduced, landed, own: MINE });
    /* A mount that finds the landing still opened: what this page has begun is not sprayed again. */
    if (first && !moment) for (const id of next.queue) if (page.has(id)) next = finished(next, id);
    /* With motion off the drawing is up at once and its sound still plays, once for the read. */
    if (reduced && view && !quiet && (!first || landed) && draws.some((d) => !was.seen?.has(d.id) && d.character !== MINE && !(first && !moment && page.has(d.id)))) ring();
    for (const d of draws) if (!next.queue.includes(d.id)) page.add(d.id);
    if (next !== was || s.withheld.length > 0) s.rev += 1;
    s.arrivals = next;
    s.withheld = [];
    if (s.holding && s.firsts === null) {
      if (s.timer) clearTimeout(s.timer);
      s.timer = null;
      s.firsts = next.queue;
    } else if (!s.holding && landed && next.queue.length > 0) {
      s.holding = true;
      s.firsts = next.queue;
      latest.current.holdLandings(true);
    }
    settle();
    run();
  }, [inView, ring, run, settle, shownIds]);

  /* The landing, then the wall: in the commit that says `opened` the post's next landing is held, and the wall is read before it is painted. */
  const phase = options.landing?.phase;
  const { acts } = options;
  useLayoutEffect(() => {
    const s = state.current;
    const was = s.phase;
    s.phase = phase;
    if (was === 'opened' && phase !== 'opened') s.openedAt = performance.now();
    if (phase === 'opened' && was !== 'opened') {
      release();
      s.landed = true;
      s.holding = true;
      latest.current.holdLandings(true);
      s.timer = setTimeout(() => { s.timer = null; if (s.firsts === null) release(); }, FRESH_MS);
    }
    if (was === 'covered' && phase === undefined) {
      /* No `opened`: everything is up, and a wall read now sprays nothing. */
      const all = latest.current.acts;
      if (all !== null) {
        const seen = new Set([...(s.arrivals.seen ?? []), ...s.withheld]);
        for (const a of all) if (a.kind === 'draw' && a.id !== undefined) seen.add(a.id);
        s.arrivals = { seen, queue: [] };
        s.read = { acts: all, covered: false };
      }
      s.withheld = [];
      s.rev += 1;
      release();
      settle();
      latest.current.screen.current?.paint();
    }
    const before = s.rev;
    read();
    /* A landing that moved with no change of Acts has no other paint coming: what it put up, or withheld, is painted here. */
    if (s.rev !== before) latest.current.screen.current?.paint();
  }, [acts, phase, read, release, settle]);

  /* A cover shut over the post, or draw mode opened on it, ends what was going on. */
  const { covered, drawing } = options;
  useLayoutEffect(() => { if (covered || drawing) giveUp(); }, [covered, drawing, giveUp]);

  /* The frame on the screen itself (the effect's `near` takes in a screen around it), and the document shown. */
  useEffect(() => {
    const el = options.frame.current;
    const s = state.current;
    const hidden = (): void => { if (document.visibilityState === 'hidden') giveUp(); };
    document.addEventListener('visibilitychange', hidden);
    let watch: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver === 'function') {
      watch = new IntersectionObserver((entries) => {
        s.onScreen = entries.some((e) => e.isIntersecting);
        if (!s.onScreen) giveUp();
      });
      watch.observe(el);
    }
    return () => { document.removeEventListener('visibilitychange', hidden); watch?.disconnect(); };
  }, [options.frame, giveUp]);

  /* A mount undone (StrictMode's too) stops the loop and the timer, and the next one reads and holds afresh. The engine lets the landings go itself. */
  useLayoutEffect(() => () => {
    const s = state.current;
    if (s.frame) cancelAnimationFrame(s.frame);
    if (s.timer) clearTimeout(s.timer);
    s.frame = 0;
    s.timer = null;
    s.holding = false;
    s.phase = undefined;
    s.read = null;
  }, []);

  /** The share of each draw that is on, by its id (a draw not named is whole), and a number that changes whenever that does. */
  const shown = useCallback((): { readonly shown: ReadonlyMap<string, number>; readonly rev: number } => {
    const s = state.current;
    const out = new Map<string, number>();
    for (const id of s.withheld) out.set(id, 0);
    for (const id of s.arrivals.queue) out.set(id, s.front?.id === id ? s.share : 0);
    return { shown: out, rev: s.rev };
  }, []);

  /** The can's element, placed as soon as it is there. */
  const can = useCallback((el: HTMLDivElement | null): void => { canEl.current = el; place(); }, [place]);

  return { going, can, read, shown };
}
