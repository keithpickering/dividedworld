/**
 * The cue (docs/plans/2026-12-11-effect-cues-design.md, section 6): a small glass panel beside a Mark that says, in a few words and
 * one looping drawing, the way through an effect the screen does not label. It is the glass tooltip's look (glass/tooltip.css) with a
 * gesture first, the words, a thin rule and a ✕ that closes it. It is no live region and takes no focus: while it shows, its Mark names
 * the words (`id`) as its description. Its place and its clock belong to the Mark, which also says on which side of it the cue stands (`side`, drawn as `data-kb-side`).
 */
import { createPortal } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type JSX, type ReactNode, type Ref, type RefObject } from 'react';
import { useKayfa } from '../context.tsx';
import { rowOfStrip, useRowFold } from '../thread/fold.tsx';
import { useTipsStore } from '../tips/Tips.tsx';
import { createCuePage, type CuePage } from './cue-page.ts';
import type { CueMemory, CuePlace } from './cues.ts';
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
  /** The mark is under an effect's cover, so the cue stands over the cover with no tail: the line to a mark that cannot be seen would point at the cover. Drawn as `data-kb-over`, not `data-kb-covered`, which is the engine's for words an effect covers. */
  readonly over?: boolean;
  /** The cue's box, for the mark that places it (`PlacedCue`). */
  readonly boxRef?: Ref<HTMLDivElement>;
  /** Its place in the strip: custom properties the stylesheet reads (marks.css). */
  readonly style?: CSSProperties;
}

export function Cue({ id, words, gesture, onClose, side = 'left', over = false, boxRef, style }: CueProps): JSX.Element {
  return (
    <div className="kb-cue" data-kb-cue="" data-kb-side={side} data-kb-over={over ? '' : undefined} ref={boxRef} style={style}>
      <Gesture gesture={gesture} />
      <span id={id} className="kb-cue-words">{words}</span>
      <span className="kb-cue-rule" aria-hidden="true" />
      {/* Over a cover the mark is inert and its own description is never read, so the ✕ carries the words. */}
      <button type="button" className="kb-cue-close" aria-label="Close tip" aria-describedby={over ? id : undefined} onClick={onClose}><span aria-hidden="true">✕</span></button>
      {!over && <span className="kb-cue-tail" aria-hidden="true" />}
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
  const tipsRef = useRef(tips);
  tipsRef.current = tips;
  /* The page's cue lives as long as this provider: what this page followed, closed and hid, and every mark's registration, are the page's. The tips store is made anew whenever the session's account changes (TipsProvider), often after the page loaded, so a page keyed to it would forget them and show a cue the reader just followed. `shown` reaches the current store through a ref; `setOpen` follows it below. */
  const page = useState(() => createCuePage({
    close: (card) => apiRef.current.closeCue(card),
    follow: (card) => apiRef.current.followCue(card),
    shown: () => tipsRef.current.spend('cue'),
  }))[0];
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

/** Ends a card's cue on this page, for a control that opens a Lens for more than one card ("+N", cards/Marks.tsx). */
export const useHideCue = (): ((card: string) => void) => useContext(CueCtx).hide;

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
 * words, which the page's one observer judges; the store decides when the cue shows. `place` is where the card's effect stands among the post's (`CuePlace`), which the strip works
 * out for its marks (cards/Marks.tsx); a change of it is told to the store and the mark stays registered, so its clock runs on. "+N" offers itself once for each card it hides, all with the one button as `el`.
 */
export function useCue(card: string, cue: CardUi['cue'], el: RefObject<HTMLElement | null>, place?: CuePlace): MarkCue {
  const page = useContext(CueCtx);
  const id = useId();
  const live = useSyncExternalStore(page.subscribeLive, () => cue !== undefined && page.live(card), () => false);
  /* A row's strip is one node that its fold moves between the date row and the bar (thread/fold.tsx `FoldedRow`) without drawing it afresh: the mark registers again where it now hangs. */
  const inBar = useRowFold() !== null;
  const placed = useRef(place);
  placed.current = place;
  useEffect(() => {
    const mark = el.current;
    const row = rowOfStrip(mark?.closest('.kb-marks-anchor') ?? null);
    if (!live || !mark || !row) return;
    /* A post's date row, or the bar of a post that wears a fold (the bar is its date row then, and stays on the page while the row folds away). */
    const bar = mark.closest('.kb-fold-bar');
    if (!row.matches('header.kb-act-meta') && !bar) return;
    /* The bar is what is watched while folded: the post's words are hidden then, and the cue's own words ask the reader to open them. */
    const area = bar ?? row.parentElement?.querySelector(':scope > [data-kb-content-area]');
    if (!area) return;
    const withdraw = page.store.register(id, card, mark, placed.current);
    const unwatch = page.watch(area, (inView) => page.store.setInView(id, inView));
    return () => { unwatch(); withdraw(); };
  }, [page, id, card, live, el, inBar]);
  /* The store keeps the place it has where nothing in it changed, so the object may be a new one on every draw. */
  useEffect(() => { if (placed.current) page.store.setPlace(id, placed.current); }, [page, id, place?.pile, place?.rank, place?.under, place?.finished]);
  const subscribe = useCallback((l: () => void) => (live ? page.store.subscribe(l) : () => {}), [page, live]);
  const showing = useSyncExternalStore(subscribe, () => live && page.store.showing() === id, () => false);
  const close = useCallback(() => {
    /* The cue goes with the press, so focus goes back to the mark it hangs beside. */
    const mark = el.current;
    mark?.focus();
    if (mark && document.activeElement !== mark) focusUnder(mark);
    page.close(card);
  }, [page, card, el]);
  const hide = useCallback(() => { page.hide(card); }, [page, card]);
  return { id: showing ? `${id}-cue` : null, close, hide };
}

/**
 * A mark under a shut cover is inert and takes no focus: it goes to the first of the cover's own controls that takes it (not a disabled, hidden or aria-hidden one),
 * else to the post's row, so it does not fall to the page. The tabindex that lets the row take it is given back when focus leaves.
 */
function focusUnder(mark: HTMLElement): void {
  const row = mark.closest<HTMLElement>('[data-kb-post-row]');
  if (!row) return;
  for (const control of row.querySelectorAll<HTMLElement>(':scope > .kb-row-cover :is(button, a[href], [tabindex]:not([tabindex="-1"]))')) {
    if (control.matches(':disabled') || control.closest('[hidden], [aria-hidden="true"]')) continue;
    control.focus();
    if (document.activeElement === control) return;
  }
  if (!row.hasAttribute('tabindex')) {
    row.tabIndex = -1;
    row.addEventListener('blur', () => row.removeAttribute('tabindex'), { once: true });
  }
  row.focus();
}

/** Where the cue stands against its mark, and how far it is from the strip's right edge. */
const GAP = 8;
const EDGE = 8;

/**
 * Whether an effect's cover paints over the mark: the topmost thing at the mark's center is in the post's own row (`host`), and is neither the mark (or a thing in it), nor
 * the cue, nor an ancestor of the mark. The test is made on the page's own paint, so it names no card and knows no cover's way of drawing: a cover, a fill layer, an
 * effect that reaches the date row all answer alike. Page chrome (a sticky masthead, a toast, a popover) is outside the row and is never a cover. An ancestor is no cover:
 * where the mark is inert (the engine makes a row's cells inert under a shut cover) the hit test passes through it to what lies under it. A mark outside the window has
 * nothing at its center, and a bare DOM has no `elementFromPoint`: neither is covered.
 */
function coveredAt(host: HTMLElement, mark: HTMLElement, cue: HTMLElement): boolean {
  if (typeof document.elementFromPoint !== 'function') return false;
  const r = mark.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return top !== null && host.contains(top) && !mark.contains(top) && !cue.contains(top) && !top.contains(mark);
}

/** One level over the row's topmost child (the cue's own slot left out): a cover or a layer of any rank stands under the cue. */
function over(host: HTMLElement, slot: HTMLElement): number {
  let z = 0;
  for (const child of host.children) if (child !== slot) z = Math.max(z, Number.parseInt(getComputedStyle(child).zIndex, 10) || 0);
  return z + 1;
}

interface Place {
  readonly side: 'left' | 'above';
  readonly x: number;
  readonly tail: number | null;
  /** Under a cover: the post's row, which then holds the cue, and the cue's place in it. */
  readonly over: boolean;
  readonly host: HTMLElement | null;
  readonly at: { readonly left: number; readonly top: number; readonly z: number } | null;
}

/**
 * The cue as the mark places it: its right edge `GAP` left of the mark, centered on it, in the post's date row; or above the mark with its tail down where
 * the row's own text would lie under it (the date), or the post's left edge would cut it. Measured here, from the row, and only when the cue is laid out:
 * the strip is out of the page's flow, so the measure is the whole of its place, and nothing around it moves. Never on a post's words.
 *
 * A mark an effect covers stays under it, as the effect draws it; the cue alone is drawn over the cover (data-kb-over, no tail), where it would stand if the mark showed.
 * The strip is under the cover and, under a shut cover, inert (its row's cells are), so the cue's ✕ would take no press there: the cue stands in the post's row then, placed from
 * the row's corner (`--kb-cue-left`, `--kb-cue-top`, `--kb-cue-z`), right after the row's header so the Tab order is the strip's.
 *
 * The cue is drawn into one slot (`data-kb-cue-slot`, display: contents), a plain element this component makes and moves between the strip and the row, so the cue is
 * the same element for its whole life: its entrance does not replay (it is also marked `data-kb-shown` once it has played, for a move after it) and focus on its ✕ is
 * kept. It is looked at again on a resize, on a scroll (a mark that was out of the window has no paint to test until it is in it; one measure a frame) and on a change of
 * the row's children, which are a cover or a layer coming or going or being raised in place (their style, class or inert).
 */
export function PlacedCue({ mark, ...cue }: Omit<CueProps, 'side' | 'over' | 'boxRef' | 'style'> & { readonly mark: RefObject<HTMLElement | null> }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const [slot] = useState(() => { const el = document.createElement('div'); el.setAttribute('data-kb-cue-slot', ''); return el; });
  const [place, setPlace] = useState<Place>({ side: 'left', x: GAP, tail: null, over: false, host: null, at: null });
  useLayoutEffect(() => {
    const el = box.current;
    const m = mark.current;
    const strip = m?.parentElement;
    const row = strip?.closest('header, .kb-fold-bar');
    if (!el || !strip || !m || !row) return;
    m.after(slot);
    /* Where the slot stands: in the strip right after its own mark (the Tab order is the mark, its ✕, then the strip's next mark), or in the post's row (right after the row's header where the header is one of its children). Focus on a thing inside it survives the move. */
    const seat = (host: HTMLElement | null) => {
      const focused = slot.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
      if (host === null) { if (m.nextElementSibling !== slot) m.after(slot); }
      else if (row.parentElement === host) { if (row.nextElementSibling !== slot) row.after(slot); }
      else if (slot.parentElement !== host) host.append(slot);
      if (focused && document.activeElement !== focused) focused.focus();
    };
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
      const beside = left >= floor;
      /* Centered over the mark, kept inside the window, with the tail still on the mark. */
      const centre = at.left + at.width / 2;
      const edge = Math.min(Math.max(centre - w / 2, EDGE), window.innerWidth - EDGE - w);
      /* The post's own row first: what is topmost must be inside it to be a cover. */
      const row0 = m.closest<HTMLElement>('[data-kb-post-row]');
      const covered = row0 !== null && coveredAt(row0, m, el);
      const host = covered ? row0 : null;
      seat(host);
      const corner = host?.getBoundingClientRect();
      /* Absolute against the row's padding box. */
      const from = (x: number, y: number) => (host && corner ? { left: Math.round((x - corner.left - host.clientLeft) * 100) / 100, top: Math.round((y - corner.top - host.clientTop) * 100) / 100, z: over(host, slot) } : null);
      const next: Place = beside
        ? { side: 'left', x: Math.round((end - at.left + GAP) * 100) / 100, tail: null, over: covered, host, at: from(left, at.top + at.height / 2 - el.offsetHeight / 2) }
        : { side: 'above', x: Math.round((end - (edge + w)) * 100) / 100, tail: Math.round((Math.min(Math.max(centre - edge, 14), w - 14)) * 100) / 100, over: covered, host, at: from(edge, at.top - 10 - el.offsetHeight) };
      setPlace((was) => (was.side === next.side && was.x === next.x && was.tail === next.tail && was.over === next.over && was.host === next.host && was.at?.left === next.at?.left && was.at?.top === next.at?.top && was.at?.z === next.at?.z ? was : next));
    };
    fit();
    let frame = 0;
    const later = () => { if (frame === 0) frame = requestAnimationFrame(() => { frame = 0; fit(); }); };
    /* The entrance has played: a later move of the slot does not play it again (cue.css). */
    const played = (e: Event) => { if (e.target === el) el.dataset.kbShown = ''; };
    el.addEventListener('animationend', played);
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', later, { passive: true });
    /* A cover or a fill layer coming or going is a child of the row gained or lost; one raised in place changes its style, class or inert. */
    const post = m.closest('[data-kb-post-row]');
    const change = typeof MutationObserver === 'undefined' || !post ? undefined : new MutationObserver(() => { watchRow(); later(); });
    const watchRow = () => {
      if (!change || !post) return;
      change.disconnect();
      change.observe(post, { childList: true });
      for (const child of post.children) if (child !== slot) change.observe(child, { attributes: true, attributeFilter: ['style', 'class', 'inert'] });
    };
    watchRow();
    const stop = () => {
      el.removeEventListener('animationend', played);
      window.removeEventListener('resize', fit);
      window.removeEventListener('scroll', later);
      if (frame !== 0) cancelAnimationFrame(frame);
      change?.disconnect();
      slot.remove();
    };
    if (typeof ResizeObserver === 'undefined') return stop;
    /* A mark gained or lost moves the strip's edge without resizing the cue, so the strip and the row are watched too. */
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    watch.observe(strip);
    watch.observe(row);
    return () => { watch.disconnect(); stop(); };
  }, [mark, slot]);
  const style = {
    '--kb-cue-x': `${place.x}px`,
    ...(place.tail === null ? {} : { '--kb-cue-tail': `${place.tail}px` }),
    ...(place.over && place.at ? { '--kb-cue-left': `${place.at.left}px`, '--kb-cue-top': `${place.at.top}px`, '--kb-cue-z': place.at.z } : {}),
  } as CSSProperties;
  return createPortal(<Cue {...cue} side={place.side} over={place.over} boxRef={box} style={style} />, slot);
}
