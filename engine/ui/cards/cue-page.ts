/**
 * The page's cue (docs/plans/2026-12-11-effect-cues-design.md, sections 5, 6 and 9): the store of cues.ts with what the marks of one page share
 * beside it. Pure, no React; `CueProvider` (Cue.tsx) builds one for the page and the marks reach it through `useCue` and `useFollowed`.
 *
 * What it adds to the store:
 *   - `live(card)`: whether a mark of the card should register at all (its cue is due, and the Lens was not opened from it on this page). A mark
 *     registers only while it is live, so a page whose account has learned the lesson, or has no cued obstacle, registers and watches nothing.
 *     `subscribeLive` wakes a mark when that answer may have changed, which is only a read, a close, a follow or a hide, never a scroll.
 *   - `watch(el, report)`: the one IntersectionObserver of the page. Only a live mark's post's content area is watched; the observer is made with the
 *     first and let go with the last. Its thresholds are fine (a percent), so a post taller than the window is judged at half the window.
 *     Its viewport is the window less the strip a sticky bar covers at the top, which the page declares as the root's `scroll-padding-top` (frame.css,
 *     read as clear.ts reads it): a post hidden under the bar is not in view. A resize can change the bar's height (a phone's narrower bar), so the
 *     observer is made again on a resize that changes the strip, and watches the same elements.
 */
import { createCueStore, type CueHandlers, type CueMemory, type CueStore } from './cues.ts';

/** The most of a post's content area a reader sees: at least this part of its height, or of the window's where that is less, counts as in view. */
const HALF = 0.5;
/** One threshold per percent of the area's height: a post of fifty windows is still judged within a window's fiftieth. */
const THRESHOLDS: readonly number[] = Array.from({ length: 101 }, (_, i) => i / 100);

interface Seen {
  readonly isIntersecting: boolean;
  readonly intersectionRect: { readonly height: number };
  readonly boundingClientRect: { readonly height: number };
  readonly rootBounds: { readonly height: number } | null;
}

/** The strip of the window's top a sticky bar covers, px: the root's `scroll-padding-top`, which is where the page says its fixed chrome ends. */
function coveredTop(): number {
  const n = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Whether an observation counts as in view: at least half the area's height, or half the window's, whichever is less. */
export function inViewOf(seen: Seen, windowHeight: number): boolean {
  if (!seen.isIntersecting) return false;
  const window = seen.rootBounds?.height ?? windowHeight;
  const need = Math.min(seen.boundingClientRect.height, window) * HALF;
  /* A half pixel of slack: a rect is rounded to the device's pixels. */
  return seen.intersectionRect.height >= need - 0.5;
}

export interface CuePage {
  readonly store: CueStore;
  /** Whether a mark of `card` should register: its cue is due and was not hidden on this page. */
  live(card: string): boolean;
  /** Called when `live` of some card may have changed. */
  subscribeLive(listener: () => void): () => void;
  /** What the page read (`CueStore.setMemory`). */
  setMemory(memory: CueMemory | null): void;
  /** ✕ on `card`'s cue. */
  close(card: string): void;
  /** The reader carried out `card`'s call to action. */
  followed(card: string): void;
  /** The Lens was opened from `card`'s mark. */
  hide(card: string): void;
  /** Watch `el` (a post's content area): `report` hears each change of whether it is in view. Returns the stop. */
  watch(el: Element, report: (inView: boolean) => void): () => void;
}

export function createCuePage(handlers: CueHandlers): CuePage {
  const store = createCueStore(handlers);
  const hidden = new Set<string>();
  const listeners = new Set<() => void>();
  const wake = () => { for (const l of [...listeners]) if (listeners.has(l)) l(); };

  let observer: IntersectionObserver | null = null;
  /* Every mark of a post watches the same content area, so an element has a report for each of them. */
  const reports = new Map<Element, Set<(inView: boolean) => void>>();
  /* What the observer last judged of each element, for a mark that joins after it did (the browser reports an element once, when it is first observed). */
  const judged = new Map<Element, boolean>();
  /* The strip the observer was made with; the observer's own rootBounds already leave it out, and this covers an entry that carries none. */
  let covered = 0;
  const release = () => {
    window.removeEventListener('resize', onResize);
    observer?.disconnect();
    observer = null;
  };
  const make = (): IntersectionObserver => {
    covered = coveredTop();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const inView = inViewOf(e, window.innerHeight - covered);
        judged.set(e.target, inView);
        for (const r of [...(reports.get(e.target) ?? [])]) r(inView);
      }
    }, { rootMargin: `${covered > 0 ? '-' : ''}${covered}px 0px 0px 0px`, threshold: [...THRESHOLDS] });
    window.addEventListener('resize', onResize);
    return (observer = io);
  };
  /* A resize that changes the strip: a fresh observer for the same elements (it reports each once, which re-judges them). */
  function onResize() {
    if (observer === null || coveredTop() === covered) return;
    release();
    const io = make();
    for (const el of reports.keys()) io.observe(el);
  }
  const observe = (): IntersectionObserver | null => {
    if (observer !== null) return observer;
    if (typeof IntersectionObserver === 'undefined') return null;
    return make();
  };

  return {
    store,
    live: (card) => store.due(card) && !hidden.has(card),
    subscribeLive(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setMemory(memory) { store.setMemory(memory); wake(); },
    close(card) { store.close(card); wake(); },
    followed(card) { store.followed(card); wake(); },
    hide(card) { hidden.add(card); store.hide(card); wake(); },
    watch(el, report) {
      const io = observe();
      if (io === null) return () => {};
      let set = reports.get(el);
      if (!set) { reports.set(el, (set = new Set())); io.observe(el); }
      set.add(report);
      const known = judged.get(el);
      if (known !== undefined) report(known);
      return () => {
        const mine = reports.get(el);
        if (!mine?.delete(report) || mine.size > 0) return;
        reports.delete(el);
        judged.delete(el);
        observer?.unobserve(el);
        if (reports.size === 0) release();
      };
    },
  };
}
