/**
 * The picture in Cut to Pieces' pieces (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4): made while the post is within a screen of the window and let go farther, and again when the post's words or elements change.
 *
 * What it costs: a copy put in the page has the browser ask again every rule of the page that turns on what is in a row (`:has()`), and that costs more than the copy does, however many copies come at once. So the copies go in
 * `AT_ONCE` a frame and are laid out by the frame itself, never one by one; each is contained (cut-to-pieces.css) so that one going in does not lay the others out; and the words are read off the row in a frame of their own
 * after.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { LOADING_MARK, SETTLING_MARK } from '../../../../engine/ui/cards/settling.ts';
import { OVER_THE_SET } from '../row-copy.ts';
import { facesOf } from './faces.ts';
import type { Stage } from './cut.ts';
import { flatten } from './flat.ts';
import { padOf } from './puzzle.ts';
import { stillOf, type Still } from './still.ts';
import type { Face } from './words.ts';

/** The copies put in the page in one frame. */
const AT_ONCE = 6;
/** The longest the picture waits for the row's effects to load, and then for them to draw. */
const WAIT_MS = 1500, DRAW_MS = 3000;
/** The row is still once nothing in it has changed or said it is busy for this many frames. An effect that has loaded says nothing for the four or so it takes to put its canvas in, however slow the device. */
const STILL = 8;
/** How often a change that waits looks again. */
const LOOK_MS = 100;
/** The longest the copies' images are waited on to be decoded. */
const DECODE_MS = 1000;
/** A frame that does not come (a page not shown) is not waited on longer than this. */
const LATE_MS = 100;
/** The least between two pictures made for a change in the post. */
const APART_MS = 2000;

export interface How { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number }

/** Once every image in a copy can be painted: a copied one is decoded again, and would leave its piece bare until it was. */
const painted = (copy: HTMLElement) => Promise.all([flatten(copy), ...[...copy.querySelectorAll('img')].map(async (image) => { try { await image.decode(); } catch { /* one that cannot be is painted as the post has it */ } })]);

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
 * `row`: the live row. `board`: what holds the pieces. `busy`: true while a piece is being dragged, when nothing is made. `made` is true once every piece has its copy and can paint it (or the picture cannot be made). `faces` gives
 * what each piece shows, and reads it there and then where it has not been read yet, so nothing is ever said of fewer pieces than there are.
 * The effects are waited for until they have loaded and have said they are done drawing: ink stands as flat circles until it is built, and a picture taken then would show the post losing its shine as the blade starts. The
 * cover's own busy mark goes on the same area, so it says it is busy only once `begun` is true, and while it cuts (when it is busy throughout) only loading is waited for. `begun` and `ready` are given up with the picture they were said of, or the next, come back to, would wait on the cover's own mark.
 * Before a cut (`whole`) no picture is made: `ready` says the effects are done, which lets the glimpse start, and the one picture is made during it, under the whole post.
 * `tookAt` is when the row's room was last read for the cut, just before its picture is taken: a change before that is in both, and one after it asks for both again.
 * `making` is true from the moment a picture is wanted to the moment it is made, and `madeAt` is when the last one was: a picture begun is finished, whatever the post does meanwhile, or a post that is reacted to again and
 * again would never be cut on a slow device.
 */
export function usePicture({ row, board, how, near, gen, busy, stage }: { readonly row: () => HTMLElement | null; readonly board: RefObject<HTMLElement | null>; readonly how: How | null; readonly near: boolean; readonly gen: number; readonly busy: RefObject<boolean>; readonly stage: RefObject<Stage> }) {
  const key = how && near ? `${how.wide} ${how.tall} ${how.cols} ${how.rows} ${gen}` : null;
  const [madeFor, setMade] = useState<string | null>(null);
  const [begunFor, setBegun] = useState<string | null>(null);
  const [readyFor, setReady] = useState<string | null>(null);
  const read = useRef<readonly Face[] | null>(null);
  const latest = useRef(how);
  const making = useRef(false);
  const madeAt = useRef(-Infinity);
  const tookAt = useRef(-Infinity);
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
    /* While it cuts, the cover's own mark stands on the post, and the effects were waited for before the glimpse. */
    const cutting = stage.current !== 'whole' && stage.current !== 'heap';
    if (cutting) tookAt.current = performance.now();
    let off = () => {};
    const later = (run: () => void) => { off = soon(run); };
    /* On the board until the last copy is in, so that whatever waits for a page to load (the a11y sweep, the e2e flows) waits for the last of them, and while the effects are waited for. */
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
      const paints: Promise<unknown>[] = [];
      const some = () => {
        if (busy.current) return later(some);
        for (const end = Math.min(n + AT_ONCE, h.cols * h.rows); n < end; n++) {
          try {
            const hole = board.current?.querySelector<HTMLElement>(`[data-dw-piece="${n}"] > .dw-cut-hole`);
            const copy = still.piece(n);
            hole?.replaceChildren(copy);
            if (copy.querySelector('canvas, img')) paints.push(painted(copy));
          } catch { /* that one stays blank */ }
        }
        if (n < h.cols * h.rows) return later(some);
        if (paints.length === 0) return done();
        const late = setTimeout(() => { off(); done(); }, DECODE_MS);
        let on = true;
        off = () => { on = false; clearTimeout(late); };
        void Promise.all(paints).then(() => { if (on) { off(); done(); } });
      };
      some();
    };
    const marked = (mark: string) => [...el.querySelectorAll(`[${mark}]`)].some((at) => !board.current?.contains(at));
    let quiet = 0;
    let from = performance.now();
    const watch = new MutationObserver((records) => { if (records.some(shows)) quiet = 0; });
    if (!cutting) watch.observe(el, { childList: true, subtree: true });
    const start = () => {
      watch.disconnect();
      if (stage.current === 'whole') { mark(false); making.current = false; return setReady(key); }
      setBegun(key);
      make();
    };
    const drawn = () => {
      quiet = marked(SETTLING_MARK) || marked(LOADING_MARK) ? 0 : quiet + 1;
      if (quiet >= STILL || performance.now() - from >= DRAW_MS) start(); else later(drawn);
    };
    const loaded = () => {
      if (marked(LOADING_MARK) && performance.now() - from < WAIT_MS) { mark(true); return later(loaded); }
      if (cutting) return start();
      mark(true);
      from = performance.now();
      drawn();
    };
    loaded();
    return () => { off(); watch.disconnect(); mark(false); making.current = false; setBegun(null); setReady(null); };
  }, [key]);

  /* Far from the window, the copies are let go; the outlines stand. */
  useEffect(() => {
    if (near) return;
    read.current = null;
    setMade(null);
    for (const hole of board.current?.querySelectorAll('.dw-cut-hole') ?? []) hole.replaceChildren();
  }, [near, board]);

  return { made: key !== null && madeFor === key, begun: key !== null && begunFor === key, ready: key !== null && readyFor === key, faces, making, madeAt, tookAt };
}

/** Whether a change in the row is one the picture would show: not in what stands over the row (this cover, a cue's bubble, a landing), and not only the coming or going of such a thing. */
function shows({ target, type, addedNodes, removedNodes }: MutationRecord): boolean {
  const over = (node: Node) => node instanceof Element && node.matches(OVER_THE_SET);
  if ((target instanceof Element ? target : target.parentElement)?.closest(OVER_THE_SET)) return false;
  return type !== 'childList' || ![...addedNodes, ...removedNodes].every(over);
}

/**
 * Calls `changed` when elements or words in the row change, or an image in it loads (it has no size until then): at most once in `APART_MS`, counted from `madeAt` too, so a slow device rests between two pictures, and never
 * while `busy` (after, then). What was changed before `tookAt` is in the picture already, and none is made for it. A change of an attribute alone is none: an effect that moves changes those at every frame.
 */
export function useChanges(row: () => HTMLElement | null, busy: () => boolean, madeAt: RefObject<number>, tookAt: RefObject<number>, changed: () => void): void {
  const now = useRef({ busy, changed });
  now.current = { busy, changed };
  useEffect(() => {
    const el = row();
    if (!el) return;
    let due: ReturnType<typeof setTimeout> | undefined;
    let last = -Infinity;
    let at = 0;
    const rest = () => Math.max(0, Math.max(last, madeAt.current) + APART_MS - performance.now());
    const fire = () => {
      const wait = now.current.busy() ? LOOK_MS : rest();
      if (wait > 0) { due = setTimeout(fire, wait); return; }
      due = undefined;
      if (at < tookAt.current) return;
      last = performance.now();
      now.current.changed();
    };
    const heard = () => { at = performance.now(); due ??= setTimeout(fire, rest()); };
    const watch = new MutationObserver((records) => { if (records.some(shows)) heard(); });
    /* A load does not bubble, so it is caught on its way down. */
    const loaded = (e: Event) => { if (!(e.target as Element).closest(OVER_THE_SET)) heard(); };
    watch.observe(el, { childList: true, characterData: true, subtree: true });
    el.addEventListener('load', loaded, true);
    return () => { watch.disconnect(); el.removeEventListener('load', loaded, true); clearTimeout(due); };
  }, []);
}
