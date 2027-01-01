/** The fetch for an address a player chose (docs/plans/2027-01-01-connected-accounts-plan.md, Task 3). A stub: not built. */
export function guardedFetch(options: {
  fetch: typeof globalThis.fetch;
  /** A name's addresses. */
  resolve: (host: string) => Promise<readonly string[]>;
}): typeof globalThis.fetch {
  throw new Error('not built');
}

/** The real `resolve`: A and AAAA by DNS over HTTPS. */
export function dnsAddresses(fetch: typeof globalThis.fetch): (host: string) => Promise<readonly string[]> {
  throw new Error('not built');
}
