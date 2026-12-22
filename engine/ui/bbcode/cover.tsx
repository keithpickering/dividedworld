/**
 * What the BBCode renderer is told of a post's covered words ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, sections 2.2 and 5).
 *
 * A card that covers part of a post's words says so to the engine (`EffectProps.obscure`), the engine measures the words (engine/ui/cards/judge.ts) and hands the result to the renderer here, as
 * a context of its own, never as a `TextLayer` run: a stretch draws one run only, and a covered run would displace the tape or the note another card draws there. The renderer then draws each
 * text piece it lays inside a `<span data-kb-at={offset}>` (so the engine can find the words again), and a piece that lies in a covered range inside a span that is also hidden from a screen
 * reader, a quote and a selection. `on` says a cover is registered at all; with it off the renderer draws exactly as it did before this existed.
 *
 * Two judgments are carried, because a cover may say it covers differently for a selection and for Tab and a screen reader (`Obscured.reading`): `covered` is what a press and a selection are judged by
 * (`Obscured.at`), and `unread` is what Tab and a screen reader are judged by (`reading ?? at`). A post where no cover's `reading` is a judgment of its own (none has one, or it is only a faster `at`,
 * `Obscured.readingIsFasterAt`) has one judgment, by `reading ?? at`, and the two are then the same array.
 * Both are in offsets into the post's visible text (engine/bbcode/visible.ts), sorted, not overlapping, and word-aligned: the engine produces them that way and the renderer trusts them. While a selection lies on some of the
 * words, their stretch is held (engine/ui/cards/Effects.tsx): both lists are cut at its edges, which are the edges of pieces, and `cuts` names those edges, so a piece is cut there even where no range now starts or ends.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** A covered stretch of the visible text: from its first character to just past its last. */
export type CoveredRange = readonly [number, number];

export interface CoverState {
  readonly on: boolean;
  /** Covered for a press and a selection (`Obscured.at`, or the one judgment where there is one): drawn `data-kb-covered`, which leaves the words out of a selection. */
  readonly covered: readonly CoveredRange[];
  /** Covered for Tab and a screen reader (`Obscured.reading ?? at`): drawn `data-kb-unread` and `aria-hidden`. The same array as `covered` while no cover's `reading` is a judgment of its own. */
  readonly unread: readonly CoveredRange[];
  /** Offsets a piece is cut at though no range may start or end there: a held stretch's edges, so the pieces a selection lies on keep their offsets, words and marks, and so their text nodes. Empty while nothing is held. */
  readonly cuts: readonly number[];
}

/** What a post with no cover has: nothing is tagged, nothing is cut. */
export const COVER_OFF: CoverState = { on: false, covered: [], unread: [], cuts: [] };

const CoverCtx = createContext<CoverState>(COVER_OFF);

const NO_CUTS: readonly number[] = [];

/** Gives the BBCode renderer inside `children` the covered words of its post. The value is kept while `on`, `covered`, `unread` and `cuts` are the same objects, so a render of the provider alone redraws nothing. */
export function CoverPieces({ on, covered, unread, cuts, children }: {
  readonly on: boolean; readonly covered: readonly CoveredRange[]; /** Absent means the same as `covered` (no cover's `reading` is a judgment of its own). */ readonly unread?: readonly CoveredRange[];
  /** Absent means none. */ readonly cuts?: readonly number[]; readonly children: ReactNode;
}) {
  const value = useMemo<CoverState>(() => (on ? { on, covered, unread: unread ?? covered, cuts: cuts ?? NO_CUTS } : COVER_OFF), [on, covered, unread, cuts]);
  return <CoverCtx.Provider value={value}>{children}</CoverCtx.Provider>;
}

/** The covered words of the post this is drawn in (no cover outside one). */
export function useCoverPieces(): CoverState { return useContext(CoverCtx); }

/** The index of the first covered range that ends after `o`, in ranges that are ascending and do not overlap, or their count when none does. */
export function firstCoveredAfter(ranges: readonly CoveredRange[], o: number): number {
  let [lo, hi] = [0, ranges.length];
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ranges[mid]![1] <= o) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Whether the character at `o` lies in a covered range. */
export function isCoveredAt(ranges: readonly CoveredRange[], o: number): boolean {
  const r = ranges[firstCoveredAfter(ranges, o)];
  return r !== undefined && r[0] <= o;
}

/**
 * What a piece at `o` carries (the BBCode renderer's, and any redrawer's of a post's words: Console Slog's), by the two judgments (above). Covered for a selection (`at`): `data-kb-covered` (bbcode.css leaves it out of a selection) and `data-kb-quotable="hidden"`. Covered for Tab and a screen reader
 * (`reading`): `data-kb-unread` and `aria-hidden`, and where it is open for a selection, `data-kb-quotable="shown"`, so a quote or a copy of clearing words is not emptied by the `aria-hidden`
 * (the copy walk applies its own judgment of `at` when the copy is made, shown.ts).
 */
export function coverAttrs(cover: Pick<CoverState, 'covered' | 'unread'>, o: number): Record<string, string | boolean> | null {
  const selectable = !isCoveredAt(cover.covered, o);
  const unread = isCoveredAt(cover.unread, o);
  if (selectable && !unread) return null;
  return {
    ...(selectable ? null : { 'data-kb-covered': '' }),
    ...(unread ? { 'data-kb-unread': '', 'aria-hidden': true } : null),
    'data-kb-quotable': selectable ? 'shown' : 'hidden',
  };
}
