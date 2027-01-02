/**
 * The words of a post's row as a reader sees them, read off the live row as it is laid out: for what each piece of Cut to Pieces shows (cut-to-pieces/faces.ts) and what each platform of Deplatformer wears
 * (deplatformer/pieces.ts). A word is whole, in a script written with no spaces each word a dictionary finds, and what an effect covers is left out ("An obstacle blocks only what it sits on"; engine/ui/cards/judge.ts).
 */
import { unitCovered, wordCovered, type CoveredAt } from '../../../engine/ui/cards/judge.ts';
import { coversOfBody } from '../../../engine/ui/cards/obscure.ts';
import { OVER_THE_SET } from './row-copy.ts';

/** What a word is never read across. */
const APART = 'br, img, video, canvas, svg';

/** The scripts written with no spaces between their words. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const dictionary = new Intl.Segmenter(undefined, { granularity: 'word' });
/** The words an effect covers, as the page itself says: the renderer's mark, or what an effect that hides words its own way (Autocorrect's tape) keeps from a screen reader and a quote both. */
export const UNREAD = '[data-kb-unread], [aria-hidden="true"][data-kb-quotable="hidden"]';

interface Segment { readonly node: Text; readonly start: number; readonly end: number }
/** A part of what is placed, and the part of the written word it is from: all of one text that stands between two spaces. */
interface Part extends Segment { readonly written: Segment }

const styleOf = (el: Element) => { const s = getComputedStyle(el); return (name: string): string => s.getPropertyValue(name) ?? ''; };

/** The rects of one line each, from the rects of a word's parts. */
function lines(rects: readonly DOMRect[]): { left: number; right: number; top: number; bottom: number }[] {
  const out: { left: number; right: number; top: number; bottom: number }[] = [];
  for (const r of rects) {
    const middle = (r.top + r.bottom) / 2;
    const on = out.find((l) => middle > l.top && middle < l.bottom);
    if (on) { on.left = Math.min(on.left, r.left); on.right = Math.max(on.right, r.right); }
    else out.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  }
  return out;
}

const textOf = (parts: readonly Segment[]) => parts.map(({ node, start, end }) => node.data.slice(start, end)).join('');

/** What is placed whole: the word itself, or each word of a stretch written with no spaces. */
function placeable(word: readonly Segment[]): readonly (readonly Part[])[] {
  const text = textOf(word);
  if (!UNSPACED.test(text)) return [word.map((part) => ({ ...part, written: part }))];
  return Array.from(dictionary.segment(text), ({ index, segment }) => {
    let at = 0;
    return word.flatMap((part) => {
      const { node, start, end } = part;
      const first = Math.max(start, start + index - at), last = Math.min(end, start + index + segment.length - at);
      at += end - start;
      return first < last ? [{ node, start: first, end: last, written: part }] : [];
    });
  });
}

/** Whether a node is in a shut spoiler and is not its title: a browser gives it a box, and draws nothing of it. */
const shutIn = (node: Node): boolean => {
  const box = node.parentElement;
  return box instanceof HTMLDetailsElement && !box.open && node !== box.querySelector(':scope > summary');
};

/** How `row`'s parts are seen: what is not drawn, what an ancestor's overflow leaves, what covers it, and what is behind a cover or marked unread. It holds what it has measured, so it is made for one reading. */
export function sightOf(row: HTMLElement) {
  /* The next shut cover (engine/ui/thread/cover.tsx) hides the row in the picture, so nothing but its own shows. */
  const shut = row.querySelector(':scope > .kb-row-under');

  /* Not drawn, by the element or anything up to the row. */
  const hidden = new Map<Element, boolean>();
  const gone = (el: Element): boolean => {
    if (el === row) return false;
    let is = hidden.get(el);
    if (is === undefined) {
      const style = styleOf(el);
      const box = el.getBoundingClientRect();
      is = shutIn(el) || style('opacity') === '0' || style('clip-path') === 'inset(50%)' || style('clip').startsWith('rect(0') || (style('overflow-x') === 'hidden' && box.width <= 1 && box.height <= 1) || gone(el.parentElement!);
      hidden.set(el, is);
    }
    return is;
  };
  const undrawn = (el: Element) => styleOf(el)('visibility') === 'hidden' || gone(el);
  /** What each ancestor clips to, asked once: a long post asks of the same few for every word. */
  const clips = new Map<Element, { readonly x: DOMRect | null; readonly y: DOMRect | null }>();
  const clipOf = (up: Element) => {
    let is = clips.get(up);
    if (is === undefined) {
      const style = styleOf(up);
      const shows = (name: string) => style(name) === '' || style(name) === 'visible';
      const by = up.getBoundingClientRect();
      is = { x: shows('overflow-x') ? null : by, y: shows('overflow-y') ? null : by };
      clips.set(up, is);
    }
    return is;
  };
  /** What an ancestor's overflow leaves of a box. */
  const clipped = (el: Node, box: { left: number; right: number; top: number; bottom: number }) => {
    let { left, right, top, bottom } = box;
    for (let up = el.parentElement; up && up !== row; up = up.parentElement) {
      const { x, y } = clipOf(up);
      if (x) { left = Math.max(left, x.left); right = Math.min(right, x.right); }
      if (y) { top = Math.max(top, y.top); bottom = Math.min(bottom, y.bottom); }
    }
    return { left, right, top, bottom };
  };
  /** The covers on the words `el` is among, judged as a screen reader judges them: these faces are read aloud. Null where nothing covers it. */
  const coverOf = (el: Element): CoveredAt | null => {
    const covers = coversOfBody(el)?.all() ?? [];
    return covers.length === 0 ? null : (x, y) => covers.some((c) => (c.reading ?? c.at)(x, y));
  };
  const behind = (el: Element) => (shut !== null && !shut.contains(el)) || el.closest(UNREAD) !== null;

  return { undrawn, clipped, coverOf, behind };
}

/**
 * Each written word under `root`, as the texts it is written in: a word goes across inline boxes and is parted by space, a break, a picture and a block. What is not a post's words is passed by (what is drawn over
 * the row, svg, and `skip`), and what is not displayed or is shut in a spoiler. With `below` (viewport px) nothing is measured or taken that starts at or under it.
 */
export function writtenWords(root: Element, take: (word: Segment[]) => void, { below, skip }: { readonly below?: number; readonly skip?: string } = {}): void {
  const passed = `svg, script, style, [data-kb-measure="skip"], ${OVER_THE_SET}${skip ? `, ${skip}` : ''}`;
  const range = document.createRange();
  let parts: Segment[] = [];
  const flush = () => {
    if (parts.length === 0) return;
    const word = parts;
    parts = [];
    take(word);
  };
  const walk = (el: Element) => {
    /* The words of an element's texts go down the page, so once one is past the cut there is nothing more of them to measure. */
    let done = false;
    for (const node of el.childNodes) {
      if (shutIn(node)) continue;
      if (node instanceof Text) {
        if (done) continue;
        for (const m of node.data.matchAll(/\s+|\S+/g)) {
          if (/\s/.test(m[0])) { flush(); continue; }
          if (below !== undefined) {
            range.setStart(node, m.index);
            range.setEnd(node, m.index + m[0].length);
            const first = range.getClientRects()[0];
            if (first && first.top >= below) { done = true; break; }
          }
          parts.push({ node, start: m.index, end: m.index + m[0].length });
        }
      } else if (node instanceof Element) {
        const skipped = node.matches(passed);
        const apart = node.matches(APART) || !/^(inline|contents)$/.test(styleOf(node)('display'));
        if (apart) flush();
        const past = below !== undefined && !skipped && node.getClientRects().length > 0 && node.getBoundingClientRect().top >= below;
        if (!skipped && !past && styleOf(node)('display') !== 'none') walk(node);
        if (apart) flush();
      }
    }
  };
  walk(root);
  flush();
}

/** A word that stands in the area read: its middle from the area's top left, its line's height, what of it is read (`''` where half of it or more is covered), whether any of it is, and what it is written in with no space (the same `run` for each word of that). */
export interface Word { readonly x: number; readonly y: number; readonly h: number; readonly text: string; readonly covered: boolean; readonly run: object }

/** The words under `root` whose middle is in the area `area.wide` by `area.tall` from `area.left`, `area.top` (viewport px), in the order they are written, as `sight` sees them. */
export function wordsIn(root: Element, area: { readonly left: number; readonly top: number; readonly wide: number; readonly tall: number }, sight: ReturnType<typeof sightOf>, skip?: string): Word[] {
  const { undrawn, clipped, coverOf, behind } = sight;
  const words: Word[] = [];
  const range = document.createRange();
  /** Whether a part of a written word is hidden: judged on its own text, as the engine judges it, so a word in two formattings may be half hidden. */
  const isHidden = ({ node, start, end }: Segment): boolean => {
    const el = node.parentElement!;
    if (behind(el)) return true;
    const under = coverOf(el);
    if (!under) return false;
    const unit = el.closest('[data-kb-at-end]');
    if (unit) return unitCovered(unit, under);
    range.setStart(node, start);
    range.setEnd(node, end);
    return wordCovered(range, under);
  };
  writtenWords(root, (word) => {
    const judged = new Map<Segment, boolean>();
    let run = {};
    for (const each of placeable(word)) {
      const rects = each.flatMap(({ node, start, end }) => { range.setStart(node, start); range.setEnd(node, end); return Array.from(range.getClientRects()).filter((r) => r.width > 0); });
      if (rects.length === 0) continue;
      const widest = lines(rects).reduce((a, b) => (b.right - b.left > a.right - a.left ? b : a));
      const x = (widest.left + widest.right) / 2, y = (widest.top + widest.bottom) / 2;
      const el = each[0]!.node.parentElement!;
      const [across, down] = [x - area.left, y - area.top];
      /* Words go down the page, so the rest of a long stretch is past the cut too. */
      if (down >= area.tall) return;
      if (across < 0 || across >= area.wide || down < 0 || undrawn(el)) continue;
      const shown = clipped(each[0]!.node, widest);
      if (x < shown.left || x > shown.right || y < shown.top || y > shown.bottom) continue;
      /* What of it is read: nothing covered, with a space where a covered part stood before, between or after what is; and none of it where half of it or more is covered. */
      let text = '', hid = 0, gap = false;
      for (const part of each) {
        if (!judged.has(part.written)) judged.set(part.written, isHidden(part.written));
        if (judged.get(part.written)) { hid += part.end - part.start; gap = text !== ''; if (!gap) run = {}; }
        else if (!part.node.parentElement!.closest('[aria-hidden="true"]')) { text += (gap ? ' ' : '') + textOf([part]); gap = false; }
      }
      if (hid * 2 >= textOf(each).length) text = '';
      words.push({ x: across, y: down, h: widest.bottom - widest.top, text, covered: hid > 0, run });
      if (text === '' || gap) run = {};
    }
  }, { below: area.top + area.tall, skip });
  return words;
}

/** Words as the lines they are read in, down the page: on one line where their middles are within half its height, and joined by a space unless written with none. */
export function linesOf(words: readonly Word[]): string[] {
  const held: { y: number; h: number; said: string[]; run: object }[] = [];
  for (const word of words) {
    if (word.text === '') continue;
    const line = held.find((l) => Math.abs(l.y - word.y) <= l.h / 2);
    if (!line) held.push({ y: word.y, h: word.h, said: [word.text], run: word.run });
    else {
      line.said.push(line.run === word.run ? line.said.pop()! + word.text : word.text);
      line.run = word.run;
    }
  }
  return held.sort((a, b) => a.y - b.y).map((l) => l.said.join(' '));
}

/** The words under `root` as they are written, on a page that lays nothing out: each word, and what it is written in with no space (`run`). */
export function unplacedWords(root: Element, skip: string): { readonly text: string; readonly run: object }[] {
  const words: { text: string; run: object }[] = [];
  writtenWords(root, (word) => {
    const run = {};
    for (const each of placeable(word)) words.push({ text: textOf(each), run });
  }, { skip });
  return words;
}
