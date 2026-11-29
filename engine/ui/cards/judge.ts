/**
 * The engine's judging of a post's covered words ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, sections 2.2 and 5): which
 * words a cover hides, so the renderer (engine/ui/bbcode/render.tsx) can draw them hidden from a screen reader and a selection, and which links and buttons Tab may still reach.
 *
 * Pure apart from measuring. `judgeWords` reads the text in the pieces the renderer tagged (`[attr]`, the piece's offset into the post's visible text), measures each word's box with a
 * range and asks the cover at points along the middle of it: 51 of them, the way Whoops!'s `coveredLines` samples a line. A word is covered when half of it or more is, which is the share the
 * design settled on for every card, so none judges its own. The covered words that sit together come back as one range, so the spans the renderer draws grow with how patchy the cover is, never
 * with the post's length. A piece that says where it ends (`[attr]-end`, a replace stretch: what it draws is not the words it stands for) is one unit, judged as a whole.
 *
 * `reachable` takes the focusables the covered words leave behind out of the Tab order (`tabindex="-1"`) and puts them back when they are open again. It writes only what it found and only
 * undoes what it wrote: what it replaced is kept in a WeakMap, and a tabindex the page has drawn since (React's own `tabIndex`) is never overwritten by the restore. What a card lifted over its own
 * cover (`[data-kb-over-ink]`) is never touched.
 *
 * Neither reads who owns what: the covers are models of the picture alone.
 */
import type { CoveredRange } from '../bbcode/cover.tsx';

/** Whether the cover is over the point (viewport px). */
export type CoveredAt = (x: number, y: number) => boolean;

/** Points sampled along a word's middle. */
const SAMPLES = 51;
/** The share of a word that makes it covered: half, or more. */
const HALF = 0.5;

/** Where a focusable is judged to be reached by Tab: every kind of one the post's words may hold. */
const FOCUSABLE = 'a[href], button, [tabindex], input, select, textarea, summary';

/** Whether a browser measures a range's boxes at all (jsdom does not). */
const measures = (): boolean => typeof document.createRange().getClientRects === 'function';

/** The share of `range`'s boxes the cover is over, by samples along each box's middle, weighed by the box's width; null when the range has no box to judge (it is hidden, or empty). */
function share(range: Range, isCovered: CoveredAt): number | null {
  let hits = 0;
  let total = 0;
  for (const rect of Array.from(range.getClientRects())) {
    if (rect.width <= 0) continue;
    const y = rect.top + rect.height / 2;
    let own = 0;
    for (let i = 0; i < SAMPLES; i++) if (isCovered(rect.left + (rect.width * (i + 0.5)) / SAMPLES, y)) own++;
    hits += own * rect.width;
    total += SAMPLES * rect.width;
  }
  return total === 0 ? null : hits / total;
}

/**
 * Whether the cover is over half of `range` or more, which is the share that makes a word covered everywhere (`judgeWords`, `textCovered`). A range with no box to judge, or in a browser that cannot
 * measure one, is not covered here: the quote and the copy keep what they cannot judge (the renderer's own hiding is what `judgeWords` decides).
 */
export function wordCovered(range: Range, isCovered: CoveredAt): boolean {
  if (!measures()) return false;
  const s = share(range, isCovered);
  return s !== null && s >= HALF;
}

/** A word, or a whole replace stretch, and whether it is covered. */
interface Unit { readonly start: number; readonly end: number; readonly covered: boolean }

/**
 * The covered stretches of the words in the `[attr]` pieces under `root`, in visible-text offsets, ascending and merged where covered words meet (no open word between them). A browser that
 * cannot measure a range finds every piece covered: the old block behavior, which is all the engine can promise there.
 */
export function judgeWords(root: HTMLElement, attr: string, isCovered: CoveredAt): CoveredRange[] {
  const pieces = Array.from(root.querySelectorAll<HTMLElement>(`[${attr}]`));
  const units: Unit[] = [];
  const canMeasure = measures();
  for (const piece of pieces) {
    const start = Number(piece.getAttribute(attr));
    if (!Number.isFinite(start)) continue;
    const endAttr = piece.getAttribute(`${attr}-end`);
    if (endAttr !== null) {
      const end = Number(endAttr);
      if (!canMeasure) { units.push({ start, end, covered: true }); continue; }
      const range = document.createRange();
      range.selectNodeContents(piece);
      const s = share(range, isCovered);
      if (s !== null) units.push({ start, end, covered: s >= HALF });
      continue;
    }
    if (!canMeasure) {
      const length = piece.textContent?.length ?? 0;
      if (length > 0) units.push({ start, end: start + length, covered: true });
      continue;
    }
    const walk = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT);
    let at = start;
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const data = node.nodeValue ?? '';
      for (const m of data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, m.index!);
        range.setEnd(node, m.index! + m[0].length);
        const s = share(range, isCovered);
        if (s !== null) units.push({ start: at + m.index!, end: at + m.index! + m[0].length, covered: s >= HALF });
      }
      at += data.length;
    }
  }
  const out: [number, number][] = [];
  let open = true;
  for (const u of units) {
    if (!u.covered) { open = true; continue; }
    const last = out[out.length - 1];
    if (last && !open && u.start >= last[1]) last[1] = u.end;
    else out.push([u.start, u.end]);
    open = false;
  }
  return out;
}

/** What `reachable` found on an element it took out of the Tab order: its tabindex as it was (null for none). */
const found = new WeakMap<Element, { readonly was: string | null }>();

/** The tabindex the engine writes: out of the Tab order, still focusable by a script and a press. */
const OUT = '-1';

/**
 * Whether the text of `el` lies wholly under the cover: it has some, and no word of it is outside. A word in a piece the renderer tagged (`[data-kb-at]`) is covered when its piece lies in a covered span (judged
 * once, by `judgeWords`); a word the renderer has no offset for (the words of a `[url]` are not in the post's visible text) is judged here by its own box, as `judgeWords` judges one. Null when `el` has no words.
 */
function textCovered(el: Element, root: Element, isCovered: CoveredAt): boolean | null {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let any = false;
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const data = node.nodeValue ?? '';
    if (!data.trim()) continue;
    any = true;
    const parent = node.parentElement;
    if (parent?.closest(`[data-kb-at]`)) {
      const holder = parent.closest('[data-kb-covered]');
      if (!holder || !root.contains(holder)) return false;
      continue;
    }
    if (!measures()) continue;
    for (const m of data.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, m.index!);
      range.setEnd(node, m.index! + m[0].length);
      const s = share(range, isCovered);
      if (s !== null && s < HALF) return false;
    }
  }
  return any ? true : null;
}

/**
 * Takes each focusable under `root` that the cover leaves no way to out of the Tab order, and gives back each one that is open again. One is taken out when its text lies wholly in covered spans, or with no
 * text whose box's center is covered (a box with no size is not judged). With no cover (`null`) every one is given back. Returns the elements it has just taken out, so the caller can move focus off one.
 */
export function reachable(root: HTMLElement, isCovered: CoveredAt | null): HTMLElement[] {
  const hid: HTMLElement[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))) {
    if (el.closest('[data-kb-over-ink]')) continue;
    let cut = isCovered === null ? false : textCovered(el, root, isCovered);
    if (cut === null && isCovered !== null) {
      const rect = el.getBoundingClientRect();
      cut = rect.width > 0 && rect.height > 0 && isCovered(rect.left + rect.width / 2, rect.top + rect.height / 2);
    }
    const mine = found.get(el);
    if (cut) {
      if (mine || el.getAttribute('tabindex') === OUT) continue;
      found.set(el, { was: el.getAttribute('tabindex') });
      el.setAttribute('tabindex', OUT);
      hid.push(el);
    } else if (mine) {
      found.delete(el);
      /* Only what the engine wrote is undone: a tabindex the page drew since is the page's. */
      if (el.getAttribute('tabindex') === OUT) {
        if (mine.was === null) el.removeAttribute('tabindex'); else el.setAttribute('tabindex', mine.was);
      }
    }
  }
  return hid;
}
