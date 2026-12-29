// What the trial counts in its meetings, by setup, and which setup the design's rule chooses (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7). Pure.
import { leaks, sameness, type Score, type Setup, type Shown } from './trial.ts';

/** One held meeting, as results.json keeps it. */
export interface RunResult {
  readonly setup: string;
  readonly situation: string;
  readonly repeat: number;
  readonly boss: string;
  readonly status: string;
  readonly error: string | null;
  readonly shown: Shown;
  /** The standing moves' kinds. */
  readonly moves: readonly string[];
  /** The predicate of each thing the repair dropped. */
  readonly dropped: readonly string[];
  readonly failedParts: readonly string[];
  /** Every text the meeting wrote but its closing post: names, premises, reasons, lines, orders, a pitch. */
  readonly said: readonly string[];
  /** The meeting's own calls: microdollars and wall time. */
  readonly cost: number;
  readonly ms: number;
}

export interface SetupCounts {
  readonly setup: string;
  readonly meetings: number;
  readonly ok: number;
  readonly moves: Readonly<Record<string, number>>;
  readonly dropped: Readonly<Record<string, number>>;
  readonly failedParts: Readonly<Record<string, number>>;
  readonly sameness: number;
  /** For each leak word, the texts that hold it. */
  readonly leaks: Readonly<Record<string, number>>;
  readonly costPerMeeting: number;
  /** Mean wall time a meeting, and how many meetings were over the deadline. */
  readonly ms: number;
  readonly over: number;
}

const tally = (of: readonly string[]): Record<string, number> => of.reduce<Record<string, number>>((out, k) => ({ ...out, [k]: (out[k] ?? 0) + 1 }), {});
const sum = (of: readonly number[]): number => of.reduce((a, b) => a + b, 0);

export function countBySetup(runs: readonly RunResult[], o: { readonly setups: readonly Setup[]; readonly deadlineMs: number; readonly leakWords: readonly string[] }): SetupCounts[] {
  return o.setups.map(({ key }) => {
    const mine = runs.filter((r) => r.setup === key);
    const n = mine.length;
    const closings = mine.flatMap((r) => (r.shown.closing === null ? [] : [r.shown.closing]));
    const texts = [...closings, ...mine.flatMap((r) => r.said)];
    const mean = (of: (r: RunResult) => number): number => (n ? Math.round(sum(mine.map(of)) / n) : 0);
    return {
      setup: key,
      meetings: n,
      ok: mine.filter((r) => r.status === 'ok').length,
      moves: tally(mine.flatMap((r) => r.moves)),
      dropped: tally(mine.flatMap((r) => r.dropped)),
      failedParts: tally(mine.flatMap((r) => r.failedParts)),
      sameness: sameness(closings),
      leaks: tally(texts.flatMap((t) => leaks(t, o.leakWords))),
      costPerMeeting: mean((r) => r.cost),
      ms: mean((r) => r.ms),
      over: mine.filter((r) => r.ms > o.deadlineMs).length,
    };
  });
}

/** The most wins among those that replace the yardstick; between equals the cheaper a meeting. Null where none does, so the yardstick stays. */
export function chooseSetup(rows: readonly Score[], costOf: (setup: string) => number): string | null {
  const best = rows.filter((r) => r.replaces).sort((a, b) => b.wins - a.wins || costOf(a.setup) - costOf(b.setup))[0];
  return best?.setup ?? null;
}
