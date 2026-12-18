/* Stub: every behavior is wrong, so that the acceptance cases fail on their assertions. */
import type { Where } from '../flags.ts';

export function whereOf(env: { PROD?: boolean; MODE?: string } | undefined): Where {
  void env;
  return 'deployed';
}

export const WHERE: Where = 'deployed';
