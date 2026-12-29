/**
 * What a connection keeps, measured the one way (0028-cold-read-budget.ts, whose header says why the catalog cache is counted by the bytes it uses): the reading of the
 * memory contexts and the arithmetic on two of them. It is apart so that another end-to-end file can measure without registering 0028's tests (0061-warm-reads.ts).
 */
import assert from 'node:assert/strict';

/**
 * What a connection's memory contexts hold at one moment: `cacheTotal` and `cacheFree` are CacheMemoryContext's own bytes (its blocks, and what they leave free),
 * `others` every other context's blocks (CacheMemoryContext's children too: a kept plan's CachedPlan and CachedPlanSource contexts are among them), and `caches`
 * how many contexts were named CacheMemoryContext, which is one on every Postgres this reads.
 */
export interface Held { others: number; cacheTotal: number; cacheFree: number; caches: number; }
/** The SQL that answers a `Held` as one line of JSON. `pg_backend_memory_contexts` gives each context's own bytes, never its children's. */
export const HELD = `select json_build_object(
    'others', coalesce(sum(total_bytes) filter (where name <> 'CacheMemoryContext'), 0),
    'cacheTotal', coalesce(sum(total_bytes) filter (where name = 'CacheMemoryContext'), 0),
    'cacheFree', coalesce(sum(free_bytes) filter (where name = 'CacheMemoryContext'), 0),
    'caches', count(*) filter (where name = 'CacheMemoryContext'))
  from pg_backend_memory_contexts;`;

/**
 * What a call kept, in bytes, from what the connection held before it and after it: every context but the catalog cache by the blocks it holds, the catalog cache by
 * the bytes it uses (the header says why). A reading with no CacheMemoryContext, or more than one, throws: the cache would be counted as nothing, or twice.
 */
export function keptBytes(before: Held, after: Held): number {
  for (const [when, h] of [['before', before], ['after', after]] as const) {
    assert.equal(h.caches, 1, `${when} the call the connection had ${h.caches} contexts named CacheMemoryContext, not one; the catalog cache would not be counted once`);
  }
  return (after.others - before.others) + ((after.cacheTotal - after.cacheFree) - (before.cacheTotal - before.cacheFree));
}

/**
 * The two `Held` readings in a cold read's output: its first line and its last, each a line of JSON with every field a number. Anything else throws, naming the output,
 * so a reading psql did not print is never measured as nothing.
 */
export function heldPair(out: string): [Held, Held] {
  const lines = out.split(/\r?\n/);
  const read = (line: string | undefined): Held => {
    let h: Partial<Record<keyof Held, unknown>> | undefined;
    try { h = JSON.parse(line ?? '') as typeof h; } catch { h = undefined; }
    const ok = typeof h === 'object' && h !== null && (['others', 'cacheTotal', 'cacheFree', 'caches'] as const).every((k) => typeof h![k] === 'number');
    assert.ok(ok && lines.length >= 2, `no reading of the memory contexts in: ${out}`);
    return h as Held;
  };
  return [read(lines[0]), read(lines.at(-1))];
}
