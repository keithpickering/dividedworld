/** The connect function's work (docs/plans/2027-01-01-connected-accounts-plan.md, Task 5). A stub: not built. */
import type { AccountAnswer, Clock } from '../account/core.ts';
import type { AuthSession } from '../_shared/gotrue.ts';
import type { Db } from '../_shared/rpc.ts';
import type { ProviderKey } from '../../../engine/rules/providers.ts';
import type { Provider } from './provider.ts';

export interface ConnectDeps {
  readonly lit: boolean;
  /** The instance's providers, in its order. One with no adapter is not set up (a missing secret). */
  readonly providers: readonly ProviderKey[];
  readonly adapters: Partial<Record<ProviderKey, Provider>>;
  readonly auth: AuthSession;
  readonly service: Db;
  readonly player: (token: string) => Db;
  readonly clock: Clock;
  readonly ip?: string | null;
  readonly secret: string;
  readonly random: () => string;
}

export async function runConnect(deps: ConnectDeps, request: unknown, bearer: string | null): Promise<AccountAnswer> {
  throw new Error('not built');
}
