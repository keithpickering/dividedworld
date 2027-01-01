/** atproto's adapter (docs/plans/2027-01-01-connected-accounts-plan.md, Task 3). A stub: not built. */
import type { Provider } from './provider.ts';

export function atprotoProvider(options: {
  site: string;
  name: string;
  fetch: typeof globalThis.fetch;
  resolve: (host: string) => Promise<readonly string[]>;
}): Provider {
  throw new Error('not built');
}
