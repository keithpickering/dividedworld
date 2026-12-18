// STUB (docs/plans/2026-12-18-one-account-acceptance, Task 4): the type and the one function, which throws, so the acceptance test fails on what it asserts and not
// on a missing import. The build replaces this file whole.
import type { Mail } from './types.ts';

export type DoorTemplate = 'variantAddress';

export function renderDoorMail(_template: DoorTemplate, _facts: Readonly<Record<string, unknown>> = {}): Mail {
  throw new Error('not built');
}
