/**
 * Whether an address is a throwaway (docs/plans/2026-12-18-one-account-plan.md, Task 4). The list is
 * `throwaway-domains.json`, written by tools/refresh-throwaway.mjs from a public CC0 list, with the mainstream
 * providers refused there. JSON is imported with `with { type: 'json' }` so it loads the same way in Node's
 * tests, the web build and Deno's edge functions.
 */
import domains from './throwaway-domains.json' with { type: 'json' };

const LIST: ReadonlySet<string> = new Set(domains as readonly string[]);

/** Whether the address's domain, or any domain it is a subdomain of, is on the list. Case-insensitive; trims. An address with no '@' is not. */
export function isThrowaway(address: string): boolean {
  const trimmed = address.trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at < 0) return false;
  // A domain written with its root dot ('mailinator.com.') is the same domain and is delivered to, so the dot is dropped before the lookup.
  const labels = trimmed.slice(at + 1).replace(/\.+$/u, '').split('.');
  for (let i = 0; i < labels.length; i++) if (LIST.has(labels.slice(i).join('.'))) return true;
  return false;
}
