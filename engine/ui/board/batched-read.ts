/**
 * One read for many sentences: what each sentence of a page asks for in the same tick is read with one call (and one more for each further 50), not one for a row, since a page of the
 * queue or the log draws a sentence per move. Each read made here keeps its own batch for each api, so one that fails answers nothing for its own items and leaves another read's alone.
 */

/** The most items one call carries (the server reads that many). */
const MOST = 50;
interface Batch<I, R> { readonly items: Map<string, I>; readonly waiting: Map<string, ((r: R | null) => void)[]> }

/** `read` answers a record keyed as `keyOf` names an item. The function made answers one item, or null where the read fails or says nothing of it. */
export function batchedRead<A extends object, I, R>(read: (api: A, items: readonly I[]) => Promise<Readonly<Record<string, R>>>, keyOf: (item: I) => string): (api: A, item: I) => Promise<R | null> {
  const batches = new WeakMap<A, Batch<I, R>>();
  return (api, item) => {
    let batch = batches.get(api);
    if (!batch) {
      const mine: Batch<I, R> = { items: new Map(), waiting: new Map() };
      batch = mine;
      batches.set(api, mine);
      queueMicrotask(() => setTimeout(() => {
        batches.delete(api);
        const all = [...mine.items.values()];
        for (let i = 0; i < all.length; i += MOST) {
          const chunk = all.slice(i, i + MOST);
          const answer = (got: Readonly<Record<string, R>>) => { for (const c of chunk) for (const done of mine.waiting.get(keyOf(c)) ?? []) done(got[keyOf(c)] ?? null); };
          /* A read that throws at once is a failed read like any other. */
          new Promise<Readonly<Record<string, R>>>((resolve) => resolve(read(api, chunk))).then(answer, () => answer({}));
        }
      }, 0));
    }
    const key = keyOf(item);
    batch.items.set(key, item);
    const { waiting } = batch;
    return new Promise((resolve) => { waiting.set(key, [...(waiting.get(key) ?? []), resolve]); });
  };
}
