/**
 * A quote of words from inside a spoiler keeps the spoiler around them (#2815): whoever wrote it hid those words on purpose, and a quote elsewhere in the thread would undo it. Every quote of part of a post is
 * written here: a player's selection (cards/shown.ts, composer/text.ts), a persona's (system/quotes.ts) and a Mod's outcome post (outcome-quote.ts). A whole-post quote copies the post's markup, spoilers and all.
 *
 * A block spoiler keeps its title. The title is one of the words the forged-quote check reads (quoted.ts), so it is kept only where the quoted words follow it in the post: a quote that starts partway into the spoiler
 * has `…` for a title, which the check drops from a quote's start as it drops any cut's. An inline spoiler has no title. The database's `spoiler_spans` and `spoiler_kept` are `spoiled` and `keepSpoilers` in plain SQL
 * for a quote that starts where the post does, held to the same cases (outcome-quote.fixtures.ts).
 */
import { DEFAULT_SPOILER_TITLE, MAX_DEPTH, type BbNode } from './parse.ts';
import { asTyped, BLOCK_SPOILER, CUT, INLINE_SPOILER, markedWords, quoteNorm, quoteSource, SPOILER_END, SPOILER_TITLED } from './quoted.ts';

/** A spoiler in a text: where it starts (a block's at its title), where its hidden words do, and where it ends. */
export interface SpoilerSpan { readonly from: number; readonly words: number; readonly to: number; readonly inline: boolean }
/** A text and its spoilers, in the order they open. */
export interface Spoiled { readonly text: string; readonly spans: readonly SpoilerSpan[] }

const MARK = new RegExp(`(${CUT}[BTIC])`, 'u');
/** The title of a block spoiler a quote starts partway into. */
export const PARTWAY = '…';

/** A marked text (quoted.ts `markedWords`, or cards/shown.ts) as its words and its spoilers. One still open at the end ends there. */
export function readMarks(marked: string): Spoiled {
  let text = '';
  const spans: { from: number; words: number; to: number; inline: boolean }[] = [];
  const open: number[] = [];
  for (const part of marked.split(MARK)) {
    if (part === BLOCK_SPOILER || part === INLINE_SPOILER) {
      open.push(spans.length);
      spans.push({ from: text.length, words: text.length, to: -1, inline: part === INLINE_SPOILER });
    } else if (part === SPOILER_TITLED) spans[open.at(-1)!]!.words = text.length;
    else if (part === SPOILER_END) spans[open.pop()!]!.to = text.length;
    else text += part;
  }
  for (const i of open) spans[i]!.to = text.length;
  return { text, spans };
}

/** The words after `last` without the part of their leading run that takes it, with the run `last` ends on, past eight. */
function pastRun(last: string, words: string): string {
  const lead = /^(.)\1*/su.exec(words);
  if (!lead) return words;
  const c = lead[1]!;
  let run = 0;
  while (last.endsWith(c.repeat(run + 1))) run++;
  return words.slice(Math.max(0, run * c.length + lead[0].length - 8 * c.length));
}

/** A title as its tag holds it: the parser takes one pair of double quotes off a tag's value, so a title that stands in a pair gets another. */
const titleValue = (title: string): string => (/^".*"$/su.test(title) ? `"${title}"` : title);

/**
 * The marked words normalized as `quoteNorm` normalizes them, the marks standing where their spoilers' words start and end. A space beside a mark goes outside the spoiler, and a spoiler that shows no words goes.
 * The one `...` or `…` that `quoteNorm` takes from each end is still there (`spoiled` takes it, for a mark may stand among its dots).
 */
function markedNorm(marked: string): string {
  let out = '';
  let gap = false;
  let started = false;
  let opening: string[] = [];
  // The last eight characters: a run of one character is squashed to eight across a mark as it is within a part.
  let last = '';
  for (const part of marked.split(MARK)) {
    if (part === BLOCK_SPOILER || part === INLINE_SPOILER) { opening.push(part); continue; }
    if (part === SPOILER_END && opening.length > 0) { opening.pop(); continue; }
    if (part === SPOILER_END || part === SPOILER_TITLED) { out += opening.join('') + part; opening = []; continue; }
    // A cut mark at both ends keeps `quoteNorm` from trimming: the ends of a part are not the ends of the text.
    let words = quoteNorm(`${CUT}${part}${CUT}`).slice(1, -1);
    if (!gap) words = pastRun(last, words);
    if (words.startsWith(' ')) { gap = true; words = words.slice(1); }
    if (words === '') continue;
    const after = words.endsWith(' ');
    out += (gap && started ? ' ' : '') + opening.join('') + (after ? words.slice(0, -1) : words);
    opening = [];
    last = Array.from(gap ? words : last + words).slice(-8).join('');
    started = true;
    gap = after;
  }
  return out;
}

/**
 * A version's source (`quoteSource`) and the spoilers in it, or null where the two cannot be laid together: a letter and its accent with a spoiler's edge between them, say. Such a post is not
 * quoted in part by a persona or an outcome post, since which of its words are hidden cannot be said.
 */
export function spoiled(nodes: readonly BbNode[]): Spoiled | null {
  const read = readMarks(markedNorm(markedWords(nodes)));
  const opened = read.text.replace(/^(?:\.{3,}|…) ?/, '');
  const text = opened.replace(/ ?(?:\.{3,}|…)$/, '');
  if (text !== quoteSource(nodes)) return null;
  const at = (i: number): number => Math.min(Math.max(i - (read.text.length - opened.length), 0), text.length);
  return { text, spans: read.spans.map((s) => ({ ...s, from: at(s.from), words: at(s.words), to: at(s.to) })) };
}

/** Where the titles start that a quote from `from` takes on with its words: `from` itself where it takes none. */
export const titledFrom = ({ text, spans }: Spoiled, from: number): number =>
  Math.min(from, ...spans.filter((s) => !s.inline && s.from < from && from < s.to && text.slice(s.words, from).trim() === '').map((s) => s.from));

/**
 * The words from `from` to `to` as a quote's, each spoiler they are in or run into kept around the part it hid. `typed` writes a stretch of words as typed; `last` is true of the one that ends at `to`. `titles` is false
 * where a title the words follow may not be written with them (a card covers it): it is `…` then. A spoiler none of whose hidden words are quoted is not written: a title alone hides nothing.
 */
export function keepSpoilers({ text, spans }: Spoiled, from: number, to: number, typed: (words: string, last: boolean) => string = asTyped, titles = true): string {
  let out = '';
  let at = from;
  let partway = false;
  const open: SpoilerSpan[] = [];
  const write = (end: number, trim = false): void => {
    const run = text.slice(at, end);
    const words = trim ? run.trimEnd() : run;
    if (words !== '') out += typed(words, end === to);
    at = Math.max(at, end);
  };
  const close = (until: number): void => {
    while (open.length > 0 && Math.min(open.at(-1)!.to, to) <= until) {
      const s = open.pop()!;
      write(Math.min(s.to, to), !s.inline);
      out += s.inline ? '[/ispoiler]' : '[/spoiler]';
    }
  };
  for (const s of spans) {
    if (s.from >= to) break;
    if (text.slice(Math.max(s.words, from), Math.min(s.to, to)).trim() === '') continue;
    close(s.from);
    // The quote itself is one level of the parser's nesting. What is past it is hidden already, by the spoilers around it.
    if (open.length >= MAX_DEPTH - 1) continue;
    if (s.inline) {
      write(Math.max(s.from, from));
      out += '[ispoiler]';
    } else {
      let title = text.slice(s.from, s.words).trim();
      if (from > s.words && text.slice(s.words, from).trim() !== '') {
        // Only the start of a quote may be a cut, so of several spoilers it starts partway into the outermost is kept, and hides them all.
        if (partway) continue;
        partway = true;
        title = PARTWAY;
      } else if (!titles && from > s.from) {
        title = text.slice(from, s.words).trim();
        if (partway && title === '') continue;
        if (!partway) title = `${PARTWAY}${title}`;
        partway = true;
      }
      write(Math.max(s.from, from));
      out += title === DEFAULT_SPOILER_TITLE ? '[spoiler]' : `[spoiler=${title === '' ? PARTWAY : titleValue(title)}]`;
      at = Math.max(at, s.words);
      while (/\s/u.test(text.charAt(at))) at++;
    }
    open.push(s);
  }
  close(to);
  write(to);
  return out;
}

/** A selection as `shownWords` read it, as a quote's words: as typed, its spoilers kept. */
export function selectionTyped(marked: string): string {
  const read = readMarks(marked);
  return keepSpoilers(read, 0, read.text.trimEnd().length);
}
