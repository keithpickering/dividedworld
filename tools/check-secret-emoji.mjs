/**
 * Guard: an instance's secret emoji pool is well formed, has a picture for each entry and an entry for each picture,
 * and keeps its codewords out of the repository.
 *
 *   node tools/check-secret-emoji.mjs [--root <directory>]     (default: the repository)
 *
 * The design is docs/plans/2026-11-29-secret-emoji-design.md, section 2. For each instance with a
 * `instances/<name>/secret-emoji.ts` or a `instances/<name>/ui/secret-emoji/` folder it fails on:
 *
 * - an entry whose hash is not 16 lower-case hex digits, or two entries with one hash;
 * - a name that is blank or over 60 characters, or a quadrant that is not one of `QUADRANTS`;
 * - an entry with no picture at `ui/secret-emoji/art/<hash>.svg`, or a picture with no entry;
 * - a picture that fails the SVG safety reading of tools/art-files.mjs (the card art's), has no viewBox, or is over 32 KB;
 * - any other file under `ui/secret-emoji/` besides `index.ts` and `art/licenses.json`, named for what it is: a name that
 *   reads as a codeword (the codeword is the secret, and a file name is in the repository for anyone to read) or any name
 *   that is not a hash;
 * - an entry line this guard cannot read. The pool file is read as text, one entry to a line, in the shape the command
 *   `tools/secret-emoji.mjs add` writes, so a hand edit that the guard could not read is a fault, not a pass.
 *
 * The pool holds hashes, never codewords, so this guard has no codeword to read: a file named like one is the only way
 * one gets in by this door, and it is what the last rule catches. tools/test-secret-emoji.mjs drives each rule red.
 * It reads only the repository's files, so no database question arises.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { read, rootFaults, safetyFaults } from './art-files.mjs';

/* A computed address, so the type check reads no engine file: this file runs under node's type stripping and the tools' config is not the engine's. */
const engine = (file) => import(new URL(`../engine/rules/${file}`, import.meta.url).href);
const { QUADRANTS } = await engine('types.ts');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const MAX_PICTURE = 32 * 1024;
export const MAX_NAME = 60;
export const HASH = /^[0-9a-f]{16}$/u;
/** What a codeword's text looks like with or without its colons, for a file name. */
const CODEWORD_STEM = /^:?[a-z0-9_]{2,14}:?$/iu;
const ENTRY = /^\s*\{ hash: '([^']*)', name: ("(?:[^"\\]|\\.)*"), quadrant: '([^']*)' \},\s*$/u;

/** The pictures' faults, named by `name`: the SVG safety reading, a viewBox, and the size cap. */
export function pictureFaults(name, bytes) {
  const out = [];
  if (bytes.length > MAX_PICTURE) out.push(`${name}: is ${bytes.length} bytes, over the 32 KB a secret emoji's picture may be`);
  const text = bytes.toString('utf8');
  out.push(...rootFaults(name, text, 'a picture needs one to scale', () => true), ...safetyFaults(name, text));
  return out;
}

/** The entries read from a pool file's text, and the lines that could not be read. */
export function readPool(text) {
  const m = /export const secretEmoji\b[^=]*=\s*\[\n([\s\S]*?)\n?\];/u.exec(text);
  if (!m) return { entries: [], unreadable: ['no `export const secretEmoji ... = [ ... ];` array'] };
  const entries = [];
  const unreadable = [];
  for (const line of m[1].split('\n')) {
    if (line.trim() === '' || /^\s*(?:\/\/|\/\*|\*)/u.test(line)) continue;
    const e = ENTRY.exec(line);
    if (!e) unreadable.push(line.trim());
    else entries.push({ hash: e[1], name: JSON.parse(e[2]), quadrant: e[3] });
  }
  return { entries, unreadable };
}

/** Every fault in the secret emoji pools under a root: a list of lines, each naming the file and the rule it broke. */
export function secretEmojiFaults(root) {
  const out = [];
  const instances = path.join(root, 'instances');
  if (!fs.existsSync(instances)) return out;
  for (const inst of fs.readdirSync(instances, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    const poolPath = path.join(instances, inst, 'secret-emoji.ts');
    const folder = path.join(instances, inst, 'ui', 'secret-emoji');
    const poolText = read(poolPath)?.toString('utf8') ?? null;
    if (poolText === null && !fs.existsSync(folder)) continue;
    const at = `instances/${inst}/secret-emoji.ts`;
    const files = fs.existsSync(folder) ? walk(folder) : [];
    const { entries, unreadable } = poolText === null ? { entries: [], unreadable: [] } : readPool(poolText);
    if (poolText === null) out.push(`${at}: is missing, but ui/secret-emoji/ is there`);
    for (const line of unreadable) out.push(`${at}: cannot read the entry "${line.slice(0, 60)}"; an entry is one line as tools/secret-emoji.mjs writes it`);
    const seen = new Set();
    for (const e of entries) {
      if (!HASH.test(e.hash)) out.push(`${at}: hash "${e.hash}" is not 16 lower-case hex digits`);
      if (seen.has(e.hash)) out.push(`${at}: hash ${e.hash} is in the pool twice`);
      seen.add(e.hash);
      if (e.name.trim() === '' || e.name.length > MAX_NAME) out.push(`${at}: the name of ${e.hash} must be 1 to ${MAX_NAME} characters`);
      if (!QUADRANTS.includes(e.quadrant)) out.push(`${at}: quadrant "${e.quadrant}" of ${e.hash} is not one of ${QUADRANTS.join(', ')}`);
      if (HASH.test(e.hash) && !files.includes(`art/${e.hash}.svg`)) out.push(`${at}: ${e.hash} has no picture at ui/secret-emoji/art/${e.hash}.svg`);
    }
    for (const f of files) {
      const rel = `instances/${inst}/ui/secret-emoji/${f}`;
      if (f === 'index.ts' || f === 'art/licenses.json') continue;
      const m = /^art\/([^/]+)\.svg$/u.exec(f);
      const stem = path.posix.basename(f).replace(/\.[^.]*$/u, '');
      if (m && HASH.test(m[1])) {
        if (!seen.has(m[1])) out.push(`${rel}: is a picture with no entry in ${at}`);
        out.push(...pictureFaults(rel, fs.readFileSync(path.join(folder, f))));
      } else if (CODEWORD_STEM.test(stem) && !HASH.test(stem)) {
        out.push(`${rel}: is named like a codeword; a file is named by its hash, because a name here is in the repository for anyone to read`);
      } else out.push(`${rel}: is not index.ts, art/licenses.json or art/<hash>.svg`);
    }
  }
  return out;
}

/** Every file under a folder, as folder-relative paths with forward slashes. */
function walk(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(dir, p));
    else out.push(p);
  }
  return out;
}

function main() {
  const i = process.argv.indexOf('--root');
  const root = path.resolve(i === -1 ? repoRoot : process.argv[i + 1]);
  const faults = secretEmojiFaults(root);
  if (faults.length) {
    console.error(`  secret emoji: ${faults.length} fault(s):`);
    for (const f of faults) console.error(`    ${f}`);
    process.exit(1);
  }
  console.log('  secret emoji: each pool is well formed, with a safe picture for each entry and none without one');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
