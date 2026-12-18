/**
 * The acceptance pack: readPack validates a pack's manifest.json, layPack lays the pack's
 * tests and stubs into a tree. packsFor says which packs a PR brings.
 *
 *   node tools/acceptance.mjs lay <pack>              lay the pack into the working tree
 *   node tools/acceptance.mjs select --base <ref>     print the packs a PR plans, lays, amends and removes tests from, as JSON
 *
 * A removal is legitimate only as an empty amendment (see check-acceptance); the acceptance workflow
 * fails on any `removed` entry with `amendment: false`.
 *
 * A pack is docs/plans/<date>-<slug>-acceptance/: manifest.json, files/, amendments/.
 * manifest.json is { plan, boundary: { <task>: [module path] }, files: [{ source, target,
 * task, kind }] } with kind one of test | stub | stub-patch. Every refusal names the entry
 * that caused it, and layPack lays nothing unless every entry can be laid, so a half-laid
 * pack never has to be cleaned up by hand. Stub patches are applied strictly, except where layPack is given `{ threeWay: true }`
 * (layAmended, the red proof of a laid pack on the merge base): there a patch main has moved is 3-way applied, and one that
 * conflicts is refused.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const KINDS = ['test', 'stub', 'stub-patch'];

/** Stub: a plan's PR lines are not read yet. */
export function planPrs(text) {
  void text;
  return { prs: [], problems: ['planPrs is not implemented'] };
}

/** The names an acceptance test may have: a whole new file, picked up by the existing runners. */
const TEST_NAMES = [
  /^(?:.*\/)?[^/]*\.acceptance\.test\.tsx?$/,
  /^e2e\/[^/]*\.acceptance\.spec\.ts$/,
  /^supabase\/tests\/\d{4}-[^/]*\.acceptance\.sql$/,
];
export const isAcceptanceTestName = (target) => TEST_NAMES.some((re) => re.test(target));

/**
 * Read and validate `<dir>/manifest.json`; throws an Error naming the entry on the first refusal. The pack's `plan` must
 * exist in `packRoot`, the tree the pack is read from (on a plan PR, the PR's own tree: the base has neither the plan nor
 * the pack). Nothing here reads the tree a pack is laid into; layPack checks that.
 */
export function readPack(dir, packRoot = process.cwd()) {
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
  if (!fs.existsSync(path.join(packRoot, manifest.plan))) fail(`plan "${manifest.plan}" does not exist`);
  const b = manifest.boundary;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) fail('"boundary" must be an object of task to module paths');
  for (const [task, mods] of Object.entries(b)) {
    if (!Array.isArray(mods) || !mods.every((m) => typeof m === 'string')) fail(`boundary for task "${task}" must be an array of strings`);
  }
  if (!Array.isArray(manifest.files)) fail('"files" must be an array');
  const filesDir = path.resolve(dir, 'files');
  const seen = new Set();
  const testBases = new Set();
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
    if (path.posix.isAbsolute(entry.target) || entry.target.includes('\\') || path.posix.normalize(entry.target) !== entry.target || entry.target.split('/').includes('..') || !path.posix.resolve('/tree', entry.target).startsWith('/tree/')) {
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
    if (entry.kind === 'test') {
      const base = path.posix.basename(entry.target);
      if (testBases.has(base)) fail(`${name}: another test has the base name ${base}, and amendment files are named by base name`);
      testBases.add(base);
    }
  });
  return manifest;
}

/** English output (LC_ALL=C), so layPack can read "with conflicts" from a 3-way check, which reports it with exit status 0. */
const GIT_ENV = { ...process.env, LC_ALL: 'C', LANGUAGE: 'C' };
const git = (root, args) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: GIT_ENV });

/**
 * Lay the pack into `destRoot`: all of it or none of it. Returns the targets written. `packRoot` is the tree the pack is
 * read from, where its plan must exist; it is `destRoot` itself unless the pack is laid into another tree (the red check).
 *
 * Stub patches are applied strictly (`git apply`), and `node tools/acceptance.mjs lay` and a planned pack stay strict. With
 * `{ threeWay: true }` (layAmended, for a pack a PR lays and the red proof lays on the merge base) a patch set that does not
 * apply strictly is tried with `git apply --3way`, because main may have changed a patched file near a hunk's context since the
 * pack was written. The 3-way check is read first, before anything is written: `--3way --check` exits 0 even when it would leave
 * conflicts, so its report ("Applied patch to 'x' with conflicts") is what is read, and a patch that conflicts throws, naming the
 * target and saying it conflicts. A clean 3-way apply is laid, and stages the file in `destRoot`'s index, so it is for a throwaway tree.
 */
export function layPack(dir, destRoot = process.cwd(), packRoot = destRoot, opts = {}) {
  const root = destRoot;
  const manifest = readPack(dir, packRoot);
  const entries = manifest.files;
  const patches = entries.filter((e) => e.kind === 'stub-patch');
  for (const e of entries) {
    if (e.kind !== 'stub-patch' && fs.existsSync(path.join(root, e.target))) {
      throw new Error(`${e.target}: the target already exists`);
    }
  }
  const sources = patches.map((e) => path.resolve(dir, e.source));
  let threeWay = false;
  if (patches.length) {
    /* Every patch is checked, in one call, before anything is written. Targets are distinct, so the patches do not interact. */
    try {
      git(root, ['apply', '--check', ...sources]);
    } catch (err) {
      const strict = String(err.stderr || err.message).trim();
      if (!opts.threeWay) throw new Error(`${patches.map((e) => e.target).join(', ')}: the patches do not apply (${strict})`);
      const r3 = spawnSync('git', ['apply', '--3way', '--check', ...sources], { cwd: root, encoding: 'utf8', env: GIT_ENV });
      const said = `${r3.stderr}${r3.stdout}`.trim();
      if (r3.status !== 0) throw new Error(`${patches.map((e) => e.target).join(', ')}: the patches do not apply, strictly or 3-way (${strict}; ${said})`);
      const conflicted = patches.filter((e) => said.includes(`Applied patch to '${e.target}' with conflicts`));
      if (conflicted.length) throw new Error(`${conflicted.map((e) => e.target).join(', ')}: the patch conflicts with the tree it is laid on (${said})`);
      threeWay = true;
    }
  }
  const written = [];
  for (const e of entries) {
    const source = path.resolve(dir, e.source);
    if (e.kind === 'stub-patch') {
      git(root, threeWay ? ['apply', '--3way', source] : ['apply', source]);
    } else {
      const target = path.join(root, e.target);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
    }
    written.push(e.target);
  }
  return written;
}

/**
 * Parse `git diff --name-status -z` output into [{ status, path, from? }]. Fields are NUL-separated, so
 * quoted or unusual paths arrive as they are. A rename or copy is its new path, with `from` its old one.
 */
export function parseNameStatus(text) {
  const f = text.split('\0');
  if (f[f.length - 1] === '') f.pop();
  const out = [];
  for (let i = 0; i < f.length; ) {
    const status = f[i][0];
    if (status === 'R' || status === 'C') {
      out.push({ status, path: f[i + 2], from: f[i + 1] });
      i += 3;
    } else {
      out.push({ status, path: f[i + 1] });
      i += 2;
    }
  }
  return out;
}

/**
 * Which packs a PR brings: { planned, laid, amended, removed }. `planned` and `laid` are pack dirs, for an
 * added (A) or renamed-in (R, C) manifest or `test` target. `amended` is each added amendment file with its
 * pack. `removed` is each `test` target the PR deletes (D) or renames away from, with `amendment: true` only
 * when the PR also adds the newest amendment for that target and it is empty (an empty amendment means
 * "removed", and the owner merges it). An amendment pairs with a test only through the line of
 * amendments/README.md for its NN, which must name the target; check-acceptance checks that a line exists
 * for every amendment file and a file for every line, so packsFor only needs the line to pair. The acceptance workflow fails on any removal with `amendment: false`.
 * Only an amendment added in the same PR excuses a removal: an empty amendment merged earlier, with the
 * test deleted later, is still flagged, so the two land together.
 * `read(path)` returns an added file's text, and defaults to reading the working tree.
 */
export function packsFor(changed, packs, read = (p) => fs.readFileSync(p, 'utf8')) {
  const added = changed.filter((c) => c.status === 'A' || c.status === 'R' || c.status === 'C').map((c) => c.path);
  const gone = new Set(changed.filter((c) => c.status === 'D' || c.status === 'R').map((c) => (c.status === 'D' ? c.path : c.from)));
  const set = new Set(added);
  const planned = [];
  const laid = [];
  const amended = [];
  const removed = [];
  for (const { dir, manifest } of packs) {
    if (set.has(`${dir}/manifest.json`)) planned.push(dir);
    const tests = (manifest.files || []).filter((f) => f.kind === 'test');
    if (tests.some((f) => set.has(f.target))) laid.push(dir);
    const ams = added.filter((file) => file.startsWith(`${dir}/amendments/`) && file !== `${dir}/amendments/README.md`);
    for (const file of ams) amended.push({ pack: dir, file });
    let readmeLines = [];
    try {
      readmeLines = read(`${dir}/amendments/README.md`)
        .split('\n')
        .map((l) => /^(\d+) (\S+) \(Task \S+\): \S/.exec(l))
        .filter(Boolean)
        .map((m) => ({ nn: m[1], target: m[2] }));
    } catch {
      /* no README: nothing pairs */
    }
    for (const t of tests) {
      if (!gone.has(t.target)) continue;
      /* The amendment pairs with its test through the README line for that NN, which must name this target. */
      const nns = readmeLines
        .filter((l) => l.target === t.target)
        .map((l) => ({ nn: Number(l.nn), file: `${dir}/amendments/${l.nn}-${path.posix.basename(t.target)}` }))
        .filter((x) => ams.includes(x.file))
        .sort((x, y) => x.nn - y.nn);
      let amendment = false;
      if (nns.length) {
        try {
          amendment = read(nns[nns.length - 1].file) === '';
        } catch {
          amendment = false;
        }
      }
      removed.push({ pack: dir, target: t.target, amendment });
    }
  }
  return { planned, laid, amended, removed };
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
      const changed = parseNameStatus(git(root, ['diff', '--name-status', '-z', `${resolved}...HEAD`]).toString());
      const plans = path.join(root, 'docs/plans');
      const dirs = fs.existsSync(plans) ? fs.readdirSync(plans).filter((d) => d.endsWith('-acceptance') && fs.statSync(path.join(plans, d)).isDirectory()).sort() : [];
      const packs = dirs.map((d) => ({ dir: `docs/plans/${d}`, manifest: readPack(path.join(plans, d), root) }));
      console.log(JSON.stringify(packsFor(changed, packs, (f) => fs.readFileSync(path.join(root, f), 'utf8'))));
    } else {
      console.error('usage: node tools/acceptance.mjs lay <pack> | select --base <ref>');
      process.exit(2);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
