/** The keygen's run (docs/plans/2026-12-19-adflock-toys-plan.md, Task 8), pure: a run's log shows a line more every `STEP_MS` from its start, the first at once. */
export const STEP_MS = 700;

/** What a run of `lines` log lines shows at `now`: how many lines, how far along the bar is (0 to 1), and whether the last line is up. Nothing started shows nothing; a log of no lines is done. */
export function keygenAt(startedAt: number | null, now: number, lines: number): { shown: number; progress: number; done: boolean } {
  if (lines <= 0) return { shown: 0, progress: 1, done: true };
  if (startedAt === null) return { shown: 0, progress: 0, done: false };
  const shown = Math.min(lines, Math.max(1, Math.floor((now - startedAt) / STEP_MS) + 1));
  return { shown, progress: shown / lines, done: shown === lines };
}
