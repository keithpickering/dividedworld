/**
 * What the BBCode renderer is told of a post's covered words ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, sections 2.2 and 5).
 *
 * A card that covers part of a post's words says so to the engine (`EffectProps.obscure`), the engine measures the words (engine/ui/cards/judge.ts) and hands the result to the renderer here, as
 * a context of its own, never as a `TextLayer` run: a stretch draws one run only, and a covered run would displace the tape or the note another card draws there. The renderer then draws each
 * text piece it lays inside a `<span data-kb-at={offset}>` (so the engine can find the words again), and a piece that lies in a covered range inside a span that is also hidden from a screen
 * reader, a quote and a selection. `on` says a cover is registered at all; with it off the renderer draws exactly as it did before this existed.
 *
 * `covered` is in offsets into the post's visible text (engine/bbcode/visible.ts), sorted, not overlapping, and word-aligned: the engine produces it that way and the renderer trusts it.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** A covered stretch of the visible text: from its first character to just past its last. */
export type CoveredRange = readonly [number, number];

export interface CoverState {
  readonly on: boolean;
  readonly covered: readonly CoveredRange[];
}

/** What a post with no cover has: nothing is tagged, nothing is cut. */
export const COVER_OFF: CoverState = { on: false, covered: [] };

const CoverCtx = createContext<CoverState>(COVER_OFF);

/** Gives the BBCode renderer inside `children` the covered words of its post. The value is kept while `on` and `covered` are the same objects, so a render of the provider alone redraws nothing. */
export function CoverPieces({ on, covered, children }: { readonly on: boolean; readonly covered: readonly CoveredRange[]; readonly children: ReactNode }) {
  const value = useMemo<CoverState>(() => (on ? { on, covered } : COVER_OFF), [on, covered]);
  return <CoverCtx.Provider value={value}>{children}</CoverCtx.Provider>;
}

/** The covered words of the post this is drawn in (no cover outside one). */
export function useCoverPieces(): CoverState { return useContext(CoverCtx); }
