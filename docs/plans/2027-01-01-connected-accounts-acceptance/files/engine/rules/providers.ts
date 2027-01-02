/** The providers a player can connect, as rules (docs/plans/2027-01-01-connected-accounts-plan.md, Task 1). A stub: not built. */
export type ProviderKey = 'atproto' | 'discord';

export const PROVIDERS: Readonly<Record<ProviderKey, { label: string; name: string }>> = {
  atproto: { label: '', name: '' },
  discord: { label: '', name: '' },
};

export const CONNECT_PATH = '/connect';
export const CLIENT_METADATA_PATH = '/oauth-client-metadata.json';

/** What a player typed, as the atproto client takes it. */
export function handleOf(typed: string): string | null {
  throw new Error('not built');
}

/** The public file an atproto app is known by. */
export function clientMetadata(site: string, name: string): {
  client_id: string;
  client_name: string;
  client_uri: string;
  redirect_uris: string[];
  scope: string;
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: string;
  application_type: string;
  dpop_bound_access_tokens: boolean;
} {
  throw new Error('not built');
}

export function providersProblems(given: unknown): string[] {
  throw new Error('not built');
}
