/**
 * The words a post SHOWED in a range of its body, for a quote (thread/SelectionQuote.tsx) and a copy (copy.ts); neutral ground, so the two depend on this and not on each other.
 *
 * What is quoted is what the post SHOWED, read by walking the selected range through the body's own DOM, never `Selection.toString()`:
 * that would carry a shut spoiler's hidden words, the spoiler's screen-reader name, a picture's alt text and the words of a layer
 * that left (inert), and a quote must never hold words the reader did not see. An open spoiler's edges are marked in what a quote reads (`markedWords`' marks,
 * bbcode/quoted.ts), so the quote keeps it around the words it hid. The walk leaves out anything hidden from sight or
 * from a screen reader (`aria-hidden`, `hidden`, `inert`, `.kb-visually-hidden`), a Lens, a shut `<details>`'s body, a quoted
 * author's line (it names the author, it is not the post's words) and anything that is not text (images, video). A line break
 * stays a line break, between paragraphs and at a `<br>`.
 *
 * The data-kb-quotable contract. A renderer says what a quote may hold by marking an element, and the mark outranks every other
 * rule above on that element (the engine never names an instance's classes; an instance marks its own markup):
 *   data-kb-quotable="shown"   words the post shows although they are aria-hidden (a layer that replaces the words under it, such as
 *                              a strip of label tape bearing its replacement): read.
 *   data-kb-quotable="gap"    words the post draws that are not its own words to quote (a mention: the character's CURRENT name, which the post's source cannot know): skipped and
 *                              written as one gap, as a picture is (by a quote, `reader` 'quote', the default; a copy, `reader` 'copy', reads its words like any other, the name the reader sees), and a selection that starts or ends in one is still a selection of the post.
 *   data-kb-quotable="hidden"  chrome or words the post does not show as its own (a control, a face label, the words a layer covers,
 *                              an older version drawn inside the same article): skipped, and a selection that starts or ends in one
 *                              is no selection of the post.
 */
import { BLOCK_SPOILER, CUT, INLINE_SPOILER, SPOILER_END, SPOILER_TITLED } from '../../bbcode/quoted.ts';
import { PARTWAY, readMarks } from '../../bbcode/spoilers.ts';
import { unturned } from './body.ts';
import { unitCovered, wordCovered, type CoveredAt } from './judge.ts';

const SKIPPED = '[aria-hidden="true"], [hidden], [inert], .kb-visually-hidden, .kb-lens, cite.kb-quote-from, script, style, template, img, svg, video, iframe, audio, canvas';
/** What a renderer marked an element as: see the contract above. */
const quotable = (el: Element) => el.getAttribute('data-kb-quotable');
/** What a post draws that is not words, and so stands between the words on either side of it. */
const MEDIA = 'img, svg, video, iframe, audio, canvas';
const BLOCKS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'TR', 'DETAILS', 'SUMMARY']);

/**
 * The shown words of `range` inside `body`. With a `judge` (where a card's cover is, in viewport px) a word covered at its box's center row, half or more of it, is left out too, as a skipped element is: the word
 * and the spaces after it go, so no double space is left and a line break stays (docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, section 2.3).
 */
export function shownWords(body: HTMLElement, range: Range, judge?: CoveredAt, reader: 'quote' | 'copy' = 'quote'): string {
  const read = wordsIn(body, range, judge, reader, true);
  if (!judge || !read.titled) return read.words;
  /* The title a selection takes on stands right before the words selected. Where a cover took the first of them, it does not. A cover on the title itself is judged as it is read (`wordsIn`). */
  const whole = readMarks(wordsIn(body, range, undefined, reader, true).words).text;
  return !read.covered && whole.startsWith(readMarks(read.words).text) ? read.words : wordsIn(body, range, judge, reader, false).words;
}

/** `titles`: whether a selection that starts at an open spoiler's first word takes its title on; `titled` says one did, and `covered` that a cover took a word of it. */
function wordsIn(body: HTMLElement, range: Range, judge: CoveredAt | undefined, reader: 'quote' | 'copy', titles: boolean): { readonly words: string; readonly titled: boolean; readonly covered: boolean } {
  let out = '';
  /* True once words of the post are written: a spoiler's edges, and a title it brings, are none. */
  let said = false;
  let titled = false;
  let covered = false;
  let partway = false;
  /* True while the last thing written is a line break the walk made itself (a block edge), not one the player typed. */
  let fresh = false;
  /* True right after the walk skipped an element, until the next words are written: the spaces on both sides of what it skipped are one gap, not two. */
  let skipped = false;
  const line = () => { out = out.replace(/[ \t]+$/u, ''); if (out !== '' && !out.endsWith('\n')) { out += '\n'; fresh = true; } };
  /* An open spoiler, marked for the quote to keep (bbcode/spoilers.ts). A selection that starts inside it brings the title where it starts at the first word, and `…` where it starts partway in: of several such, the outermost holds the rest. */
  const spoiler = (el: Element) => {
    const title = el.querySelector(':scope > summary')!;
    const named = title.textContent!.replaceAll(CUT, '');
    const inside = el.contains(range.startContainer) && !title.contains(range.startContainer) && range.comparePoint(title, 0) < 0;
    let marked = true;
    if (inside) {
      const before = document.createRange();
      before.setStartAfter(title);
      before.setEnd(range.startContainer, range.startOffset);
      const first = before.toString().trim() === '';
      if (first && titles) {
        out += `${BLOCK_SPOILER}${named}${SPOILER_TITLED}`;
        titled = true;
        if (judge) {
          const own = document.createRange();
          own.selectNodeContents(title);
          covered ||= wordsIn(body, own, judge, reader, false).words !== wordsIn(body, own, undefined, reader, false).words;
        }
      }
      else if (partway) marked = false;
      else { out += `${BLOCK_SPOILER}${PARTWAY}${SPOILER_TITLED}`; partway = true; }
    } else {
      out += BLOCK_SPOILER;
      /* A title the selection starts partway through is kept whole. */
      if (!judge && title.contains(range.startContainer) && !title.contains(range.endContainer)) { out += named; said = true; fresh = false; }
      else for (const child of title.childNodes) walk(child);
      out += SPOILER_TITLED;
    }
    for (const child of el.childNodes) if (child !== title) walk(child);
    if (marked) out += SPOILER_END;
  };
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      if (!range.intersectsNode(n)) return;
      const data = (n as Text).data;
      const from = n === range.startContainer ? range.startOffset : 0;
      let part = data.slice(from, n === range.endContainer ? range.endOffset : data.length);
      /* A unit the renderer drew for words it does not draw as text (`data-kb-at-end`: a replace stretch, a secret emoji's picture) is judged whole, by its own box (a picture's, never its tip's), as `judgeWords` judges it. */
      const unit = judge ? n.parentElement?.closest('[data-kb-at-end]') : null;
      if (judge && unit && body.contains(unit)) {
        if (unitCovered(unit, judge)) { part = ''; skipped = true; }
      } else if (judge) part = part.replace(/\S+[ \t]*/gu, (word, at: number) => {
        const r = document.createRange();
        r.setStart(n, from + at);
        r.setEnd(n, from + at + word.trimEnd().length);
        return wordCovered(r, judge) ? '' : word;
      });
      /* A line the walk started begins at its first word: the space a skipped element left behind is not the line's. Words as typed keep
         their spaces, and so does everything in preformatted text. */
      /* Words the judge left out of this node, all of them, are a skipped stretch like a skipped element: the spaces beside them are one gap. */
      if (judge && part === '' && data.slice(from, n === range.endContainer ? range.endOffset : data.length).trim() !== '') skipped = true;
      const keep = (!fresh && !(skipped && /[ \t]$/u.test(out))) || n.parentElement?.closest('pre') != null;
      /* A cut mark among the words is dropped, as the post's source drops it: the only marks written are the walk's own. */
      const add = (keep ? part : part.replace(/^[ \t]+/u, '')).replaceAll(CUT, '');
      if (add !== '') { out += add; fresh = false; skipped = false; if (add.trim() !== '') said = true; }
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const mark = quotable(el);
    if (!range.intersectsNode(el)) return;
    if (mark === 'gap' && reader === 'quote') {
      /* A mention is one separator and none of its words in the post's own text (`quoteSource`, bbcode/quoted.ts), so it is one gap here: the name it is drawn with is not read. */
      if (out !== '' && !/\s$/u.test(out)) out += ' ';
      skipped = true;
      return;
    }
    if (mark === 'hidden' || (mark !== 'shown' && el.matches(SKIPPED))) {
      /* A picture or a video is a gap between the words either side of it, as it is in the post's own text (`quoteSource`, bbcode/quoted.ts: one separator), so "a" and "b" around one are never read as "ab". */
      if (mark !== 'hidden' && el.matches(MEDIA) && out !== '' && !/\s$/u.test(out)) out += ' ';
      skipped = true;
      return;
    }
    if (el.tagName === 'BR') { out += '\n'; fresh = false; return; }
    const block = BLOCKS.has(el.tagName);
    if (block) line();
    if (reader === 'quote' && el.matches('button.kb-bb-ispoiler')) {
      out += INLINE_SPOILER;
      for (const child of el.childNodes) walk(child);
      out += SPOILER_END;
      return;
    }
    if (reader === 'quote' && el.matches('details.kb-bb-spoiler[open]')) { spoiler(el); line(); return; }
    /* A shut spoiler shows its title and hides its body. */
    const shut = el.tagName === 'DETAILS' && !(el as HTMLDetailsElement).open;
    for (const child of el.childNodes) if (!shut || (child as Element).tagName === 'SUMMARY') walk(child);
    if (block) line();
  };
  /* Judged with the row laid flat, as the words' covers are (judge.ts): a copy made while a fold swings the post open is of the words clear of the cover once it is open. */
  if (judge) unturned(body, () => walk(body)); else walk(body);
  return { words: said ? out.replace(/^\n+/u, '').trimEnd() : '', titled, covered };
}

