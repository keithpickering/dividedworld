/**
 * The cut (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4): the picture stands whole until a quarter of it, or of the window, shows, or the reader asks for it, with no cover over it and the page shown; then it is glimpsed for `GLIMPSE_MS`
 * (while a fresh copy goes into each piece), the cuts run for `SLICE_MS`, the pieces burst into the heap for `BURST_MS`, and it has settled. Its stages are timers, so it ends by itself though covered; a page hidden
 * in the middle goes straight to the heap, as leaving does.
 */
import { useEffect, useState, type RefObject } from 'react';
import { BURST_MS, GLIMPSE_MS, SLICE_MS } from './puzzle.ts';

export type Stage = 'whole' | 'glimpse' | 'slice' | 'burst' | 'heap';
/** The share of the picture, or of the window, that must show. */
const SHOWS = 0.25;

export interface Cut {
  readonly board: RefObject<HTMLElement | null>;
  /** False where there is no cut to play (progress kept, reduced motion, a browser that cannot say what shows): the heap is there. Read once. */
  readonly cuts: boolean;
  readonly covered: boolean;
  /** The reader has asked for the puzzle, by focusing it or opening its words, from where less of the picture shows: it is cut all the same, or its keys would do nothing for as long as they stayed there. */
  readonly asked: boolean;
  /** The puzzle is dealt and the post's effects are in its first picture. */
  readonly ready: boolean;
  /** Every piece has its copy. */
  readonly made: boolean;
  /** Called as the glimpse starts. */
  readonly onStart: () => void;
}

export function useCut({ board, cuts, covered, asked, ready, made, onStart }: Cut): Stage {
  const [stage, setStage] = useState<Stage>(cuts ? 'whole' : 'heap');
  const [seen, setSeen] = useState(false);
  const [shown, setShown] = useState(() => document.visibilityState !== 'hidden');
  const [glimpsed, setGlimpsed] = useState(false);
  const waiting = stage === 'whole';
  const running = stage !== 'whole' && stage !== 'heap';

  useEffect(() => {
    const el = board.current;
    if (!el || !waiting) return;
    const view = new IntersectionObserver((entries) => {
      const e = entries.at(-1)!;
      setSeen(e.isIntersecting && (e.intersectionRatio >= SHOWS || e.intersectionRect.height >= SHOWS * (e.rootBounds?.height ?? window.innerHeight)));
    }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
    view.observe(el);
    return () => view.disconnect();
  }, [board, waiting]);
  useEffect(() => {
    const look = () => {
      const is = document.visibilityState !== 'hidden';
      setShown(is);
      if (!is) setStage((was) => (was === 'whole' ? was : 'heap'));
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  useEffect(() => {
    if (!waiting || !ready || !(seen || asked) || covered || !shown) return;
    onStart();
    setStage('glimpse');
  }, [waiting, ready, seen || asked, covered, shown]);
  useEffect(() => {
    if (!running) return;
    if (stage === 'glimpse' && glimpsed) { if (made) setStage('slice'); return; }
    const t = setTimeout(
      () => (stage === 'glimpse' ? setGlimpsed(true) : setStage(stage === 'slice' ? 'burst' : 'heap')),
      stage === 'glimpse' ? GLIMPSE_MS : stage === 'slice' ? SLICE_MS : BURST_MS,
    );
    return () => clearTimeout(t);
  }, [stage, running, glimpsed, glimpsed && made]);

  return stage;
}
