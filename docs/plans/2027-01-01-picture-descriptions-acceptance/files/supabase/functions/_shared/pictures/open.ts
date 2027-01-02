/** Stub for Task 2 of docs/plans/2027-01-01-picture-descriptions-plan.md: the types and the limits, and an address that is never opened. The build replaces it. */
export type Why = 'address' | 'redirects' | 'gone' | 'refused' | 'size' | 'time' | 'kind' | 'network';

export type Opened =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'; readonly hash: string }
  | { readonly ok: false; readonly why: Why; readonly again: boolean };

export const OPEN = { bytes: 8_388_608, ms: 15_000, redirects: 3 } as const;

export async function openPicture(_address: string, _deps: { readonly fetch: typeof fetch; readonly now?: () => number }): Promise<Opened> {
  return { ok: false, why: 'network', again: true };
}
