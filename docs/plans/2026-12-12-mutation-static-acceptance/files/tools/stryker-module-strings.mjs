/**
 * Stub, laid by the acceptance pack of docs/plans/2026-12-12-mutation-static-plan.md (Task 1). The build replaces it.
 */
/** The reason Stryker reports a module-level string's mutant Ignored with. */
export const MODULE_STRING_REASON =
  'a string written at module level, outside any function: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")';

export class ModuleStrings {
  /** @param {unknown} path */
  shouldIgnore(path) {
    throw new Error('not built yet');
  }
}

/** @type {unknown[]} */
export const strykerPlugins = [];
