/**
 * The acceptance pack: readPack validates a pack's manifest.json, layPack lays the pack's
 * tests and stubs into a tree. packsFor says which packs a PR brings.
 *
 *   node tools/acceptance.mjs lay <pack>              lay the pack into the working tree
 *   node tools/acceptance.mjs select --base <ref>     print the packs a PR plans, lays and amends, as JSON
 *
 * A pack is docs/plans/<date>-<slug>-acceptance/: manifest.json, files/, amendments/.
 * manifest.json is { plan, boundary: { <task>: [module path] }, files: [{ source, target,
 * task, kind }] } with kind one of test | stub | stub-patch. Every refusal names the entry
 * that caused it, and layPack lays nothing unless every entry can be laid, so a half-laid
 * pack never has to be cleaned up by hand.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const KINDS = ['test', 'stub', 'stub-patch'];

/** The names an acceptance test may have: a whole new file, picked up by the existing runners. */
const TEST_NAMES = [
  /^(?:.*\/)?[^/]*\.acceptance\.test\.tsx?$/,
  /^e2e\/[^/]*\.acceptance\.spec\.ts$/,
  /^supabase\/tests\/\d{4}-[^/]*\.acceptance\.sql$/,
];
export const isAcceptanceTestName = (target) => TEST_NAMES.some((re) => re.test(target));

/** Read and validate `<dir>/manifest.json`; throws an Error naming the entry on the first refusal. */
export function readPack(dir, root = process.cwd()) {
  const manifestPath = path.join(dir, 'manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (e) {
    throw new Error(`${manifestPath}: cannot read the manifest (${e.message})`);
  }
  const fail = (msg) => {
    throw new Error(`${manifestPath}: ${msg}`);
  };
  if (typeof manifest.plan !== 'string' || !manifest.plan) fail('"plan" must be a path');
  if (!fs.existsSync(path.join(root, manifest.plan))) fail(`plan "${manifest.plan}" does not exist`);
  const b = manifest.boundary;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) fail('"boundary" must be an object of task to module paths');
  for (const [task, mods] of Object.entries(b)) {
    if (!Array.isArray(mods) || !mods.every((m) => typeof m === 'string')) fail(`boundary for task "${task}" must be an array of strings`);
  }
  if (!Array.isArray(manifest.files)) fail('"files" must be an array');
  const filesDir = path.resolve(dir, 'files');
  const seen = new Set();
  manifest.files.forEach((entry, i) => {
    const name = `entry ${i} (${entry && entry.target})`;
    if (entry === null || typeof entry !== 'object') fail(`entry ${i} must be an object`);
    for (const k of ['source', 'target', 'task', 'kind']) {
      if (typeof entry[k] !== 'string' || !entry[k]) fail(`${name}: "${k}" must be a non-empty string`);
    }
    if (!KINDS.includes(entry.kind)) fail(`${name}: kind "${entry.kind}" is not one of ${KINDS.join(', ')}`);
    const src = path.resolve(dir, entry.source);
    if (!src.startsWith(filesDir + path.sep)) fail(`${name}: source "${entry.source}" is not under the pack's files/`);
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) fail(`${name}: source "${entry.source}" is missing`);
    if (path.posix.isAbsolute(entry.target) || entry.target.includes('\\') || path.posix.normalize(entry.target) !== entry.target || entry.target.split('/').includes('..') || path.resolve(root, entry.target).startsWith(path.resolve(root) + path.sep) === false) {
      fail(`${name}: target "${entry.target}" must be a normalized relative path inside the tree`);
    }
    if (entry.kind === 'test' && !isAcceptanceTestName(entry.target)) {
      fail(`${name}: a test's target must be *.acceptance.test.ts(x), e2e/*.acceptance.spec.ts or supabase/tests/NNNN-*.acceptance.sql`);
    }
    if (entry.kind === 'stub-patch') {
      const changed = [...new Set([...fs.readFileSync(src, 'utf8').matchAll(/^\+\+\+ b\/(.+?)(?:\t.*)?$/gm)].map((m) => m[1]))];
      if (changed.length !== 1 || changed[0] !== entry.target) {
        fail(`${name}: the patch must change exactly its target, but it changes ${changed.join(', ') || 'no file'}`);
      }
    }
    if (seen.has(entry.target)) fail(`${name}: target is named by two entries`);
    seen.add(entry.target);
  });
  return manifest;
}

const git = (root, args) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });

/** Lay the pack into `root`: all of it or none of it. Returns the targets written. */
export function layPack(dir, root = process.cwd()) {
  const manifest = readPack(dir, root);
  const entries = manifest.files;
  const patches = entries.filter((e) => e.kind === 'stub-patch');
  for (const e of entries) {
    if (e.kind !== 'stub-patch' && fs.existsSync(path.join(root, e.target))) {
      throw new Error(`${e.target}: the target already exists`);
    }
  }
  if (patches.length) {
    /* Every patch is checked, in one call, before anything is written. Targets are distinct, so the patches do not interact. */
    try {
      git(root, ['apply', '--check', ...patches.map((e) => path.resolve(dir, e.source))]);
    } catch (err) {
      throw new Error(`${patches.map((e) => e.target).join(', ')}: the patches do not apply (${String(err.stderr || err.message).trim()})`);
    }
  }
  const written = [];
  for (const e of entries) {
    const source = path.resolve(dir, e.source);
    if (e.kind === 'stub-patch') {
      git(root, ['apply', source]);
    } else {
      const target = path.join(root, e.target);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
    }
    written.push(e.target);
  }
  return written;
}

/** Parse `git diff --name-status` text into [{ status, path }]; a rename or copy is its new path, status 'R' or 'C'. */
export function parseNameStatus(text) {
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      const cols = l.split('\t');
      return { status: cols[0][0], path: cols[cols.length - 1] };
    });
}

/** Which packs a PR brings: { planned: [dir], laid: [dir], amended: [{ pack, file }] }. Only added (A) or renamed-in (R, C) paths count. */
export function packsFor(changed, packs) {
  const added = changed.filter((c) => c.status === 'A' || c.status === 'R' || c.status === 'C').map((c) => c.path);
  const set = new Set(added);
  const planned = [];
  const laid = [];
  const amended = [];
  for (const { dir, manifest } of packs) {
    if (set.has(`${dir}/manifest.json`)) planned.push(dir);
    if ((manifest.files || []).some((f) => f.kind === 'test' && set.has(f.target))) laid.push(dir);
    for (const file of added) {
      if (file.startsWith(`${dir}/amendments/`) && file !== `${dir}/amendments/README.md`) amended.push({ pack: dir, file });
    }
  }
  return { planned, laid, amended };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'lay' && rest.length === 1) {
      for (const t of layPack(rest[0], process.cwd())) console.log('wrote ' + t);
    } else if (cmd === 'select' && rest.length === 2 && rest[0] === '--base') {
      const root = process.cwd();
      let resolved;
      try {
        resolved = git(root, ['rev-parse', '--verify', '--end-of-options', rest[1] + '^{commit}']).toString().trim();
      } catch {
        throw new Error(`--base ${rest[1]}: not a commit`);
      }
      const changed = parseNameStatus(git(root, ['diff', '--name-status', `${resolved}...HEAD`]).toString());
      const plans = path.join(root, 'docs/plans');
      const dirs = fs.existsSync(plans) ? fs.readdirSync(plans).filter((d) => d.endsWith('-acceptance') && fs.statSync(path.join(plans, d)).isDirectory()).sort() : [];
      const packs = dirs.map((d) => ({ dir: `docs/plans/${d}`, manifest: readPack(path.join(plans, d), root) }));
      console.log(JSON.stringify(packsFor(changed, packs)));
    } else {
      console.error('usage: node tools/acceptance.mjs lay <pack> | select --base <ref>');
      process.exit(2);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
