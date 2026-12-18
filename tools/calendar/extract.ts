/**
 * The calendar's extraction tool, run by hand, never at build time (design sections 4, 5 and 7 of
 * docs/plans/2026-12-18-staff-pitches-design.md): it gathers the facts a calendar of gaming history is drafted from.
 *
 *   node --experimental-strip-types tools/calendar/extract.ts --from 1985 --to 2000 --cache <dir> --out <file> \
 *        [--platforms "NES,SNES,Genesis"]
 *
 * It fetches each year's "<year> in video games" page as raw wikitext, once (a page already in --cache is not fetched
 * again), at least 3 seconds apart, and waits 60 seconds before retrying a 429, at most 4 times. It then runs two
 * Wikidata queries, foundings of video game studios and publishers and video game designers' birthdays, each at day
 * precision. Releases are kept only on the platforms listed (a case-insensitive match in the platform cell), and each
 * game keeps its earliest release. The facts, sorted by day, year and kind, are written to --out as JSON. Section 7
 * keeps Wikipedia's sentences out of the committed calendar, so the output is working material and is not committed.
 * The tool's parsing is tools/calendar/parse.ts.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { firstReleases, platformOf, wikidataFacts, yearFacts, type Fact } from './parse.ts';

const USER_AGENT = 'calendar-extract/1.0 (hand-run fact extraction for a gaming history calendar)';
const PAGE_GAP_MS = 3000;
const RETRY_429_MS = 60_000;
const MAX_429_RETRIES = 4;

const QUERIES = {
  // Studios and publishers, by inception at day precision (timePrecision 11).
  business: `SELECT ?x ?xLabel ?d WHERE {
  { ?x wdt:P31/wdt:P279* wd:Q210167 } UNION { ?x wdt:P31/wdt:P279* wd:Q1137109 }
  ?x p:P571 ?s . ?s psv:P571 ?v . ?v wikibase:timeValue ?d ; wikibase:timePrecision 11 .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}`,
  // Video game designers, by date of birth at day precision.
  birthday: `SELECT ?x ?xLabel ?d WHERE {
  ?x wdt:P106 wd:Q3630699 .
  ?x p:P569 ?s . ?s psv:P569 ?v . ?v wikibase:timeValue ?d ; wikibase:timePrecision 11 .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}`,
} as const;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let lastWikipediaRequest = 0;

async function politeFetch(url: string, accept: string, spaced: boolean): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    if (spaced) {
      const wait = lastWikipediaRequest + PAGE_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastWikipediaRequest = Date.now();
    }
    const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept } });
    if (res.status !== 429 || attempt >= MAX_429_RETRIES) return res;
    console.error(`429 from ${new URL(url).host}; waiting ${RETRY_429_MS / 1000} s (retry ${attempt + 1} of ${MAX_429_RETRIES})`);
    await sleep(RETRY_429_MS);
  }
}

async function yearPage(year: number, cache: string): Promise<string | null> {
  const file = path.join(cache, `${year}_in_video_games.wikitext`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  const url = `https://en.wikipedia.org/w/index.php?title=${year}_in_video_games&action=raw`;
  const res = await politeFetch(url, 'text/x-wiki', true);
  if (res.status === 404) { console.error(`${year}: no page`); return null; }
  if (!res.ok) throw new Error(`${year}: HTTP ${res.status}`);
  const text = await res.text();
  fs.writeFileSync(file, text);
  return text;
}

async function wikidata(kind: keyof typeof QUERIES): Promise<Fact[]> {
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(QUERIES[kind])}`;
  const res = await politeFetch(url, 'application/sparql-results+json', false);
  if (!res.ok) throw new Error(`wikidata ${kind}: HTTP ${res.status}`);
  return wikidataFacts(await res.json(), kind);
}

function onPlatforms(fact: Fact, platforms: string[]): boolean {
  if (fact.kind !== 'release' || platforms.length === 0) return true;
  const cell = platformOf(fact);
  return platforms.some((p) => new RegExp(`(?<![A-Za-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i').test(cell));
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { from: { type: 'string' }, to: { type: 'string' }, cache: { type: 'string' }, out: { type: 'string' }, platforms: { type: 'string' } } });
  const from = Number(values.from);
  const to = Number(values.to);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from > to || !values.cache || !values.out) {
    console.error('usage: extract.ts --from <year> --to <year> --cache <dir> --out <file> [--platforms <a,b,c>]');
    process.exit(2);
  }
  const platforms = (values.platforms ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  fs.mkdirSync(values.cache, { recursive: true });
  const wikipedia: Fact[] = [];
  for (let year = from; year <= to; year++) {
    const page = await yearPage(year, values.cache);
    if (page === null) continue;
    const facts = yearFacts(page, year);
    console.error(`${year}: ${facts.length} facts`);
    wikipedia.push(...facts);
  }
  const all = [
    ...firstReleases(wikipedia.filter((f) => onPlatforms(f, platforms))),
    ...await wikidata('business'),
    ...await wikidata('birthday'),
  ];
  all.sort((a, b) => a.day.localeCompare(b.day) || a.year - b.year || a.kind.localeCompare(b.kind));
  fs.mkdirSync(path.dirname(path.resolve(values.out)), { recursive: true });
  fs.writeFileSync(values.out, JSON.stringify(all, null, 2) + '\n');
  console.error(`wrote ${all.length} facts to ${values.out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
