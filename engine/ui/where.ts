import type { Where } from '../flags.ts';

/**
 * Deployed exactly when Vite builds for production and not for e2e; dev otherwise, and where there is no `import.meta.env`
 * (Node). The web build (`build:web`) runs in Vite's default production mode, so a deployed bundle reads deployed. A build
 * run in any other non-production mode (`--mode development`) reads dev and lights every flag, so it is never deployed.
 */
export function whereOf(env: { PROD?: boolean; MODE?: string } | undefined): Where {
  return env?.PROD === true && env.MODE !== 'e2e' ? 'deployed' : 'dev';
}

export const WHERE: Where = whereOf((import.meta as { env?: { PROD?: boolean; MODE?: string } }).env);
