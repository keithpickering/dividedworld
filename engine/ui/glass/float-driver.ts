/**
 * The floating bands' driver (docs/plans/2026-12-18-floating-bands-plan.md, Task 2), beside the pure model (float.ts, which loads under plain node and so holds no DOM type; this file is
 * the UI program's). It touches the DOM only inside its functions.
 */
import { FLOAT_AT_REST, floatNudge, floatResting, floatStep, type FloatState, type FloatTuning } from './float.ts';

/* ------------------------------------------------------------------------------------------ the driver ---- */
/*
 * The driver (Task 2): one page-wide spring, one passive `scroll` listener on the window, one animation-frame loop. A scroll only starts the loop; each frame reads `scrollY`, nudges
 * by what was scrolled since the last frame, steps the spring by the frame's time and writes the offset to every registered piece that is near the view (an IntersectionObserver with
 * a viewport of margin says so; where there is none, every piece is). The loop ends when nothing was scrolled and the spring rests, and its last write clears. It writes `translate`
 * (never `transform`, which an entrance or a card may own) and the mark `data-kb-floating` the sheets lift on, and nothing else. The DOM is touched only inside functions, so the
 * module loads under plain node.
 */
const MARK = 'data-kb-floating';
/** The first frame of a loop has no frame before it to time against; it is taken as a 60Hz frame. */
const FIRST_FRAME_MS = 16;

interface Piece { near: boolean; written: boolean; observer: IntersectionObserver | null }
const pieces = new Map<HTMLElement, Piece>();
let tuning: FloatTuning | null = null;
let spring: FloatState = FLOAT_AT_REST;
let lastY = 0;
let lastAt: number | null = null;
let frameId: number | null = null;

function clearPiece(el: HTMLElement, p: Piece): void {
  if (!p.written) return;
  p.written = false;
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
  spring = floatStep(floatNudge(spring, dy, tuning, window.innerHeight), ms, tuning);
  const rest = floatResting(spring);
  if (rest) spring = FLOAT_AT_REST;
  for (const [el, p] of pieces) {
    if (rest || !p.near) { clearPiece(el, p); continue; }
    p.written = true;
    el.style.translate = `0 ${spring.offset}px`;
    el.setAttribute(MARK, '');
  }
  if (rest && dy === 0) { lastAt = null; return; }
  frameId = requestAnimationFrame(frame);
}

function onScroll(): void {
  if (frameId === null) frameId = requestAnimationFrame(frame);
}

/** Registers a piece to float with the page's scroll; returns its stop. The spring takes the tuning of the latest registration. */
export function floatOnScroll(el: HTMLElement, t: FloatTuning): () => void {
  if (pieces.size === 0) {
    lastY = window.scrollY;
    lastAt = null;
    spring = FLOAT_AT_REST;
    window.addEventListener('scroll', onScroll, { passive: true });
  }
  tuning = t;
  const p: Piece = { near: typeof IntersectionObserver === 'undefined', written: false, observer: null };
  if (typeof IntersectionObserver !== 'undefined') {
    p.observer = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last === undefined) return;
      p.near = last.isIntersecting;
      if (!p.near) clearPiece(el, p);
    }, { rootMargin: '100% 0px' });
    p.observer.observe(el);
  }
  pieces.set(el, p);
  return () => {
    if (pieces.get(el) !== p) return;
    p.observer?.disconnect();
    clearPiece(el, p);
    pieces.delete(el);
    if (pieces.size > 0) return;
    window.removeEventListener('scroll', onScroll);
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    lastAt = null;
    tuning = null;
    spring = FLOAT_AT_REST;
  };
}
