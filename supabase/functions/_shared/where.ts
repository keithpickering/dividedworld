import type { Where } from '../../../engine/flags.ts';

/** Dev exactly when `KAYFABB_WHERE` is `dev`; every other value, and none, is deployed, so a function that sets nothing is dark. */
export function whereOfEnv(get: (key: string) => string | undefined): Where {
  return get('KAYFABB_WHERE') === 'dev' ? 'dev' : 'deployed';
}

type Runtime = {
  Deno?: { env: { get(key: string): string | undefined } };
  process?: { env?: Record<string, string | undefined> };
};

/**
 * Where a runtime is, read from a globalThis-like object.
 *
 * - Where `Deno` exists (a deployed function, or `supabase functions serve`), `KAYFABB_WHERE` alone decides, as `whereOfEnv`
 *   reads it from `Deno.env`. Nothing else counts there, so a deployed function never lights a flag by accident.
 * - Under Node, dev when `NODE_TEST_CONTEXT` is set. Node's test runner sets it in every test-file child process, so every
 *   launcher of node tests (`npm run test:engine`, the mutation check, the acceptance red proof) shares it with no list of
 *   them; a plain `node file` has none. A flag is lit in tests ("A half-built feature is dark"), and this is how a server
 *   path's own tests see it lit. A deployed Deno function never has it counted.
 * - Otherwise `KAYFABB_WHERE` from `process.env`, so a Node tool run with it set to `dev` is dev, and one run against a
 *   real instance with nothing set is deployed.
 */
export function whereOfRuntime(g: Runtime): Where {
  if (g.Deno) return whereOfEnv((key) => g.Deno?.env.get(key));
  const env = g.process?.env;
  if (env?.NODE_TEST_CONTEXT) return 'dev';
  return whereOfEnv((key) => env?.[key]);
}

/** Read once, as `whereOfRuntime` reads the runtime it is loaded in. */
export const WHERE: Where = whereOfRuntime(globalThis as Runtime);
