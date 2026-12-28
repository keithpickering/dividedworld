/**
 * A saved staff meeting: what one meeting was shown, kept so it can be held again with other prompts or another model (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2).
 * An instance holds the material; tools/rehearse/situation.ts answers the meeting's database calls from it. It holds public play and the staff's own memories, orders and
 * diaries: counts of reactions, never who reacted, and no owner, account or player character's class. Types only.
 */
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
