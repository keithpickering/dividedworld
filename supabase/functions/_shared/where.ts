import type { Where } from '../../../engine/flags.ts';

/** Dev exactly when `KAYFABB_WHERE` is `dev`; every other value, and none, is deployed, so a function that sets nothing is dark. */
export function whereOfEnv(get: (key: string) => string | undefined): Where {
  return get('KAYFABB_WHERE') === 'dev' ? 'dev' : 'deployed';
}

/** Read once, where Deno exists; elsewhere (Node) nothing is set, so deployed. */
export const WHERE: Where = whereOfEnv((key) => (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(key));
