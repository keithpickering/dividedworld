/** Discord's adapter (docs/plans/2027-01-01-connected-accounts-plan.md, Task 4). A stub: not built. */
import type { Provider } from './provider.ts';

export function discordProvider(options: {
  site: string;
  clientId: string;
  clientSecret: string;
  fetch: typeof globalThis.fetch;
  random?: () => string;
}): Provider {
  throw new Error('not built');
}
