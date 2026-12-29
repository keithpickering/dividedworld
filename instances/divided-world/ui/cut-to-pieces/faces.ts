/**
 * What each piece of Cut to Pieces shows (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 2), read off the live row as it is laid out, for the words a reader solves it by (words.ts). A word goes whole to the piece its
 * middle is in (in a script written with no spaces, each word a dictionary finds), a picture to each piece that shows 8 px of it either way, and what an effect covers is left out ("An obstacle blocks only what it sits on"; engine/ui/cards/judge.ts).
 */
import { unturned } from '../../../../engine/ui/cards/body.ts';
import { unitCovered, wordCovered, type CoveredAt } from '../../../../engine/ui/cards/judge.ts';
import { coversOfBody } from '../../../../engine/ui/cards/obscure.ts';
import { OVER_THE_SET } from '../row-copy.ts';
import type { Face } from './words.ts';

interface How { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number }

/** Where a picture's part is sampled under a cover: this many points each way, so half of them is a whole number. */
const GRID = 6;
/** The least of a picture a piece shows either way, px. */
const LEAST = 8;
const PICTURE = 'img, [role="img"], video, .kb-postbit-avatar, .kb-mini';
/** What holds the author's avatar: the panel's, or the ORIGIN box's byline. */
const AUTHOR = '.kb-postbit-avatar, .kb-origin-byline .kb-mini';
const POSTBIT = ':scope > .kb-postbit, :scope > .kb-postbit-system, :scope > .kb-act-postbit';
/** What a word is never read across. */
const APART = 'br, img, video, canvas, svg';

/** The scripts written with no spaces between their words. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const dictionary = new Intl.Segmenter(undefined, { granularity: 'word' });
/** The words an effect covers, as the page itself says: the renderer's mark, or what an effect that hides words its own way (Autocorrect's tape) keeps from a screen reader and a quote both. */
const UNREAD = '[data-kb-unread], [aria-hidden="true"][data-kb-quotable="hidden"]';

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

export function facesOf(row: HTMLElement, how: How): readonly Face[] {
  const faces = Array.from({ length: how.cols * how.rows }, () => ({ reads: [] as string[], shows: [] as string[], covered: false, panel: false }));
  if (typeof document.createRange().getClientRects !== 'function') return faces;
  unturned(row, () => {
    const origin = row.getBoundingClientRect();
    if (origin.width > 0 && origin.height > 0) read(row, origin, how, faces);
  });
  return faces;
}

function read(row: HTMLElement, origin: DOMRect, how: How, faces: { reads: string[]; shows: string[]; covered: boolean; panel: boolean }[]): void {
  const cell = { w: how.wide / how.cols, h: how.tall / how.rows };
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
  /** What an ancestor's overflow leaves of a box. */
  const clipped = (el: Node, box: { left: number; right: number; top: number; bottom: number }) => {
    let { left, right, top, bottom } = box;
    for (let up = el.parentElement; up && up !== row; up = up.parentElement) {
      const style = styleOf(up);
      const shows = (name: string) => style(name) === '' || style(name) === 'visible';
      const by = up.getBoundingClientRect();
      if (!shows('overflow-x')) { left = Math.max(left, by.left); right = Math.min(right, by.right); }
      if (!shows('overflow-y')) { top = Math.max(top, by.top); bottom = Math.min(bottom, by.bottom); }
    }
    return { left, right, top, bottom };
  };
  /** The covers on the words `el` is among, judged as a screen reader judges them: these faces are read aloud. Null where nothing covers it. */
  const coverOf = (el: Element): CoveredAt | null => {
    const covers = coversOfBody(el)?.all() ?? [];
    return covers.length === 0 ? null : (x, y) => covers.some((c) => (c.reading ?? c.at)(x, y));
  };
  const behind = (el: Element) => (shut !== null && !shut.contains(el)) || el.closest(UNREAD) !== null;

  /* The words. */
  /** `run`: what it is written in with no space, the same for each word of it. */
  const words: { piece: number; y: number; h: number; text: string; run: object }[] = [];
  const range = document.createRange();
  let parts: Segment[] = [];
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
  const flush = () => {
    if (parts.length === 0) return;
    const word = parts;
    parts = [];
    const judged = new Map<Segment, boolean>();
    let run = {};
    for (const each of placeable(word)) {
      const rects = each.flatMap(({ node, start, end }) => { range.setStart(node, start); range.setEnd(node, end); return Array.from(range.getClientRects()).filter((r) => r.width > 0); });
      if (rects.length === 0) continue;
      const widest = lines(rects).reduce((a, b) => (b.right - b.left > a.right - a.left ? b : a));
      const x = (widest.left + widest.right) / 2, y = (widest.top + widest.bottom) / 2;
      const el = each[0]!.node.parentElement!;
      const [across, down] = [x - origin.left, y - origin.top];
      /* Words go down the page, so the rest of a long stretch is past the cut too. */
      if (down >= how.tall) return;
      if (across < 0 || across >= how.wide || down < 0 || undrawn(el)) continue;
      const shown = clipped(each[0]!.node, widest);
      if (x < shown.left || x > shown.right || y < shown.top || y > shown.bottom) continue;
      const piece = Math.floor(down / cell.h) * how.cols + Math.floor(across / cell.w);
      /* What of it is read: nothing covered, with a space where a covered part stood before, between or after what is; and none of it where half of it or more is covered. */
      let text = '', hid = 0, gap = false;
      for (const part of each) {
        if (!judged.has(part.written)) judged.set(part.written, isHidden(part.written));
        if (judged.get(part.written)) { hid += part.end - part.start; gap = text !== ''; if (!gap) run = {}; }
        else if (!part.node.parentElement!.closest('[aria-hidden="true"]')) { text += (gap ? ' ' : '') + textOf([part]); gap = false; }
      }
      if (hid > 0) faces[piece]!.covered = true;
      if (hid * 2 >= textOf(each).length) text = '';
      if (text === '') { run = {}; continue; }
      words.push({ piece, y: down, h: widest.bottom - widest.top, text, run });
      if (gap) run = {};
    }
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
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          const first = range.getClientRects()[0];
          if (first && first.top - origin.top >= how.tall) { done = true; break; }
          parts.push({ node, start: m.index, end: m.index + m[0].length });
        }
      } else if (node instanceof Element) {
        const skipped = node.matches(`svg, script, style, [data-kb-measure="skip"], ${OVER_THE_SET}`);
        const apart = node.matches(APART) || !/^(inline|contents)$/.test(styleOf(node)('display'));
        if (apart) flush();
        const past = !skipped && node.getClientRects().length > 0 && node.getBoundingClientRect().top - origin.top >= how.tall;
        if (!skipped && !past && styleOf(node)('display') !== 'none') walk(node);
        if (apart) flush();
      }
    }
  };
  walk(row);
  flush();
  const held: { y: number; h: number; said: string[]; run: object }[][] = faces.map(() => []);
  for (const word of words) {
    const line = held[word.piece]!.find((l) => Math.abs(l.y - word.y) <= l.h / 2);
    if (!line) held[word.piece]!.push({ y: word.y, h: word.h, said: [word.text], run: word.run });
    else {
      line.said.push(line.run === word.run ? line.said.pop()! + word.text : word.text);
      line.run = word.run;
    }
  }
  held.forEach((its, n) => { faces[n]!.reads = its.sort((a, b) => a.y - b.y).map((l) => l.said.join(' ')); });

  /* The pictures. */
  for (const el of row.querySelectorAll(PICTURE)) {
    const author = el.matches(AUTHOR) && el.closest('[data-kb-post-row]') === row;
    /* A picture in an avatar is the avatar's; a small avatar anywhere but the author's is decoration beside a name. */
    if (el.closest(OVER_THE_SET) || (!author && el.closest(`${AUTHOR}, [aria-hidden="true"]:not([data-kb-unread])`)) || (author && el.parentElement!.closest(AUTHOR)) || undrawn(el)) continue;
    const box = el.getBoundingClientRect();
    const seen = clipped(el, box);
    const name = author ? 'the author’s avatar' : el.getAttribute('aria-label') || el.getAttribute('alt') || 'a picture';
    const under = coverOf(el);
    faces.forEach((face, n) => {
      const col = n % how.cols, line = Math.floor(n / how.cols);
      const x0 = Math.max(seen.left - origin.left, col * cell.w), x1 = Math.min(seen.right - origin.left, (col + 1) * cell.w);
      const y0 = Math.max(seen.top - origin.top, line * cell.h), y1 = Math.min(seen.bottom - origin.top, (line + 1) * cell.h);
      if (x1 - x0 < LEAST || y1 - y0 < LEAST) return;
      let hits = 0;
      if (under) for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) if (under(origin.left + x0 + ((x1 - x0) * (i + 0.5)) / GRID, origin.top + y0 + ((y1 - y0) * (j + 0.5)) / GRID)) hits++;
      if (behind(el) || hits * 2 >= GRID * GRID) { face.covered = true; return; }
      const third = <T>(share: number, names: readonly [T, T, T]) => names[Math.max(0, Math.min(2, Math.floor(share * 3)))]!;
      const v = third(((y0 + y1) / 2 - (box.top - origin.top)) / box.height, ['top', 'middle', 'bottom']);
      const u = third(((x0 + x1) / 2 - (box.left - origin.left)) / box.width, ['left', 'middle', 'right']);
      face.shows.push(`${v === 'middle' && u === 'middle' ? 'the middle' : `the ${v} ${u}`} of ${name}`);
    });
  }

  /* The panel. */
  const postbit = row.querySelector(POSTBIT)?.getBoundingClientRect();
  if (postbit) {
    faces.forEach((face, n) => {
      const x = origin.left + ((n % how.cols) + 0.5) * cell.w, y = origin.top + (Math.floor(n / how.cols) + 0.5) * cell.h;
      face.panel = x >= postbit.left && x < postbit.right && y >= postbit.top && y < postbit.bottom;
    });
  }
}
