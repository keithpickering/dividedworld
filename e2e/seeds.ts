/**
 * How an end-to-end test pins the seeds a page's effects draw. The end-to-end build reads them from the page's address
 * (engine/ui/chance.ts `fromAddress`): `?seeds=1,2,3` is the uint32 values the page's `seed()` returns, in order, one per run of a
 * card that keeps a seed (a thrown chair), and after the list the generator takes over, seeded from `?seed=` (default `kb-e2e`; `storybook` on the
 * story route, .storybook/preview.tsx).
 * Nothing in the page is patched, and no hook is added for a test to read.
 */

/** Seeds listed at least this many times in an address, so a test that makes more runs than it named still gets named seeds. */
const LISTED = 32;

/**
 * `path` with `seeds` in its address, the whole list repeated until it holds at least `LISTED` values: the nth run of a page gets the
 * nth value, cycling through the list for at least `LISTED` runs (one value alone is the same value every run); after the last
 * listed value the generator takes over.
 */
export function withSeeds(path: string, seeds: readonly number[]): string {
  return `${path}${path.includes('?') ? '&' : '?'}seeds=${seedList(seeds)}`;
}

/** The `seeds` parameter's value for `seeds`, repeated as `withSeeds` does. */
export function seedList(seeds: readonly number[]): string {
  if (seeds.length === 0) throw new Error('A seed list needs at least one seed.');
  const listed: number[] = [];
  while (listed.length < LISTED) listed.push(...seeds);
  return listed.join(',');
}
