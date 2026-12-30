// The moves that stand after a held meeting, in plain words and by name, as the trial's pages show them (trial-run.ts). Pure.
import { isRoleRef, moveKind } from '../../engine/system/moves.ts';

/** Words on one line: a name or a post can start no heading and no line of its own. */
const fold = (s: string): string => s.replace(/\s+/g, ' ').trim();

export interface StandingMove {
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly why: string;
  /** A bundle part's own key, by which a later part names the board it makes. */
  readonly role?: string | null;
}

/** The names the moves' words are read from: ids lowercase, and keys as they are. */
export interface StandingNames {
  readonly boards: ReadonlyMap<string, string>;
  readonly characters: ReadonlyMap<string, string>;
  readonly threads: ReadonlyMap<string, { readonly title: string; readonly board?: string }>;
  readonly groups: ReadonlyMap<string, string>;
  readonly trophies: ReadonlyMap<string, string>;
  readonly slots: ReadonlyMap<string, string>;
  readonly staff: ReadonlyMap<string, string>;
}

const ANY_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** One move's line. `made` is the boards the parts of its own bundle make, by role. */
function standingLine(move: StandingMove, made: ReadonlyMap<string, string>, names: StandingNames): string[] {
  const kind = moveKind(move.kind);
  if (!kind) return [];
  const of = (from: ReadonlyMap<string, string>, id: unknown, otherwise: string): string => fold(from.get(String(id).toLowerCase()) ?? otherwise);
  const boardName = (v: unknown): string =>
    isRoleRef(v) ? fold(v.beat === undefined ? made.get(v.role) ?? 'a new board' : 'a board an earlier beat made') : of(names.boards, v, 'a board');
  const p = move.params;
  const thread = names.threads.get(String(p['thread']).toLowerCase());
  // A role is no id: the words take the board's name, and the kinds only ask whether there is a board.
  const params = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, isRoleRef(v) ? 'new' : v]));
  const was = move.kind === 'nameSuccessor' ? of(names.staff, p['boss'], 'another') : boardName(p['board']);
  const words = kind.parts(params, was, 'plan', {
    character: of(names.characters, p['character'], 'a member'),
    group: fold(names.groups.get(String(p['group'])) ?? 'a group'),
    board: boardName(move.kind === 'mergeBoard' ? p['into'] : p['board']),
    thread: fold(thread?.title ?? 'a thread'),
    ...(thread?.board ? { source: fold(thread.board) } : {}),
    trophy: fold(names.trophies.get(String(p['trophy'])) ?? 'a trophy'),
    slot: of(names.slots, p['slot'], 'a slot'),
  }).map((x) => (typeof x === 'string' ? x : x.name)).join('');
  // The judging page shows no id, so one the Boss put in its own words is taken out too.
  return [fold(`${kind.label.replace('{role}', 'The Boss')}. ${words}. Why: ${move.why}`.replace(ANY_UUID, ''))];
}

/** Each move that stands, in plain words and by name: its kind's label, what it does and why. The loose moves first, then each bundle's parts. */
export function standingLines(moves: readonly StandingMove[], bundles: readonly (readonly StandingMove[])[], names: StandingNames): string[] {
  return [
    ...moves.flatMap((m) => standingLine(m, new Map(), names)),
    ...bundles.flatMap((parts) => {
      const made = new Map(parts.flatMap((x) => (x.role && x.kind === 'createBoard' ? [[x.role, String(x.params['name'])] as const] : [])));
      return parts.flatMap((x) => standingLine(x, made, names));
    }),
  ];
}
