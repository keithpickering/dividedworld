/**
 * Ground layers: what lies under the words of a post, for a card that redraws the post in a medium of its own (a terminal's phosphor
 * and its sparkling cells). The way `TextLayer` lays runs over words, a `Ground` lays this under them, and a redrawer reads the
 * combined layers with `useGround()`. The engine names no card and no medium: a redrawer decides what an ink or a sparkle looks like.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** Glyphs drawn in a redrawer's empty cells: `density` is the share of cells (0 to 1) that carry one, `seed` makes the same cells again, `still` keeps them from twinkling. */
export interface Sparkle {
  readonly glyphs: string;
  readonly density: number;
  readonly seed: number;
  readonly still: boolean;
}

/** One effect's ground: a cycle of line inks (`#rrggbb`), and a sparkle. */
export interface GroundLayer {
  readonly inks?: readonly string[];
  readonly sparkle?: Sparkle;
}

/** The layers combined: the innermost layer's `inks` that has any, and every sparkle, outermost first. */
export interface GroundNow {
  readonly inks?: readonly string[];
  readonly sparkles: readonly Sparkle[];
}

const NONE: GroundNow = { sparkles: [] };
const Layers = createContext<GroundNow>(NONE);

/** The ground every layer above this point lays under the post's words. */
export const useGround = (): GroundNow => useContext(Layers);

/** Lays `layer` under the words of the post drawn inside it, combined with any layers above it: its `inks` win, its sparkle is added. */
export function Ground({ layer, children }: { readonly layer: GroundLayer; readonly children: ReactNode }) {
  const above = useContext(Layers);
  const now = useMemo<GroundNow>(() => {
    const inks = layer.inks ?? above.inks;
    return { ...(inks ? { inks } : {}), sparkles: layer.sparkle ? [...above.sparkles, layer.sparkle] : above.sparkles };
  }, [above, layer]);
  return <Layers.Provider value={now}>{children}</Layers.Provider>;
}
