/**
 * The engine's judging of a post's covered words ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, sections 2.2 and 5): which
 * words a cover hides, so the renderer (engine/ui/bbcode/render.tsx) can draw them hidden from a screen reader and a selection, and which links and buttons Tab may still reach.
 *
 * Pure apart from measuring. `judgeWords` reads the text in the pieces the renderer tagged (`[attr]`, the piece's offset into the post's visible text), measures each word's box with a
 * range and asks the cover at points along the middle of it: 51 of them, the way Whoops!'s `coveredLines` samples a line. A word is covered when half of it or more is, which is the share the
 * design settled on for every card, so none judges its own. The covered words that sit together come back as one range, so the spans the renderer draws grow with how patchy the cover is, never
 * with the post's length. A piece that says where it ends (`[attr]-end`, a replace stretch: what it draws is not the words it stands for) is one unit, judged as a whole by its own boxes, leaving out a part marked
 * `data-kb-measure="skip"` (a secret emoji's tip, which stands off its picture). A unit whose picture has not loaded, or has no box, is covered while a cover is registered: its box is not yet the picture's.
 *
 * `reachable` takes the focusables the unread words leave behind out of the Tab order (`tabindex="-1"`) and puts them back when they are open again. It writes only what it found and only
 * undoes what it wrote: what it replaced is kept in a WeakMap, and an attribute the page has drawn since (React's own `tabIndex`) is never overwritten by the restore. A focusable whose words are wholly unread but not in tagged pieces (a `[url]`'s)
 * is also hidden from a screen reader (`aria-hidden`, `data-kb-unread`), and its words are judged for a selection by their own judge (`at`, the second argument): wholly covered by it they are out of a selection and a quote (`data-kb-covered`,
 * `data-kb-quotable="hidden"`), otherwise they are selectable and `data-kb-quotable="shown"`, as a tagged piece's open words are. `reselect` judges that side again at a press or a selection's start. What a card lifted over its own cover (`[data-kb-over-ink]`) is never touched.
 *
 * `coverPictures` hides a covered posted picture from a screen reader the same way a covered word is, and `reachable` judges a link around one by the picture.
 *
 * `heldStretch`, `keepHeld` and `selectionTouches` are what lets a judgment be drawn while a selection lies on some of the words (Effects.tsx): the stretch of pieces the selection lies on, the ranges drawn with that stretch kept as
 * it was, and whether the selection lies on a link.
 *
 * `judgeWords`, `reachable` and `reselect` judge with the row laid flat (`unturned`, body.ts): a fold's swing turns the row, a post opened from one first has a size then, and nothing asks again when the swing ends (#2437). The whole
 * judgment is inside it and not the words' boxes alone, since a cover reads its own box as it answers.
 *
 * None of them reads who owns what: the covers are models of the picture alone.
 */
import type { CoveredRange } from '../bbcode/cover.tsx';
import { unturned } from './body.ts';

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
  return shareOf(Array.from(range.getClientRects()), isCovered);
}

/**
 * What marks the part of a unit (`[attr]-end`) that is not what the unit draws, and is left out of its boxes: a secret emoji's tip (SecretEmoji.tsx), which stands off the picture, so a range over the whole unit (whose
 * boxes a browser gives for its text, the tip's included) would judge the picture by where its tip stands.
 */
const UNMEASURED = '[data-kb-measure="skip"]';

/**
 * The boxes of a unit (`[attr]-end`): a range over its contents, as a replace stretch's words are measured, unless something in it is marked `UNMEASURED`; then each node beside the marked ones, by its own range, so a
 * secret emoji's picture is its `img`'s box alone.
 */
function unitRects(unit: Element): DOMRect[] {
  const range = document.createRange();
  if (!unit.querySelector(UNMEASURED)) {
    range.selectNodeContents(unit);
    return Array.from(range.getClientRects());
  }
  const out: DOMRect[] = [];
  for (const child of Array.from(unit.childNodes)) {
    if (child instanceof Element && child.matches(UNMEASURED)) continue;
    if (child instanceof Element && child.querySelector(UNMEASURED)) { out.push(...unitRects(child)); continue; }
    range.selectNode(child);
    out.push(...Array.from(range.getClientRects()));
  }
  return out;
}

/**
 * Whether a picture the unit is measured by (an `img` outside its `UNMEASURED` part: a secret emoji's) cannot be judged yet: it has not loaded, or it has no box with any width. Until a picture loads, its box is not the
 * picture's (the secret emoji's is 1.25em tall and as wide as the picture, so zero wide), and a unit judged by it would be open under any cover, its alt and its tip read out with the codeword. Such a unit fails closed,
 * as a browser that cannot measure does; Effects.tsx judges the words again when a picture in them loads.
 */
function unsized(unit: Element): boolean {
  for (const img of Array.from(unit.querySelectorAll('img'))) {
    if (img.closest(UNMEASURED)) continue;
    if (!img.complete) return true;
    const range = document.createRange();
    range.selectNode(img);
    if (!Array.from(range.getClientRects()).some((r) => r.width > 0)) return true;
  }
  return false;
}

/**
 * Whether the cover is over half or more of a unit the renderer drew as one (`[attr]-end`: a replace stretch, a secret emoji's picture), by its own boxes (`unitRects`); open where it has none, covered where nothing can be
 * measured, as `wordCovered`, and covered while a picture it is judged by has no box yet (`unsized`). It is asked only while a cover is registered (`judgeWords`, and `shownWords` with a judge).
 */
export function unitCovered(unit: Element, isCovered: CoveredAt): boolean {
  if (!measures()) return true;
  if (unsized(unit)) return true;
  const s = shareOf(unitRects(unit), isCovered);
  return s !== null && s >= HALF;
}

/** The share of `rects` the cover is over (see `share`). */
function shareOf(rects: readonly DOMRect[], isCovered: CoveredAt): number | null {
  let hits = 0;
  let total = 0;
  for (const rect of rects) {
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
 * Whether the cover is over half of `range` or more, which is the share that makes a word covered everywhere (`judgeWords`, `textCovered`). A range with no box to judge (hidden, in a closed fold) is open here, as in `judgeWords`; in a
 * browser that cannot measure one every range is covered, which is all the engine can promise there while a cover is registered (the quote and the copy ask only then).
 */
export function wordCovered(range: Range, isCovered: CoveredAt): boolean {
  if (!measures()) return true;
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
  return unturned(root, () => judgeDrawn(root, attr, isCovered));
}

function judgeDrawn(root: HTMLElement, attr: string, isCovered: CoveredAt): CoveredRange[] {
  const pieces = Array.from(root.querySelectorAll<HTMLElement>(`[${attr}]`));
  const units: Unit[] = [];
  const canMeasure = measures();
  for (const piece of pieces) {
    const start = Number(piece.getAttribute(attr));
    if (!Number.isFinite(start)) continue;
    const endAttr = piece.getAttribute(`${attr}-end`);
    if (endAttr !== null) {
      const end = Number(endAttr);
      // A stretch with no box is an open unit: it breaks a merge, as a word with no box does. A browser that cannot measure finds it covered.
      units.push({ start, end, covered: unitCovered(piece, isCovered) });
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
        // A word with no box (hidden, in a closed fold) is an open unit of its own, so covered words either side of it are not one range.
        units.push({ start: at + m.index!, end: at + m.index! + m[0].length, covered: s !== null && s >= HALF });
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

/** What `reachable` found on an element it took out of the Tab order or hid the words of: whether it wrote the tabindex (and what it was, null for none), and, for each attribute it wrote to hide untagged words, what it was before (`orig`) and what it wrote (`wrote`). */
interface Found { readonly was: string | null; readonly tabbed: boolean; readonly orig: Record<string, string | null>; readonly wrote: Record<string, string> }
const found = new WeakMap<Element, Found>();

/** The tabindex the engine writes: out of the Tab order, still focusable by a script and a press. */
const OUT = '-1';

/** Writes `value` (null: give back) to `attr` of `el`, keeping what was there; an attribute the page has drawn since is the page's, and is neither overwritten nor restored. */
function write(el: Element, rec: Found, attr: string, value: string | null): void {
  if (value === null) {
    if (!(attr in rec.wrote)) return;
    if (el.getAttribute(attr) === rec.wrote[attr]) {
      const was = rec.orig[attr] ?? null;
      if (was === null) el.removeAttribute(attr); else el.setAttribute(attr, was);
    }
    delete rec.wrote[attr];
    delete rec.orig[attr];
    return;
  }
  if (attr in rec.wrote) { if (el.getAttribute(attr) !== rec.wrote[attr]) return; } else rec.orig[attr] = el.getAttribute(attr);
  el.setAttribute(attr, value);
  rec.wrote[attr] = value;
}

/** What the selection judges of a hidden link's untagged words: wholly covered by `at` it is out of a selection and a quote; open by `at` (though unread) it is selectable, and `shown` keeps a copy and a quote from skipping it for its `aria-hidden`. */
function writeSelection(el: Element, rec: Found, selected: boolean): void {
  write(el, rec, 'data-kb-covered', selected ? '' : null);
  write(el, rec, 'data-kb-quotable', selected ? 'hidden' : 'shown');
}

/**
 * Whether the text of `el` lies wholly under a cover: it has some, and no word of it is outside. A word in a piece the renderer tagged (`[data-kb-at]`) is covered when the piece carries `mark` (`data-kb-unread` for Tab and a
 * screen reader, `data-kb-covered` for a selection; each judged once, by `judgeWords`); a word the renderer has no offset for (the words of a `[url]` are not in the post's visible text) is judged here by its own box, as `judgeWords`
 * judges one. Null when `el` has no words.
 */
function textCovered(el: Element, root: Element, isCovered: CoveredAt, mark: string): { readonly covered: boolean; readonly untagged: boolean } | null {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let any = false;
  let untagged = false;
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const data = node.nodeValue ?? '';
    if (!data.trim()) continue;
    any = true;
    const parent = node.parentElement;
    const piece = parent?.closest('[data-kb-at]');
    if (piece) {
      // The piece's own mark, never one this module put on `el` (a link marked covered would otherwise hold its own open words shut).
      if (!piece.hasAttribute(mark) || !root.contains(piece)) return { covered: false, untagged };
      continue;
    }
    untagged = true;
    if (!measures()) continue;
    for (const m of data.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, m.index!);
      range.setEnd(node, m.index! + m[0].length);
      const s = share(range, isCovered);
      // A word with no box is open (as in `judgeWords`), so a link holding one is never wholly covered.
      if (s === null || s < HALF) return { covered: false, untagged };
    }
  }
  return any ? { covered: true, untagged } : null;
}

/**
 * Takes each focusable under `root` that the cover leaves no way to out of the Tab order, and gives back each one that is open again. One is taken out when its text lies wholly in spans unread (`isCovered`: what Tab and a screen
 * reader follow), or with no text whose box's center is covered (a box with no size is not judged). With no cover (`null`) every one is given back. Returns the elements it has just taken out, so the caller can move focus off one.
 *
 * The words of a link are not tagged by the renderer, so the link holds them: unread, it is `aria-hidden` and `data-kb-unread`; and by `selecting` (what a selection follows, `Obscured.at`; `isCovered` where none is given), wholly covered
 * it is also `data-kb-covered` and `data-kb-quotable="hidden"`, and open it is `data-kb-quotable="shown"`, so a copy or a quote does not skip it for its `aria-hidden` (shown.ts judges each word again by `at` when it is made). A link `holdSelection` names keeps its
 * selection side as it is (a selection lies on its words, and rewriting it would change what that selection holds); `reselect`, or a later call that does not name it, judges it again.
 */
export function reachable(root: HTMLElement, isCovered: CoveredAt | null, selecting: CoveredAt | null = isCovered, holdSelection: (el: HTMLElement) => boolean = () => false): HTMLElement[] {
  return unturned(root, () => reachDrawn(root, isCovered, selecting, holdSelection));
}

function reachDrawn(root: HTMLElement, isCovered: CoveredAt | null, selecting: CoveredAt | null, holdSelection: (el: HTMLElement) => boolean): HTMLElement[] {
  const hid: HTMLElement[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))) {
    if (el.closest('[data-kb-over-ink]')) continue;
    const words = isCovered === null ? null : textCovered(el, root, isCovered, 'data-kb-unread');
    /* A link around a posted picture is judged by the picture, not by its own line box: by its words where it has any, which only the link can hide, and else it goes only when every picture in it is covered. */
    const pictures = isCovered === null ? [] : Array.from(el.querySelectorAll<HTMLImageElement>(PICTURE));
    let cut = words?.covered ?? false;
    if (pictures.length > 0 && isCovered !== null) {
      cut = words?.covered ?? pictures.every((img) => pictureCovered(img, isCovered));
    } else if (words === null && isCovered !== null) {
      const rect = el.getBoundingClientRect();
      cut = rect.width > 0 && rect.height > 0 && isCovered(rect.left + rect.width / 2, rect.top + rect.height / 2);
    }
    let rec = found.get(el);
    if (cut) {
      // Words the renderer did not tag (a link's) have no span to hide them, so the focusable that holds them is hidden whole; so is one that holds only covered pictures, which would be a link with no name.
      const hide = words?.untagged === true || (words === null && pictures.length > 0);
      /* One the page already took out of the Tab order keeps that as it is; its untagged words are still hidden, since they are unread all the same. */
      const out = el.getAttribute('tabindex') === OUT;
      if (!rec) {
        if (out && !hide) continue;
        rec = { was: el.getAttribute('tabindex'), tabbed: !out, orig: {}, wrote: {} };
        found.set(el, rec);
        if (!out) { el.setAttribute('tabindex', OUT); hid.push(el); }
      }
      if (hide) {
        write(el, rec, 'aria-hidden', 'true');
        write(el, rec, 'data-kb-unread', '');
        /* A link with no words has none to keep out of a selection or a quote, and a quote still reads its picture as the gap it is. */
        if (!holdSelection(el)) writeSelection(el, rec, words !== null && selecting !== null && (selecting === isCovered ? true : textCovered(el, root, selecting, 'data-kb-covered')?.covered === true));
      }
    } else if (rec) {
      found.delete(el);
      /* Only what the engine wrote is undone: a tabindex the page drew since is the page's. */
      if (rec.tabbed && el.getAttribute('tabindex') === OUT) {
        if (rec.was === null) el.removeAttribute('tabindex'); else el.setAttribute('tabindex', rec.was);
      }
      for (const a of Object.keys(rec.wrote)) write(el, rec, a, null);
    }
  }
  return hid;
}

/**
 * Judges again, by `selecting`, the selection side of each link `reachable` has hidden the words of (a press, or a selection starting: the cover as it stood just before it). Writes only what `reachable` would, and touches no tabindex.
 * A link `holdSelection` names is left as it is, as `reachable` leaves it.
 */
export function reselect(root: HTMLElement, selecting: CoveredAt, holdSelection: (el: HTMLElement) => boolean = () => false): void {
  unturned(root, () => {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))) {
      const rec = found.get(el);
      if (!rec || !('aria-hidden' in rec.wrote) || el.closest('[data-kb-over-ink]') || holdSelection(el)) continue;
      writeSelection(el, rec, textCovered(el, root, selecting, 'data-kb-covered')?.covered === true);
    }
  });
}

/**
 * The ranges to draw while a selection lies on the stretch `held` of the words (`heldStretch`): `drawn`, the ranges drawn now, inside it, and `latest`, the newest judgment, outside it. A range across either edge is split there, so a
 * piece is cut at both edges and none inside the stretch is cut differently: the pieces the selection lies on are drawn with the same offsets, words and marks, and React keeps their text nodes (Effects.tsx). Sorted and not
 * overlapping, as both lists are; the edges are piece edges (the selection's pieces' own), so cutting at them cuts no piece that was whole.
 */
export function keepHeld(drawn: readonly CoveredRange[], latest: readonly CoveredRange[], held: readonly [number, number]): readonly CoveredRange[] {
  const [a, b] = held;
  const out: CoveredRange[] = [];
  for (const r of latest) if (r[0] < a) out.push([r[0], Math.min(r[1], a)]);
  for (const r of drawn) { const s = Math.max(r[0], a), e = Math.min(r[1], b); if (s < e) out.push([s, e]); }
  for (const r of latest) if (r[1] > b) out.push([Math.max(r[0], b), r[1]]);
  return out;
}

/** Each range of `sel` that lies in the words: all of them while it is not collapsed, and a collapsed one (a caret) only when `caret` says so (a press is down, so it is a drag's anchor). */
function rangesOf(sel: Selection | null, caret: boolean): Range[] {
  if (!sel || sel.rangeCount === 0 || (sel.isCollapsed && !caret)) return [];
  const out: Range[] = [];
  for (let i = 0; i < sel.rangeCount; i++) out.push(sel.getRangeAt(i));
  return out;
}

/**
 * The stretch of the visible text that the selection `sel` lies on in the words under `root`, in the offsets of the pieces the renderer tagged (`[data-kb-at]`, or a redrawer's `attr`): from the start of the first piece it touches to the end of the last
 * (a piece's `-end`, or its start and its words' length). From 0 where it starts before `root`, and to the end (`Infinity`) where it ends after it. Null when it touches no piece: nothing need be held. A caret counts only when
 * `caret` says so (see `rangesOf`).
 */
export function heldStretch(root: HTMLElement, sel: Selection | null, caret: boolean, attr = 'data-kb-at'): readonly [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const range of rangesOf(sel, caret)) {
    if (!range.intersectsNode(root)) continue;
    if (!root.contains(range.startContainer)) lo = 0;
    if (!root.contains(range.endContainer)) hi = Infinity;
    for (const piece of Array.from(root.querySelectorAll<HTMLElement>(`[${attr}]`))) {
      if (!range.intersectsNode(piece)) continue;
      const start = Number(piece.getAttribute(attr));
      const end = piece.getAttribute(`${attr}-end`);
      lo = Math.min(lo, start);
      hi = Math.max(hi, end === null ? start + (piece.textContent?.length ?? 0) : Number(end));
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/** Whether the selection `sel` lies on `el`, wholly or partly (a caret counts only when `caret` says so, as in `heldStretch`): a link whose words the selection lies on keeps its selection side while it does (Effects.tsx). */
export function selectionTouches(el: Node, sel: Selection | null, caret: boolean): boolean {
  return rangesOf(sel, caret).some((r) => r.intersectsNode(el));
}

/** The posted pictures a renderer draws (`img.kb-bb-img`), which `coverPictures` judges; an instance's or a secret emoji's pictures are not among them. */
export const PICTURE = 'img.kb-bb-img';
/** The rows a picture's box is sampled in: a word is a line high and one row judges it, a picture is not. */
const ROWS = 9;

/**
 * Whether a picture is covered: half or more of its box, sampled in `ROWS` rows (each the way a word is, `shareOf`). Covered too while it has not loaded or has no box (`unsized`: its box is not yet the picture's; one
 * that failed is complete and is judged by the box its alternative text takes), and where nothing can be measured, as `unitCovered`.
 */
function pictureCovered(img: HTMLImageElement, isCovered: CoveredAt): boolean {
  if (!measures() || !img.complete) return true;
  const range = document.createRange();
  range.selectNode(img);
  const rows: DOMRect[] = [];
  for (const r of Array.from(range.getClientRects())) {
    if (r.width <= 0 || r.height <= 0) continue;
    for (let i = 0; i < ROWS; i++) rows.push({ left: r.left, width: r.width, top: r.top + (r.height * i) / ROWS, height: r.height / ROWS } as DOMRect);
  }
  const s = shareOf(rows, isCovered);
  return s === null || s >= HALF;
}

/** The pictures `coverPictures` has hidden, so it gives back only what it wrote. */
const hiddenPictures = new WeakSet<Element>();

/**
 * Hides each covered picture under `root` from a screen reader (`aria-hidden`), its alternative text being the words a cover would hide ("An obstacle blocks only what it sits on"), and gives back each one that is open
 * again, all of them with no cover (`null`). `isCovered` is what a screen reader follows (`Obscured.reading`, or `at`). An `aria-hidden` the page drew is never touched. A post with no picture is not measured.
 */
export function coverPictures(root: HTMLElement, isCovered: CoveredAt | null): void {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>(PICTURE));
  if (images.length === 0) return;
  const judged = (): boolean[] => images.map((img) => isCovered !== null && pictureCovered(img, isCovered));
  const covered = isCovered === null ? judged() : unturned(root, judged);
  images.forEach((img, i) => {
    if (covered[i]) {
      if (!hiddenPictures.has(img) && img.hasAttribute('aria-hidden')) return;
      hiddenPictures.add(img);
      img.setAttribute('aria-hidden', 'true');
    } else if (hiddenPictures.delete(img)) img.removeAttribute('aria-hidden');
  });
}
