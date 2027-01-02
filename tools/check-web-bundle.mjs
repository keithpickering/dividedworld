/**
 * Guard: the production web bundle carries nothing of the in-memory backend.
 *
 *   node tools/check-web-bundle.mjs [directory] [instances]     (defaults: web/dist/, instances/)
 *
 * The app runs on one of two backends (web/src/data/backend.ts): the instance's Supabase project,
 * or the in-memory fake (engine/ui/data/fake.ts) with a demo world, which only the end-to-end
 * build (`vite build --mode e2e`) is meant to hold. The glass work adds a second way to reach the
 * fake, the `?fixture=boards` URL, and a configuration slip that let either into a production
 * bundle would ship a page that answers from memory and seeds a world nobody made. Nothing at the
 * type level or in a test notices: the app works. So the fake carries a marker, the string
 * `KAYFA_FAKE_BACKEND`, as a value on the object `createFake` returns (the boards fixture, which
 * Task 1.2 of the glass build plan adds under web/src/data/fixtures/, carries the same), and
 * this check reads every file `npm run build:web` wrote and fails naming each one that holds it.
 *
 * Every file is read whole, so a marker split across two chunks is not a case: a bundler never cuts
 * inside a string literal, and a file read in two halves is not how the check works. An empty or
 * missing `web/dist/` fails as "nothing built", because a build that never ran has no marker in it
 * and would otherwise pass.
 *
 * It holds a second thing out: the staff meeting's calendar, `instances/<name>/system/calendar.json`, which only the
 * meet edge function reads. It is server-only content
 * (`instances/<name>/server.ts`, imported through `supabase/functions/_shared/server-content.ts`), which the web app must never
 * import: an import writes it (768 KB) into the app every visitor downloads. A bundle
 * holding an instance's calendar fails here, found by the first and last entry's `line` (as written, and as a string
 * literal escapes it), read from each instance's own file, so the check names no instance.
 *
 * And a third: the sprites an instance gives its staff to draw with, `instances/<name>/system/*-sprites.json`, which only the edge
 * functions paint. The app imports the instance itself, so web/vite.config.ts hands it an empty module in their place, and this is
 * what notices if that stops working. A file is found by its row of the most different letters, which no other text holds.
 *
 * Last, one file that must be there: `oauth-client-metadata.json`, the public file an atproto app is known by, which
 * web/vite.config.ts writes (tools/client-metadata.mjs). For each instance whose `providers` hold atproto it is read from
 * the build: it parses and its `client_id` is the instance's own site and that path, and no redirect in netlify.toml is
 * forced over the path, so nothing but the built file answers there (a forced `/*` would answer with the app's page).
 *
 * The detection is exported and takes the directory, so tools/test-web-bundle.mjs drives it red
 * over scratch folders without building anything. (The client metadata check takes the netlify.toml text too.)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** What the fake and the fixture carry. */
export const MARKER = 'KAYFA_FAKE_BACKEND';

/** Every file under a directory, as paths relative to it; [] for a directory that is not there. */
function filesUnder(dir, rel = '') {
  if (!fs.existsSync(path.join(dir, rel))) return [];
  const out = [];
  for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const next = path.join(rel, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(dir, next));
    else if (entry.isFile()) out.push(next.split(path.sep).join('/'));
  }
  return out.sort();
}

/** Each instance's calendar, as the strings a bundle holding it would hold: `[{ instance, needles }]`. */
function calendars(instancesRoot) {
  if (!fs.existsSync(instancesRoot)) return [];
  const out = [];
  for (const entry of fs.readdirSync(instancesRoot, { withFileTypes: true })) {
    const file = path.join(instancesRoot, entry.name, 'system', 'calendar.json');
    if (!entry.isDirectory() || !fs.existsSync(file)) continue;
    const lines = JSON.parse(fs.readFileSync(file, 'utf8')).map((e) => e?.line).filter((l) => typeof l === 'string' && l.length > 0);
    const picked = [...new Set([lines[0], lines.at(-1)])].filter(Boolean);
    const needles = picked.flatMap((l) => [l, JSON.stringify(l).slice(1, -1), l.replaceAll("'", "\\'")]);
    if (needles.length) out.push({ instance: entry.name, needles: [...new Set(needles)] });
  }
  return out;
}

/** Each instance's sprite files, as the row a bundle holding one would hold: `[{ source, needle }]`. */
function spriteFiles(instancesRoot) {
  return filesUnder(instancesRoot).filter((f) => /^[^/]+\/system\/[^/]+-sprites\.json$/.test(f)).flatMap((source) => {
    const rows = JSON.parse(fs.readFileSync(path.join(instancesRoot, source), 'utf8')).flatMap((s) => s.rows);
    const letters = (row) => new Set(row).size;
    return rows.length ? [{ source, needle: rows.reduce((best, row) => (letters(row) > letters(best) ? row : best)) }] : [];
  });
}

/**
 * What the check finds in a build directory: `{ files, carrying, calendar, sprites }`, the files read, the ones
 * that hold the marker, `{ file, instance }` for each file holding an instance's calendar, and `{ file, source }` for each holding its sprites. `files`
 * is empty when nothing was built. `instancesRoot` is where the calendars are read from.
 */
export function bundleFaults(dir, instancesRoot = path.join(repoRoot, 'instances')) {
  const files = filesUnder(dir);
  const sources = calendars(instancesRoot);
  const drawn = spriteFiles(instancesRoot);
  const carrying = [];
  const calendar = [];
  const sprites = [];
  for (const f of files) {
    const bytes = fs.readFileSync(path.join(dir, f));
    if (bytes.includes(MARKER)) carrying.push(f);
    for (const { source, needle } of drawn) if (bytes.includes(needle)) sprites.push({ file: f, source });
    if (!sources.length) continue;
    const text = bytes.toString('utf8');
    for (const { instance, needles } of sources) if (needles.some((n) => text.includes(n))) calendar.push({ file: f, instance });
  }
  return { files, carrying, calendar, sprites };
}

const METADATA = 'oauth-client-metadata.json';

/**
 * What each instance under `instancesRoot` that offers atproto wants built: `[{ instance, clientId }]`, read from its
 * `providers` and its mail theme's `site`. An instance with neither file is a scratch folder and wants nothing.
 */
export async function metadataWants(instancesRoot = path.join(repoRoot, 'instances')) {
  const wants = [];
  if (!fs.existsSync(instancesRoot)) return wants;
  for (const entry of fs.readdirSync(instancesRoot, { withFileTypes: true })) {
    const index = path.join(instancesRoot, entry.name, 'index.ts');
    const mail = path.join(instancesRoot, entry.name, 'mail', 'index.ts');
    if (!entry.isDirectory() || !fs.existsSync(index) || !fs.existsSync(mail)) continue;
    const { instance } = await import(pathToFileURL(index).href);
    if (!instance.providers?.includes('atproto')) continue;
    const { mailTheme } = await import(pathToFileURL(mail).href);
    wants.push({ instance: entry.name, clientId: `${new URL(mailTheme.site).origin}/${METADATA}` });
  }
  return wants;
}

/** The `from` of each forced redirect in netlify.toml's text. */
function forcedRedirects(toml) {
  return toml.replace(/^\s*#.*$/gm, '').split(/^(?=\s*\[)/m)
    .filter((block) => /^\s*\[\[redirects\]\]/.test(block) && /^\s*force\s*=\s*true\b/m.test(block))
    .map((block) => /^\s*from\s*=\s*"([^"]*)"/m.exec(block)?.[1] ?? '');
}

/** What is wrong with the metadata file in a build, each a sentence; none where no instance wants it. */
export function metadataFaults(dir, wants, toml) {
  if (!wants.length) return [];
  const faults = [];
  const over = forcedRedirects(toml).filter((from) => (from.endsWith('*') ? `/${METADATA}`.startsWith(from.slice(0, -1)) : from === `/${METADATA}`));
  for (const from of over) faults.push(`netlify.toml: the redirect from "${from}" is forced, so it answers in place of the built /${METADATA}`);
  const file = path.join(dir, METADATA);
  for (const { instance, clientId } of wants) {
    if (!fs.existsSync(file)) {
      faults.push(`${METADATA} is not built, and instances/${instance} offers atproto`);
      continue;
    }
    let given;
    try {
      given = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      faults.push(`${METADATA} is not JSON`);
      continue;
    }
    if (given?.client_id !== clientId) faults.push(`${METADATA}: its client_id is ${JSON.stringify(given?.client_id)}, and instances/${instance} is at ${clientId}`);
  }
  return faults;
}

async function main() {
  const dir = path.resolve(process.argv[2] ?? path.join(repoRoot, 'web', 'dist'));
  const instances = process.argv[3] ? path.resolve(process.argv[3]) : undefined;
  const { files, carrying, calendar, sprites } = bundleFaults(dir, instances);
  if (files.length === 0) {
    console.error(`  web-bundle: nothing built: ${dir} is missing or empty, so there is no bundle to check (run npm run build:web first)`);
    process.exit(1);
  }
  if (carrying.length) {
    console.error(`  web-bundle: ${carrying.length} file(s) in ${dir} carry ${MARKER}, so the in-memory backend reached this build:`);
    for (const f of carrying) console.error(`    ${f}`);
    console.error('  A production build runs on Supabase only: see web/src/data/backend.ts, which loads the fake in the e2e mode alone.');
    process.exit(1);
  }
  if (calendar.length) {
    console.error(`  web-bundle: ${calendar.length} file(s) in ${dir} carry an instance's calendar, which only the meet edge function reads:`);
    for (const { file, instance } of calendar) console.error(`    ${file} (instances/${instance}/system/calendar.json)`);
    console.error('  The calendar is server-only content (instances/<name>/server.ts, imported through supabase/functions/_shared/server-content.ts) and the web app must never import it: see docs/plans/2026-12-18-staff-pitches-design.md.');
    process.exit(1);
  }
  if (sprites.length) {
    console.error(`  web-bundle: ${sprites.length} file(s) in ${dir} carry the sprites an instance's staff draw with, which only the edge functions paint:`);
    for (const { file, source } of sprites) console.error(`    ${file} (instances/${source})`);
    console.error('  web/vite.config.ts gives the app an empty module in their place: see serverOnlyDrawing there, and the path it names.');
    process.exit(1);
  }
  const metadata = metadataFaults(dir, await metadataWants(instances), fs.readFileSync(path.join(repoRoot, 'netlify.toml'), 'utf8'));
  if (metadata.length) {
    console.error(`  web-bundle: ${metadata.length} fault(s) in the client metadata file of ${dir}:`);
    for (const fault of metadata) console.error(`    ${fault}`);
    process.exit(1);
  }
  console.log(`  web-bundle: ${files.length} file(s) read, none carries ${MARKER}, an instance's calendar or its staff's sprites, and the client metadata file is as it should be`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
