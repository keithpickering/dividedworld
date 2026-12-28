/**
 * A saved staff meeting: what one meeting was shown, kept so it can be held again with other prompts or another model (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2).
 * An instance holds the material; tools/rehearse/situation.ts answers the meeting's database calls from it. It holds public play and the staff's own memories, orders and
 * diaries: counts of reactions, never who reacted, and no owner, account or player character's class.
 */
import type { Career } from '../system/career.ts';
export interface Situation {
  readonly key: string;
  readonly source: 'real' | 'rehearsal' | 'written';
  readonly slot: string;
  readonly since: string;
  readonly season: { readonly startsAt: number; readonly endsAt: number };
  readonly bank: number;
  readonly boss: string;
  readonly offices: Readonly<Record<string, string>>;
  /** By digest part: each `{ list, named, ... }`, as its function answers it. */
  readonly digest: Readonly<Record<string, unknown>>;
  readonly characters: readonly { readonly id: string; readonly name: string; readonly staff: boolean; readonly pronouns: unknown }[];
  /** By staff key, as are `orders` and `days`. */
  readonly memory: Readonly<Record<string, unknown>>;
  readonly orders: Readonly<Record<string, unknown>>;
  readonly days: Readonly<Record<string, unknown>>;
  readonly trophies: readonly unknown[];
  readonly given: readonly string[];
  readonly meeting?: number;
  readonly phase?: string;
  readonly cause?: string;
}

/** What the saved meetings share, as of the day they were saved. */
export interface BoardFacts {
  readonly machine: readonly unknown[];
  readonly conferred: readonly unknown[];
  readonly careers: Readonly<Record<string, unknown>>;
  readonly pitchBoards: readonly unknown[];
}

/**
 * A career as `staff_career` answered it at `at` (ms), from one saved later: a record that begins after that time is left out, and one that ends after it is still open. The saved
 * careers are later than the meetings they are read for (`BoardFacts`).
 */
export function careerAt(career: Career | undefined, at: number): Career {
  const then = <R extends { readonly since: string; readonly until: string | null }>(rows: readonly R[]): R[] =>
    rows.filter((r) => Date.parse(r.since) < at).map((r) => (r.until !== null && Date.parse(r.until) >= at ? { ...r, until: null } : r));
  return { led: then(career?.led ?? []), offices: then(career?.offices ?? []) };
}
