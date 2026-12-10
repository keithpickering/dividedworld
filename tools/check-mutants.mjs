/**
 * Guard: every mutant of the lines a PR changes is killed by a test, or answered in the PR's description.
 *
 *   node tools/check-mutants.mjs --base <ref> [--answers <file>] [--limit-minutes <n>]   (`npm run mutate` is --base origin/main)
 *
 * "Built means the plan's tests pass" (design docs/plans/2026-12-09-acceptance-tests-design.md, section 6): a test that
 * passes proves little until the code it covers has been changed and the test noticed. This check reads `git diff -U0`
 * against `<ref>`, keeps the lines a PR added to non-test TypeScript under engine/, instances/, web/ and
 * supabase/functions/ (`changedLines`), finds the tests for each changed file (`testsFor`), and runs Stryker 10 over
 * exactly those lines, once for each runner that has tests:
 *
 *   vitest   `.test.tsx`, and `.test.ts` under web/ and e2e/ (what vitest.config.ts includes): @stryker-mutator/vitest-runner,
 *            coverageAnalysis perTest
 *   node     every other `.test.ts`: Stryker's command runner, `node --experimental-strip-types --test <the files>`
 *
 * The tests for a changed file are (a) the test files that import it directly (a relative import that resolves to the
 * file, or to its `index`) and (b) the test files the PR itself adds or changes (`changedTests`, from the same diff:
 * the acceptance tests and the builder's own) whose imports reach the file, transitively. Other tests are not followed
 * through other modules. That is the owner's decision: each changed line gets a test close to it. The first version took
 * every test that reached the file transitively; a hub file (engine/ui/modal.tsx, engine/ui/cards/tails.ts) is reached by
 * the whole UI suite, and the initial test run alone took 20 to 36 minutes. The second gave every changed file all of the
 * PR's tests, which on a PR of 2,766 changed lines put 59 test files behind each of 5,279 mutants (final review F9); the
 * owner chose to hold a PR's tests to the files they reach (the PR's tests are few, so the walk is cheap). Stryker is given
 * the files (`testFiles` for the vitest run, the command's argv for the node run), so it runs only those. The node
 * command runs them one at a time, joined with `&&`, so a killed mutant stops at the first file that fails.
 *
 * The cost is bounded before it is spent (`estimateMinutes`): each run first goes through Stryker's `dryRunOnly`, whose log
 * gives the mutant count and the dry run's time. What is bounded is the whole wall time of the check, in minutes, summed
 * over the runners: the first pass (its dry run, already spent), the dry run Stryker repeats at the start of the real run,
 * and each mutant at the whole dry run's time over the workers. Over `ESTIMATE_LIMIT_MINUTES` (40) nothing runs: the check
 * fails with one PROBLEM line, and the owner decides (split the PR, or accept). The 40 is compared with like
 * quantities: it is minutes of the whole check, against the job's 75 (mutation.yml's timeout-minutes) and, for any one
 * Stryker run, RUN_TIMEOUT_MS (60). The 15 to 20 minutes it leaves under the 60 cover what the estimate cannot see
 * (Stryker's start-up, the instrumenting, a mutant that times out); the 35 under the 75 cover the checkout and install.
 * Stryker's own 45-minute dry-run limit is for one dry run and is a different quantity. Stryker 10 does not log
 * how many tests it plans for a mutant in `dryRunOnly` (the plan is made after it returns), so each mutant is priced
 * at the whole dry run: exact for the command runner (coverage off, one command) and for a static mutant, and an upper
 * bound for a vitest mutant under perTest coverage, which runs only the tests that cover it. It overestimates, which is
 * the safe side: a run refused wrongly costs the owner a decision, and one let through wrongly is killed with no report.
 * A log without its count line or its dry-run line is a PROBLEM, never an estimate of nothing.
 *
 * Each mutant that survives (or that no test covers) is a survivor, `path:line:column mutator` (`survivors`; the column is where the mutated code starts, so two mutants of
 * one mutator on one line are two). A survivor is
 * killed by a new test, or listed in the PR description under `## Equivalent mutants`, one line each,
 * `path:line:column mutator: reason` (`answers`; the id may be in backticks, the path may hold spaces, a CRLF body is
 * read). The heading must be exactly `## Equivalent mutants`: under any other level (`###`) or spelling the answers read as
 * missing, every survivor is unanswered, and the run fails (it fails safe, never green). The run fails while a survivor has no answer. There is no score. An answer
 * that names no survivor is printed as stale and does not fail the run. A changed file that has no such test runs
 * under the command runner with a command that tests nothing, so each of its mutants survives and is named.
 *
 * Stryker's config, its sandbox and its JSON report live in a scratch directory under os.tmpdir(), removed in a
 * `finally` and on a signal; nothing is written into the repository. Children are spawned argv-only, each the leader of
 * its own process group, so a signal or a timeout reaches what they started. `--base` is resolved to a commit with
 * `git rev-parse --verify --end-of-options` before any other git command sees it.
 *
 * Outside the build (tools/build.mjs's OUTSIDE_THE_BUILD): it needs a base ref and a PR's description, and it runs in
 * .github/workflows/mutation.yml. Its parts, and a real run on a fixture, are driven red by tools/test-mutants.mjs.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** One Stryker run's limit; a run that outlasts it is killed and has no report. */
const RUN_TIMEOUT_MS = 60 * 60_000;
/** A run whose estimate (in minutes) is over this is not started; the owner decides. */
export const ESTIMATE_LIMIT_MINUTES = 40;
const HEADING = '## Equivalent mutants';

/* ---- changedLines ---- */

const MUTATED = /^(?:engine|instances|web|supabase\/functions)\/.+\.tsx?$/;
const NOT_PRODUCTION = /\.(?:test|spec|stories|acceptance)\.|\.d\.ts$|(?:^|\/)__tests__\//;

/**
 * The added lines of a `git diff -U0`, as `{ file, ranges: [[start, end], ...] }` (1-based, inclusive), for production
 * TypeScript only. A deleted file and a hunk that adds nothing have no ranges.
 * @param {string} diff
 * @returns {{ file: string, ranges: [number, number][] }[]}
 */
export function changedLines(diff) {
  const out = [];
  let cur = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      const m = /^\+\+\+ b\/(.+)$/.exec(line);
      cur = null;
      const file = m?.[1].replace(/\t+$/, ''); /* git ends the name of a path with a space in a tab */
      if (file && MUTATED.test(file) && !NOT_PRODUCTION.test(file)) {
        cur = { file, ranges: [] };
        out.push(cur);
      }
      continue;
    }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!h || !cur) continue;
    const start = Number(h[1]);
    const count = h[2] === undefined ? 1 : Number(h[2]);
    if (count > 0) cur.ranges.push([start, start + count - 1]);
  }
  return out.filter((c) => c.ranges.length);
}

/**
 * The test files (`.test.ts`, `.test.tsx`, acceptance ones too) a `git diff` adds or changes; a deleted file is not one.
 * @param {string} diff
 * @returns {string[]}
 */
export function changedTests(diff) {
  const out = new Set();
  for (const line of diff.split('\n')) {
    const m = /^\+\+\+ b\/(.+)$/.exec(line);
    const file = m?.[1].replace(/\t+$/, '');
    if (file && /\.test\.tsx?$/.test(file)) out.add(file);
  }
  return [...out];
}

/* ---- testsFor ---- */

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]*)['"]/g;
const EXT_TRIES = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '/index.ts', '/index.tsx'];

/** The file a relative specifier from `from` names, among the files `read` knows; null if none. */
function resolveImport(from, spec, read) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  /* A `.js` specifier may name its `.ts` source. */
  const bases = [base, ...(/\.m?jsx?$/.test(base) ? [base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx'), base.replace(/\.mjs$/, '.mts')] : [])];
  for (const b of bases) for (const e of EXT_TRIES) if (read(b + e) != null && /\.[cm]?[jt]sx?$/.test(b + e)) return b + e;
  return null;
}

/** Whether vitest, and not `node --test`, owns a test file (vitest.config.ts's includes). */
export function ownedByVitest(file) {
  return /\.test\.tsx$/.test(file) || (/\.test\.ts$/.test(file) && /^(?:web|e2e)\//.test(file));
}

const caches = new WeakMap();
const reachCaches = new WeakMap();

/**
 * Every module a test file's relative imports reach, transitively (the test itself left out). Made once for each
 * (`read`, test file): a PR with many tests asks it for every changed file.
 * @param {string} test
 * @param {(f: string) => string | null | undefined} read
 * @returns {Set<string>}
 */
export function reachable(test, read) {
  if (!reachCaches.has(read)) reachCaches.set(read, new Map());
  const memo = reachCaches.get(read);
  if (memo.has(test)) return memo.get(test);
  if (!caches.has(read)) caches.set(read, new Map());
  const cache = caches.get(read);
  const text = (f) => { if (!cache.has(f)) { let t = null; try { t = read(f) ?? null; } catch { t = null; } cache.set(f, t); } return cache.get(f); };
  const seen = new Set([test]);
  const queue = [test];
  while (queue.length) {
    const from = /** @type {string} */ (queue.shift());
    const src = text(from);
    if (src == null) continue;
    for (const m of src.matchAll(IMPORT)) {
      const r = resolveImport(from, m[1], text);
      if (r != null && !seen.has(r)) { seen.add(r); queue.push(r); }
    }
  }
  seen.delete(test);
  memo.set(test, seen);
  return seen;
}

/**
 * The test files that cover `file`, split by runner: those in `testFiles` whose relative import names `file` directly (or
 * the `index` of a directory it is), and those the PR itself adds or changes (`prTests`, from `changedTests`) whose
 * imports reach `file`, transitively. Other tests are not followed through other modules.
 * @param {string} file
 * @param {string[]} testFiles
 * @param {(f: string) => string | null | undefined} read  a file's text, or null when it is not there
 * @param {string[]} prTests
 * @returns {{ vitest: string[], node: string[] }}
 */
export function testsFor(file, testFiles, read, prTests) {
  /* One cache for each `read`, so a run over many changed files parses each source once. */
  if (!caches.has(read)) caches.set(read, new Map());
  const cache = caches.get(read);
  const text = (f) => { if (!cache.has(f)) { let t = null; try { t = read(f) ?? null; } catch { t = null; } cache.set(f, t); } return cache.get(f); };
  const importsOf = (f) => {
    const src = text(f);
    return src == null ? [] : [...src.matchAll(IMPORT)].map((m) => resolveImport(f, m[1], text)).filter((r) => r != null);
  };
  const imports = (test) => importsOf(test).includes(file);
  const reaches = (test) => reachable(test, read).has(file);
  const hit = [...new Set([...testFiles.filter(imports), ...prTests.filter(reaches)])].sort();
  return { vitest: hit.filter(ownedByVitest), node: hit.filter((f) => !ownedByVitest(f)) };
}

/* ---- survivors, answers ---- */

/**
 * Stryker's JSON report (mutation-testing-report schema): each mutant that Survived or had NoCoverage, as `path:line:column mutator` (the start of the mutated code, so two mutants
 * of one mutator on one line are two survivors, and one answer cannot hide the other).
 * @param {{ files?: Record<string, { mutants?: { mutatorName: string, status: string, location: { start: { line: number, column: number } } }[] }> }} report
 * @returns {string[]}
 */
export function survivors(report) {
  const out = [];
  for (const [file, f] of Object.entries(report.files ?? {})) {
    for (const m of f.mutants ?? []) if (m.status === 'Survived' || m.status === 'NoCoverage') out.push(`${file}:${m.location.start.line}:${m.location.start.column} ${m.mutatorName}`);
  }
  return out;
}

/**
 * The `path:line:column mutator: reason` lines under `## Equivalent mutants` in a PR description, up to the next heading. Blank
 * lines, HTML comments and a bullet's `- ` or `* ` are skipped or stripped; any other line without a reason is refused.
 * @param {string} text
 * @returns {Map<string, string>} `path:line:column mutator` to its reason
 */
export function answers(text) {
  const out = new Map();
  let inside = false;
  for (const raw of text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (/^#{1,6}\s/.test(line)) { inside = line === HEADING; continue; }
    if (!inside || !line) continue;
    const m = /^(?:[-*]\s+)?`?(.+?):(\d+):(\d+) (\w+)`?(?::(.*))?$/.exec(line);
    if (!m) throw new Error(`under "${HEADING}": "${line}" is not "path:line:column mutator: reason"`);
    const id = `${m[1]}:${m[2]}:${m[3]} ${m[4]}`;
    const reason = (m[5] ?? '').trim();
    if (!reason) throw new Error(`under "${HEADING}": "${id}" has no reason`);
    out.set(id, reason);
  }
  return out;
}

/* ---- the run ---- */

/** Children in flight, each the leader of its own process group. */
const live = new Set();
const killGroup = (child, signal = 'SIGKILL') => {
  try { process.kill(-child.pid, signal); } catch { /* already gone */ }
};
/** Cleanups to run if the process is signalled: the scratch directory's removal. */
const cleanups = new Set();

/** Run a command to its end; a run past `timeout` has its whole group killed. */
const run = (cmd, args, cwd, env = {}, timeout = RUN_TIMEOUT_MS) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    live.add(child);
    let stdout = '';
    let stderr = '';
    let error = null;
    child.stdout.setEncoding('utf8').on('data', (d) => { if (stdout.length < 16 * 1024 * 1024) stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { if (stderr.length < 16 * 1024 * 1024) stderr += d; });
    const timer = setTimeout(() => { error = new Error(`killed after ${timeout / 1000} s`); killGroup(child); }, timeout);
    child.on('error', (e) => { error = e; });
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      live.delete(child);
      killGroup(child);
      resolve({ status, signal, stdout, stderr, error });
    });
  });

/** Why a Stryker run left no report: its ERROR lines, and under "failed in the initial test run" the tests that failed and how. */
function why(r) {
  const text = `${r.stdout}\n${r.stderr}`.replace(/\u001b\[[0-9;]*m/g, '');
  const at = text.indexOf('failed in the initial test run:');
  if (at >= 0) return text.slice(at, at + 1200).split('\n').slice(0, 8).map((l) => l.trim()).filter(Boolean).join(' | ');
  return (text.match(/^.*\bERROR\b.*$/gm) ?? []).slice(0, 3).join(' | ') || lastLine(r.stderr) || lastLine(r.stdout);
}

/** Leave on a signal: kill every group, run the cleanups, exit with the conventional status. */
export function leave(code) {
  for (const child of live) killGroup(child);
  for (const fn of [...cleanups]) { try { fn(); } catch { /* best effort */ } }
  process.exit(code);
}

const lastLine = (s) => String(s ?? '').trim().split('\n').filter((l) => l.trim()).slice(-1)[0]?.trim() ?? '';
const shellQuote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
/**
 * What vitest.config.ts's `test.env` sets (the dates a test reads are the reader's zone, so a test cannot pass by luck of the
 * machine). Stryker's vitest runner does not apply that setting to the workers it starts, so a date test failed the initial
 * run in UTC ("expected 'Ends Nov 8, 5:14 AM' to match /^Ends Nov 7, 9:14 PM$/"). The variable is set on Stryker's own process
 * instead, which its workers inherit; tools/test-mutants.mjs holds this to the config.
 */
export const VITEST_ENV = { TZ: 'America/Los_Angeles' };
const stryker = path.join(ROOT, 'node_modules/@stryker-mutator/core/bin/stryker.js');

/** A path as a Stryker `mutate` glob: the glob characters in a file name (`web/[id].tsx`) made literal, each in a character class of its own (Stryker reads a
 * backslash as a path separator, so `\[` matches nothing, and a `mutate` pattern that matches no file passes silently). */
export const globEscape = (file) => file.replace(/[[\]*?{}!]/g, '[$&]');
/** One `mutate` entry: the file's lines `start` to `end`, as `path:start-end`. */
export const mutateEntry = (file, start, end) => `${globEscape(file)}:${start}-${end}`;

/** Stryker's default worker count: every core up to four, then one fewer. */
export const defaultConcurrency = (cpus) => (cpus <= 4 ? Math.max(1, cpus) : cpus - 1);

/**
 * Minutes the check is expected to take in all: for each run, its first pass (`spentMs`), its dry run again, and its mutants
 * each at the whole dry run, spread over the workers (dry runs are not).
 * @param {{ mutants: number, dryRunMs: number, spentMs: number }[]} runs
 * @param {number} concurrency
 */
export function estimateMinutes(runs, concurrency) {
  let ms = 0;
  for (const r of runs) ms += r.spentMs + r.dryRunMs + (r.mutants * r.dryRunMs) / Math.max(1, concurrency);
  return ms / 60_000;
}

const plain = (log) => log.replace(/\u001b\[[0-9;]*m/g, '');

/**
 * What a `dryRunOnly` Stryker run logged (at info level): the mutant count, the dry run's test count and its gross time
 * (net + overhead, in ms). Null when the log has no successful initial test run.
 * @param {string} log
 * @returns {{ mutants: number, tests: number, dryRunMs: number } | null}
 */
export function parseDryRun(log) {
  const text = plain(log);
  const total = /Instrumented \d+ source file\(s\) with (\d+) mutant\(s\)/.exec(text);
  const dry = /Initial test run succeeded\. Ran (\d+) tests in .*?\(net ([\d.]+) ms, overhead ([\d.]+) ms\)/.exec(text);
  if (!total || !dry || !Number(dry[1])) return null;
  return { mutants: Number(total[1]), tests: Number(dry[1]), dryRunMs: Number(dry[2]) + Number(dry[3]) };
}

/** Each file's mutant count, from a debug-level Stryker log (`Instrumented <path> (<n> mutant(s))`; the path may hold spaces). */
export function parsePerFile(log) {
  const perFile = {};
  for (const m of plain(log).matchAll(/Instrumented (.+?) \((\d+) mutant\(s\)\)$/gm)) perFile[m[1]] = Number(m[2]);
  return perFile;
}

/** The five files with the most mutants over the runs, as `path (count)`, largest first. */
export function topFiles(perFiles) {
  const sum = new Map();
  for (const pf of perFiles) for (const [f, n] of Object.entries(pf)) sum.set(f, (sum.get(f) ?? 0) + n);
  return [...sum].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([f, n]) => `${f} (${n})`);
}

/**
 * Stryker's config for one run, as the object written to the scratch directory.
 * @param {{ runner: 'vitest' | 'node', mutate: string[], tests: string[], scratch: string, name: string }} o
 */
export function strykerConfig({ runner, mutate, tests, scratch, name }) {
  const common = {
    mutate,
    reporters: ['json'],
    jsonReporter: { fileName: path.join(scratch, `${name}.json`) },
    inPlace: false,
    tempDirName: path.join(scratch, `${name}-sandbox`),
    cleanTempDir: true,
    disableTypeChecks: false,
    checkers: [],
    allowConsoleColors: false,
    /* The default dry run is five minutes, too short for a slow suite. It stays well below RUN_TIMEOUT_MS (60 minutes, the whole run), so a stuck dry run is Stryker's own error with its message, not this tool's kill with none. */
    dryRunTimeoutMinutes: 45,
    logLevel: 'info',
  };
  if (runner === 'vitest') return { ...common, testRunner: 'vitest', coverageAnalysis: 'perTest', vitest: { configFile: 'vitest.config.ts' }, testFiles: tests.map(globEscape) };
  const command = tests.length
    ? tests.map((t) => `node --experimental-strip-types --no-warnings=ExperimentalWarning --test ${shellQuote(t)}`).join(' && ') /* one file at a time: a killed mutant stops at the first file that fails */
    : 'node -e "process.exit(0)"'; /* no test reaches these files: every mutant survives, and is named */
  return { ...common, testRunner: 'command', coverageAnalysis: 'off', commandRunner: { command } };
}

/**
 * The check. Returns { ok, survivors: [{ key, answer }], stale, problems }; `log` receives each line.
 * `limitMinutes` is the estimate above which nothing runs (ESTIMATE_LIMIT_MINUTES); `stryker` is the script that runs it (a test's stand-in).
 * @param {{ base: string, answersText?: string, root?: string, log?: (line: string) => void, limitMinutes?: number, stryker?: string }} o
 */
export async function checkMutants({ base, answersText = '', root = ROOT, log = console.log, limitMinutes = ESTIMATE_LIMIT_MINUTES, stryker: strykerBin = stryker }) {
  /* An early refusal is logged like any other problem: a check that fails without saying why sends its reader to the
     source to find out (PR #1511's first mutation run exited 1 in 0.1 s with no output). */
  const fail = (...problems) => {
    for (const p of problems) log(`  PROBLEM   ${p}`);
    return { ok: false, survivors: [], stale: [], problems };
  };
  let given;
  try { given = answers(answersText); } catch (e) { return fail(e.message); }

  /* The base is resolved first, to a commit, so that a name that starts with `-` is never an option to git. */
  const rev = spawnSync('git', ['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`], { cwd: root, encoding: 'utf8' });
  if (rev.status !== 0 || !rev.stdout.trim()) return fail(`--base ${JSON.stringify(base)} is not a commit of this repository`);
  const commit = rev.stdout.trim();

  const diff = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '-U0', '--no-color', '--no-ext-diff', '--no-renames', commit, '--'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (diff.status !== 0) return fail(`git diff ${base} failed: ${lastLine(diff.stderr)}`);
  const changed = changedLines(diff.stdout);
  if (!changed.length) {
    log(`no changed lines in non-test TypeScript under engine/, instances/, web/ or supabase/functions/ since ${base}`);
    const stale = [...given].map(([k, r]) => `${k}: ${r}`);
    for (const s of stale) log(`  stale     ${s}  (names no survivor)`);
    return { ok: true, survivors: [], stale, problems: [] };
  }

  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const testFiles = listed.stdout.split('\0').filter((f) => /\.test\.tsx?$/.test(f) && /^(?:engine|instances|web|supabase\/functions|e2e|tools)\//.test(f));
  const read = (f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return null; } };
  const prTests = changedTests(diff.stdout).filter((f) => read(f) != null);

  /* Which files go in which run, with the tests of that run. */
  const runs = { vitest: { files: [], tests: new Set() }, node: { files: [], tests: new Set() } };
  for (const c of changed) {
    const r = testsFor(c.file, testFiles, read, prTests);
    const into = [];
    if (r.vitest.length) into.push('vitest');
    if (r.node.length || !r.vitest.length) into.push('node');
    for (const k of into) {
      runs[k].files.push(c);
      for (const t of r[k]) runs[k].tests.add(t);
    }
    log(`  ${c.file}: ${r.vitest.length} vitest file(s), ${r.node.length} node test file(s) import it or are the PR's own`);
  }

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mutants-'));
  const cleanup = () => fs.rmSync(scratch, { recursive: true, force: true });
  cleanups.add(cleanup);
  const problems = [];
  /** key -> how many runs that include its file saw it survive */
  const survived = new Map();
  try {
    /* Pass one: each run's dry run alone, for its mutant count and its time; the long run starts only under the limit. */
    const planned = [];
    for (const [name, { files, tests }] of Object.entries(runs)) {
      if (!files.length) continue;
      const mutate = files.flatMap((c) => c.ranges.map(([s, e]) => mutateEntry(c.file, s, e)));
      const cfg = strykerConfig({ runner: /** @type {'vitest' | 'node'} */ (name), mutate, tests: [...tests].sort(), scratch, name });
      const env = name === 'vitest' ? VITEST_ENV : {};
      const dryPath = path.join(scratch, `${name}.dry.conf.json`);
      fs.writeFileSync(dryPath, JSON.stringify({ ...cfg, dryRunOnly: true }, null, 2));
      const t0 = Date.now();
      const d = await run(process.execPath, [strykerBin, 'run', dryPath], root, env);
      const spentMs = Date.now() - t0;
      const parsed = parseDryRun(`${d.stdout}\n${d.stderr}`);
      if (!parsed) { problems.push(`stryker (${name}) dry run left no count (${d.error ? d.error.message : `exit ${d.status ?? d.signal}`}): ${why(d)}`); continue; }
      planned.push({ name, mutate, cfg, env, parsed: { ...parsed, spentMs } });
    }
    /* A run whose count is missing cannot be bounded, so none of them starts. */
    const unbounded = problems.length > 0;
    const concurrency = defaultConcurrency(os.availableParallelism());
    const minutes = estimateMinutes(planned.map((p) => p.parsed), concurrency);
    const mutants = planned.reduce((n, p) => n + p.parsed.mutants, 0);
    if (planned.length && !unbounded) log(`  estimate: ${mutants} mutants, about ${minutes.toFixed(1)} minutes in all at ${concurrency} workers (limit ${limitMinutes})`);
    if (unbounded) { /* the PROBLEM is already in `problems` */ } else if (minutes > limitMinutes) {
      /* The per-file counts are in Stryker's debug log, which its vitest runner cannot write (it fails on a circular value), and the count does not depend on the runner: so one instrumenting pass under the command runner, with a command that tests nothing. */
      const countPath = path.join(scratch, 'count.conf.json');
      fs.writeFileSync(countPath, JSON.stringify({ ...strykerConfig({ runner: 'node', mutate: planned.flatMap((p) => p.mutate), tests: [], scratch, name: 'count' }), dryRunOnly: true, logLevel: 'debug' }, null, 2));
      const c = await run(process.execPath, [strykerBin, 'run', countPath], root);
      problems.push(`${mutants} mutants, estimated ${minutes.toFixed(1)} minutes in all (dry runs included) at ${concurrency} workers, over the limit of ${limitMinutes} minutes; the most mutants: ${topFiles([parsePerFile(`${c.stdout}\n${c.stderr}`)]).join(', ') || 'unknown'}; the mutation run was not started, and the owner decides (split the PR, or accept)`);
    } else for (const { name, mutate, cfg, env } of planned) {
      const cfgPath = path.join(scratch, `${name}.conf.json`);
      fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
      log(`  stryker (${name}): ${mutate.join(' ')}`);
      const r = await run(process.execPath, [strykerBin, 'run', cfgPath], root, env);
      const out = cfg.jsonReporter.fileName;
      if (!fs.existsSync(out)) {
        problems.push(`stryker (${name}) left no report (${r.error ? r.error.message : `exit ${r.status ?? r.signal}`}): ${why(r)}`);
        continue;
      }
      let report;
      try { report = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { problems.push(`stryker (${name}) left an unreadable report: ${e.message}`); continue; }
      for (const key of new Set(survivors(report))) survived.set(key, (survived.get(key) ?? 0) + 1);
    }
  } catch (e) {
    problems.push(e.message);
  } finally {
    cleanup();
    cleanups.delete(cleanup);
  }

  /* A mutant of a file that two runs mutate survives only if it survived in each. */
  const runsOf = (key) => Object.values(runs).filter((r) => r.files.some((c) => key.startsWith(`${c.file}:`))).length;
  const list = [...survived].filter(([key, n]) => n >= runsOf(key)).map(([key]) => ({ key, answer: given.get(key) ?? null })).sort((a, b) => a.key.localeCompare(b.key));
  for (const s of list) log(`  survivor  ${s.key}  ${s.answer === null ? 'unanswered' : `answered: ${s.answer}`}`);
  const stale = [...given].filter(([k]) => !list.some((s) => s.key === k)).map(([k, r]) => `${k}: ${r}`);
  for (const s of stale) log(`  stale     ${s}  (names no survivor)`);
  for (const p of problems) log(`  PROBLEM   ${p}`);
  const open = list.filter((s) => s.answer === null).length;
  log(`mutants on ${base}: ${list.length} survivor(s), ${open} unanswered${stale.length ? `, ${stale.length} stale answer(s)` : ''}${problems.length ? `, ${problems.length} problem(s)` : ''}`);
  return { ok: !open && !problems.length, survivors: list, stale, problems };
}

/** `--base <ref>`, `--answers <file>`. */
export function parseArgs(argv) {
  let base = null;
  let answersFile = null;
  let limitMinutes = ESTIMATE_LIMIT_MINUTES;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--base') base = argv[++i] ?? null;
    else if (a.startsWith('--base=')) base = a.slice(7);
    else if (a === '--answers') answersFile = argv[++i] ?? null;
    else if (a.startsWith('--answers=')) answersFile = a.slice(10);
    else if (a === '--limit-minutes' || a.startsWith('--limit-minutes=')) {
      const v = a === '--limit-minutes' ? argv[++i] : a.slice(16);
      if (typeof v !== 'string' || !/^\d+(?:\.\d+)?$/.test(v)) throw new Error(`--limit-minutes takes a number of minutes (got ${JSON.stringify(v ?? null)})`);
      limitMinutes = Number(v);
    }
    else throw new Error(`unknown argument ${a}`);
  }
  if (!base) throw new Error('usage: node tools/check-mutants.mjs --base <ref> [--answers <file>] [--limit-minutes <n>]');
  return { base, answersFile, limitMinutes };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let args;
  let answersText = '';
  try {
    args = parseArgs(process.argv.slice(2));
    if (args.answersFile) answersText = fs.readFileSync(args.answersFile, 'utf8');
  } catch (e) {
    console.log(`  PROBLEM   ${e.message}`);
    process.exit(2);
  }
  process.on('SIGINT', () => leave(130));
  process.on('SIGTERM', () => leave(143));
  process.on('SIGHUP', () => leave(129));
  const r = await checkMutants({ base: args.base, answersText, root: process.cwd(), limitMinutes: args.limitMinutes });
  process.exit(r.ok ? 0 : 1);
}
