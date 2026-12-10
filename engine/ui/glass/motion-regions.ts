/**
 * The regions a haze canvas draws (the haze in motion plan, Task 7): each is a rect of the canvas with its own window of the field and its own recipe's colors, and
 * the draw (motion-gl.ts) takes at most four in one pass. A canvas keeps them in a book: a window registers its region, changes it (its rect moved, its colors
 * crossed to another recipe) and takes it away, and the canvas draws the book as it stands. A fifth region is refused, not dropped silently, so the window that
 * asked knows it is not drawn and keeps its still masks.
 */
import { MAX_REGIONS, type MotionRegion } from './motion-gl.ts';

/** What motion-gl.ts draws in one pass: the book keeps no number of its own. */
export { MAX_REGIONS };

export interface RegionBook {
  /** Adds or replaces the region with this id; false (and nothing changed) where a new one would be the fifth. A region equal to the one held changes nothing and tells nobody. */
  set(region: MotionRegion): boolean;
  /** Takes the region away; true if there was one. */
  remove(id: string): boolean;
  /** The regions, in the order they were first registered. */
  list(): readonly MotionRegion[];
  /** Calls `listener` at each change of the list; returns the way to stop. */
  subscribe(listener: () => void): () => void;
}

const same = (a: MotionRegion, b: MotionRegion): boolean => JSON.stringify(a) === JSON.stringify(b);

export function createRegionBook(): RegionBook {
  let regions: MotionRegion[] = [];
  const watchers = new Set<() => void>();
  const changed = () => { for (const w of [...watchers]) w(); };
  return {
    set(region) {
      const at = regions.findIndex((r) => r.id === region.id);
      if (at < 0) {
        if (regions.length >= MAX_REGIONS) return false;
        regions = [...regions, region];
      } else {
        if (same(regions[at]!, region)) return true;
        regions = regions.map((r, i) => (i === at ? region : r));
      }
      changed();
      return true;
    },
    remove(id) {
      if (!regions.some((r) => r.id === id)) return false;
      regions = regions.filter((r) => r.id !== id);
      changed();
      return true;
    },
    list: () => regions,
    subscribe(listener) { watchers.add(listener); return () => { watchers.delete(listener); }; },
  };
}
