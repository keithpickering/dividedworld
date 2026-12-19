// STUB (docs/plans/2026-12-18-one-account-acceptance, Task 4): the one function, which throws, so the acceptance test fails on what it asserts and not on a missing
// import. The build replaces this file whole.
export function isThrowaway(_address: string): boolean {
  throw new Error('not built');
}
