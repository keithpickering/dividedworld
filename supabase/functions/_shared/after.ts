/**
 * Work that runs once the answer has gone: the live updates a player's write sent (act), and a whole run of a function the database calls (job.ts). It runs on
 * a later turn than the one that built the answer, so the answer is never shaped by it, and it is never awaited by the answer, with or without a
 * runtime that lets work outlive it (`waitUntil`, Supabase's EdgeRuntime; the local runtime has none). Nothing it throws escapes.
 *
 * For `act`, neither the answer nor its timing then tells whether the write queued an alert, which exists only where the target has an owner (a
 * private fact); what the write queued in the outbox is sent by the `outbox` function the write's own commit kicked, never from here.
 *
 * For a run, the database's request ends at once. pg_net sends its requests in batches and starts no other until every one in the batch has been
 * answered, so a request held open for a run would hold up every live update, alert and job on the instance until the run was over.
 */
export interface Afterwards {
  readonly waitUntil?: (work: Promise<unknown>) => void;
  /** Runs a function on a later turn; a timer by default. */
  readonly defer?: (run: () => void) => void;
}
export function afterTheAnswer(work: () => Promise<unknown>, o: Afterwards = {}): void {
  const defer = o.defer ?? ((run: () => void) => { setTimeout(run, 0); });
  const running = new Promise<void>((resolve) => {
    defer(() => { work().catch((e) => console.error('work after the answer threw', e)).finally(resolve); });
  });
  o.waitUntil?.(running);
}

/** `afterTheAnswer` as an Edge Function runs it: kept alive by the runtime where there is one. */
export const afterInTheEdge = (work: () => Promise<unknown>): void =>
  afterTheAnswer(work, { waitUntil: typeof EdgeRuntime !== 'undefined' && EdgeRuntime ? (p) => EdgeRuntime.waitUntil(p) : undefined });
