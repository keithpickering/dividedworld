/**
 * The glass entrance's beats, fills and kind: pure, importing nothing. A screen's entrants (read from its markup by
 * `entrants.ts`) go in, and out come the timed beats (a move over a span) and the fills (a held fill level at a
 * moment) that the player of the entrance runs. Nothing here touches a page, a clock or a random source.
 */
export const ENTRANCE_ROLES = [
  'slab', 'title', 'pane', 'group', 'row', 'heading', 'text', 'tab', 'bar', 'tag', 'figure', 'count', 'picture', 'control',
] as const;
export type EntranceRole = (typeof ENTRANCE_ROLES)[number];
export type EntranceMove = 'wipe' | 'rise' | 'unroll' | 'fade' | 'slam' | 'pop' | 'cross' | 'glint' | 'flare' | 'ram';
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
export interface EntranceOptions { readonly kind?: 'full' | 'brief'; readonly pace?: number }
export interface Entrance { readonly beats: readonly EntranceBeat[]; readonly fills: readonly EntranceFill[]; readonly endsAt: number }

interface RoleSpec {
  readonly beat: { readonly move: EntranceMove; readonly ms: number } | null;
  readonly second?: { readonly move: EntranceMove; readonly ms: number; readonly after: number };
  readonly step: number;
  readonly inside: number;
  readonly late: number;
  readonly fill: FillKind | null;
}

const ROLES: Readonly<Record<EntranceRole, RoleSpec>> = {
  slab: { beat: { move: 'wipe', ms: 480 }, step: 0, inside: 100, late: 0, fill: null },
  title: { beat: { move: 'ram', ms: 600 }, step: 0, inside: 100, late: 0, fill: null },
  pane: { beat: { move: 'unroll', ms: 580 }, step: 120, inside: 140, late: 0, fill: null },
  group: { beat: null, step: 110, inside: 0, late: 0, fill: null },
  row: { beat: { move: 'fade', ms: 340 }, step: 70, inside: 0, late: 0, fill: 'text' },
  heading: { beat: { move: 'rise', ms: 420 }, step: 100, inside: 100, late: 0, fill: 'text' },
  text: { beat: { move: 'fade', ms: 340 }, step: 45, inside: 100, late: 0, fill: 'text' },
  tab: { beat: { move: 'wipe', ms: 340 }, step: 55, inside: 100, late: 0, fill: 'text' },
  bar: { beat: { move: 'cross', ms: 300 }, step: 0, inside: 100, late: 260, fill: null },
  tag: { beat: { move: 'slam', ms: 280 }, second: { move: 'glint', ms: 400, after: 200 }, step: 80, inside: 100, late: 120, fill: 'set' },
  figure: { beat: { move: 'fade', ms: 340 }, second: { move: 'flare', ms: 620, after: 180 }, step: 45, inside: 100, late: 0, fill: 'text' },
  count: { beat: { move: 'pop', ms: 340 }, step: 45, inside: 100, late: 80, fill: 'count' },
  picture: { beat: { move: 'wipe', ms: 420 }, step: 110, inside: 100, late: 0, fill: null },
  control: { beat: { move: 'fade', ms: 300 }, step: 60, inside: 100, late: 0, fill: 'text' },
};

const BODY_LIMIT = 1500;
const FILL_GAP = 34;

function headStart(role: EntranceRole, tabsBefore: number): number {
  switch (role) {
    case 'slab': return 60;
    case 'title': return 160;
    case 'tab': return 340 + 70 * tabsBefore;
    case 'bar': return 600;
    case 'text': case 'heading': case 'figure': case 'control': return 360;
    default: return 500;
  }
}

function check(entrants: readonly Entrant[], opts: EntranceOptions | undefined): void {
  const pace = opts?.pace ?? 1;
  if (typeof pace !== 'number' || !Number.isFinite(pace) || pace <= 0) throw new RangeError(`pace must be a finite number above 0, not ${String(pace)}`);
  const kind = opts?.kind;
  if (kind !== undefined && kind !== 'full' && kind !== 'brief') throw new RangeError(`kind must be 'full' or 'brief', not ${String(kind)}`);
  entrants.forEach((e, i) => {
    if (!(ENTRANCE_ROLES as readonly string[]).includes(e.role)) throw new RangeError(`entrant ${i} has an unknown role ${String(e.role)}`);
    if (!Number.isInteger(e.within) || e.within < -1 || e.within > i - 1) throw new RangeError(`entrant ${i} is within ${String(e.within)}, not an earlier entrant or -1`);
    if (e.head === true && e.within !== -1) throw new RangeError(`head entrant ${i} must be within -1`);
    if (e.head !== true && e.within >= 0 && entrants[e.within]!.head === true) throw new RangeError(`body entrant ${i} is within head entrant ${e.within}`);
  });
}

export function entrance(entrants: readonly Entrant[], opts?: EntranceOptions): Entrance {
  check(entrants, opts);
  const pace = opts?.pace ?? 1;
  const at = (t: number): number => Math.round(t * pace);
  const span = (ms: number): number => Math.max(1, Math.round(ms * pace));
  const byTime = (a: { at: number; entrant: number }, b: { at: number; entrant: number }): number => a.at - b.at || a.entrant - b.entrant;
  const beats: EntranceBeat[] = [];
  const fills: EntranceFill[] = [];
  const finish = (): Entrance => {
    beats.sort(byTime);
    let endsAt = 0;
    for (const b of beats) endsAt = Math.max(endsAt, b.at + b.ms);
    return { beats, fills, endsAt };
  };

  if (opts?.kind === 'brief') {
    entrants.forEach((e, i) => {
      if (e.within !== -1) return;
      const [t, ms, move]: [number, number, EntranceMove] =
        e.role === 'slab' ? [0, 240, 'wipe'] : e.role === 'title' ? [0, 300, 'ram'] : [60, 240, 'fade'];
      beats.push({ entrant: i, at: at(t), ms: span(ms), move });
    });
    return finish();
  }

  const n = entrants.length;
  const isHead = (i: number): boolean => entrants[i]!.head === true;
  const hasChild = new Array<boolean>(n).fill(false);
  entrants.forEach((e, i) => {
    if (!isHead(i) && e.within >= 0) hasChild[e.within] = true;
  });
  const B = entrants.some((e) => e.head === true) ? 260 : 60;
  const start = new Array<number>(n).fill(0);
  const stepsSoFar = new Map<number, number>();
  let tabs = 0;
  let M = -Infinity;
  entrants.forEach((e, i) => {
    if (isHead(i)) {
      start[i] = headStart(e.role, tabs);
      if (e.role === 'tab') tabs++;
      return;
    }
    const spec = ROLES[e.role];
    // Rule 3: inside no one, a body entrant starts at B; inside a parent, at the parent's start (its `late` is already
    // in that start) plus the parent's role's `inside`. Either way it adds the steps of its earlier siblings.
    const origin = e.within === -1 ? B : start[e.within]! + ROLES[entrants[e.within]!.role].inside;
    const base = origin + (stepsSoFar.get(e.within) ?? 0);
    start[i] = base + spec.late;
    stepsSoFar.set(e.within, (stepsSoFar.get(e.within) ?? 0) + spec.step);
    M = Math.max(M, start[i]!);
  });
  if (M > BODY_LIMIT) {
    for (let i = 0; i < n; i++) if (!isHead(i)) start[i] = B + (start[i]! - B) * (BODY_LIMIT - B) / (M - B);
  }

  const pending: EntranceFill[] = [];
  entrants.forEach((e, i) => {
    const spec = ROLES[e.role];
    if (spec.beat === null || (e.role === 'row' && hasChild[i])) return;
    beats.push({ entrant: i, at: at(start[i]!), ms: span(spec.beat.ms), move: spec.beat.move });
    if (spec.second) beats.push({ entrant: i, at: at(start[i]! + spec.second.after), ms: span(spec.second.ms), move: spec.second.move });
    if (spec.fill === null) return;
    const level = Math.round(Math.min(1, Math.max(0, (start[i]! - 250) / 450)) * 100) / 100;
    if (level === 0) return;
    pending.push({ entrant: i, at: at(start[i]!), kind: spec.fill, level, step: 0 });
  });

  pending.sort(byTime);
  const lastAt = new Map<FillKind, number>();
  const kept = new Map<FillKind, number>();
  for (const f of pending) {
    const last = lastAt.get(f.kind);
    if (last !== undefined && f.at - last < FILL_GAP) continue;
    lastAt.set(f.kind, f.at);
    const k = kept.get(f.kind) ?? 0;
    kept.set(f.kind, k + 1);
    let step = k % 4;
    if (f.kind === 'count') {
      const within = entrants[f.entrant]!.within;
      step = 0;
      for (let j = 0; j < f.entrant; j++) if (entrants[j]!.role === 'count' && entrants[j]!.within === within) step++;
    }
    fills.push({ ...f, step });
  }
  return finish();
}

export function entranceKind(seen: ReadonlySet<string>, screen: string): 'full' | 'brief' {
  return seen.has(screen) ? 'brief' : 'full';
}
