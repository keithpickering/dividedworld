/**
 * Stub, laid by the acceptance pack of docs/plans/2026-12-19-scripted-gear-plan.md (Task 1). The build replaces it.
 */
const NOT_BUILT = 'not built: Task 1 of docs/plans/2026-12-19-scripted-gear-plan.md';

/** @param {string} root @returns {{ faults: string[], tweaked: string[] }} */
export function gearBuildFaults(root) {
  throw new Error(NOT_BUILT);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.error(NOT_BUILT);
  process.exit(2);
}
