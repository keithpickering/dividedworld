/**
 * The float (a prototype, not yet designed with the owner): a piece of the glass set in the board trails the page by a moment when it scrolls,
 * so it reads as a layer over the board's window rather than a thing printed inside it. It stays anchored where the board puts it: a scroll
 * holds it back by the distance scrolled (up to `reach`), and a spring brings it home, swinging past and back a few times, within
 * about a second and a half (the owner tuned the defaults by hand on the prototype bench, 2026-12-18).
 *
 * The model is pure (`floatNudge`, `floatStep`), so its tests need no DOM. The driver (`floatOnScroll`) keeps one spring for the whole page: the
 * offset is a fact of the page's scroll, the same for every floating piece, so one window scroll listener and one frame loop serve every piece
 * however many a thread holds, and the loop stops when the spring is at rest. It writes the `translate` property and never `transform`, so the
 * entrances' own transforms and clips on the same element are untouched, marks a piece that is off its slot `data-kb-floating` (its sheet
 * lifts it over what it drifts across), and leaves nothing on the element at rest.
 */

export interface FloatTuning {
  /** The spring's pull, per second squared; 0 is no float. */
  readonly stiffness: number;
  /** The damping ratio: under 1 overshoots a little, 1 settles without. */
  readonly damping: number;
  /** The farthest the piece is held back, in px, however far the page jumps. */
  readonly reach: number;
}

export interface FloatState {
  /** How far the piece is held from home, in px; positive is down. */
  readonly offset: number;
  /** px per second. */
  readonly velocity: number;
}

export const FLOAT_AT_REST: FloatState = { offset: 0, velocity: 0 };

export const FLOAT_TUNING: FloatTuning = { stiffness: 40, damping: 0.52, reach: 12 };

/** The longest step the spring takes at once: a frame after a hidden tab is taken as this, so it never springs past the reach. */
const LONGEST_MS = 64;
const SUBSTEP_MS = 8;

const clamp = (x: number, reach: number): number => Math.max(-reach, Math.min(reach, x));

/** The page scrolled by `dy` px (down is positive): the piece is held back by as much, so for that moment it stays where it was on the screen. */
export function floatNudge(s: FloatState, dy: number, t: FloatTuning): FloatState {
  return { offset: clamp(s.offset + dy, t.reach), velocity: s.velocity };
}

/** The spring after `ms`: pulled home, damped, never past the reach. */
export function floatStep(s: FloatState, ms: number, t: FloatTuning): FloatState {
  if (t.stiffness <= 0) return FLOAT_AT_REST;
  const omega = Math.sqrt(t.stiffness);
  const c = 2 * t.damping * omega;
  let { offset, velocity } = s;
  let left = Math.min(ms, LONGEST_MS);
  while (left > 0) {
    const dt = Math.min(left, SUBSTEP_MS) / 1000;
    velocity += (-t.stiffness * offset - c * velocity) * dt;
    offset = clamp(offset + velocity * dt, t.reach);
    left -= SUBSTEP_MS;
  }
  return { offset, velocity };
}

/** Close enough to home, and slow enough, that a frame would not move it a visible amount. */
export function floatResting(s: FloatState): boolean {
  return Math.abs(s.offset) < 0.05 && Math.abs(s.velocity) < 1;
}

/* ---- the driver: one spring for the page ---- */

const pieces = new Set<HTMLElement>();
let tuning: FloatTuning = FLOAT_TUNING;
let state: FloatState = FLOAT_AT_REST;
let lastY = 0;
let lastAt = 0;
let frame: number | null = null;
let listening = false;

function paint(): void {
  const rest = floatResting(state);
  const value = rest ? '' : `0 ${state.offset.toFixed(2)}px`;
  for (const el of pieces) {
    el.style.translate = value;
    /* Marked while it is off its slot, so its sheet can lift it over the board it drifts across; at rest it stacks as the board puts it. */
    el.toggleAttribute('data-kb-floating', !rest);
  }
}

/*
 * Each frame reads the scroll and steps the spring together, and only there: a nudge written from the scroll event lands on the main thread's beat while
 * the compositor scrolls the page on its own, so the piece judders against the page it trails. The scroll event only starts the loop.
 */
function tick(now: number): void {
  const y = window.scrollY;
  const dy = y - lastY;
  lastY = y;
  state = floatStep(floatNudge(state, dy, tuning), now - lastAt, tuning);
  lastAt = now;
  if (dy === 0 && floatResting(state)) { state = FLOAT_AT_REST; frame = null; paint(); return; }
  paint();
  frame = requestAnimationFrame(tick);
}

function scrolled(): void {
  if (frame !== null || pieces.size === 0) return;
  lastAt = performance.now();
  frame = requestAnimationFrame(tick);
}

/**
 * Floats `el` while it is mounted; returns the stop, which takes the element's translate back off. `pace` is the player's feel (`useFeel`):
 * a quicker feel is a stiffer spring. A pace of 0 does not float.
 */
export function floatOnScroll(el: HTMLElement, pace = 1): () => void {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function' || pace <= 0) return () => {};
  tuning = { ...FLOAT_TUNING, stiffness: FLOAT_TUNING.stiffness / (pace * pace) };
  pieces.add(el);
  if (!listening) {
    lastY = window.scrollY;
    window.addEventListener('scroll', scrolled, { passive: true });
    listening = true;
  }
  return () => {
    pieces.delete(el);
    el.style.translate = '';
    el.removeAttribute('data-kb-floating');
    if (pieces.size > 0) return;
    window.removeEventListener('scroll', scrolled);
    listening = false;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    state = FLOAT_AT_REST;
  };
}
