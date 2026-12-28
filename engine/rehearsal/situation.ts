/** Stub for the acceptance tests: the shapes of a saved meeting (Task 2). Types only. */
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

export interface BoardFacts {
  readonly machine: readonly unknown[];
  readonly conferred: readonly unknown[];
  readonly careers: Readonly<Record<string, unknown>>;
  readonly pitchBoards: readonly unknown[];
}
