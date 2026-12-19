/**
 * Refreshes the throwaway-address list.
 *
 *   node tools/refresh-throwaway.mjs
 *
 * Fetches the disposable-email-domains blocklist (CC0, recorded in engine/licenses.json), folds it to lowercase,
 * trims it, drops duplicates and blank lines, sorts it and writes engine/rules/throwaway-domains.json, which
 * engine/rules/throwaway.ts reads. It refuses, with a non-zero exit and nothing written, a list that contains
 * any of the mainstream providers below: a list that blocks gmail.com would lock out most players, and that
 * is a fault in the fetched list, never something to write down. The fetch is the only part that touches the
 * network; `parseList` is pure and is what tools/test-refresh-throwaway.mjs drives.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SOURCE = 'https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf';
export const OUT = fileURLToPath(new URL('../engine/rules/throwaway-domains.json', import.meta.url));

export const MAINSTREAM = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'proton.me', 'protonmail.com', 'aol.com', 'gmx.com'];

/** The list text as sorted, deduplicated lowercase domains; throws, naming them, when a mainstream provider is on it. */
export function parseList(text) {
  const domains = [...new Set(text.split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter((l) => l !== '' && !l.startsWith('#')))].sort();
  const bad = MAINSTREAM.filter((d) => domains.includes(d));
  if (bad.length > 0) throw new Error(`the fetched list contains mainstream providers (${bad.join(', ')}); nothing written`);
  if (domains.length === 0) throw new Error('the fetched list is empty; nothing written');
  return domains;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const res = await fetch(SOURCE);
    if (!res.ok) throw new Error(`fetching ${SOURCE}: ${res.status}`);
    const domains = parseList(await res.text());
    fs.writeFileSync(OUT, JSON.stringify(domains) + '\n');
    console.log(`wrote ${domains.length} domains to engine/rules/throwaway-domains.json`);
  } catch (e) {
    console.error(`refresh-throwaway: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
