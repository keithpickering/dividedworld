/**
 * The floating bands' driver (docs/plans/2026-12-18-floating-bands-plan.md, Task 2): what moves a glass piece (an event band's window, a move's end strip) with the page's scroll, by the
 * spring float.ts models. It is a file of its own because float.ts is the pure model, compiled by the node program and loaded by plain node tests, so it holds no DOM type; this is the UI
 * program's. One page-wide spring, one passive `scroll` listener on the window, one animation-frame loop and one IntersectionObserver for every piece. A scroll only starts the loop; each frame
 * reads `scrollY`, nudges by what was scrolled since the last frame, steps the spring by all of the frame's time and writes the offset to every registered piece near the view (the observer, given a
 * viewport of margin, says so; with no observer every piece is near). The loop ends when nothing was scrolled and the spring rests, and its last write clears.
 *
 * It writes `translate` (never `transform`, which an entrance or a card may own) and the mark `data-kb-floating` the sheets lift on. The mark is set when a piece starts to float and removed
 * when it stops, never each frame, so the sheets' `:has()` over it is matched twice for a float, not sixty times a second. The DOM is touched only inside functions.
 */
import { FLOAT_AT_REST, floatNudge, floatResting, floatStep, type FloatState, type FloatTuning } from './float.ts';

const MARK = 'data-kb-floating';
/** The first frame of a loop has no frame before it to time against; it is taken as a 60Hz frame. */
const FIRST_FRAME_MS = 16;
/**
 * The model takes at most 64ms in one step, so a slow frame is fed to it in steps of that size, and the spring keeps the page's clock on a device that
 * draws ten frames a second: it rests within the same two seconds. A stall longer than a second (a hidden tab) is taken as a second, which rests it.
 */
const STEP_MS = 64;
const LONGEST_FRAME_MS = 1000;

interface Piece { near: boolean; marked: boolean }
const pieces = new Map<HTMLElement, Piece>();
let observer: IntersectionObserver | null = null;
let tuning: FloatTuning | null = null;
let spring: FloatState = FLOAT_AT_REST;
let lastY = 0;
let lastAt: number | null = null;
let frameId: number | null = null;

function clearPiece(el: HTMLElement, p: Piece): void {
  if (!p.marked) return;
  p.marked = false;
  el.style.translate = '';
  el.removeAttribute(MARK);
}

function frame(now: number): void {
  frameId = null;
  if (tuning === null) return;
  const y = window.scrollY;
  const dy = y - lastY;
  lastY = y;
  const ms = lastAt === null ? FIRST_FRAME_MS : now - lastAt;
  lastAt = now;
  spring = floatNudge(spring, dy, tuning, window.innerHeight);
  for (let left = Math.min(ms, LONGEST_FRAME_MS); left > 0; left -= STEP_MS) spring = floatStep(spring, Math.min(left, STEP_MS), tuning);
  const rest = floatResting(spring);
  if (rest) spring = FLOAT_AT_REST;
  for (const [el, p] of pieces) {
    if (rest || !p.near) { clearPiece(el, p); continue; }
    el.style.translate = `0 ${spring.offset}px`;
    if (!p.marked) { p.marked = true; el.setAttribute(MARK, ''); }
  }
  if (rest && dy === 0) { lastAt = null; return; }
  frameId = requestAnimationFrame(frame);
}

function onScroll(): void {
  if (frameId === null) frameId = requestAnimationFrame(frame);
}

/** Registers a piece to float with the page's scroll; returns its stop. The spring takes the tuning of the latest registration. A piece registered again is replaced. */
export function floatOnScroll(el: HTMLElement, t: FloatTuning): () => void {
  stopPiece(el);
  if (pieces.size === 0) {
    lastY = window.scrollY;
    lastAt = null;
    spring = FLOAT_AT_REST;
    window.addEventListener('scroll', onScroll, { passive: true });
  }
  tuning = t;
  const p: Piece = { near: typeof IntersectionObserver === 'undefined', marked: false };
  pieces.set(el, p);
  if (typeof IntersectionObserver !== 'undefined') {
    observer ??= new IntersectionObserver((entries) => {
      for (const e of entries) {
        const q = pieces.get(e.target as HTMLElement);
        if (q === undefined) continue;
        q.near = e.isIntersecting;
        if (!q.near) clearPiece(e.target as HTMLElement, q);
      }
    }, { rootMargin: '100% 0px' });
    observer.observe(el);
  }
  return () => { if (pieces.get(el) === p) stopPiece(el); };
}

function stopPiece(el: HTMLElement): void {
  const p = pieces.get(el);
  if (p === undefined) return;
  observer?.unobserve(el);
  clearPiece(el, p);
  pieces.delete(el);
  if (pieces.size > 0) return;
  observer?.disconnect();
  observer = null;
  window.removeEventListener('scroll', onScroll);
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  tuning = null; // the scroll, clock and spring are reset by the next first registration
}
