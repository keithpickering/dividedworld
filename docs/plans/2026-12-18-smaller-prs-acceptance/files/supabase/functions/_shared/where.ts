/* Stub: every behavior is wrong, so that the acceptance cases fail on their assertions. */
import type { Where } from '../../../engine/flags.ts';

export function whereOfEnv(get: (key: string) => string | undefined): Where {
  void get;
  return 'dev';
}
