/**
 * Which of a character's posts are a return after an adoption (the re-debut; docs/plans/2026-12-21-the-pound-re-debut-plan.md), from what the thread last read of the character and what it has heard
 * live since. An adoption is a placement that placed the character. Its return is the first post, spin, reveal or announced Turn later than it and not later than the next one, by creation time and
 * then id; a return that is a post or a spin draws the band, and either way the character stops returning. A character that had not entered has none: that first Act is its entrance, its debut.
 * Pure, and the answer is the same in whatever order the facts arrived, so what was heard stays when a newer read, or one answered before it was written, is laid over it.
 */
import type { Id } from '../data/api.ts';

export interface Adoption { readonly act: Id; readonly at: string }
/** What a read said of a character, and the adoptions it knew of. */
export interface ReadBasis { readonly returns: readonly Id[]; readonly returning: boolean; readonly entered: boolean; readonly adoptions: readonly Adoption[] }
export interface HeardAct { readonly id: Id; readonly kind: 'post' | 'spin' | 'unmask' | 'announce'; readonly createdAt: string }
export interface Returns { readonly returns: readonly Id[]; readonly returning: boolean }

export function returnsOf(read: ReadBasis, adoptions: readonly Adoption[], acts: readonly HeardAct[]): Returns {
  /* Almost every author: nobody ever adopted them, so nothing heard of them is a return. */
  if (!read.returning && adoptions.length === 0 && read.adoptions.length === 0) return { returns: read.returns, returning: false };
  const said = acts.map((a) => ({ ...a, when: Date.parse(a.createdAt) })).sort((a, b) => a.when - b.when || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const known = new Set(read.adoptions.map((a) => a.act));
  const all = [...new Map([...adoptions, ...read.adoptions].map((a) => [a.act, Date.parse(a.at)] as const))].sort(([, a], [, b]) => a - b);
  const lastRead = all.filter(([act]) => known.has(act)).at(-1)?.[0];
  /* The stretches still to be answered: after the read's latest adoption where it says the character is returning, and after each adoption heard that the read did not know, where the character had entered before it. */
  const open = all.flatMap(([act, after], i) => {
    const waits = known.has(act) ? read.returning && act === lastRead : read.entered || said.some((a) => a.when <= after);
    return waits ? [{ after, to: all[i + 1]?.[1] ?? Infinity }] : [];
  });
  /* A read that says returning and knows no adoption waits from before anything heard. */
  if (read.returning && lastRead === undefined) open.unshift({ after: -Infinity, to: all[0]?.[1] ?? Infinity });
  const returns = [...read.returns];
  let returning = false;
  for (const { after, to } of open) {
    const back = said.find((a) => a.when > after && a.when <= to);
    returning = back === undefined && to === Infinity;
    if (back && (back.kind === 'post' || back.kind === 'spin') && !returns.includes(back.id)) returns.push(back.id);
  }
  return { returns, returning };
}
