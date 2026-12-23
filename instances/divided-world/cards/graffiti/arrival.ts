/**
 * A drawing that arrives on a post's wall is sprayed on (docs/plans/2026-12-23-graffiti-spray-on-design.md): how long it takes, which drawings are arriving on a wall, and how much of
 * a drawing is on. Pure: no DOM and no clock; Effect.tsx's hook (useSpray.tsx) gives it the time and the wall's Acts.
 */

/** How long a drawing takes to go on, whatever is in it: the length of the can's sound. */
export const SPRAY_MS = 800;
/** The drawing going on and the two newest; the others are put up at once, so a busy wall is never far behind. */
export const MOST_ARRIVING = 3;
/** How long after its landing the card's first drawing is still arriving: a slow page reads its wall late. */
export const FRESH_MS = 2000;
/** The least a stroke counts as, in ems, so a dot takes time too. */
export const DOT_EMS = 0.8;

/** The share of the path that is on `ms` after a drawing started, with the ease of the mock the owner chose (docs/research/2026-12-23-graffiti-spray-on/mock-entry.ts.txt). */
export function shareAt(ms: number): number {
  /* A time that is no number never leaves a drawing off. */
  if (!Number.isFinite(ms)) return 1;
  const k = Math.min(1, Math.max(0, ms / SPRAY_MS));
  return k < 0.5 ? 1.2 * k * k + 0.4 * k : 0.6 * (1 - 2 * (1 - k) ** 2) + 0.4 * k;
}

type Point = readonly [number, number];
export interface SprayGroup { readonly unit: 'em' | 'image'; readonly em?: number; readonly strokes: readonly { readonly can: string; readonly cap: string; readonly points: readonly Point[] }[] }
export interface Sprayed {
  readonly groups: readonly { readonly state: 'none' | 'part' | 'whole'; readonly strokes: SprayGroup['strokes'] }[];
  /** Where the nozzle is: the group's index, the point in that group's units, and the can. Null at a share of 0 or less, and of 1 or more. */
  readonly nib: { readonly group: number; readonly at: Point; readonly can: string } | null;
}

/** A path's length in its own units. */
const lengthOf = (points: readonly Point[]): number => points.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1])), 0);

/** The path as far as `far` along it, its last point on the segment reached. */
function cutAt(points: readonly Point[], far: number): Point[] {
  const out: Point[] = [points[0]!];
  let left = far;
  for (let i = 1; i < points.length && left > 0; i++) {
    const a = points[i - 1]!, b = points[i]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= left) out.push(b);
    else out.push([a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d]);
    left -= d;
  }
  return out;
}

/** A group's strokes with `share` of the DRAW's path on. `groups` are the draw payload's own. */
export function sprayedTo(groups: readonly SprayGroup[], share: number): Sprayed {
  if (!Number.isFinite(share) || share >= 1) return { groups: groups.map((g) => ({ state: 'whole', strokes: g.strokes })), nib: null };
  if (share <= 0) return { groups: groups.map(() => ({ state: 'none', strokes: [] })), nib: null };
  /* A group's units to ems: an image group's points are in image widths. */
  const scales = groups.map((g) => (g.unit === 'image' ? g.em ?? 1 : 1));
  const lengths = groups.map((g, i) => g.strokes.map((s) => lengthOf(s.points) * scales[i]!));
  let left = share * lengths.reduce((sum, list) => list.reduce((n, l) => n + Math.max(l, DOT_EMS), sum), 0);
  let nib: Sprayed['nib'] = null;
  const out = groups.map((g, i): Sprayed['groups'][number] => {
    const strokes: SprayGroup['strokes'][number][] = [];
    let cut = false;
    for (const [j, s] of g.strokes.entries()) {
      if (left <= 1e-9) break;
      const length = lengths[i]![j]!, takes = Math.max(length, DOT_EMS);
      /* A stroke shorter than a dot's worth goes on evenly over that worth. */
      const part = left < takes - 1e-9;
      const on = part && s.points.length > 1 ? { ...s, points: cutAt(s.points, ((left / takes) * length) / scales[i]!) } : s;
      cut ||= on !== s;
      strokes.push(on);
      nib = { group: i, at: on.points.at(-1)!, can: on.can };
      left -= takes;
    }
    const state = g.strokes.length === 0 || (strokes.length === g.strokes.length && !cut) ? 'whole' : strokes.length === 0 ? 'none' : 'part';
    return { state, strokes };
  });
  return { groups: out, nib };
}

/** Which drawings are arriving on one wall, on one screen. `queue[0]` is the one going on. */
export interface Arrivals { readonly seen: ReadonlySet<string> | null; readonly queue: readonly string[] }
export const NO_ARRIVALS: Arrivals = { seen: null, queue: [] };

/** The first stays, since it is going on, and the newest of the rest. */
const held = (queue: readonly string[]): readonly string[] => (queue.length > MOST_ARRIVING ? [queue[0]!, ...queue.slice(1 - MOST_ARRIVING)] : queue);
const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * What a read of the wall's draws (oldest first) makes of what was arriving. A first read queues only a card that just landed; a later one queues what it has not seen. A wall nobody
 * `watched` queues nothing and drops what was queued, and the reader's `own` drawing is never queued: they watched it go on.
 */
export function readWall(was: Arrivals, draws: readonly { readonly id: string; readonly character: string | null }[], how: { readonly watched: boolean; readonly landed: boolean; readonly own: string | null }): Arrivals {
  const first = was.seen === null;
  const fresh = draws.filter((d) => !was.seen?.has(d.id));
  const arriving = how.watched && (!first || how.landed) ? fresh.filter((d) => how.own === null || d.character !== how.own).map((d) => d.id) : [];
  const there = new Set(draws.map((d) => d.id));
  const queue = how.watched ? held([...was.queue.filter((id) => there.has(id)), ...arriving]) : [];
  if (!first && fresh.length === 0 && same(queue, was.queue)) return was;
  return { seen: new Set([...(was.seen ?? []), ...there]), queue };
}

/** `id` is on: it leaves the queue. */
export function finished(was: Arrivals, id: string): Arrivals {
  return was.queue.includes(id) ? { seen: was.seen, queue: was.queue.filter((q) => q !== id) } : was;
}

/** Everything queued is put up at once. */
export function putUp(was: Arrivals): Arrivals {
  return was.queue.length === 0 ? was : { seen: was.seen, queue: [] };
}
