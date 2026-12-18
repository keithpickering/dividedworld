/**
 * The acceptance pack: readPack validates a pack's manifest.json, layPack lays the pack's
 * tests and stubs into a tree. packsFor says which packs a PR brings.
 *
 *   node tools/acceptance.mjs lay <pack>              lay the whole pack into the working tree
 *   node tools/acceptance.mjs lay <pack> --pr <n>     lay the tasks of PR n of the pack's plan (planPrs); a task with no
 *                                                     manifest entry (by eye) is skipped, and a PR with none lays nothing
 *   node tools/acceptance.mjs lay <pack> --task <id>[,<id>]   lay those tasks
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

/**
 * A `## Task <id>` heading's id: `## Task 3. A title` is "3". Trailing punctuation is not part of it. Undefined when the
 * heading has none (`## Task` alone). check-acceptance.mjs reads ids the same way, from here.
 */
export function taskId(head) {
  const id = (/^## Task\s+([^\s:]+)/.exec(head) || [])[1]?.replace(/[.:,;)]+$/, '');
  return id || undefined;
}

/** What follows `PR:`, trimmed, in a form the plan may write: `<n>`, `<n>, after none`, `<n>, after <m>[, <k>...]`. */
const PR_FORM = /^([1-9]\d*)(?:\s*,\s*after\s+(?:(none)|([1-9]\d*(?:\s*,\s*[1-9]\d*)*)))?$/;

/**
 * A plan's `PR:` lines: which tasks ship in which pull request, and which pull requests each waits for.
 *
 * A task is a `## Task` section and its PR line is the first line of its body that starts with `PR:` (never indented, never
 * in a bullet). A plan with no PR line anywhere is one PR of all its tasks. Otherwise every task has one, the first is PR 1,
 * and each task's PR is its predecessor's or one more, which also keeps a PR's tasks together. A bare `PR: n` waits for
 * PR n-1; `after none` waits for nothing; `after m, k` for those, each of them an earlier PR than its own.
 *
 * The text is a plan's, written by a person, so this never throws: each defect is a problem string that holds the task id
 * (and the whole line, for a malformed one), and the PRs that did parse are still returned. A task with no line in a plan
 * that has others, with two, or with a malformed one, is in no PR; the rest are checked as if it were not there.
 *
 * @param {string} text
 * @returns {{ prs: { pr: number, after: number[], tasks: string[] }[], problems: string[] }}
 */
export function planPrs(text) {
  const lines = String(text).split(/\r?\n/);
  const sections = [];
  const problems = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^## Task\b/.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].startsWith('## ')) j++;
    const id = taskId(lines[i]);
    if (id === undefined) problems.push(`"${lines[i].replace(/^## /, '')}" has no task id`);
    else sections.push({ id, prLines: lines.slice(i + 1, j).filter((l) => l.startsWith('PR:')) });
    i = j - 1;
  }
  if (!sections.length) return { prs: [], problems };
  if (sections.every((s) => !s.prLines.length)) return { prs: [{ pr: 1, after: [], tasks: sections.map((s) => s.id) }], problems };

  /* The tasks whose single line parsed, in plan order. */
  const parsed = [];
  for (const s of sections) {
    if (s.prLines.length > 1) {
      problems.push(`task ${s.id} has ${s.prLines.length} PR: lines; it takes one`);
      continue;
    }
    if (!s.prLines.length) {
      problems.push(`task ${s.id} has no PR: line, and other tasks of this plan do`);
      continue;
    }
    const line = s.prLines[0].trimEnd();
    const body = line.slice('PR:'.length).trim();
    const m = PR_FORM.exec(body);
    const pr = m && Number(m[1]);
    const named = m && m[3] ? [...new Set(m[3].split(',').map((x) => Number(x.trim())))].sort((a, b) => a - b) : [];
    if (!m || !Number.isSafeInteger(pr) || !named.every(Number.isSafeInteger)) {
      problems.push(`task ${s.id} has a PR: line that is not "PR: <n>", "PR: <n>, after none" or "PR: <n>, after <m>, <k>": ${line}`);
      continue;
    }
    const after = m[3] ? named : m[2] || pr === 1 ? [] : [pr - 1];
    parsed.push({ id: s.id, pr, body, after, first: s === sections[0] });
  }

  const prs = [];
  let prev;
  for (const t of parsed) {
    /* Only the plan's own first task must be PR 1: a task after one that did not parse is judged against the task
       before it that did, never as the first. */
    if (t.first) {
      if (t.pr !== 1) problems.push(`task ${t.id} is the first task of the plan and its PR is not the first`);
    } else if (prev && t.pr !== prev.pr && t.pr !== prev.pr + 1) {
      problems.push(`task ${t.id} has a PR that neither continues the previous task's PR nor is the next after it`);
    }
    prev = t;
    const entry = prs.find((p) => p.pr === t.pr);
    if (!entry) {
      prs.push({ pr: t.pr, after: t.after, tasks: [t.id], body: t.body });
    } else {
      entry.tasks.push(t.id);
      if (entry.body !== t.body) problems.push(`task ${t.id} has a PR: line that differs from the first task of its PR: ${t.body}`);
    }
    for (const a of t.after) {
      if (a >= t.pr) problems.push(`task ${t.id} waits for a PR that is not an earlier one than its own`);
    }
  }
  prs.sort((a, b) => a.pr - b.pr);
  return { prs: prs.map(({ pr, after, tasks }) => ({ pr, after, tasks })), problems };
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
 *
 * With `opts.tasks` (task ids) only the entries of those tasks are read and laid, tests, stubs and stub patches alike, and the
 * targets returned are theirs, in manifest order: an entry of another task is never read or written, so a test an earlier PR of
 * the plan laid is no refusal. A task with no entry, and an empty list, are Errors. Laying one PR's tasks is the case `threeWay`
 * exists for (main has moved since the pack was written), so `opts.tasks` implies it. A 3-way apply stages the patched file in `destRoot`'s index, so `lay --pr` and `lay --task`, which run
 * on the real tree, can leave a stub staged where a whole-pack lay does not; that is fine, the builder commits the lay anyway.
 */
export function layPack(dir, destRoot = process.cwd(), packRoot = destRoot, opts = {}) {
  const root = destRoot;
  const manifest = readPack(dir, packRoot);
  let entries = manifest.files;
  if (opts.tasks) {
    if (!opts.tasks.length) throw new Error('opts.tasks is empty: name at least one task to lay');
    for (const t of opts.tasks) if (!entries.some((e) => e.task === t)) throw new Error(`task ${t} has no entry in ${dir}/manifest.json`);
    entries = entries.filter((e) => opts.tasks.includes(e.task));
  }
  const threeWayOk = opts.threeWay || Boolean(opts.tasks);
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
      if (!threeWayOk) throw new Error(`${patches.map((e) => e.target).join(', ')}: the patches do not apply (${strict})`);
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
 * Which packs a PR brings: { planned, laid, amended, removed }. `planned` is a pack dir, for an added (A) or renamed-in
 * (R, C) manifest. `laid` is `<dir>:<ids>` for an added or renamed-in `test` target: the comma-joined task ids of the tests
 * the change adds, each once, in the order the manifest first names them (check-acceptance-red proves those tasks red). `amended` is each added amendment file with its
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
    const ids = [...new Set(tests.filter((f) => set.has(f.target)).map((f) => f.task))];
    if (ids.length) laid.push(`${dir}:${ids.join(',')}`);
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

const USAGE = 'usage: node tools/acceptance.mjs lay <pack> [--pr <n> | --task <id>[,<id>]] | select --base <ref>';

/** The `lay` command's arguments: { pack, pr, tasks } with at most one of pr (a positive integer) and tasks, or null for any other form. */
function parseLay(rest) {
  const [pack, ...opts] = rest;
  if (!pack || pack.startsWith('--')) return null;
  if (!opts.length) return { pack, pr: null, tasks: null };
  if (opts.length !== 2) return null;
  const [flag, value] = opts;
  if (flag === '--pr' && /^[1-9]\d*$/.test(value)) return { pack, pr: Number(value), tasks: null };
  if (flag === '--task' && /^[^,\s-][^,\s]*(,[^,\s-][^,\s]*)*$/.test(value)) return { pack, pr: null, tasks: value.split(',') };
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    const lay = cmd === 'lay' ? parseLay(rest) : null;
    if (lay) {
      const root = process.cwd();
      let tasks = lay.tasks;
      if (lay.pr !== null) {
        const manifest = readPack(lay.pack, root);
        const { prs } = planPrs(fs.readFileSync(path.join(root, manifest.plan), 'utf8'));
        const entry = prs.find((p) => p.pr === lay.pr);
        if (!entry) throw new Error(`--pr ${lay.pr}: the plan has no PR ${lay.pr}`);
        tasks = entry.tasks.filter((t) => manifest.files.some((f) => f.task === t));
        if (!tasks.length) console.log(`PR ${lay.pr} lays nothing: none of its tasks has an acceptance entry`);
      }
      if (!tasks || tasks.length) for (const t of layPack(lay.pack, root, root, tasks ? { tasks } : {})) console.log('wrote ' + t);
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
      console.error(USAGE);
      process.exit(2);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
