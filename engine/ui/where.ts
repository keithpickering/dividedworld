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

/** Vite replaces only the literal `import.meta.env.MODE` (and `PROD`), so the mode is read that way, never through a cast or a copy of `import.meta.env`; where there is no `import.meta.env` (Node) it is `undefined`. */
export const WHERE: Where = whereOf(import.meta.env === undefined ? undefined : { PROD: import.meta.env.PROD, MODE: import.meta.env.MODE });
