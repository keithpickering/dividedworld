/**
 * Where Hot Box's released sweep rests, held by the words and not by px (docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, section 3, "The sweep rests", as issue #1356's answer
 * widened it: "Keep open the line sounds fine"). Let go and two lines stay open, the line the sweep stopped on and the last line it read out, and so does the clearing where it stopped (which can reach a
 * word on the next line before the sweep does, and a reader who lets go the moment a link opens keeps it). Each line is kept as the words that lay on it when the
 * sweep reached it, and the clearing as the word nearest it and its offset from that word, as character offsets into the text of a part of the post (`roots`: the words, or in a row each of the row's
 * parts, the postbit's among them); each band and the clearing are read again from those words' boxes now. They are taken as the sweep reaches each line, against the layout it read its lines in (`lineOn`), and
 * the clearing is placed among the words taken with its line (`pointFrom`): a hold that the post's laying out again lets go is let go after the words have moved, and the old layout's px read against
 * the new one would find whichever words sit there now. So when the post is laid out again (at the desktop's width the Lens narrows the post while
 * the sweep is held, and it widens back when the Lens closes), what rests open moves with its words, and never comes to sit over others.
 *
 * Offsets and not text nodes: the engine redraws a post's text pieces as the cover changes (engine/ui/bbcode/render.tsx cuts them at each covered range), so the nodes the words were in at the
 * release are not the nodes they are in a moment later, while the text itself is the same. A part whose text has changed since (its length is not what it was), a line with no words on it (an
 * author's row of empty canvas), and a browser that cannot measure a range (jsdom) each keep the band where it was, in px: the rest never throws and never closes for want of words.
 *
 * The words and the box are read with the post's row laid flat (the engine's `unturned`): a fold may be swinging it open, and a band read then would be kept as the sliver it was drawn as (#2437).
 *
 * Pure apart from measuring: nothing here is saved, sent or counted, and nothing reads who wrote or reacted.
 */

import { unturned } from '../../../../engine/ui/cards/body.ts';

/** A band down the smoke's box, in its px: open across the box's whole width, as a finished line of a held sweep is. */
export interface Band { readonly top: number; readonly bottom: number }

/** The words of a line in one part of the post: offsets `start` to `end` into the text of `roots()[root]`, whose text was `len` characters long at the release. */
export interface RestWords { readonly root: number; readonly start: number; readonly end: number; readonly len: number }

/** A line the sweep keeps open once let go: where it was in px at the release (the fallback), and the words that lay on it. */
export interface RestLine { readonly px: Band; readonly words: readonly RestWords[] }

/** Where the sweep's clearing stopped: its place in px at the release (the fallback), and the word nearest it with the clearing's offset from that word's first box, or null where there was none. */
export interface RestPoint { readonly px: { readonly x: number; readonly y: number }; readonly word: (RestWords & { readonly dx: number; readonly dy: number }) | null }

/** How far from the clearing's center a word is looked for, px: a little more than a clearing's radius. */
export const NEAR_PX = 120;

/** Whether a browser measures a range's boxes at all (jsdom does not). */
const measures = (): boolean => typeof document.createRange().getClientRects === 'function';

/** The text nodes of a part that are the post's to read: a visually hidden line (the way line, a live region) is not laid out where it reads. */
function texts(root: Element): Text[] {
  const out: Text[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (!n.parentElement?.closest('.kb-visually-hidden')) out.push(n as Text);
  return out;
}

/** Where the box's padding corner is on the page: what a band's px are measured from (the cover's own reading of a point, `coverAt`, is the same). */
function origin(box: Element): { x: number; y: number } {
  const r = box.getBoundingClientRect();
  return { x: r.left + box.clientLeft, y: r.top + box.clientTop };
}

/** A word of a part and its first box when it was taken, in the box's px: what a line's words and the clearing's nearest word are read from. */
export interface Mark extends RestWords { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

/** The words of every part whose first box reaches the rows `top` to `bottom` of the box (in its px) now, each with that box. Only a text node that reaches the rows is measured a word at a time. */
export function marksOn(roots: readonly Element[], box: Element, top: number, bottom: number): Mark[] {
  return measures() ? unturned(box, () => marksDrawn(roots, box, top, bottom)) : [];
}

function marksDrawn(roots: readonly Element[], box: Element, top: number, bottom: number): Mark[] {
  const o = origin(box), t = top + o.y, b = bottom + o.y;
  const out: Mark[] = [];
  roots.forEach((root, i) => {
    let at = 0;
    const found: Omit<Mark, 'len'>[] = [];
    for (const node of texts(root)) {
      const whole = document.createRange();
      whole.selectNodeContents(node);
      if (Array.from(whole.getClientRects()).some((r) => r.bottom >= t && r.top <= b)) {
        for (const m of node.data.matchAll(/\S+/gu)) {
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          const r = range.getClientRects()[0];
          if (r && r.bottom >= t && r.top <= b) found.push({ root: i, start: at + m.index, end: at + m.index + m[0].length, left: r.left - o.x, top: r.top - o.y, right: r.right - o.x, bottom: r.bottom - o.y });
        }
      }
      at += node.data.length;
    }
    for (const f of found) out.push({ ...f, len: at });
  });
  return out;
}

/** The words of a line (`band`, in the box's px) among `marks`: a word is on the line when the middle of its first box is inside the band. One `RestWords` for each part that has any, from its first such word's start to its last one's end. */
export function wordsIn(marks: readonly Mark[], band: Band): RestWords[] {
  const by = new Map<number, { start: number; end: number; len: number }>();
  for (const m of marks) {
    const mid = m.top + (m.bottom - m.top) / 2;
    if (mid < band.top || mid > band.bottom) continue;
    const w = by.get(m.root);
    if (!w) by.set(m.root, { start: m.start, end: m.end, len: m.len });
    else { w.start = Math.min(w.start, m.start); w.end = Math.max(w.end, m.end); }
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([root, w]) => ({ root, ...w }));
}

/** The words that lie on a line of the box (`band`, in its px) now (`wordsIn` of the words measured there). */
export function wordsOn(roots: readonly Element[], box: Element, band: Band): RestWords[] {
  return wordsIn(marksOn(roots, box, band.top, band.bottom), band);
}

/**
 * What a held sweep takes of a line as it reaches it, against the layout it read its lines in: the line's words, and the words near it with their boxes (within `NEAR_PX`), which the clearing
 * travelling it is placed by if the hold is let go there (`pointFrom`). Taken then, and not at the release, so a hold that the post's laying out again lets go never reads the old layout's px against the new.
 */
export function lineOn(roots: readonly Element[], box: Element, band: Band): { readonly words: RestWords[]; readonly near: Mark[] } {
  const near = marksOn(roots, box, band.top - NEAR_PX, band.bottom + NEAR_PX);
  return { words: wordsIn(near, band), near };
}

/** The boxes of the text from `start` to `end` of a part now, or null when the part's text is not the length it was (its words were redrawn as something else). */
export function rectsOf(root: Element, w: RestWords): DOMRect[] | null {
  const nodes = texts(root);
  const len = nodes.reduce((n, t) => n + t.data.length, 0);
  if (len !== w.len) return null;
  const range = document.createRange();
  let at = 0, started = false;
  for (const node of nodes) {
    const next = at + node.data.length;
    if (!started && w.start < next) { range.setStart(node, w.start - at); started = true; }
    if (started && w.end <= next) { range.setEnd(node, w.end - at); break; }
    at = next;
  }
  if (!started) return null;
  return Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
}

/**
 * The bands a resting line keeps open now, in the box's px: one for each part's words, from the top of their first box to the bottom of their last (a line the new layout wraps in two keeps both).
 * A part whose words cannot be found again gives none (a postbit's count that changed its text has nothing of the post to keep open); a line none of whose words can be is kept at its px at the release.
 */
export function bandsOf(line: RestLine, roots: readonly Element[], box: Element | null): Band[] {
  if (line.words.length === 0 || !box || !box.isConnected || !measures()) return [line.px];
  return unturned(box, () => bandsDrawn(line, roots, box));
}

function bandsDrawn(line: RestLine, roots: readonly Element[], box: Element): Band[] {
  const o = origin(box);
  const out: Band[] = [];
  for (const w of line.words) {
    const root = roots[w.root];
    const rects = root ? rectsOf(root, w) : null;
    if (!rects || rects.length === 0) continue;
    out.push({ top: Math.min(...rects.map((r) => r.top)) - o.y, bottom: Math.max(...rects.map((r) => r.bottom)) - o.y });
  }
  return out.length > 0 ? out : [line.px];
}

/** The word among `marks` nearest a point of the box (`px`, in the same layout's px), and the point's offset from the word's first box; none farther than `NEAR_PX`. Pure: the marks were measured when taken. */
export function pointFrom(marks: readonly Mark[], px: { readonly x: number; readonly y: number }): RestPoint {
  let best: { d: number; word: RestPoint['word'] } = { d: Number.POSITIVE_INFINITY, word: null };
  for (const m of marks) {
    const d = Math.hypot(Math.max(m.left - px.x, 0, px.x - m.right), Math.max(m.top - px.y, 0, px.y - m.bottom));
    if (d < best.d) best = { d, word: { root: m.root, start: m.start, end: m.end, len: m.len, dx: px.x - m.left, dy: px.y - m.top } };
  }
  return { px: { x: px.x, y: px.y }, word: best.d <= NEAR_PX ? best.word : null };
}

/** The word nearest a point of the box (`px`, in its px) now, in any part, and the point's offset from the word's first box. */
export function pointOn(roots: readonly Element[], box: Element, px: { readonly x: number; readonly y: number }): RestPoint {
  if (!measures()) return { px, word: null };
  return pointFrom(marksOn(roots, box, px.y - NEAR_PX, px.y + NEAR_PX), px);
}

/** Where a resting clearing is now, in the box's px: kept its offset from its word's first box, or at its px at the release where the word cannot be found again. */
export function pointOf(p: RestPoint, roots: readonly Element[], box: Element | null): { x: number; y: number } {
  const w = p.word;
  if (!w || !box || !box.isConnected || !measures()) return { ...p.px };
  const root = roots[w.root];
  return unturned(box, () => {
    const r = root ? rectsOf(root, w)?.[0] : undefined;
    if (!r) return { ...p.px };
    const o = origin(box);
    return { x: r.left + w.dx - o.x, y: r.top + w.dy - o.y };
  });
}
