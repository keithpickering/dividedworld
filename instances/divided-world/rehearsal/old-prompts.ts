/** Stub for the acceptance tests (Task 2): gives back the instance it was handed. */
import type { Instance } from '../../../engine/rules/types.ts';

export function withOldPrompts<I extends Instance>(instance: I): I {
  return instance;
}
