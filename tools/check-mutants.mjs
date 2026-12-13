/**
 * Guard: every mutant of the lines a PR changes is killed by a test, or answered in the PR's description.
 *
 *   node tools/check-mutants.mjs --base <ref> [--answers <file>] [--limit-minutes <n>]
 *   (`npm run mutate` is --base origin/main)
 *
 * "Built means the plan's tests pass" (design docs/plans/2026-12-09-acceptance-tests-design.md, section 6): a test that
 * passes proves little until the code it covers has been changed and the test noticed. This check reads `git diff -U0`
 * against `<ref>`, keeps the lines a PR added to non-test TypeScript under engine/, instances/, web/ and
 * supabase/functions/ (`changedLines`), finds the tests for each changed file (`testsFor`), and runs Stryker 10 over
 * exactly those lines, once for each runner that has tests:
 *
 *   vitest   `.test.tsx`, and `.test.ts` under web/ and e2e/ (what vitest.config.ts includes):
 *            @stryker-mutator/vitest-runner, coverageAnalysis perTest, in groups (`vitestGroups`): the vitest test
 *            files split over `workers` runs (at most one for each file), each run mutating every one of the vitest
 *            files' ranges against its own group's tests, all the groups running at once. Each group's Stryker keeps
 *            its default number of workers, so the groups together run more workers than `workers`; the estimate's
 *            division by `workers` allows for that, since the machine's cores are shared.
 *   node     every other `.test.ts`: Stryker's command runner, `node --experimental-strip-types --test <the files>`
 *
 * Before any test is chosen, one instrumenting run counts the mutants of every changed range (`mutantCounts`, from
 * Stryker's debug log; it has ended before another run starts). A file with none (a change that is only a type or an
 * interface) is left out and logged with its `0 mutants`: no test is asked for it, and it adds nothing to either run.
 * When every file has none, nothing else runs. A count pass whose log cannot be read is one PROBLEM and no other run,
 * never a guess; so is one that outlasts COUNT_TIMEOUT_MINUTES (3), its own cap. Its own time is outside the estimate
 * below: it instruments and runs no test, and it is bounded by that cap.
 *
 * The tests for a changed file with mutants are (a) the test files that import it directly (a relative import that
 * resolves to the file, or to its `index`) and (b) the test files the PR itself adds or changes (`changedTests`, from
 * the same diff: the acceptance tests and the builder's own) whose imports reach the file, transitively. Other tests
 * are not followed through other modules. That is the owner's decision: each changed line gets a test close to it. The
 * first version took every test that reached the file transitively; a hub file (engine/ui/modal.tsx,
 * engine/ui/cards/tails.ts) is reached by the whole UI suite, and the initial test run alone took 20 to 36 minutes. The
 * second gave every changed file all of the PR's tests, which on a PR of 2,766 changed lines put 59 test files behind
 * each of 5,279 mutants (final review F9); the owner chose to hold a PR's tests to the files they reach (the PR's tests
 * are few, so the walk is cheap). Stryker is given the files (`testFiles` for the vitest run, the command's argv for
 * the node run), so it runs only those. The node command runs them one at a time, joined with `&&`, so a killed mutant
 * stops at the first file that fails.
 *
 * The cost is bounded before it is spent (`estimateMinutes`): after the count pass, each run first goes through
 * Stryker's `dryRunOnly`; the groups' first passes start together, then the node run's. What is bounded is the whole
 * wall time of the check, in minutes: for each run, the first pass (its dry run, already spent), the dry run Stryker
 * repeats at the start of the real run, and the mutants' time spread over the workers. The vitest groups run at once,
 * so together they are one phase that costs its slowest first pass, its slowest dry run, and the sum of the groups'
 * mutant time over the workers (the machine's cores are shared, so their mutants share them); the node run is a phase
 * of its own, and the phases are summed. Over `ESTIMATE_LIMIT_MINUTES` (40) nothing runs: the check fails with one
 * PROBLEM line, which names the files with the most mutants from the count pass, and the owner decides (split the PR,
 * or accept, which is a merge with this check red, and the owner's alone; `--limit-minutes N` runs it locally with a
 * higher limit). The 40 is compared with like quantities: it is minutes of the whole check, against the job's 75
 * (mutation.yml's timeout-minutes) and, for any one Stryker run, RUN_TIMEOUT_MS (60). The 40 already holds the first
 * pass; what the job can spend before the bound is read is that pass's dry runs, each capped at
 * DRY_RUN_TIMEOUT_MINUTES (12; the groups' dry runs run at once, so they take the time of one), and before them the
 * count pass, capped at COUNT_TIMEOUT_MINUTES (3); so 3 + 2 × 12 + 40 counts the dry runs twice, on the safe side, and
 * leaves 8 of the 75 for checkout and install. A dry run past its cap, in any group, is a PROBLEM that names the group,
 * with the same way out as an estimate over the limit.
 *
 * A mutant's time is priced as Stryker's own planner prices it (mutants/mutant-test-planner.js, `planMutant`):
 *   command runner  coverage is off, so each mutant runs the whole command: the dry run's time;
 *   vitest          a plugin (tools/stryker-plan-reporter.mjs) writes the dry run's tests and per-test coverage, and
 *                   `planCostMs` prices a static mutant at the dry run's whole time, a perTest mutant at its covering
 *                   tests', an uncovered one at 0 (Stryker reports it NoCoverage without running a test), plus
 *                   MUTANT_OVERHEAD_MS for each mutant that runs.
 * A log without its count line or dry-run line, or a vitest run without its plan, is a PROBLEM, never an estimate of
 * nothing.
 *
 * The sample (`enumerateMutants`, `sampleMutants`): the mutants Stryker's own instrumenter places on the changed ranges
 * are listed in this process, with a string written at module level left out (`isModuleString`), and `sampleMutants`
 * picks one on each line, at most SAMPLE_LIMIT lines, by a hash of the line's words (`sampleRank`), so the pick does
 * not move when a line is inserted above it. The check does not yet run on the sample.
 *
 * Lines of a changed file that fall inside an `import.meta.glob(...)` call are left out of the ranges
 * (`dropGlobRanges`): Stryker mutates the call's string literal, and vitest then cannot parse the instrumented file.
 *
 * Each mutant that survives (or that no test covers) is a survivor, `path:line:column mutator` (`survivors`; the column
 * is where the mutated code starts, so two mutants of one mutator on one line are two). A survivor is killed by a new
 * test, or listed in the PR description under `## Equivalent mutants`, one line each, `path:line:column mutator:
 * reason` (`answers`; the id may be in backticks, the path may hold spaces, a CRLF body is read). The heading must be
 * exactly `## Equivalent mutants`: under any other level (`###`) or spelling the answers read as missing, every
 * survivor is unanswered, and the run fails (it fails safe, never green). The run fails while a survivor has no answer.
 * There is no score. An answer that names no survivor is printed as stale and does not fail the run. A changed file
 * that has no such test runs under the command runner with a command that tests nothing, so each of its mutants
 * survives and is named. A file the vitest groups mutate is mutated in every group, and survives only if it survived in
 * each of them: a group runs only some of the tests, so what another group's test kills is killed.
 *
 * Stryker's config, its sandbox and its JSON report live in a scratch directory under os.tmpdir(), removed in a
 * `finally` and on a signal; nothing is written into the repository. Children are spawned argv-only, each the leader of
 * its own process group, so a signal or a timeout reaches what they started. `--base` is resolved to a commit with `git
 * rev-parse --verify --end-of-options` before any other git command sees it.
 *
 * Outside the build (tools/build.mjs's OUTSIDE_THE_BUILD): it needs a base ref and a PR's description, and it runs in
 * .github/workflows/mutation.yml. Its parts, and a real run on a fixture, are driven red by tools/test-mutants.mjs.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Instrumenter } from '@stryker-mutator/instrumenter';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/**
 * A Stryker dry run's limit in the first pass, which is spent before anything is bounded: the vitest groups' dry runs run
 * at once, so two of them (the vitest phase's and the node run's), after the count pass (COUNT_TIMEOUT_MINUTES), plus the
 * 40-minute limit fit mutation.yml's 75-minute job with the checkout and install.
 */
export const DRY_RUN_TIMEOUT_MINUTES = 12;
/**
 * The count pass's limit: it instruments every changed range and runs a command that tests nothing (10 to 23 seconds on
 * the largest PRs measured, 2026-12-11), so a few minutes is many times its need. Its own cap, and not the dry runs', so
 * the count, the two first-pass stages and the 40-minute limit (3 + 2 × 12 + 40 = 67 minutes) leave 8 of mutation.yml's
 * 75 for checkout and install.
 */
export const COUNT_TIMEOUT_MINUTES = 3;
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
/** A test's mock of a module: `vi.mock('./x.ts', ...)` or `vi.doMock(...)`, its specifier relative. */
const MOCK = /\bvi\.(?:do)?[mM]ock\s*\(\s*['"](\.{1,2}\/[^'"]*)['"]/g;
const EXT_TRIES = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '/index.ts', '/index.tsx'];

/** The file a relative specifier from `from` names, among the files `read` knows; null if none. */
function resolveImport(from, spec, read) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  /* A `.js` specifier may name its `.ts` source. */
  const bases = [base, ...(/\.m?jsx?$/.test(base) ? [base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx'), base.replace(/\.mjs$/, '.mts')] : [])];
  for (const b of bases) for (const e of EXT_TRIES) if (read(b + e) != null && /\.[cm]?[jt]sx?$/.test(b + e)) return b + e;
  return null;
}

/**
 * Whether a mock call, read from just after its specifier, stands in for the whole module: no factory (vitest's automock),
 * or a factory that takes no argument and asks for no `importActual`. A factory that takes `importOriginal` (by whatever
 * name; most of this repository's do, to override one export) or calls `vi.importActual` runs the real module.
 * @param {string} src
 * @param {number} from
 */
export function standsIn(src, from) {
  const rest = src.slice(from);
  if (/^\s*\)/.test(rest)) return true;
  if (!/^\s*,\s*(?:async\s*)?(?:\(\s*\)\s*=>|function\s*\w*\s*\(\s*\))/.test(rest)) return false;
  /* The factory runs to the mock call's own closing parenthesis. */
  let depth = 1, i = 0;
  for (; i < rest.length && depth > 0; i++) { if (rest[i] === '(') depth++; else if (rest[i] === ')') depth--; }
  return !/\bimportActual\b|\bimportOriginal\b/.test(rest.slice(0, i));
}

/** Whether vitest, and not `node --test`, owns a test file (vitest.config.ts's includes). */
export function ownedByVitest(file) {
  return /\.test\.tsx$/.test(file) || (/\.test\.ts$/.test(file) && /^(?:web|e2e)\//.test(file));
}

/**
 * Whether a test needs the rehearsal's Postgres cluster and libfaketime. Those run only through `npm run test:rehearse`
 * and .github/workflows/rehearsal.yml (which installs faketime); mutation.yml does not, so a stryker dry run that
 * included one exits 1 ("libfaketime.so.1 not found") and reports no count. The set is derived from package.json's
 * `test:rehearse` globs, the repository's one list of them, and not restated here.
 */
const clusterDirs = (() => {
  try {
    const script = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8')).scripts['test:rehearse'];
    return [...script.matchAll(/"([^"]+\.test\.ts)"/g)].map((m) => m[1].replace(/[^/]*$/, ''));
  } catch { return []; }
})();
export function needsCluster(file) {
  return clusterDirs.some((d) => d && file.startsWith(d));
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
  /* A test that hands vitest a whole stand-in for the file never runs its code, so it can kill no mutant there; and
     Stryker's vitest runner, finding no test whose graph reaches the file, stopped the whole run with "No tests were
     executed". A mock that takes the original keeps the test (`standsIn`). */
  const mocks = (test) => {
    const src = text(test);
    return src != null && [...src.matchAll(MOCK)].some((m) => resolveImport(test, m[1], text) === file && standsIn(src, m.index + m[0].length));
  };
  const imports = (test) => importsOf(test).includes(file) && !mocks(test);
  const reaches = (test) => reachable(test, read).has(file) && !mocks(test);
  const hit = [...new Set([...testFiles.filter(imports), ...prTests.filter(reaches)])].filter((f) => !needsCluster(f)).sort();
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
/** The reporter plugin that writes the dry run's plan (see its header). */
const PLAN_PLUGIN = path.join(ROOT, 'tools/stryker-plan-reporter.mjs');

/** A path as a Stryker `mutate` glob: the glob characters in a file name (`web/[id].tsx`) made literal, each in a character class of its own (Stryker reads a
 * backslash as a path separator, so `\[` matches nothing, and a `mutate` pattern that matches no file passes silently). */
export const globEscape = (file) => file.replace(/[[\]*?{}!]/g, '[$&]');
/** One `mutate` entry: the file's lines `start` to `end`, as `path:start-end`. */
export const mutateEntry = (file, start, end) => `${globEscape(file)}:${start}-${end}`;

/** Stryker's default worker count: every core up to four, then one fewer. */
export const defaultConcurrency = (cpus) => (cpus <= 4 ? Math.max(1, cpus) : cpus - 1);

/**
 * What one mutant that runs costs beyond its tests, in ms: Stryker's worker resets the sandbox and the test runner loads
 * the run. Measured on a vitest fixture (tools/fixtures/mutants/age.ts, 5 mutants, 4 workers): the dry run reported 209 ms
 * of overhead, and the whole mutation phase took about 1 s, so up to 800 ms of a worker for each mutant. The upper figure
 * is used: an estimate that errs high is the safe side (see the header).
 */
export const MUTANT_OVERHEAD_MS = 800;

/**
 * What Stryker's planner would price the mutants of a vitest run at, from the plan the reporter plugin wrote. A static
 * mutant runs the whole suite again, its files loaded and all, so it costs the dry run's gross time (`dryRunMs`), not the
 * net sum of its tests' times.
 * @param {number} dryRunMs
 * @param {{ tests: { id: string, timeSpentMs: number }[], perTest: Record<string, (string | number)[]>, static: (string | number)[] }} plan
 * @returns {{ mutantMs: number, covered: number } | null} null when the plan is not one
 */
export function planCostMs(plan, dryRunMs) {
  if (!plan || !Array.isArray(plan.tests) || !plan.perTest || typeof plan.perTest !== 'object' || !Array.isArray(plan.static)) return null;
  const time = new Map(plan.tests.map((t) => [t.id, Number(t.timeSpentMs) || 0]));
  const byMutant = new Map();
  for (const [testId, mutants] of Object.entries(plan.perTest)) for (const m of mutants) byMutant.set(String(m), (byMutant.get(String(m)) ?? 0) + (time.get(testId) ?? 0));
  for (const m of plan.static) byMutant.set(String(m), dryRunMs);
  let mutantMs = 0;
  for (const ms of byMutant.values()) mutantMs += ms + MUTANT_OVERHEAD_MS;
  return { mutantMs, covered: byMutant.size };
}

/**
 * Minutes the check is expected to take in all: for each run, its first pass (`spentMs`), its dry run again, and its mutants
 * (`mutantMs`, their total time) spread over the workers (the dry runs are not). Runs with the same `phase` run at once: the
 * phase costs its largest `spentMs`, plus its largest `dryRunMs`, plus the sum of its `mutantMs` over the workers. A run with
 * no `phase` is a phase of its own; the phases are summed.
 * @param {{ mutantMs: number, dryRunMs: number, spentMs: number, phase?: string }[]} runs
 * @param {number} concurrency
 */
export function estimateMinutes(runs, concurrency) {
  /** @type {Map<string | object, { spentMs: number, dryRunMs: number, mutantMs: number }>} */
  const phases = new Map();
  for (const r of runs) {
    const key = r.phase ?? {};
    const p = phases.get(key) ?? { spentMs: 0, dryRunMs: 0, mutantMs: 0 };
    p.spentMs = Math.max(p.spentMs, r.spentMs);
    p.dryRunMs = Math.max(p.dryRunMs, r.dryRunMs);
    p.mutantMs += r.mutantMs;
    phases.set(key, p);
  }
  let ms = 0;
  for (const p of phases.values()) ms += p.spentMs + p.dryRunMs + p.mutantMs / Math.max(1, concurrency);
  return ms / 60_000;
}

/**
 * The source lines (1-based, inclusive) of each `import.meta.glob(...)` call in a file.
 * @param {string} source
 * @param {string} file
 * @returns {[number, number][]}
 */
export function globSpans(source, file) {
  if (!source.includes('import.meta.glob')) return [];
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'glob'
      && ts.isMetaProperty(n.expression.expression) && n.expression.expression.keywordToken === ts.SyntaxKind.ImportKeyword) {
      out.push([sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1]);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** The ranges with the spans taken out of them (both 1-based, inclusive); an empty range is dropped. */
export function subtractRanges(ranges, spans) {
  let out = ranges.map((r) => [...r]);
  for (const [s, e] of spans) {
    out = out.flatMap(([a, b]) => (e < a || s > b ? [[a, b]] : [...(a < s ? [[a, s - 1]] : []), ...(b > e ? [[e + 1, b]] : [])]));
  }
  return out;
}

/** `changed` with each file's `import.meta.glob` lines left out; a file left with no lines is dropped. */
export function dropGlobRanges(changed, read) {
  return changed.map((c) => {
    const src = read(c.file);
    return src == null ? c : { ...c, ranges: subtractRanges(c.ranges, globSpans(src, c.file)) };
  }).filter((c) => c.ranges.length);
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

/**
 * Each of `files`' mutant counts, from the log of a debug-level Stryker run (stdout and stderr together; ANSI colors are
 * ignored). The log holds one `Instrumented <path> (<n> mutant(s))` line for each file Stryker instrumented, 0 included,
 * and one `Instrumented <N> source file(s) with <M> mutant(s)` total. A problem, never a guess, when a file has no line
 * or two, when the lines do not add up to the total (over every line, files not in `files` too), or when the total is not
 * there exactly once: a count that cannot be trusted would leave a file out of the run, or keep it in, on a misreading.
 * @param {string} log
 * @param {string[]} files
 * @returns {{ counts: Record<string, number> } | { problem: string }}
 */
export function mutantCounts(log, files) {
  const text = plain(log);
  const totals = [...text.matchAll(/Instrumented \d+ source file\(s\) with (\d+) mutant\(s\)\r?$/gm)];
  if (totals.length !== 1) return { problem: `the count pass's log has ${totals.length} lines that give the total number of mutants, and needs exactly one` };
  /** @type {Map<string, number[]>} */
  const lines = new Map();
  for (const m of text.matchAll(/Instrumented (.+?) \((\d+) mutant\(s\)\)\r?$/gm)) lines.set(m[1], [...(lines.get(m[1]) ?? []), Number(m[2])]);
  /** @type {Record<string, number>} */
  const counts = {};
  for (const f of files) {
    const seen = lines.get(f) ?? [];
    if (seen.length !== 1) return { problem: `the count pass's log has ${seen.length} lines for ${f}, and needs exactly one` };
    counts[f] = seen[0];
  }
  let sum = 0;
  for (const seen of lines.values()) for (const n of seen) sum += n;
  const total = Number(totals[0][1]);
  if (sum !== total) return { problem: `the count pass's log counts ${sum} mutants file by file and ${total} in all` };
  return { counts };
}

/**
 * The vitest run's groups: the test files, duplicates dropped, sorted by path (JavaScript's default string order), file
 * k of the sorted list in group k mod n, where n = min(max(1, floor(workers)), the number of files). Each group keeps
 * the sorted order. No files: [].
 * @param {string[]} tests
 * @param {number} workers
 * @returns {string[][]}
 */
export function vitestGroups(tests, workers) {
  const sorted = [...new Set(tests)].sort();
  const n = Math.min(Math.max(1, Number.isNaN(workers) ? 1 : Math.floor(workers)), sorted.length);
  /** @type {string[][]} */
  const groups = Array.from({ length: n }, () => []);
  sorted.forEach((t, k) => groups[k % n].push(t));
  return groups;
}

/** The most mutants one check samples: one on each line, at most this many lines. */
export const SAMPLE_LIMIT = 50;
/** Why a string written at module level is held to no test. */
export const MODULE_STRING_REASON =
  'a string written at module level, outside any function: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")';
/** The cap, in minutes, on the whole check and on each Stryker run's dry run. */
export const CHECK_LIMIT_MINUTES = 30;

/**
 * A string written at module level: a `StringLiteral` or `TemplateLiteral` with no function around it and no class body
 * above it. The sample ignorer Task 2 gives every Stryker run shares this predicate, so the two cannot drift.
 * @param {{ node: { type: string }, getFunctionParent: () => unknown, findParent: (f: (p: { isClassBody: () => boolean }) => boolean) => unknown }} path A Babel path.
 * @returns {boolean}
 */
export function isModuleString(path) {
  if (path.node.type !== 'StringLiteral' && path.node.type !== 'TemplateLiteral') return false;
  return !path.getFunctionParent() && !path.findParent((p) => p.isClassBody());
}

/** The instrumenter's ignorer interface: a reason to leave a node's mutants out, or nothing. */
const moduleStrings = { shouldIgnore: (path) => (isModuleString(path) ? MODULE_STRING_REASON : undefined) };

/** A logger that writes nothing, for the instrumenter. */
const silentLogger = { isDebugEnabled: () => false, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, trace() {}, isTraceEnabled: () => false, isInfoEnabled: () => false, isWarnEnabled: () => false, isErrorEnabled: () => false, isFatalEnabled: () => false };

/** The order of candidates: file (JavaScript's default string order), line, column, mutatorName, replacement. */
const byLocation = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line || a.column - b.column
  || (a.mutatorName < b.mutatorName ? -1 : a.mutatorName > b.mutatorName ? 1 : 0)
  || (a.replacement < b.replacement ? -1 : a.replacement > b.replacement ? 1 : 0);

/**
 * Every mutant Stryker's instrumenter places on the changed ranges, with module-level strings left out, sorted by file,
 * line, column, mutatorName and replacement. `ranges` are 1-based inclusive line ranges; a mutant is placed when its
 * whole node lies inside one. Locations are in report form (line and column 1-based). Runs no test. A file that cannot
 * be read or does not parse is a `problem` that names it.
 * @param {{ file: string, ranges: [number, number][] }[]} changed
 * @param {(file: string) => string | null} read
 * @returns {Promise<{ candidates: object[] } | { problem: string }>}
 */
export async function enumerateMutants(changed, read) {
  const instrumenter = new Instrumenter(silentLogger);
  const candidates = [];
  for (const { file, ranges } of changed) {
    const content = read(file);
    if (content == null) return { problem: `${file}: cannot be read, so its mutants cannot be listed` };
    const mutate = ranges.map(([s, e]) => ({ start: { line: s - 1, column: 0 }, end: { line: e - 1, column: Number.MAX_SAFE_INTEGER } }));
    let result;
    try {
      result = await instrumenter.instrument([{ name: file, content, mutate }], { plugins: null, excludedMutations: [], ignorers: [moduleStrings], noHeader: true });
    } catch (e) {
      return { problem: `${file}: cannot be parsed, so its mutants cannot be listed: ${String(e?.message ?? e).split('\n')[0]}` };
    }
    for (const m of result.mutants) {
      if (m.status === 'Ignored') continue;
      candidates.push({ file, line: m.location.start.line + 1, column: m.location.start.column + 1, endLine: m.location.end.line + 1, endColumn: m.location.end.column + 1, mutatorName: m.mutatorName, replacement: m.replacement });
    }
  }
  return { candidates: candidates.sort(byLocation) };
}

/**
 * SHA-256, as lowercase hex, of JSON.stringify([file, lineText.trim(), mutatorName, replacement, occurrence]).
 * @param {string} file
 * @param {string} lineText
 * @param {string} mutatorName
 * @param {string} replacement
 * @param {number} occurrence
 * @returns {string}
 */
export function sampleRank(file, lineText, mutatorName, replacement, occurrence) {
  return crypto.createHash('sha256').update(JSON.stringify([file, lineText.trim(), mutatorName, replacement, occurrence])).digest('hex');
}

/**
 * One candidate on each line, at most `limit` lines. A candidate's occurrence is its index among the same file's
 * candidates (in `byLocation` order) with the same trimmed line text, mutatorName and replacement, so a rank depends on
 * the line's words and not its number. On each line the lowest `sampleRank` is picked; when more than `limit` lines have
 * a pick, the `limit` lowest ranks are kept. Sorted as `enumerateMutants` sorts. `limit` is floored; under 1 or NaN it is 1.
 * @param {object[]} candidates
 * @param {(file: string) => string | null} read
 * @param {number} [limit]
 * @returns {object[]}
 */
export function sampleMutants(candidates, read, limit = SAMPLE_LIMIT) {
  const keep = Number.isNaN(limit) ? 1 : Math.max(1, Math.floor(limit));
  const lines = new Map();
  const seen = new Map();
  const best = new Map();
  for (const c of [...candidates].sort(byLocation)) {
    if (!lines.has(c.file)) lines.set(c.file, (read(c.file) ?? '').split('\n'));
    const text = (lines.get(c.file)[c.line - 1] ?? '').trim();
    const same = JSON.stringify([c.file, text, c.mutatorName, c.replacement]);
    const occurrence = seen.get(same) ?? 0;
    seen.set(same, occurrence + 1);
    const rank = sampleRank(c.file, text, c.mutatorName, c.replacement, occurrence);
    const at = `${c.file}\0${c.line}`;
    if (!best.has(at) || rank < best.get(at).rank) best.set(at, { c, rank });
  }
  return [...best.values()].sort((a, b) => (a.rank < b.rank ? -1 : 1)).slice(0, keep).map((x) => x.c).sort(byLocation);
}

/**
 * A pick as a Stryker `mutate` entry: `path:line:column-endLine:endColumn`, columns 0-based.
 * @param {{ file: string, line: number, column: number, endLine: number, endColumn: number }} c
 * @returns {string}
 */
export function sampleEntry(c) {
  throw new Error('not built yet');
}

/**
 * The pool of test processes, from the cores and the memory in bytes.
 * @param {number} cores
 * @param {number} memoryBytes
 * @returns {number}
 */
export function testProcesses(cores, memoryBytes) {
  throw new Error('not built yet');
}

/** The five files with the most mutants over the runs, as `path (count)`, largest first. */
export function topFiles(perFiles) {
  const sum = new Map();
  for (const pf of perFiles) for (const [f, n] of Object.entries(pf)) sum.set(f, (sum.get(f) ?? 0) + n);
  return [...sum].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([f, n]) => `${f} (${n})`);
}

/**
 * Stryker's config for one run, as the object written to the scratch directory.
 * @param {{ runner: 'vitest' | 'node', mutate: string[], tests: string[], scratch: string, name: string, dryRunTimeoutMinutes?: number }} o
 */
export function strykerConfig({ runner, mutate, tests, scratch, name, dryRunTimeoutMinutes = DRY_RUN_TIMEOUT_MINUTES }) {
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
    /* The default dry run is five minutes, too short for a slow suite; DRY_RUN_TIMEOUT_MINUTES keeps the first pass, which is spent before anything is bounded, inside the job's limit, and a dry run that outlasts it is Stryker's own timeout, named in the PROBLEM. */
    dryRunTimeoutMinutes,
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
 * `limitMinutes` is the estimate above which nothing runs (ESTIMATE_LIMIT_MINUTES); `stryker` is the script that runs
 * it (a test's stand-in); `countTimeoutMinutes` caps the count pass; `dryRunTimeoutMinutes` caps each first-pass dry
 * run; `workers` bounds the number of vitest groups and is the estimate's concurrency.
 * @param {{
 *   base: string, answersText?: string, root?: string, log?: (line: string) => void, limitMinutes?: number,
 *   stryker?: string, dryRunTimeoutMinutes?: number, countTimeoutMinutes?: number, workers?: number,
 * }} o
 */
export async function checkMutants({ base, answersText = '', root = ROOT, log = console.log, limitMinutes = ESTIMATE_LIMIT_MINUTES, stryker: strykerBin = stryker, dryRunTimeoutMinutes = DRY_RUN_TIMEOUT_MINUTES, countTimeoutMinutes = COUNT_TIMEOUT_MINUTES, workers = defaultConcurrency(os.availableParallelism()) }) {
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
  const read = (f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return null; } };
  const changed = dropGlobRanges(changedLines(diff.stdout), read);
  if (!changed.length) {
    log(`no changed lines in non-test TypeScript under engine/, instances/, web/ or supabase/functions/ since ${base} (lines inside import.meta.glob(...) calls do not count)`);
    const stale = [...given].map(([k, r]) => `${k}: ${r}`);
    for (const s of stale) log(`  stale     ${s}  (names no survivor)`);
    return { ok: true, survivors: [], stale, problems: [] };
  }

  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const testFiles = listed.stdout.split('\0').filter((f) => /\.test\.tsx?$/.test(f) && /^(?:engine|instances|web|supabase\/functions|e2e|tools)\//.test(f));
  const prTests = changedTests(diff.stdout).filter((f) => read(f) != null);

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mutants-'));
  const cleanup = () => fs.rmSync(scratch, { recursive: true, force: true });
  cleanups.add(cleanup);
  const problems = [];
  /** The estimate in minutes, when one was made (the first pass bounded). */
  let estimate = null;
  /** key -> how many runs that include its file saw it survive */
  const survived = new Map();
  /**
   * Which files go in which run, with the tests of that run: `vitest-1` ... `vitest-<n>` (each with every vitest file)
   * and `node`.
   */
  const runs = {};
  try {
    /* The count pass: one instrumenting run over every changed range, before anything else starts. The per-file counts are in Stryker's debug log, which its vitest runner cannot write (it fails on a circular value), and the count does not depend on the runner: so it runs under the command runner, with a command that tests nothing. A file with no mutants (a type, an interface) is left out of the runs, so no dry run starts for it. */
    const countPath = path.join(scratch, 'count.conf.json');
    const countMutate = changed.flatMap((c) => c.ranges.map(([s, e]) => mutateEntry(c.file, s, e)));
    fs.writeFileSync(countPath, JSON.stringify({ ...strykerConfig({ runner: 'node', mutate: countMutate, tests: [], scratch, name: 'count', dryRunTimeoutMinutes }), dryRunOnly: true, logLevel: 'debug' }, null, 2));
    const c = await run(process.execPath, [strykerBin, 'run', countPath], root, {}, countTimeoutMinutes * 60_000);
    const counted = mutantCounts(`${c.stdout}\n${c.stderr}`, changed.map((f) => f.file));
    if (c.error && /^killed after/.test(c.error.message)) throw new Error(`stryker count pass timed out: it ran past ${countTimeoutMinutes} minutes (countTimeoutMinutes), the count pass's cap; the mutation run was not started`);
    if ('problem' in counted) throw new Error(`stryker count pass (${c.error ? c.error.message : `exit ${c.status ?? c.signal}`}): ${counted.problem}${why(c) ? `: ${why(c)}` : ''}; the mutation run was not started`);
    const counts = counted.counts;
    const plural = (n) => `${n} mutant${n === 1 ? '' : 's'}`;
    const byRunner = { vitest: { files: [], tests: new Set() }, node: { files: [], tests: new Set() } };
    for (const f of changed) {
      if (counts[f.file] === 0) { log(`  ${f.file}: 0 mutants, left out (no test is asked for, nothing is run)`); continue; }
      const r = testsFor(f.file, testFiles, read, prTests);
      const into = [];
      if (r.vitest.length) into.push('vitest');
      if (r.node.length || !r.vitest.length) into.push('node');
      for (const k of into) {
        byRunner[k].files.push(f);
        for (const t of r[k]) byRunner[k].tests.add(t);
      }
      log(`  ${f.file}: ${plural(counts[f.file])}; ${r.vitest.length} vitest file(s), ${r.node.length} node test file(s) import it or are the PR's own`);
    }
    if (!Object.values(byRunner).some((x) => x.files.length)) log('  every changed file has no mutants: nothing to run');
    /* The vitest run is split into groups of test files, each group a run of its own over all of the vitest files. */
    const groups = vitestGroups([...byRunner.vitest.tests], workers);
    groups.forEach((g, i) => {
      runs[`vitest-${i + 1}`] = { files: byRunner.vitest.files, tests: new Set(g), label: `vitest ${i + 1}/${groups.length}`, runner: 'vitest' };
    });
    if (byRunner.node.files.length) runs.node = { ...byRunner.node, label: 'node', runner: 'node' };

    /* A run's body that throws (a file that cannot be written) is that run's problem, not a rejection: the groups run at
       once, and the check must see every one of them end before it removes the scratch directory they work in. */
    const guarded = (body, labelOf) => async (arg) => {
      try { return await body(arg); } catch (e) { return { problem: `stryker (${labelOf(arg)}): ${e.message}` }; }
    };
    /* Pass one: each run's dry run alone, for its mutant count and its time; the long run starts only under the limit.
       The vitest groups' dry runs start together, then the node run's. */
    const dryRunOf = async ([name, { files, tests, label, runner }]) => {
      const mutate = files.flatMap((c) => c.ranges.map(([s, e]) => mutateEntry(c.file, s, e)));
      const cfg = strykerConfig({ runner, mutate, tests: [...tests].sort(), scratch, name, dryRunTimeoutMinutes });
      const env = runner === 'vitest' ? VITEST_ENV : {};
      const dryPath = path.join(scratch, `${name}.dry.conf.json`);
      const planFile = path.join(scratch, `${name}.plan.json`);
      fs.writeFileSync(dryPath, JSON.stringify(runner === 'vitest' ? { ...cfg, dryRunOnly: true, reporters: [...cfg.reporters, 'plan-writer'], plugins: ['@stryker-mutator/*', PLAN_PLUGIN] } : { ...cfg, dryRunOnly: true }, null, 2));
      const t0 = Date.now();
      const d = await run(process.execPath, [strykerBin, 'run', dryPath], root, runner === 'vitest' ? { ...env, STRYKER_PLAN_FILE: planFile } : env);
      const spentMs = Date.now() - t0;
      const parsed = parseDryRun(`${d.stdout}\n${d.stderr}`);
      if (!parsed && /Initial test run timed out/.test(`${d.stdout}\n${d.stderr}`)) return { problem: `stryker (${label}) dry run timed out: it ran past its timeout of ${dryRunTimeoutMinutes} minutes (dryRunTimeoutMinutes), so the mutants cannot be priced; the mutation run was not started, and the owner decides: split the PR, or merge it with this check red (the owner's alone)` };
      if (!parsed) return { problem: `stryker (${label}) dry run left no count (${d.error ? d.error.message : `exit ${d.status ?? d.signal}`}): ${why(d)}` };
      let mutantMs = parsed.mutants * parsed.dryRunMs; /* the command runner: coverage is off, each mutant runs the whole command */
      if (runner === 'vitest') {
        let cost = null;
        try { cost = planCostMs(JSON.parse(fs.readFileSync(planFile, 'utf8')), parsed.dryRunMs); } catch { /* no plan, or not JSON */ }
        if (!cost) return { problem: `stryker (${label}) dry run left no plan of its tests (${planFile.replace(scratch, '<scratch>')} is missing or not a plan): the mutants cannot be priced` };
        mutantMs = cost.mutantMs;
      }
      const phase = runner === 'vitest' ? { phase: 'vitest' } : {};
      return { entry: { name, label, mutate, cfg, env, parsed: { ...parsed, spentMs, mutantMs, ...phase } } };
    };
    const passOne = guarded(dryRunOf, ([, r]) => r.label);
    const entries = Object.entries(runs);
    const groupRuns = await Promise.all(entries.filter(([, r]) => r.runner === 'vitest').map(passOne));
    const firstPass = [...groupRuns, ...(runs.node ? [await passOne(['node', runs.node])] : [])];
    const planned = [];
    for (const r of firstPass) { if ('problem' in r) problems.push(r.problem); else planned.push(r.entry); }
    /* A run whose count is missing cannot be bounded, so none of them starts. */
    const unbounded = problems.length > 0;
    const concurrency = workers;
    const minutes = estimateMinutes(planned.map((p) => p.parsed), concurrency);
    estimate = planned.length ? minutes : null;
    const mutants = planned.reduce((n, p) => n + p.parsed.mutants, 0);
    if (planned.length && !unbounded) log(`  estimate: ${mutants} mutants, about ${minutes.toFixed(1)} minutes in all at ${concurrency} workers (limit ${limitMinutes})`);
    if (unbounded) { /* the PROBLEM is already in `problems` */ } else if (minutes > limitMinutes) {
      problems.push(`${mutants} mutants, estimated ${minutes.toFixed(1)} minutes in all (dry runs included) at ${concurrency} workers, over the limit of ${limitMinutes} minutes; the most mutants: ${topFiles([Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0))]).join(', ') || 'unknown'}; the mutation run was not started, and the owner decides: split the PR, or merge it with this check red (the owner's alone; \`--limit-minutes N\` runs it locally with a higher limit)`);
    } else {
      /* The real runs: the vitest groups together, then the node run. */
      const realRunOf = async ({ name, label, mutate, cfg, env }) => {
        const cfgPath = path.join(scratch, `${name}.conf.json`);
        fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
        log(`  stryker (${label}): ${mutate.join(' ')}`);
        const r = await run(process.execPath, [strykerBin, 'run', cfgPath], root, env);
        const out = cfg.jsonReporter.fileName;
        if (!fs.existsSync(out)) return { problem: `stryker (${label}) left no report (${r.error ? r.error.message : `exit ${r.status ?? r.signal}`}): ${why(r)}` };
        let report;
        try { report = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { return { problem: `stryker (${label}) left an unreadable report: ${e.message}` }; }
        return { keys: new Set(survivors(report)) };
      };
      const real = guarded(realRunOf, (p) => p.label);
      const node = planned.find((p) => p.name === 'node');
      const groupResults = await Promise.all(planned.filter((p) => p.name !== 'node').map(real));
      const results = [...groupResults, ...(node ? [await real(node)] : [])];
      for (const r of results) {
        if ('problem' in r) problems.push(r.problem);
        else for (const key of r.keys) survived.set(key, (survived.get(key) ?? 0) + 1);
      }
    }
  } catch (e) {
    problems.push(e.message);
  } finally {
    cleanup();
    cleanups.delete(cleanup);
  }

  /* A mutant of a file that more than one run mutates (every vitest group does) survives only if it survived in each. */
  const runsOf = (key) => Object.values(runs).filter((r) => r.files.some((c) => key.startsWith(`${c.file}:`))).length;
  const list = [...survived].filter(([key, n]) => n >= runsOf(key)).map(([key]) => ({ key, answer: given.get(key) ?? null })).sort((a, b) => a.key.localeCompare(b.key));
  for (const s of list) log(`  survivor  ${s.key}  ${s.answer === null ? 'unanswered' : `answered: ${s.answer}`}`);
  const stale = [...given].filter(([k]) => !list.some((s) => s.key === k)).map(([k, r]) => `${k}: ${r}`);
  for (const s of stale) log(`  stale     ${s}  (names no survivor)`);
  for (const p of problems) log(`  PROBLEM   ${p}`);
  const open = list.filter((s) => s.answer === null).length;
  log(`mutants on ${base}: ${list.length} survivor(s), ${open} unanswered${stale.length ? `, ${stale.length} stale answer(s)` : ''}${problems.length ? `, ${problems.length} problem(s)` : ''}`);
  return { ok: !open && !problems.length, survivors: list, stale, problems, estimate };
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
