// What the trial counts in its meetings, by setup, and which setup the design's rule chooses (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7). Pure.
import { leaks, sameness, type Score, type Setup, type Shown } from './trial.ts';

export interface TalkKept {
  readonly turns: readonly { readonly staff: string; readonly body: string }[];
  readonly failed: readonly { readonly staff: string; readonly error: string }[];
  /** Absent where the run died during the talk. */
  readonly ended?: string;
}

/** One agreed thing of a talk, and whether a standing move did it. */
export interface Agreed { readonly what: string; readonly done: boolean }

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
  readonly talk: TalkKept | null;
  /** What the talk settled on; null where there was no talk or the list could not be had. */
  readonly settled: readonly Agreed[] | null;
  /** The meeting's own calls: microdollars, and wall time split between the talk and the rest. */
  readonly cost: number;
  readonly talkMs: number;
  readonly restMs: number;
}

export interface SetupCounts {
  readonly setup: string;
  /** The meetings the setup held; the counts below that grow with it are read against this, since setups did not all hold the same number. */
  readonly meetings: number;
  readonly ok: number;
  readonly moves: Readonly<Record<string, number>>;
  readonly dropped: Readonly<Record<string, number>>;
  readonly failedParts: Readonly<Record<string, number>>;
  readonly sameness: number;
  readonly talks: number;
  readonly ended: Readonly<Record<string, number>>;
  /** Posts over all the talks. */
  readonly posts: number;
  readonly atStop: number;
  readonly agreedDone: number;
  readonly agreedNot: number;
  /** For each leak word, the texts that hold it. */
  readonly leaks: Readonly<Record<string, number>>;
  readonly costPerMeeting: number;
  /** Mean wall time a meeting, and how many meetings were over the deadline in each part. */
  readonly talkMs: number;
  readonly restMs: number;
  readonly talkOver: number;
  readonly restOver: number;
}

const tally = (of: readonly string[]): Record<string, number> => of.reduce<Record<string, number>>((out, k) => ({ ...out, [k]: (out[k] ?? 0) + 1 }), {});
const sum = (of: readonly number[]): number => of.reduce((a, b) => a + b, 0);

export function countBySetup(runs: readonly RunResult[], o: { readonly setups: readonly Setup[]; readonly deadlineMs: number; readonly talkStop: number; readonly leakWords: readonly string[]; readonly repeats: number }): SetupCounts[] {
  return o.setups.map(({ key }) => {
    const mine = runs.filter((r) => r.setup === key);
    const n = mine.length;
    const talks = mine.flatMap((r) => (r.talk && r.talk.turns.length ? [r.talk] : []));
    const agreed = mine.flatMap((r) => r.settled ?? []);
    const closings = mine.flatMap((r) => (r.shown.closing === null ? [] : [r.shown.closing]));
    // More meetings of a situation share more words: alike is measured over the first repeats alone, which every setup held.
    const alike = mine.flatMap((r) => (r.repeat < o.repeats && r.shown.closing !== null ? [r.shown.closing] : []));
    const texts = [...closings, ...talks.flatMap((t) => t.turns.map((x) => x.body)), ...mine.flatMap((r) => r.said)];
    const mean = (of: (r: RunResult) => number): number => (n ? Math.round(sum(mine.map(of)) / n) : 0);
    return {
      setup: key,
      meetings: n,
      ok: mine.filter((r) => r.status === 'ok').length,
      moves: tally(mine.flatMap((r) => r.moves)),
      dropped: tally(mine.flatMap((r) => r.dropped)),
      failedParts: tally(mine.flatMap((r) => r.failedParts)),
      sameness: sameness(alike),
      talks: talks.length,
      ended: tally(talks.map((t) => t.ended ?? 'cut off')),
      posts: sum(talks.map((t) => t.turns.length)),
      atStop: talks.filter((t) => t.turns.length >= o.talkStop).length,
      agreedDone: agreed.filter((a) => a.done).length,
      agreedNot: agreed.filter((a) => !a.done).length,
      leaks: tally(texts.flatMap((t) => leaks(t, o.leakWords))),
      costPerMeeting: mean((r) => r.cost),
      talkMs: mean((r) => r.talkMs),
      restMs: mean((r) => r.restMs),
      talkOver: mine.filter((r) => r.talkMs > o.deadlineMs).length,
      restOver: mine.filter((r) => r.restMs > o.deadlineMs).length,
    };
  });
}

/** The most wins among those that replace the yardstick; between equals the cheaper a meeting. Null where none does, so the yardstick stays. */
export function chooseSetup(rows: readonly Score[], costOf: (setup: string) => number): string | null {
  const best = rows.filter((r) => r.replaces).sort((a, b) => b.wins - a.wins || costOf(a.setup) - costOf(b.setup))[0];
  return best?.setup ?? null;
}
