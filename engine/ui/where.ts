import type { Where } from '../flags.ts';

/** The Vite modes that are never deployed: the dev server, the unit tests and the e2e build. */
const DEV_MODES: readonly string[] = Object.freeze(['development', 'test', 'e2e']);

/**
 * Dev exactly when there is no `import.meta.env` (Node) or Vite's MODE is one of the dev modes; deployed otherwise. MODE
 * decides, not PROD: Vite sets PROD from NODE_ENV, so a production-mode build run with any other NODE_ENV would read
 * PROD false (#1930). A build in a mode this list does not name, or with no MODE, is deployed, so an unknown build is
 * dark.
 */
export function whereOf(env: { PROD?: boolean; MODE?: string } | undefined): Where {
  if (env === undefined) return 'dev';
  return (DEV_MODES as readonly unknown[]).includes(env.MODE) ? 'dev' : 'deployed';
}

/**
 * The mode is read as the literal `import.meta.env?.MODE` (and `PROD`), which Vite replaces where it transforms the file; reading the whole `import.meta.env` through a cast is fixed by Vite the same way,
 * but then a test cannot see the module as a deployed build does (`vi.stubEnv('MODE', 'production')` left `WHERE` `'dev'`). Where there is no `import.meta.env` (Node) the env is `undefined`.
 */
export const WHERE: Where = whereOf(import.meta.env === undefined ? undefined : { PROD: import.meta.env?.PROD, MODE: import.meta.env?.MODE });
