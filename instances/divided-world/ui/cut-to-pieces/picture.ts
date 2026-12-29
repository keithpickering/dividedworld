/**
 * The picture in Cut to Pieces' pieces (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4): made while the post is within a screen of the window and let go farther, and again when the post's words or elements change.
 *
 * What it costs at 6x CPU: `stillOf` 79 ms, all 48 copies 519 ms, `facesOf` 151 ms, and 48 copies laid out at once 1,200 to 1,500 ms. So the copies go in over several frames, about 8 ms of work in each and one copy at
 * least, each contained (cut-to-pieces.css) so that one going in does not lay the others out, and the words are read off the row in a frame of their own after.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { LOADING_MARK } from '../../../../engine/ui/cards/settling.ts';
import { OVER_THE_SET } from '../row-copy.ts';
import { facesOf } from './faces.ts';
import { flatten } from './flat.ts';
import { padOf } from './puzzle.ts';
import { stillOf, type Still } from './still.ts';
import type { Face } from './words.ts';

/** The work a frame is given, ms. */
const BUDGET_MS = 8;
/** The longest the picture waits for the row's effects to load, and how often it looks. */
const WAIT_MS = 1500, LOOK_MS = 100;
/** A frame that does not come (a page not shown) is not waited on longer than this. */
const LATE_MS = 100;
/** The least between two pictures made for a change in the post. */
const APART_MS = 2000;

export interface How { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number }

const BLANK: Face = { reads: [], shows: [], covered: false, panel: false };

/** `then` at the next frame, or after `LATE_MS` without one; returns the way to call it off. */
function soon(then: () => void): () => void {
  let frame = 0;
  const off = () => { cancelAnimationFrame(frame); clearTimeout(late); };
  const run = () => { off(); then(); };
  const late = setTimeout(run, LATE_MS);
  frame = requestAnimationFrame(run);
  return off;
}

/**
 * `row`: the live row. `board`: what holds the pieces. `busy`: true while a piece is being dragged, when nothing is made. `made` is true once every piece has its copy (or the picture cannot be made). `faces` gives
 * what each piece shows, and reads it there and then where it has not been read yet, so nothing is ever said of fewer pieces than there are.
 * `making` is true from the moment a picture is wanted to the moment it is made, and `madeAt` is when the last one was: a picture begun is finished, whatever the post does meanwhile, or a post that is reacted to again and
 * again would never be cut on a slow device.
 */
export function usePicture({ row, board, how, near, gen, busy }: { readonly row: () => HTMLElement | null; readonly board: RefObject<HTMLElement | null>; readonly how: How | null; readonly near: boolean; readonly gen: number; readonly busy: RefObject<boolean> }) {
  const key = how && near ? `${how.wide} ${how.tall} ${how.cols} ${how.rows} ${gen}` : null;
  const [madeFor, setMade] = useState<string | null>(null);
  const read = useRef<readonly Face[] | null>(null);
  const latest = useRef(how);
  const making = useRef(false);
  const madeAt = useRef(-Infinity);
  latest.current = how;

  const faces = useCallback((): readonly Face[] => {
    const h = latest.current;
    const el = row();
    const count = h ? h.cols * h.rows : 0;
    if (read.current?.length === count) return read.current;
    try {
      if (h && el) return (read.current = facesOf(el, h));
    } catch { /* what cannot be read is blank */ }
    return (read.current = Array.from({ length: count }, () => BLANK));
  }, []);

  useEffect(() => {
    const h = latest.current;
    const el = row();
    if (key === null || !h || !el) return;
    read.current = null;
    making.current = true;
    let off = () => {};
    let waited = 0;
    const later = (run: () => void) => { off = soon(run); };
    /* On the board while the copies go in, so that whatever waits for a page to load (the a11y sweep, the e2e flows) waits for the last of them. `loaded` looks for the same mark in the row, so it is gone before that looks. */
    const mark = (on: boolean) => { board.current?.toggleAttribute(LOADING_MARK, on); };
    const done = () => {
      mark(false);
      making.current = false;
      madeAt.current = performance.now();
      setMade(key);
      later(() => { faces(); });
    };
    const make = () => {
      if (busy.current) return later(make);
      mark(true);
      let still: Still;
      try {
        still = stillOf(el, { ...h, pad: padOf({ w: h.wide / h.cols, h: h.tall / h.rows }) });
      } catch {
        return done(); /* the pieces still lie, click and solve, with nothing on them */
      }
      let n = 0;
      const some = () => {
        if (busy.current) return later(some);
        const from = performance.now();
        do {
          try {
            const hole = board.current?.querySelector<HTMLElement>(`[data-dw-piece="${n}"] > .dw-cut-hole`);
            const copy = still.piece(n);
            hole?.replaceChildren(copy);
            void copy.offsetHeight; /* laid out now, so the budget counts it: a copy costs far more to lay out than to put in */
            void flatten(copy);
          } catch { /* that one stays blank */ }
          n++;
        } while (n < h.cols * h.rows && performance.now() - from < BUDGET_MS);
        if (n < h.cols * h.rows) later(some); else done();
      };
      some();
    };
    const loaded = () => {
      if (waited >= WAIT_MS || !el.querySelector('[data-kb-loading]')) return make();
      waited += LOOK_MS;
      const t = setTimeout(loaded, LOOK_MS);
      off = () => clearTimeout(t);
    };
    loaded();
    return () => { off(); mark(false); making.current = false; };
  }, [key]);

  /* Far from the window, the copies are let go; the outlines stand. */
  useEffect(() => {
    if (near) return;
    read.current = null;
    setMade(null);
    for (const hole of board.current?.querySelectorAll('.dw-cut-hole') ?? []) hole.replaceChildren();
  }, [near, board]);

  return { made: key !== null && madeFor === key, faces, making, madeAt };
}

/** Whether a change in the row is one the picture would show: not in what stands over the row (this cover, a cue's bubble, a landing), and not only the coming or going of such a thing. */
function shows({ target, type, addedNodes, removedNodes }: MutationRecord): boolean {
  const over = (node: Node) => node instanceof Element && node.matches(OVER_THE_SET);
  if ((target instanceof Element ? target : target.parentElement)?.closest(OVER_THE_SET)) return false;
  return type !== 'childList' || ![...addedNodes, ...removedNodes].every(over);
}

/**
 * Calls `changed` when elements or words in the row change, or an image in it loads (it has no size until then): at most once in `APART_MS`, counted from `madeAt` too, so a slow device rests between two pictures, and never
 * while `busy` (after, then). A change of an attribute alone is none: an effect that moves changes those at every frame.
 */
export function useChanges(row: () => HTMLElement | null, busy: () => boolean, madeAt: RefObject<number>, changed: () => void): void {
  const now = useRef({ busy, changed });
  now.current = { busy, changed };
  useEffect(() => {
    const el = row();
    if (!el) return;
    let due: ReturnType<typeof setTimeout> | undefined;
    let last = -Infinity;
    const rest = () => Math.max(0, Math.max(last, madeAt.current) + APART_MS - performance.now());
    const fire = () => {
      const wait = now.current.busy() ? LOOK_MS : rest();
      if (wait > 0) { due = setTimeout(fire, wait); return; }
      due = undefined;
      last = performance.now();
      now.current.changed();
    };
    const heard = () => { due ??= setTimeout(fire, rest()); };
    const watch = new MutationObserver((records) => { if (records.some(shows)) heard(); });
    /* A load does not bubble, so it is caught on its way down. */
    const loaded = (e: Event) => { if (!(e.target as Element).closest(OVER_THE_SET)) heard(); };
    watch.observe(el, { childList: true, characterData: true, subtree: true });
    el.addEventListener('load', loaded, true);
    return () => { watch.disconnect(); el.removeEventListener('load', loaded, true); clearTimeout(due); };
  }, []);
}
