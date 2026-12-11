/**
 * The cue (docs/plans/2026-12-11-effect-cues-design.md, section 6): a small glass panel beside a Mark that says, in a few words and
 * one looping drawing, the way through an effect the screen does not label. It is the glass tooltip's look (glass/tooltip.css) with a
 * gesture first, the words, a thin rule and a ✕ that closes it. It is no live region and takes no focus: while it shows, its Mark names
 * the words (`id`) as its description. Its place and its clock belong to the Mark, which also says on which side of it the cue stands (`side`, drawn as `data-kb-side`).
 */
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type JSX, type ReactNode, type Ref, type RefObject } from 'react';
import { useKayfa } from '../context.tsx';
import { useTipsStore } from '../tips/Tips.tsx';
import { createCuePage, type CuePage } from './cue-page.ts';
import type { CueMemory } from './cues.ts';
import type { CueGesture } from './cue-gestures.ts';
import { Gesture } from './gestures.tsx';
import type { CardUi } from './types.ts';
import './cue.css';

/* The list is a plain module, so `instanceUiProblems` (which runs under node) reads it without this component's stylesheet. */
export { CUE_GESTURES, type CueGesture } from './cue-gestures.ts';
export interface CueProps {
  /** The words' element's id: the mark names it as its description. */
  readonly id: string;
  readonly words: string;
  readonly gesture: CueGesture;
  readonly onClose: () => void;
  /** Which way the tail points: right at a mark beside the cue (the default), or down at one below it. */
  readonly side?: 'left' | 'above';
  /** The cue's box, for the mark that places it (`PlacedCue`). */
  readonly boxRef?: Ref<HTMLDivElement>;
  /** Its place in the strip: custom properties the stylesheet reads (marks.css). */
  readonly style?: CSSProperties;
}

export function Cue({ id, words, gesture, onClose, side = 'left', boxRef, style }: CueProps): JSX.Element {
  return (
    <div className="kb-cue" data-kb-cue="" data-kb-side={side} ref={boxRef} style={style}>
      <Gesture gesture={gesture} />
      <span id={id} className="kb-cue-words">{words}</span>
      <span className="kb-cue-rule" aria-hidden="true" />
      <button type="button" className="kb-cue-close" aria-label="Close tip" onClick={onClose}><span aria-hidden="true">✕</span></button>
      <span className="kb-cue-tail" aria-hidden="true" />
    </div>
  );
}

/* ---- the page's cue: the provider and what a mark reads (the effect-cues plan, Task 5) ---- */

const inert: CuePage = createCuePage({ close: async () => {}, follow: async () => {} });
const CueCtx = createContext<CuePage>(inert);

/**
 * One cue for the page below. `memory` is what the page read of the account's two lists (`{ kind: 'account', closed, followed }`), or `{ kind: 'page' }`
 * where the page itself is the memory (the front door), or null where there is none (a signed-in thread not yet read, or a visitor to a thread): then no cue
 * is due. It must be the same object while its content is, since a new one is a new read.
 *
 * Cues are tips: none while the account's tips are off or a spotlight is up, and the first cue shown spends the page's one-tip budget as the group `cue`
 * (engine/ui/tips/store.ts). Writes go to `api.closeCue` and `api.followCue`; a write that fails leaves the cue hidden for the page and the account as it was.
 */
export function CueProvider({ memory, children }: { readonly memory: CueMemory | null; readonly children: ReactNode }) {
  const { api } = useKayfa();
  const apiRef = useRef(api);
  apiRef.current = api;
  const tips = useTipsStore();
  const page = useMemo(() => createCuePage({
    close: (card) => apiRef.current.closeCue(card),
    follow: (card) => apiRef.current.followCue(card),
    shown: () => tips.spend('cue'),
  }), [tips]);
  const open = useSyncExternalStore(tips.subscribe, tips.cueOpen, tips.cueOpen);
  useLayoutEffect(() => { page.store.setOpen(open); }, [page, open]);
  /* A layout effect runs before any mark's passive one, so a mark registering finds the page read. */
  useLayoutEffect(() => { page.setMemory(memory); }, [page, memory]);
  return <CueCtx.Provider value={page}>{children}</CueCtx.Provider>;
}

/** The effect's `followed()`, for one card on this page: stable, and a no-op for a card with no cue or once its cue is no longer due. */
export function useFollowed(card: string): () => void {
  const page = useContext(CueCtx);
  const { ui } = useKayfa();
  /* A card with no cue has nothing to follow, and its key is not spent on the account's 64. */
  const cued = ui.cards.find((c) => c.key === card)?.cue !== undefined;
  return useCallback(() => { if (cued) page.followed(card); }, [page, card, cued]);
}

export interface MarkCue {
  /** The id of the cue's words while this mark's cue shows (what the mark is described by), else null. */
  readonly id: string | null;
  /** ✕: focus goes back to the mark, and the card's cue is closed. */
  readonly close: () => void;
  /** The Lens was opened from this mark: its cue shows no more on this page. */
  readonly hide: () => void;
}

/**
 * A mark offers itself for the card's cue while the card's cue is still due and the mark hangs from a post's date row (a `header.kb-act-meta`, or the `.kb-fold-bar` of a folded post): a spun thread's
 * ORIGIN box, a character's postbit and a takeover's held strip show none. It registers the mark and watches its post's content area, the box that holds the
 * words, which the page's one observer judges; the store decides when the cue shows.
 */
export function useCue(card: string, cue: CardUi['cue'], el: RefObject<HTMLElement | null>): MarkCue {
  const page = useContext(CueCtx);
  const id = useId();
  const live = useSyncExternalStore(page.subscribeLive, () => cue !== undefined && page.live(card), () => false);
  useEffect(() => {
    const mark = el.current;
    const row = mark?.closest('.kb-marks-anchor')?.parentElement;
    if (!live || !mark || !row) return;
    /* A post's date row, or the bar of a post that wears a fold (the bar is its date row then, and stays on the page while the row folds away). */
    const bar = mark.closest('.kb-fold-bar');
    if (!row.matches('header.kb-act-meta') && !bar) return;
    /* The bar is what is watched while folded: the post's words are hidden then, and the cue's own words ask the reader to open them. */
    const area = bar ?? row.parentElement?.querySelector(':scope > [data-kb-content-area]');
    if (!area) return;
    const withdraw = page.store.register(id, card, mark);
    const unwatch = page.watch(area, (inView) => page.store.setInView(id, inView));
    return () => { unwatch(); withdraw(); };
  }, [page, id, card, live, el]);
  const subscribe = useCallback((l: () => void) => (live ? page.store.subscribe(l) : () => {}), [page, live]);
  const showing = useSyncExternalStore(subscribe, () => live && page.store.showing() === id, () => false);
  const close = useCallback(() => {
    /* The cue goes with the press, so focus goes back to the mark it hangs beside. */
    el.current?.focus();
    page.close(card);
  }, [page, card, el]);
  const hide = useCallback(() => { page.hide(card); }, [page, card]);
  return { id: showing ? `${id}-cue` : null, close, hide };
}

/** Where the cue stands against its mark, and how far it is from the strip's right edge. */
const GAP = 8;
const EDGE = 8;

/**
 * The cue as the mark places it: its right edge `GAP` left of the mark, centered on it, in the post's date row; or above the mark with its tail down where
 * the row's own text would lie under it (the date), or the post's left edge would cut it. Measured here, from the row, and only when the cue is laid out:
 * the strip is out of the page's flow, so the measure is the whole of its place, and nothing around it moves. Never on a post's words.
 */
export function PlacedCue({ mark, ...cue }: Omit<CueProps, 'side' | 'boxRef' | 'style'> & { readonly mark: RefObject<HTMLElement | null> }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ readonly side: 'left' | 'above'; readonly x: number; readonly tail: number | null }>({ side: 'left', x: GAP, tail: null });
  useLayoutEffect(() => {
    const el = box.current;
    const strip = el?.parentElement;
    const m = mark.current;
    const row = strip?.closest('header, .kb-fold-bar');
    if (!el || !strip || !m || !row) return;
    const fit = () => {
      const w = el.offsetWidth;
      /* Nothing is laid out (a test's bare DOM): the place stands as it is. */
      if (w === 0) return;
      const at = m.getBoundingClientRect();
      const end = strip.getBoundingClientRect().right;
      const post = row.closest('article')?.getBoundingClientRect() ?? row.getBoundingClientRect();
      /* The date; in a fold's bar, where the spacer after the name and number begins: the cue lies right of either. */
      const date = row.querySelector(':scope > time')?.getBoundingClientRect();
      const gap = row.querySelector(':scope > .kb-fold-gap')?.getBoundingClientRect();
      /* The marks before this one in the strip: the cue lies over them if it reaches so far, and a mark is pressable, so it goes above instead. */
      let before: Element | null = m.previousElementSibling;
      while (before && !before.classList.contains('kb-mark')) before = before.previousElementSibling;
      const prev = before?.getBoundingClientRect();
      const floor = Math.max(post.left, date ? date.right + GAP : -Infinity, gap ? gap.left + GAP : -Infinity, prev ? prev.right + GAP : -Infinity);
      const left = at.left - GAP - w;
      const next = left >= floor
        ? { side: 'left' as const, x: Math.round((end - at.left + GAP) * 100) / 100, tail: null }
        : (() => {
            /* Centered over the mark, kept inside the window, with the tail still on the mark. */
            const centre = at.left + at.width / 2;
            const edge = Math.min(Math.max(centre - w / 2, EDGE), window.innerWidth - EDGE - w);
            return { side: 'above' as const, x: Math.round((end - (edge + w)) * 100) / 100, tail: Math.round((Math.min(Math.max(centre - edge, 14), w - 14)) * 100) / 100 };
          })();
      setPlace((was) => (was.side === next.side && was.x === next.x && was.tail === next.tail ? was : next));
    };
    fit();
    window.addEventListener('resize', fit);
    if (typeof ResizeObserver === 'undefined') return () => window.removeEventListener('resize', fit);
    /* A mark gained or lost moves the strip's edge without resizing the cue, so the strip and the row are watched too. */
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    watch.observe(strip);
    watch.observe(row);
    return () => { watch.disconnect(); window.removeEventListener('resize', fit); };
  }, [mark]);
  const style = { '--kb-cue-x': `${place.x}px`, ...(place.tail === null ? {} : { '--kb-cue-tail': `${place.tail}px` }) } as CSSProperties;
  return <Cue {...cue} side={place.side} boxRef={box} style={style} />;
}
