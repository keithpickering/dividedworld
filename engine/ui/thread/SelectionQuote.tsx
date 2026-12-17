/**
 * Highlight-to-quote, in the board world: while the document's selection lies inside one post's rendered words, a small Quote
 * button stands beside the selection's end. Pressing it quotes the selection into the reply box and clears the selection. A
 * selection that crosses posts, or lies outside a body (the postbit, a signature, the reactions), shows nothing. The whole-post
 * Quote button and trimming in the reply box stay the keyboard path.
 *
 * What is quoted is what the post SHOWED (the walk is `shownWords`, cards/shown.ts, which also holds the data-kb-quotable contract and is what a copy reads, cards/copy.ts), read by walking the selected range through the body's own DOM, never `Selection.toString()`:
 * that would carry a shut spoiler's hidden words, the spoiler's screen-reader name, a picture's alt text and the words of a layer
 * that left (inert), and a quote must never hold words the reader did not see. The walk leaves out anything hidden from sight or
 * from a screen reader (`aria-hidden`, `hidden`, `inert`, `.kb-visually-hidden`), a Lens, a shut `<details>`'s body, a quoted
 * author's line (it names the author, it is not the post's words) and anything that is not text (images, video). A line break
 * stays a line break, between paragraphs and at a `<br>`.
 *
 * The data-kb-quotable contract. A renderer says what a quote may hold by marking an element, and the mark outranks every other
 * rule above on that element (the engine never names an instance's classes; an instance marks its own markup):
 *   data-kb-quotable="shown"   words the post shows although they are aria-hidden (a layer that replaces the words under it, such as
 *                              a strip of label tape bearing its replacement): read.
 *   data-kb-quotable="gap"    words the post draws that are not its own words to quote (a mention's drawn name): skipped, as one gap between the words either side.
 *   data-kb-quotable="hidden"  chrome or words the post does not show as its own (a control, a face label, the words a layer covers,
 *                              an older version drawn inside the same article): skipped, and a selection that starts or ends in one
 *                              is no selection of the post.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Act } from '../data/api.ts';
import { coveredAt, coversOfBody } from '../cards/obscure.ts';
import { shownWords } from '../cards/shown.ts';
import { BoardButton } from '../button/BoardButton.tsx';

export interface Selected {
  /** The post body the selection lies in. */
  readonly body: HTMLElement;
  /** The post's number in its thread. */
  readonly seq: number;
  /** The shown words selected. */
  readonly text: string;
}

const BODY = '.kb-bb';
/** The post body a node is in: a post's own words, not a signature's, with the number of the post it belongs to. */
function bodyAt(node: Node): { readonly body: HTMLElement; readonly seq: number } | null {
  const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
  const body = el?.closest<HTMLElement>(BODY);
  if (!body || el?.closest('[data-kb-quotable="hidden"]') || body.closest('.kb-signature')) return null;
  /* A reply drawn under a post carries its own number as `data-kb-cut-seq`, and not `data-kb-seq` (which the read observer takes for a post on its own page). */
  const article = body.closest('article.kb-act');
  const seq = Number(article?.getAttribute('data-kb-seq') ?? article?.getAttribute('data-kb-cut-seq'));
  return Number.isInteger(seq) && seq > 0 ? { body, seq } : null;
}

/**
 * What the range quotes, or null when it is not a selection of one post's shown words: both ends in the same body (an end at the very start
 * of whatever follows the body, which is where a triple click on its last paragraph ends, counts as inside it), and some shown words between.
 *
 * `judged` says whether the words a card covers are left out. Judging measures every selected word, which is too much for each move of a drag, so the offer is judged once, when the selection has settled (`SelectionQuote`).
 */
export function readRange(range: Range, judged = true): Selected | null {
  if (range.collapsed) return null;
  const from = bodyAt(range.startContainer);
  if (!from) return null;
  const to = bodyAt(range.endContainer);
  if (to ? to.body !== from.body : range.endOffset !== 0 || [...document.querySelectorAll<HTMLElement>(BODY)].some((b) => b !== from.body && range.intersectsNode(b))) return null;
  const covers = coversOfBody(from.body);
  const text = shownWords(from.body, range, judged && covers && covers.all().length > 0 ? coveredAt(covers) : undefined);
  return text === '' ? null : { ...from, text };
}

/** Where the button stands: just under the selection's last line, at its end, in page coordinates. */
function placeFor(range: Range, body: HTMLElement): { readonly x: number; readonly y: number } {
  const rects = typeof range.getClientRects === 'function' ? range.getClientRects() : undefined;
  const last = rects && rects.length > 0 ? rects[rects.length - 1]! : body.getBoundingClientRect();
  const wide = typeof window.innerWidth === 'number' && window.innerWidth > 0 ? window.innerWidth : last.right;
  return { x: Math.max(0, Math.min(last.right, wide - 120)) + window.scrollX, y: last.bottom + window.scrollY + 4 };
}

/** `text` is what the offer was judged to quote, and the press quotes exactly that. */
interface Offer { readonly act: Act; readonly text: string; readonly x: number; readonly y: number; readonly key: string }

/** How long the selection must rest, with no further `selectionchange`, before it is read and offered. */
const SETTLE_MS = 150;

/** A number for each node, so a key can say which node a range's end lies in. */
const nodeIds = new WeakMap<Node, number>();
let nextNodeId = 1;
const idOf = (node: Node): number => {
  let id = nodeIds.get(node);
  if (id === undefined) { id = nextNodeId++; nodeIds.set(node, id); }
  return id;
};
/** The same words selected at a second place are a new offer: the key is the act and where the range starts and ends, not only its text. */
const keyOf = (act: Act, range: Range) => `${act.id}\n${idOf(range.startContainer)}:${range.startOffset}-${idOf(range.endContainer)}:${range.endOffset}`;

export function SelectionQuote({ actOf, quote }: {
  /** The quotable Act of a post number on this page, if any. */
  readonly actOf: (seq: number) => Act | undefined;
  readonly quote: (act: Act, words: string) => void;
}) {
  const [offer, setOffer] = useState<Offer | null>(null);
  /* The selection Esc or a click elsewhere put away: it stays away until the selection changes. */
  const dismissed = useRef<string | null>(null);
  /* A press on the button: some browsers collapse the selection as it lands, and the press must still find its words. */
  const pressing = useRef(false);
  /* The Act lookup changes with the thread's shown posts, and a change must not cancel a selection that is settling: the effect below is set up once and reads the lookup as it is when the selection settles. */
  const lookup = useRef(actOf);
  lookup.current = actOf;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
    /* The offer is judged here, once, when the reader's selection has rested: the quote is judged as the reader made the selection, which is what a reader under a cover that follows the
       mouse (Hot Box) saw while selecting. Judging at the press would be after the mouse moved to the button. The copy event is judged at the copy itself, since the mouse rests while Ctrl+C. */
    const settle = () => {
      timer = null;
      const selection = window.getSelection();
      const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
      /* Judged only when a cover is registered (readRange): with none the read is the cheap one and the same. Everything covered reads as nothing, and nothing is offered. */
      const read = range ? readRange(range) : null;
      const act = read ? lookup.current(read.seq) : undefined;
      if (!range || !read || !act) {
        if (pressing.current) return;
        dismissed.current = null;
        setOffer(null);
        return;
      }
      const key = keyOf(act, range);
      if (dismissed.current === key) { setOffer(null); return; }
      setOffer((was) => (was && was.key === key ? was : { act, text: read.text, key, ...placeFor(range, read.body) }));
    };
    const look = () => {
      stop();
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0 || selection.isCollapsed) { settle(); return; }
      timer = setTimeout(settle, SETTLE_MS);
    };
    document.addEventListener('selectionchange', look);
    return () => { document.removeEventListener('selectionchange', look); stop(); };
  }, []);

  const key = offer?.key ?? null;
  /* A layout effect, so the button is never in the document without these: a passive effect can run a task after the frame that drew the
     button, and a press released in between went unheard, which left `pressing` set and the offer standing after its selection went (#1403). */
  useLayoutEffect(() => {
    if (key === null) return;
    const away = () => { pressing.current = false; dismissed.current = key; setOffer(null); };
    const release = () => { pressing.current = false; };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') away(); };
    const onPointer = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('.kb-selection-quote'))) away(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
    };
  }, [key]);

  const press = useCallback(() => {
    if (!offer) return;
    pressing.current = false;
    /* The words as they were offered, judged then: no second read, so a range gone stale in a re-render cannot drop them. */
    quote(offer.act, offer.text);
    window.getSelection()?.removeAllRanges();
    setOffer(null);
  }, [offer, quote]);

  if (!offer) return null;
  return createPortal(
    <BoardButton
      glyph="quote" type="button" className="kb-selection-quote" aria-label="Quote the selected text" size="small" style={{ left: offer.x, top: offer.y }}
      onMouseDown={(e) => e.preventDefault()} onPointerDown={() => { pressing.current = true; }} onPointerUp={() => { pressing.current = false; }}
      onPointerCancel={() => { pressing.current = false; }} onPointerLeave={() => { pressing.current = false; }}
      onClick={press}
    >
      Quote
    </BoardButton>,
    document.body,
  );
}
