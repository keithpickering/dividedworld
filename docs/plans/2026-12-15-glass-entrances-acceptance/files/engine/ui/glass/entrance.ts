// A stub the build replaces: the glass entrance's beats, fills and kind (names and types only, none of the behavior).
export const ENTRANCE_ROLES = [] as unknown as readonly [
  'slab', 'title', 'pane', 'group', 'row', 'heading', 'text', 'tab', 'bar', 'tag', 'figure', 'count', 'picture', 'control',
];
export type EntranceRole = (typeof ENTRANCE_ROLES)[number];
export type EntranceMove = 'wipe' | 'rise' | 'unroll' | 'fade' | 'slam' | 'pop' | 'cross' | 'glint' | 'flare';
export type FillKind = 'text' | 'set' | 'count';
export interface Entrant {
  readonly role: EntranceRole;
  /** The index, in the same list, of the entrant this one is inside; -1 where it is inside none. */
  readonly within: number;
  /** True for a part of the page's head. Absent is false. */
  readonly head?: boolean;
}
export interface EntranceBeat { readonly entrant: number; readonly at: number; readonly ms: number; readonly move: EntranceMove }
export interface EntranceFill { readonly entrant: number; readonly at: number; readonly kind: FillKind; readonly level: number; readonly step: number }
export interface Entrance { readonly beats: readonly EntranceBeat[]; readonly fills: readonly EntranceFill[]; readonly endsAt: number }

export function entrance(_entrants: readonly Entrant[], _opts?: { readonly kind?: 'full' | 'brief'; readonly pace?: number }): Entrance {
  return { beats: [], fills: [], endsAt: -1 };
}

export function entranceKind(seen: ReadonlySet<string>, _screen: string): 'full' | 'brief' {
  return seen.size === 0 ? 'brief' : 'full';
}
