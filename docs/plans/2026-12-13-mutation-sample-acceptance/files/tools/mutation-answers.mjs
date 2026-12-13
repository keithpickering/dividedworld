/**
 * The check's answers, with no run: the PR description's `## Equivalent mutants` lines, and the answer for a saved result.
 * Stub of the plan's Task 3; the build replaces it.
 */
export const HEADING = '## Equivalent mutants';

/**
 * The `path:line:column mutator: reason` lines under `## Equivalent mutants` in a PR description, as `answers` in
 * tools/check-mutants.mjs reads them. Throws on a malformed line.
 * @param {string} text
 * @returns {Map<string, string>} `path:line:column mutator` to its reason
 */
export function answers(text) {
  throw new Error('not built yet');
}

/**
 * The check's answer for a saved result, with no run: each saved survivor with its answer (or null), sorted by id; the
 * answers that name no saved survivor, as `id: reason`; and the problems. `ok` when no survivor is unanswered and there is
 * no problem.
 * @param {unknown} saved
 * @param {string} answersText
 * @param {string} head
 * @returns {{ ok: boolean, survivors: { key: string, answer: string | null }[], stale: string[], problems: string[] }}
 */
export function recheck(saved, answersText, head) {
  throw new Error('not built yet');
}
