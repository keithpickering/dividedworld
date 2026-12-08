/**
 * Copy ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, sections 2.3 and 5): what a copy takes from a post's words is judged when it is made,
 * and the words a card covers are left out of it, so a reader cannot copy what they could not see. The renderer already hides the covered words from a selection (cover.tsx), but a selection that was
 * made before a cover landed, or that a cover has since moved over, would still carry them; and the same reading of the shown words is what a quote takes (SelectionQuote.tsx).
 *
 * A `copy` listener stands on the post's words box while any cover is registered (the way press-gate.ts is: no listener while a post covers nothing, so it pays nothing). When the selection lies wholly
 * inside the words box it sets `text/plain` on the clipboard to `shownWords` with the covers' `at` as the judge (no press: the covers as they stand now) and prevents the default. A selection of several
 * ranges (Firefox) is judged range by range, the open words of each joined with a line break, so nothing is dropped and nothing covered leaks. A range ends inside the box, or at offset 0 of whatever
 * follows it (where a triple click on the last paragraph ends, as `readRange` accepts for a quote). A selection with any range that reaches farther (the postbit, another post, the page) is left to
 * the browser: it is not a copy of this post's words alone, and this gate does not guess at the rest.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { WORDS_BOX } from './body.ts';
import { coveredAt, type Covers } from './obscure.ts';
import { shownWords } from './shown.ts';

/** Whether `range` lies in `box`: both ends inside it, or the end at offset 0 of what follows it with no other post's words between. */
function within(box: HTMLElement, range: Range): boolean {
  if (!box.contains(range.startContainer)) return false;
  if (box.contains(range.endContainer)) return true;
  return range.endOffset === 0 && ![...document.querySelectorAll<HTMLElement>(`[${WORDS_BOX}]`)].some((b) => b !== box && range.intersectsNode(b));
}

/** Judge each copy on `box` (the post's words box; null until it is drawn) against `covers`, while any is registered. */
export function useCopyGate(box: HTMLElement | null, covers: Covers): void {
  const any = useSyncExternalStore(covers.subscribe, () => covers.snapshot().covers.length > 0, () => false);
  useEffect(() => {
    if (!box || !any) return;
    const onCopy = (event: Event) => {
      const clipboard = (event as ClipboardEvent).clipboardData;
      const selection = window.getSelection();
      if (!clipboard || !selection) return;
      const ranges: Range[] = [];
      for (let i = 0; i < selection.rangeCount; i++) {
        const range = selection.getRangeAt(i);
        if (range.collapsed) continue;
        if (!within(box, range)) return;
        ranges.push(range);
      }
      if (ranges.length === 0) return;
      const judge = coveredAt(covers);
      clipboard.setData('text/plain', ranges.map((r) => shownWords(box, r, judge, 'copy')).filter((t) => t !== '').join('\n'));
      event.preventDefault();
    };
    box.addEventListener('copy', onCopy);
    return () => { box.removeEventListener('copy', onCopy); };
  }, [box, any, covers]);
}
