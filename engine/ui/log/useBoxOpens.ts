/**
 * The opens of the boxes left on the player's posts (a card that wraps another): the author's own open is the only Act that says a present was opened and went back, and no list the
 * page reads names it. Each box is asked once for each document (an account switch or a re-read starts over, as the log's Acts do); a result is kept whatever has changed since
 * (a page added mid-flight only adds boxes), unless the document it was asked for is gone. A read that failed leaves its boxes un-asked and tries again after `RETRY_MS`, not at once.
 */
import { useEffect, useReducer, useRef } from 'react';
import type { Act, Id, KayfaApi } from '../data/api.ts';

export const RETRY_MS = 5000;
const NONE: ReadonlySet<Id> = new Set();

export function useBoxOpens(
  api: KayfaApi, doc: object, boxes: readonly Id[], onOpens: (doc: object, opens: readonly Act[]) => void,
  /** The boxes on the player's own posts, and what is done with the card of each whose gift went back: the author's own read (`returnedGifts`), made only for an open that sent the gift back. Neither is asked of a giver's boxes. */
  authored: ReadonlySet<Id> = NONE, onGifts?: (doc: object, gifts: Readonly<Record<Id, string>>) => void,
): void {
  const asked = useRef<{ doc: object; ids: Set<Id> }>({ doc, ids: new Set() });
  const current = useRef(doc);
  current.current = doc;
  const take = useRef(onOpens);
  take.current = onOpens;
  const takeGifts = useRef(onGifts);
  takeGifts.current = onGifts;
  const authorOf = useRef(authored);
  authorOf.current = authored;
  const [tick, again] = useReducer((n: number) => n + 1, 0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (asked.current.doc !== doc) asked.current = { doc, ids: new Set() };
    /* Waiting out a failure: nothing is asked until the timer's turn, whatever else changed. */
    if (timer.current !== null) return;
    const mine = asked.current;
    const want = boxes.filter((b) => !mine.ids.has(b));
    if (want.length === 0) return;
    for (const b of want) mine.ids.add(b);
    api.cardEnds(want).then((read) => {
      if (current.current !== doc) return;
      const opens = read.filter((a) => a.kind === 'open_gift');
      if (opens.length > 0) take.current(doc, opens);
      /* A gift that went back is named to the post's author alone, by a read of their own: a failure leaves the line in words that do not name it. */
      const back = opens.filter((a) => a.payload.did === 'returned' && typeof a.payload.box === 'string' && authorOf.current.has(a.payload.box)).map((a) => a.payload.box as Id);
      if (back.length > 0 && takeGifts.current) {
        api.returnedGifts(back).then((gifts) => { if (current.current === doc && Object.keys(gifts).length > 0) takeGifts.current?.(doc, gifts); }, () => {});
      }
    }, () => {
      for (const b of want) mine.ids.delete(b);
      if (current.current !== doc) return;
      timer.current = setTimeout(() => { timer.current = null; again(); }, RETRY_MS);
    });
  }, [api, doc, boxes, tick]);
}
