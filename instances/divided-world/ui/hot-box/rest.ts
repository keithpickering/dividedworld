/**
 * Where Hot Box's released sweep rests, held by the words and not by px (docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, section 3, "The sweep rests", as issue #1356's answer
 * widened it: "Keep open the line sounds fine"). Let go and two lines stay open, the line the sweep stopped on and the last line it read out, and so does the clearing where it stopped (which can reach a
 * word on the next line before the sweep does, and a reader who lets go the moment a link opens keeps it). Each line is kept as the words that lay on it when the
 * sweep was let go, and the clearing as the word nearest it and its offset from that word, as character offsets into the text of a part of the post (`roots`: the words, or in a row each of the row's
 * parts, the postbit's among them); each band and the clearing are read again from those words' boxes now. So when the post is laid out again (at the desktop's width the Lens narrows the post while
 * the sweep is held, and it widens back when the Lens closes), what rests open moves with its words, and never comes to sit over others.
 *
 * Offsets and not text nodes: the engine redraws a post's text pieces as the cover changes (engine/ui/bbcode/render.tsx cuts them at each covered range), so the nodes the words were in at the
 * release are not the nodes they are in a moment later, while the text itself is the same. A part whose text has changed since (its length is not what it was), a line with no words on it (an
 * author's row of empty canvas), and a browser that cannot measure a range (jsdom) each keep the band where it was, in px: the rest never throws and never closes for want of words.
 *
 * Pure apart from measuring: nothing here is saved, sent or counted, and nothing reads who wrote or reacted.
 */

/** A band down the smoke's box, in its px: open across the box's whole width, as a finished line of a held sweep is. */
export interface Band { readonly top: number; readonly bottom: number }

/** The words of a line in one part of the post: offsets `start` to `end` into the text of `roots()[root]`, whose text was `len` characters long at the release. */
export interface RestWords { readonly root: number; readonly start: number; readonly end: number; readonly len: number }

/** A line the sweep keeps open once let go: where it was in px at the release (the fallback), and the words that lay on it. */
export interface RestLine { readonly px: Band; readonly words: readonly RestWords[] }

/** Where the sweep's clearing stopped: its place in px at the release (the fallback), and the word nearest it with the clearing's offset from that word's first box, or null where there was none. */
export interface RestPoint { readonly px: { readonly x: number; readonly y: number }; readonly word: (RestWords & { readonly dx: number; readonly dy: number }) | null }

/** How far from the clearing's center a word is looked for, px: a little more than a clearing's radius. */
const NEAR_PX = 120;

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

/**
 * The words that lie on a line of the box (`band`, in its px) now, in each part: a word is on the line when the middle of its first box is inside the band. One `RestWords` for each part that has
 * any, from its first such word's start to its last one's end. Read once, at the release.
 */
export function wordsOn(roots: readonly Element[], box: Element, band: Band): RestWords[] {
  if (!measures()) return [];
  const o = origin(box), top = band.top + o.y, bottom = band.bottom + o.y;
  const out: RestWords[] = [];
  roots.forEach((root, i) => {
    let at = 0, start = -1, end = -1;
    for (const node of texts(root)) {
      const data = node.data;
      const whole = document.createRange();
      whole.selectNodeContents(node);
      /* A node with no box on the line is passed by whole: only a node that reaches the band is measured a word at a time. */
      if (Array.from(whole.getClientRects()).some((r) => r.bottom > top && r.top < bottom)) {
        for (const m of data.matchAll(/\S+/gu)) {
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          const r = range.getClientRects()[0];
          if (!r) continue;
          const mid = r.top + r.height / 2;
          if (mid < top || mid > bottom) continue;
          if (start < 0) start = at + m.index;
          end = at + m.index + m[0].length;
        }
      }
      at += data.length;
    }
    if (start >= 0) out.push({ root: i, start, end, len: at });
  });
  return out;
}

/** The boxes of the text from `start` to `end` of a part now, or null when the part's text is not the length it was (its words were redrawn as something else). */
function rectsOf(root: Element, w: RestWords): DOMRect[] | null {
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

/** The word nearest a point of the box (`px`, in its px) now, in any part, and the point's offset from the word's first box: read once, at the release. */
export function pointOn(roots: readonly Element[], box: Element, px: { readonly x: number; readonly y: number }): RestPoint {
  if (!measures()) return { px, word: null };
  const o = origin(box), x = px.x + o.x, y = px.y + o.y;
  let best: { d: number; word: RestPoint['word'] } = { d: Number.POSITIVE_INFINITY, word: null };
  roots.forEach((root, i) => {
    let at = 0;
    const found: { start: number; end: number; r: DOMRect }[] = [];
    for (const node of texts(root)) {
      const whole = document.createRange();
      whole.selectNodeContents(node);
      if (Array.from(whole.getClientRects()).some((r) => r.bottom > y - NEAR_PX && r.top < y + NEAR_PX)) {
        for (const m of node.data.matchAll(/\S+/gu)) {
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          const r = range.getClientRects()[0];
          if (r) found.push({ start: at + m.index, end: at + m.index + m[0].length, r });
        }
      }
      at += node.data.length;
    }
    for (const f of found) {
      const d = Math.hypot(Math.max(f.r.left - x, 0, x - f.r.right), Math.max(f.r.top - y, 0, y - f.r.bottom));
      if (d < best.d) best = { d, word: { root: i, start: f.start, end: f.end, len: at, dx: x - f.r.left, dy: y - f.r.top } };
    }
  });
  return { px, word: best.d <= NEAR_PX ? best.word : null };
}

/** Where a resting clearing is now, in the box's px: kept its offset from its word's first box, or at its px at the release where the word cannot be found again. */
export function pointOf(p: RestPoint, roots: readonly Element[], box: Element | null): { x: number; y: number } {
  const w = p.word;
  if (!w || !box || !box.isConnected || !measures()) return { ...p.px };
  const root = roots[w.root];
  const r = root ? rectsOf(root, w)?.[0] : undefined;
  if (!r) return { ...p.px };
  const o = origin(box);
  return { x: r.left + w.dx - o.x, y: r.top + w.dy - o.y };
}
