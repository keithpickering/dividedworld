/**
 * Guard: a sample of the mutants of the lines a PR changes is killed by a test, or answered in the PR's description.
 *
 *   node tools/check-mutants.mjs --base <ref> [--answers <file>] [--limit-minutes <n>] [--head <sha>] [--survivors-out <file>]
 *   (`npm run mutate` is --base origin/main)
 *
 * and the same check in parts, as CI runs it, each group on a machine of its own (#2462, "In parts" below):
 *
 *   node tools/check-mutants.mjs --base <ref> [--answers <file>] [--limit-minutes <n>] [--head <sha>] --plan-out <file>
 *   node tools/check-mutants.mjs --run <name> --plan <file> --head <sha> --result-out <file>
 *
 * "Built means the plan's tests pass" (design docs/plans/2026-12-09-acceptance-tests-design.md, section 6; the sample,
 * docs/plans/2026-12-13-mutation-sample-design.md): a test that passes proves little until the code it covers has been
 * changed and the test noticed. This check reads `git diff -U0` against `<ref>`, keeps the lines a PR added to non-test
 * TypeScript under engine/, instances/, web/ and supabase/functions/ (`changedLines`), and mutates a sample of them, never
 * all of them: the cost of the check no longer grows with the size of the PR.
 *
 * The sample. The mutants Stryker's own instrumenter places on the changed ranges are listed in this process
 * (`enumerateMutants`; a string written at module level is left out, `isModuleString`), and `sampleMutants` picks one
 * on each line, at most SAMPLE_LIMIT lines, by a hash of the line's words (`sampleRank`), so a pick does not move when
 * a line is inserted above it. When more lines have a pick than the limit, the picks are dealt across the files: the
 * files in path order, each file's lines by ascending rank, one line of each file a round, until the limit, so no file
 * takes more than its share while another has lines left. The dev and test doubles (`DOUBLES`: the fake data layer, the
 * demo seed, the web fixtures, `*.fixture(s).ts(x)` and `test-*.ts(x)`) are left out with the test files: none runs in
 * a player's build, and each is held by its own tests. A changed file with no pick (a type, an interface, module-level
 * strings) brings no tests and is logged with its path and `0 sampled`; when no file has a pick, nothing runs. A pick
 * that runs only as its file loads stays in the sample, and is held to no test (below).
 *
 * What a run mutates. Each Stryker run is given the picks as `mutate` entries (`sampleEntry`: the pick's span, line and
 * column), and the sample ignorer (tools/stryker-sample.mjs, named in `ignorers` and loaded through `plugins`, and given
 * the run's picks in the file STRYKER_SAMPLE_FILE names) takes out every mutant on a node inside a pick's span that is
 * neither a pick nor an ancestor of one, so a run mutates the picks and nothing else (a pick on a line inside another
 * pick's span, a function's block and a comparison in it, is placed). Two mutators on one node are two mutants, so a
 * pick has siblings in a report; they are read and dropped. Each run is a real run: there is no first pass, no count
 * and no estimate.
 *
 * The tests for a changed file with a pick are (a) the test files that import it directly (a relative import that
 * resolves to the file, or to its `index`) and (b) the test files the PR itself adds or changes (`changedTests`, from
 * the same diff: the acceptance tests and the builder's own) whose imports reach the file, transitively (`testsFor`).
 * Other tests are not followed through other modules: a hub file is reached by a whole suite, and the owner chose to
 * hold a PR's tests to the files they reach. A sweep (`SWEEPS`: the tests that render every story or screen) is never
 * one of them, whether it imports the file or is the PR's own; a file left with no other test runs under the command
 * that tests nothing. Stryker is given the files (`testFiles` for the vitest run, the command's argv for the node run),
 * so it runs only those. The tests split by runner:
 *
 *   vitest   `.test.tsx`, and `.test.ts` under web/ and e2e/ but web/'s acceptance ones (what vitest.config.ts includes):
 *            @stryker-mutator/vitest-runner, coverageAnalysis perTest, in groups (`vitestGroups`): the vitest test files
 *            split over `workers` runs (at most one for each file), balanced by each file's run time: one vitest run
 *            of the chosen files, before the groups, times each (`fileTimes`, `timeWeights`), within the minutes left
 *            and at most TIMING_LIMIT_MINUTES (5); a file it leaves out weighs its test count (`testCount`) times the
 *            mean time per test, and a timing that times nothing leaves every file weighed by its test count (#2087),
 *            each run mutating every pick of the vitest files
 *            against its own group's tests, all the groups running at once. The groups share the machine's pool of test
 *            processes (`testProcesses`, from the cores and the memory): each group's `concurrency` is the pool, less one
 *            slot when a node run exists, divided by the number of groups, and at least 1.
 *   node     every other `.test.ts`: Stryker's command runner, `node --experimental-strip-types --test <the files>`, run
 *            beside the vitest groups (it starts with them, and takes the one slot they leave), with the command's tests
 *            one at a time joined with `&&`, so a killed mutant stops at the first file that fails. Its `concurrency`
 *            is 1, that slot (#1945).
 *
 * The test budget. The whole check runs at most VITEST_TEST_BUDGET (120) vitest and NODE_TEST_BUDGET (40) node test
 * files (`testBudget`), chosen by `budgetTests` from each file's list (`rankTests`: a namesake first, then the nearest
 * folders, then path order): every test the PR adds or changes that is in a list, then each file's first test, then
 * round-robin over the files until the budget is spent. The first two steps hold past the budget, so a file with tests
 * never ends with none. A file is held to its nearest few: the round-robin takes only the first NEAREST_PER_FILE (6) of
 * its ranked tests that are not the PR's, and a chosen test is listed for every file whose nearest few hold it. Which
 * runs a file is in is decided by its lists before budgeting. A runner whose budget left tests out says so in one log
 * line starting `budget:`; each file's line says `<chosen> of <found>` for each runner.
 *
 * The cap. The whole check has CHECK_LIMIT_MINUTES (30), from the moment `checkMutants` starts (`--limit-minutes N` sets it).
 * A PR's description may raise it for that PR, to MAX_LIMIT_MINUTES (45) at most, with one line `Mutation limit: <N>
 * minutes (<reason>)` whose reason cites the issue or PR where the owner approved it (`descriptionLimit`, #2087); the
 * line is read when the check starts, so it goes in before the push it is for, and the limit used is logged first.
 * Each run is given the minutes left as its `dryRunTimeoutMinutes` and as its process's timeout; a run ended by it, or not
 * started for it, is a PROBLEM that names the run and the limit and says to split the PR along its plan's tasks, never a pass.
 * A Stryker that leaves no report is a PROBLEM too. The picks that every run that was to test them ended this way are
 * `untested` (design docs/plans/2026-12-18-smaller-prs-design.md, section 2.11): in no `survivors` and no `static`, needing no
 * answer (an answer naming one is stale), and logged on a line starting `  untested  `. A pick some run did test is judged by
 * the runs that tested it, though another run of its file ended; a pick one run lists as static while another ended is untested.
 *
 * Lines of a changed file that fall inside an `import.meta.glob(...)` call are left out of the ranges
 * (`dropGlobRanges`): Stryker mutates the call's string literal, and vitest then cannot parse the instrumented file.
 *
 * In parts. The check is a plan (`planCheck`: the sample, the tests chosen and the runs they are dealt into, as plain JSON),
 * its runs, and the judge (`judge`, tools/mutation-judge.mjs). `checkMutants` does all three in one process, on one
 * machine, every run at once; that is `npm run mutate`. .github/workflows/mutation.yml does them as jobs: one writes the
 * plan, one job for each run takes it from there (`runGroup`), and the last judges the files they leave. The picks are
 * chosen in the plan and nowhere else, and one function judges either way. In parts each run has the cap less the minutes
 * the plan used, and about one test process a core (`runGroup` says why). The pool above is the one-machine check's. A run of
 * an earlier attempt, of another head, or that left nothing, is a PROBLEM (tools/mutation-judge.mjs's header lists them).
 *
 * A pick is a survivor, `path:line:column mutator` (`survivors`; the column is where the mutated code starts, so two
 * mutants of one mutator on one line are two), when every run that TESTED it reports it `Survived` or `NoCoverage`: a
 * group runs only some of the tests, so what another group's test kills is killed. A vitest group TESTED a pick only if
 * its test files include one of its file's chosen vitest tests, or it reports the pick with a status other than
 * `NoCoverage` or static `Ignored` (a kill by a test that reaches the file through another module still counts); a
 * group that holds none and reports `NoCoverage`, static, or no mutant did not test it, and counts as neither tested
 * nor omitted. The vitest runs set `ignoreStatic`, so
 * a pick that runs only as its file loads (a table, a module-level call) and that no test covers during a test is
 * reported `Ignored` with `static: true`; a run that lists it so did not test it. A pick that every run mutating its file
 * lists so is static, held to no test (`STATIC_REASON`, design docs/plans/2026-12-15-mutation-pick-cost-design.md,
 * section 2): it is in `static` and in the sample, never in `survivors`, needs no answer (an answer naming it is stale),
 * and is logged with its id. A pick some run tested is judged by the runs that tested it. The node run has no
 * `ignoreStatic` (Stryker refuses it without `perTest` coverage), so the check judges it from the source
 * (`runsOnlyAsItLoads`, #2013): a pick in no function's body or parameters and no instance field's initializer, that holds
 * no function, is left out of the node run, which lists it as static. Instrumented, such a line can fail the dry run: a
 * flag registry's `flags({...})` entry, which tools/check-flags.mjs reads as a plain literal. A pick that no report
 * lists, or lists `Ignored` without `static: true` (the enumeration and the run disagree) is a PROBLEM that names it,
 * never a pass. A survivor is killed by a new test, or listed in the PR description under `## Equivalent mutants`, one
 * line each, `path:line:column mutator: reason` (`answers`; the id may be in backticks, the path may hold spaces, a CRLF
 * body is read). The heading must be exactly
 * `## Equivalent mutants`: under any other level (`###`) or spelling the answers read as missing, every survivor is
 * unanswered, and the run fails (it fails safe, never green). The run fails while a survivor has no answer. There is no
 * score. An answer that names no survivor is printed as stale and does not fail the run. A changed file whose picks have
 * no such test runs under the command runner with a command that tests nothing, so each of its picks survives and is
 * named.
 *
 * Stryker's config, its sandbox and its JSON report live in a scratch directory under os.tmpdir(), removed in a
 * `finally` and on a signal; nothing is written into the repository. Children are spawned argv-only, each the leader of
 * its own process group, so a signal or a timeout reaches what they started. The vitest runs are pointed at a wrapper config
 * written there too (`writeVitestConfig`): Vite's default `server.fs.allow` is the sandbox, and a package file a test
 * imports with a `?url` query resolves to the real path of the project's node_modules, which the sandbox only links to
 * and so lies outside it: Vite refuses it (`Denied ID`) and the group's first run fails (#1821). The wrapper is the
 * sandbox's own vitest.config.ts with that real path added to the allow. `--base` is resolved to a commit with `git
 * rev-parse --verify --end-of-options` before any other git command sees it.
 *
 * Outside the build (tools/build.mjs's OUTSIDE_THE_BUILD): it needs a base ref and a PR's description, and it runs in
 * .github/workflows/mutation.yml. Its parts, and a real run on a fixture, are driven red by tools/test-mutants.mjs,
 * and the check in parts by tools/test-mutation-judge.mjs.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Instrumenter } from '@stryker-mutator/instrumenter';
import ts from 'typescript';
import { answers, HEADING, report } from './mutation-answers.mjs';
import { judge, pickId, pickKey, readPlan, saveSurvivors, STATIC, STATIC_REASON, UNTESTED_REASON } from './mutation-judge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ---- changedLines ---- */

const MUTATED = /^(?:engine|instances|web|supabase\/functions)\/.+\.tsx?$/;
const NOT_PRODUCTION = /\.(?:test|spec|stories|acceptance)\.|\.d\.ts$|(?:^|\/)__tests__\//;

/**
 * The added lines of a `git diff -U0`, as `{ file, ranges: [[start, end], ...] }` (1-based, inclusive), for production
 * TypeScript only, leaving out a test file and a double (`DOUBLES`). A deleted file and a hunk that adds nothing have
 * no ranges.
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
      if (file && MUTATED.test(file) && !NOT_PRODUCTION.test(file) && !DOUBLES.some((re) => re.test(file))) {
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
/**
 * A type-only import or re-export (`import type { A } from './a.ts'`, `export type { A } from ...`, `import type * as A from ...`). It is erased
 * before a test runs, so it reaches nothing: Stryker's vitest runner, finding no test whose run reaches the file, stopped with "No tests were
 * executed" (the move band titles' PR, whose MoveFace tests named move-card.ts only for its type). A mixed import (`import { type A, a }`) keeps its value.
 */
const TYPE_ONLY = /\b(?:import|export)\s+type\b[^'";]*?\bfrom\s*['"][^'"]*['"]/g;
/** The relative specifiers a module's source imports at run time: each import, dynamic import and re-export, type-only ones left out. */
const runtimeImports = (src) => [...src.replace(TYPE_ONLY, '').matchAll(IMPORT)].map((m) => m[1]);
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
  return /\.test\.tsx$/.test(file) || (/\.test\.ts$/.test(file) && /^(?:web|e2e)\//.test(file) && !/^web\/.*\.acceptance\.test\.ts$/.test(file));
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
    for (const spec of runtimeImports(src)) {
      const r = resolveImport(from, spec, text);
      if (r != null && !seen.has(r)) { seen.add(r); queue.push(r); }
    }
  }
  seen.delete(test);
  memo.set(test, seen);
  return seen;
}

/**
 * The test files that cover `file`, split by runner: those in `testFiles` whose relative import names `file` directly
 * (or the `index` of a directory it is), and those the PR itself adds or changes (`prTests`, from `changedTests`) whose
 * imports reach `file`, transitively. A sweep (`SWEEPS`) is never returned. Other tests are not followed through other
 * modules.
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
    return src == null ? [] : runtimeImports(src).map((spec) => resolveImport(f, spec, text)).filter((r) => r != null);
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
  const hit = [...new Set([...testFiles.filter(imports), ...prTests.filter(reaches)])].filter((f) => !needsCluster(f) && !SWEEPS.includes(f)).sort();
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

export { answers, HEADING, report, STATIC_REASON, UNTESTED_REASON };

/* ---- the run ---- */

/** Children in flight, each the leader of its own process group. */
const live = new Set();
const killGroup = (child, signal = 'SIGKILL') => {
  try { process.kill(-child.pid, signal); } catch { /* already gone */ }
};
/** Cleanups to run if the process is signalled: the scratch directory's removal. */
const cleanups = new Set();

/** Run a command to its end; a run past `timeout` (ms) has its whole group killed. */
const run = (cmd, args, cwd, env, timeout) =>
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
/** The sample ignorer's plugin: it reads the run's picks from STRYKER_SAMPLE_FILE (see its header). */
const SAMPLE_PLUGIN = path.join(ROOT, 'tools/stryker-sample.mjs');

/** A path as a Stryker `mutate` glob: the glob characters in a file name (`web/[id].tsx`) made literal, each in a character class of its own (Stryker reads a
 * backslash as a path separator, so `\[` matches nothing, and a `mutate` pattern that matches no file passes silently). */
export const globEscape = (file) => file.replace(/[[\]*?{}!]/g, '[$&]');
/** One `mutate` entry: the file's lines `start` to `end`, as `path:start-end`. */
export const mutateEntry = (file, start, end) => `${globEscape(file)}:${start}-${end}`;

/** Stryker's default worker count: every core up to four, then one fewer. */
export const defaultConcurrency = (cpus) => (cpus <= 4 ? Math.max(1, cpus) : cpus - 1);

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

/**
 * How many tests a test file declares: the lines that start, after indentation, with a `test` or `it` call, modifiers
 * such as `.each(...)`, a tagged `.each` table or `.skip` included. What a file weighs when the timing leaves it out
 * (`timeWeights`), as it was the whole weight before the files were timed (#2055, #2087); a `.each` counts once. No
 * source: 0.
 * @param {string | null | undefined} source
 * @returns {number}
 */
export function testCount(source) {
  return source == null ? 0 : (source.match(/^[ \t]*(?:test|it)(?:\.\w+)*[ \t]*[(`]/gm) ?? []).length;
}

/**
 * The vitest run's groups: the test files, duplicates dropped, sorted by path (JavaScript's default string order), then
 * dealt heaviest first, each to the lightest group so far (the lowest-numbered of the lightest on a tie), where a file
 * weighs `weigh(file)`, any weight below 1 or not a number counting as 1. Files of equal weight are dealt in path
 * order, so equal weights, and no `weigh`, deal file k of the sorted list to group k mod n. n = min(max(1,
 * floor(workers)), the number of files). Each group keeps the sorted order. No files: []. Dealt by count alone, the
 * groups ran heavy files together past the check's cap whichever way the names fell (#2055).
 * @param {string[]} tests
 * @param {number} workers
 * @param {(file: string) => number} [weigh]
 * @returns {string[][]}
 */
export function vitestGroups(tests, workers, weigh = () => 1) {
  const sorted = [...new Set(tests)].sort();
  const n = Math.min(Math.max(1, Number.isNaN(workers) ? 1 : Math.floor(workers)), sorted.length);
  const atLeastOne = (w) => (w >= 1 ? w : 1);
  const weight = new Map(sorted.map((t) => [t, atLeastOne(Number(weigh(t)))]));
  /** @type {string[][]} */
  const groups = Array.from({ length: n }, () => []);
  const loads = groups.map(() => 0);
  /* Array.prototype.sort is stable, so files of equal weight keep their path order. */
  for (const t of [...sorted].sort((a, b) => weight.get(b) - weight.get(a))) {
    const g = loads.indexOf(Math.min(...loads));
    groups[g].push(t);
    loads[g] += weight.get(t);
  }
  return groups.map((g) => g.sort());
}

/**
 * Each test file's run time from a vitest JSON report (`--reporter=json`): its path from `root` (the report's names are
 * absolute) to its `endTime - startTime` in milliseconds, summed where the report names a file more than once (the story
 * sweep runs once for each of its parts, each a project). A file whose times are not numbers, or that lies outside `root`,
 * is left out. No report, or no `testResults` list: an empty map.
 * @param {unknown} report
 * @param {string} root
 * @returns {Map<string, number>}
 */
export function fileTimes(report, root) {
  /** @type {Map<string, number>} */
  const times = new Map();
  const results = /** @type {any} */ (report)?.testResults;
  if (!Array.isArray(results)) return times;
  for (const r of results) {
    if (typeof r?.name !== 'string' || typeof r.startTime !== 'number' || typeof r.endTime !== 'number') continue;
    const rel = path.relative(root, r.name);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const file = rel.split(path.sep).join('/');
    times.set(file, (times.get(file) ?? 0) + r.endTime - r.startTime);
  }
  return times;
}

/**
 * What a vitest file weighs when its group is dealt (#2087): its run time in milliseconds where `times` holds it. A file
 * the timing left out weighs its test count (`count`, at least 1) times the timed files' mean milliseconds per test, so
 * the weights stay in one unit. With no file timed, a file weighs its test count, as before the timing (#2055).
 * @param {string[]} files
 * @param {Map<string, number>} times
 * @param {(file: string) => number} count
 * @returns {(file: string) => number}
 */
export function timeWeights(files, times, count) {
  const timed = files.filter((f) => times.has(f));
  if (!timed.length) return count;
  const tests = (f) => Math.max(1, count(f));
  const perTest = timed.reduce((a, f) => a + /** @type {number} */ (times.get(f)), 0) / timed.reduce((a, f) => a + tests(f), 0);
  return (f) => (times.has(f) ? /** @type {number} */ (times.get(f)) : perTest * tests(f));
}

/** The most the timing run may take of the check's minutes; past it, the groups are weighed by test count. */
export const TIMING_LIMIT_MINUTES = 5;
const vitestBin = path.join(ROOT, 'node_modules/vitest/vitest.mjs');

/** The most a PR's description may raise the check's limit to (`descriptionLimit`); mutation.yml's timeout holds it plus 10. */
export const MAX_LIMIT_MINUTES = 45;

/**
 * The limit a PR's description asks for (#2087): the first line that is exactly `Mutation limit: <N> minutes (<reason>)`,
 * where N is whole and the reason cites the issue or PR (`#<number>`) where the owner approved it. N is held to
 * CHECK_LIMIT_MINUTES at least and MAX_LIMIT_MINUTES at most. No such line, or a malformed one: the cap, with no reason;
 * a line that starts `Mutation limit:` and cannot be read is returned as `malformed`, so the log can show the typo.
 * The check reads the description when it starts, so the line must be there before the push it is for: an edit runs only
 * the answers against the saved result.
 * @param {string | null | undefined} text
 * @returns {{ minutes: number, reason: string | null, malformed?: string }}
 */
export function descriptionLimit(text) {
  const body = String(text ?? '');
  const m = /^Mutation limit: (\d+) minutes \(([^()\n]*#\d+[^()\n]*)\)[ \t]*$/m.exec(body);
  if (!m) {
    const near = /^Mutation limit:.*$/m.exec(body)?.[0].trim();
    return near ? { minutes: CHECK_LIMIT_MINUTES, reason: null, malformed: near } : { minutes: CHECK_LIMIT_MINUTES, reason: null };
  }
  return { minutes: Math.min(MAX_LIMIT_MINUTES, Math.max(CHECK_LIMIT_MINUTES, Number(m[1]))), reason: m[2].trim() };
}

/** The most vitest test files one check runs, beyond the PR's own tests and one for each file. */
export const VITEST_TEST_BUDGET = 120;
/** The most node test files one check runs, beyond the PR's own tests and one for each file. */
export const NODE_TEST_BUDGET = 40;

/**
 * `tests` ranked for the source file `file`: a namesake first, then more shared leading folders, then path order.
 * @param {string} file
 * @param {string[]} tests
 * @returns {string[]}
 */
export function rankTests(file, tests) {
  const stem = (f) => (f.split('/').pop() ?? '').split('.')[0];
  const dirs = (f) => f.split('/').slice(0, -1);
  const mine = dirs(file);
  const shared = (t) => {
    const d = dirs(t);
    let n = 0;
    while (n < d.length && n < mine.length && d[n] === mine[n]) n++;
    return n;
  };
  const key = (t) => ({ t, ns: stem(t) === stem(file) ? 1 : 0, sh: shared(t) });
  return [...new Set(tests)].map(key)
    .sort((x, y) => y.ns - x.ns || y.sh - x.sh || (x.t < y.t ? -1 : x.t > y.t ? 1 : 0))
    .map((k) => k.t);
}

/**
 * The tests chosen for each file within `budget`: the PR's own, then each file's first, then round-robin. Rules 1 and 2
 * hold past the budget, so a file with tests never ends with none. The round-robin reaches only a file's first
 * NEAREST_PER_FILE ranked tests that are not the PR's, and a chosen test is listed for every file whose nearest few hold it.
 * @param {{ file: string, tests: string[] }[]} lists
 * @param {string[]} prTests
 * @param {number} budget
 * @returns {{ file: string, tests: string[] }[]}
 */
export function budgetTests(lists, prTests, budget) {
  const limit = Number.isNaN(budget) || budget < 0 ? 0 : Math.floor(budget);
  const pr = new Set(prTests);
  const files = [...lists].sort((x, y) => (x.file < y.file ? -1 : x.file > y.file ? 1 : 0)).map((l) => {
    const ranked = rankTests(l.file, l.tests);
    return { file: l.file, ranked, nearest: ranked.filter((t) => !pr.has(t)).slice(0, NEAREST_PER_FILE) };
  });
  const chosen = new Set();
  for (const f of files) for (const t of f.ranked) if (pr.has(t)) chosen.add(t);
  for (const f of files) if (f.ranked.length) chosen.add(f.ranked[0]);
  for (let more = true; more && chosen.size < limit;) {
    more = false;
    for (const f of files) {
      if (chosen.size >= limit) break;
      const next = f.nearest.find((t) => !chosen.has(t));
      if (next !== undefined) { chosen.add(next); more = true; }
    }
  }
  return files.map((f) => ({ file: f.file, tests: f.ranked.filter((t) => pr.has(t) || (chosen.has(t) && f.nearest.includes(t))) }));
}

/** The most mutants one check samples: one on each line, at most this many lines. */
export const SAMPLE_LIMIT = 50;
/** The tests that render every story or screen: never a nearest test (design docs/plans/2026-12-18-smaller-prs-design.md, 2.8). */
export const SWEEPS = Object.freeze(['web/a11y-screens.test.tsx', 'web/a11y.test.tsx']);
/**
 * The dev and test doubles: none runs in a player's build (a production build with no Supabase project refuses to start,
 * `createBackend` in web/src/data/backend.ts), so each is held by its own tests and left out of `changedLines` (design 2.9).
 * A `test-` file name starts a file's name; a `fixtures` folder is a double only under web/src/data/.
 */
export const DOUBLES = Object.freeze([
  /^engine\/ui\/data\/fake\.ts$/,
  /^web\/src\/demo\.ts$/,
  /^web\/src\/data\/fixtures\//,
  /\.fixtures?\.tsx?$/,
  /(?:^|\/)test-[^/]*\.tsx?$/,
]);
/** The most of a file's ranked tests, beyond the PR's own, that `budgetTests` takes past the file's first (design 2.9). */
export const NEAREST_PER_FILE = 6;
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

/**
 * A pick whose code runs only as its file loads, judged from the source for the node run, whose command runner has no
 * `ignoreStatic` (#2013): its span lies in no function's body or parameters and no instance field's initializer, and holds
 * no function, method, accessor, constructor, parameter or instance field (whose code runs later, when a test calls or
 * constructs it). A flag registry's `flags({...})`
 * entry is one; a module-level arrow mutated whole is not. Spans in report form (1-based); a `.tsx` file is read as TSX.
 * @param {string} source
 * @param {{ file: string, line: number, column: number, endLine: number, endColumn: number }} c
 * @returns {boolean}
 */
export function runsOnlyAsItLoads(source, c) {
  const sf = parsed(c.file, source);
  const at = (line, column) => sf.getPositionOfLineAndCharacter(line - 1, column - 1);
  const start = at(c.line, c.column);
  const end = at(c.endLine, c.endColumn);
  /* The innermost node that holds the span. */
  let node = sf;
  for (;;) {
    const inner = node.getChildren(sf).find((k) => k.getStart(sf) <= start && end <= k.end);
    if (!inner) break;
    node = inner;
  }
  /* What the span covers: the node itself, or (a span over several of its children) those children. */
  const covered = node.getStart(sf) === start && node.end === end ? [node] : node.getChildren(sf).filter((k) => k.getStart(sf) < end && start < k.end);
  /* Code that runs later: a function of any kind, a parameter (its default runs at the call) or an instance field (its
     initializer runs at construction). */
  const later = (n) => ts.isFunctionLike(n) || ts.isParameter(n) || (ts.isPropertyDeclaration(n) && !isStatic(n));
  const holdsCode = (n) => later(n) || n.getChildren(sf).some(holdsCode);
  if (covered.some(holdsCode)) return false;
  for (let n = node; n.parent; n = n.parent) {
    const p = n.parent;
    if (ts.isFunctionLike(p) && (('body' in p && p.body === n) || p.parameters.includes(n))) return false;
    if (ts.isPropertyDeclaration(p) && p.initializer === n && !isStatic(p)) return false;
  }
  return true;
}
const isStatic = (n) => n.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) === true;
/** The last file `runsOnlyAsItLoads` parsed: a file's picks are judged one after another, so each file is parsed once. */
let lastParsed = null;
function parsed(file, source) {
  if (lastParsed?.file !== file || lastParsed.source !== source) {
    lastParsed = { file, source, sf: ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS) };
  }
  return lastParsed.sf;
}

/** The instrumenter's ignorer interface: a reason to leave a node's mutants out, or nothing. */
const moduleStrings = { shouldIgnore: (path) => (isModuleString(path) ? MODULE_STRING_REASON : undefined) };

/** A logger that writes nothing, for the instrumenter. */
const silentLogger = {
  isTraceEnabled: () => false, isDebugEnabled: () => false, isInfoEnabled: () => false,
  isWarnEnabled: () => false, isErrorEnabled: () => false, isFatalEnabled: () => false,
  trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {},
};

/**
 * A mutant that may be sampled. Locations in report form: line and column 1-based; end likewise.
 * @typedef {{ file: string, line: number, column: number, endLine: number, endColumn: number,
 *   mutatorName: string, replacement: string }} Candidate
 */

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
 * @returns {Promise<{ candidates: Candidate[] } | { problem: string }>}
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
 * the line's words and not its number. On each line the lowest `sampleRank` is picked; when more than `limit` lines
 * have a pick, the picks are dealt across the files: the files in string order, each file's lines in ascending rank,
 * one line of each file that has one left a round, until `limit`. Sorted as `enumerateMutants` sorts. `limit` is
 * floored; under 1 or NaN it is 1.
 * @param {Candidate[]} candidates
 * @param {(file: string) => string | null} read  the same files `enumerateMutants` read; one that is gone throws
 * @param {number} [limit]
 * @returns {Candidate[]}
 */
export function sampleMutants(candidates, read, limit = SAMPLE_LIMIT) {
  const keep = Number.isNaN(limit) ? 1 : Math.max(1, Math.floor(limit));
  const lines = new Map();
  const seen = new Map();
  const best = new Map();
  for (const c of [...candidates].sort(byLocation)) {
    if (!lines.has(c.file)) {
      const content = read(c.file);
      if (content == null) throw new Error(`${c.file}: cannot be read, so its candidates cannot be ranked`);
      lines.set(c.file, content.split('\n'));
    }
    const text = (lines.get(c.file)[c.line - 1] ?? '').trim();
    const same = JSON.stringify([c.file, text, c.mutatorName, c.replacement]);
    const occurrence = seen.get(same) ?? 0;
    seen.set(same, occurrence + 1);
    const rank = sampleRank(c.file, text, c.mutatorName, c.replacement, occurrence);
    const at = `${c.file}\0${c.line}`;
    if (!best.has(at) || rank < best.get(at).rank) best.set(at, { c, rank });
  }
  const byFile = new Map();
  for (const x of [...best.values()].sort((a, b) => (a.rank < b.rank ? -1 : 1))) {
    if (!byFile.has(x.c.file)) byFile.set(x.c.file, []);
    byFile.get(x.c.file).push(x.c);
  }
  const queues = [...byFile.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((f) => byFile.get(f));
  const kept = [];
  for (let round = 0; kept.length < keep && queues.some((q) => round < q.length); round++) {
    for (const q of queues) if (kept.length < keep && round < q.length) kept.push(q[round]);
  }
  return kept.sort(byLocation);
}

/**
 * A pick as a Stryker `mutate` entry: `path:line:column-endLine:endColumn`, lines 1-based and columns 0-based, the glob
 * characters of the path made literal.
 * @param {{ file: string, line: number, column: number, endLine: number, endColumn: number }} c a candidate (report form)
 * @returns {string}
 */
export function sampleEntry(c) {
  return `${globEscape(c.file)}:${c.line}:${c.column - 1}-${c.endLine}:${c.endColumn - 1}`;
}

/**
 * The pool of test processes, from the cores and the memory in bytes: a process for each of min(cores, 4) on each core, and
 * no more than the memory holds at 650 MiB each in three quarters of it; at least 1.
 * @param {number} cores
 * @param {number} memoryBytes
 * @returns {number}
 */
export function testProcesses(cores, memoryBytes) {
  return Math.max(1, Math.min(cores * Math.min(cores, 4), Math.floor((0.75 * memoryBytes) / (650 * 2 ** 20))));
}

/** The wrapper config's file name in a check's scratch directory. */
export const VITEST_SANDBOX_CONFIG = 'vitest.sandbox.config.mjs';

/**
 * Writes the wrapper config to path.join(scratch, VITEST_SANDBOX_CONFIG) and returns that path. Vitest loads it with the
 * sandbox as its working directory: it is the sandbox's own vitest.config.ts merged with a `server.fs.allow` of Vite's
 * default for that root and the real path of the sandbox's node_modules (the header's paragraph on the scratch directory). Vite is
 * named by the absolute URL it resolves to from here, since a bare specifier does not resolve from os.tmpdir().
 * @param {string} scratch
 * @returns {string}
 */
export function writeVitestConfig(scratch) {
  const file = path.join(scratch, VITEST_SANDBOX_CONFIG);
  fs.writeFileSync(file, `import fs from 'node:fs';
import path from 'node:path';
import { loadConfigFromFile, mergeConfig, searchForWorkspaceRoot } from ${JSON.stringify(import.meta.resolve('vite'))};

const root = process.cwd();
const loaded = await loadConfigFromFile({ command: 'serve', mode: 'test' }, path.join(root, 'vitest.config.ts'), root);
const modules = path.join(root, 'node_modules');
const allow = [searchForWorkspaceRoot(root), ...(fs.existsSync(modules) ? [fs.realpathSync(modules)] : [])];
export default mergeConfig(loaded.config, { server: { fs: { allow } } });
`);
  return file;
}

/** A pick as the sample ignorer reads it (Babel form: lines 1-based, columns 0-based). */
const babelPick = (c) => ({ file: c.file, start: { line: c.line, column: c.column - 1 }, end: { line: c.endLine, column: c.endColumn - 1 } });

/**
 * Stryker's config for one run, as the object written to the scratch directory. `dryRunTimeoutMinutes` is the cap's minutes
 * left; `concurrency` is a vitest run's share of the pool of test processes (the node run has none).
 * @param {{ runner: 'vitest' | 'node', mutate: string[], tests: string[], scratch: string, name: string, dryRunTimeoutMinutes?: number, concurrency?: number }} o
 */
export function strykerConfig({ runner, mutate, tests, scratch, name, dryRunTimeoutMinutes = CHECK_LIMIT_MINUTES, concurrency }) {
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
    /* The sample ignorer leaves a run only the picks (its header); its plugin is loaded beside Stryker's own. */
    ignorers: ['sample'],
    plugins: ['@stryker-mutator/*', SAMPLE_PLUGIN],
    /* The default dry run is five minutes, too short for a slow suite; the cap's minutes left bound it, and the run's process is killed at the same limit. */
    dryRunTimeoutMinutes,
    logLevel: 'info',
  };
  if (runner === 'vitest') return { ...common, testRunner: 'vitest', coverageAnalysis: 'perTest', ignoreStatic: true, vitest: { configFile: path.join(scratch, VITEST_SANDBOX_CONFIG) }, testFiles: tests.map(globEscape), ...(typeof concurrency === 'number' ? { concurrency } : {}) };
  const command = tests.length
    ? tests.map((t) => `node --experimental-strip-types --no-warnings=ExperimentalWarning --test ${shellQuote(t)}`).join(' && ') /* one file at a time: a killed mutant stops at the first file that fails */
    : 'node -e "process.exit(0)"'; /* no test reaches these files: every mutant survives, and is named */
  return { ...common, testRunner: 'command', coverageAnalysis: 'off', concurrency: 1, commandRunner: { command } }; /* one worker: the one slot of the pool the vitest groups leave it (#1945) */
}

/** A scratch directory under os.tmpdir() for the time `body` runs: removed when it ends, however it ends, and on a signal. */
async function withScratch(body) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mutants-'));
  const cleanup = () => fs.rmSync(scratch, { recursive: true, force: true });
  cleanups.add(cleanup);
  try { return await body(scratch); } finally {
    cleanup();
    cleanups.delete(cleanup);
  }
}

/** The commit checked out in `root`. */
const checkedOut = (root) => spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();

/**
 * What a check runs, decided once: the sample, the tests chosen for it, and the runs they are dealt into, as plain JSON (`Plan`,
 * tools/mutation-judge.mjs). The one place the picks are chosen, for a check in one process and for one whose groups are
 * jobs of their own. Runs no mutant; it times the vitest files (`fileTimes`). `given` is the answers, read here so that a
 * line that cannot be read stops the check before anything runs. A plan with no runs has nothing to run.
 * @param {{
 *   base: string, answersText?: string, root?: string, log?: (line: string) => void, limitMinutes?: number, vitest?: string,
 *   workers?: number, cores?: number, memoryBytes?: number, head?: string | null, testBudget?: Partial<{ vitest: number, node: number }>,
 * }} o  as `checkMutants`'s
 * @returns {Promise<{ plan: import('./mutation-judge.mjs').Plan, given: Map<string, string> } | { problems: string[] }>}
 */
export async function planCheck({ base, answersText = '', root = ROOT, log = console.log, limitMinutes: givenLimit, head = null, vitest: vitestTimer = vitestBin, workers = defaultConcurrency(os.availableParallelism()), cores = os.availableParallelism(), memoryBytes = os.totalmem(), testBudget: givenBudget = {} }) {
  /* A runner the caller leaves out keeps its default budget, never 0. */
  const testBudget = { vitest: VITEST_TEST_BUDGET, node: NODE_TEST_BUDGET, ...givenBudget };
  const startedAt = Date.now();
  /* A limit given to the check (--limit-minutes) wins; otherwise the description's line, logged with its reason, so a
     reviewer sees who allowed a raised limit (#2087). */
  const asked = descriptionLimit(answersText);
  const limitMinutes = typeof givenLimit === 'number' ? givenLimit : asked.minutes;
  log(typeof givenLimit === 'number' ? `limit: ${limitMinutes} minutes, given to the check`
    : asked.reason ? `limit: ${limitMinutes} minutes, from the description: ${asked.reason}`
      : asked.malformed ? `limit: ${limitMinutes} minutes; the description's line ${JSON.stringify(asked.malformed)} is not \`Mutation limit: <N> minutes (<reason citing #<issue or PR>>)\`, so it was not used`
        : `limit: ${limitMinutes} minutes`);
  const usedMinutes = () => (Date.now() - startedAt) / 60_000;
  /* An early refusal is logged like any other problem: a check that fails without saying why sends its reader to the
     source to find out (PR #1511's first mutation run exited 1 in 0.1 s with no output). */
  const fail = (...problems) => {
    for (const p of problems) log(`  PROBLEM   ${p}`);
    return { problems };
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
  const tree = checkedOut(root);
  /** The plan, its id its own: a result carries it, so one left by an earlier attempt on the same head is not read as this one's. */
  const planned = (o) => ({ given, plan: { version: /** @type {const} */ (1), id: crypto.randomUUID(), head: head ?? tree, tree, base, limitMinutes, usedMinutes: usedMinutes(), picks: [], runs: [], chosen: {}, loads: [], ...o } });
  if (!changed.length) {
    log(`no changed lines in non-test TypeScript under engine/, instances/, web/ or supabase/functions/ since ${base} (lines inside import.meta.glob(...) calls do not count)`);
    return planned({});
  }

  /* The sample: the mutants the instrumenter places on the changed ranges, one pick on each line. */
  const listed = await enumerateMutants(changed, read);
  if ('problem' in listed) return fail(listed.problem);
  const picks = sampleMutants(listed.candidates, read);
  const picksOf = (file) => picks.filter((c) => c.file === file);
  if (!picks.length) {
    for (const c of changed) log(`  ${c.file}: 0 sampled (no mutant to pick on its changed lines, so no test is asked for and nothing is run)`);
    log('  no changed file has a pick: nothing to run');
    return planned({});
  }

  const gitFiles = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const testFiles = gitFiles.stdout.split('\0').filter((f) => /\.test\.tsx?$/.test(f) && /^(?:engine|instances|web|supabase\/functions|e2e|tools)\//.test(f));
  const prTests = changedTests(diff.stdout).filter((f) => read(f) != null);

  /** the picks the node run was to test that run only as their file loads, so it was not given them */
  const nodeStatic = [];
  const byRunner = { vitest: { picked: [], tests: new Set() }, node: { picked: [], tests: new Set() } };
  /* The tests each file has (`testsFor`) decide which runs it is in; the budget then chooses among them, for each runner. */
  const found = [];
  for (const c of changed) {
    const mine = picksOf(c.file);
    if (!mine.length) { log(`  ${c.file}: 0 sampled (no mutant to pick on its changed lines; no test is asked for, nothing is run)`); continue; }
    const r = testsFor(c.file, testFiles, read, prTests);
    if (r.vitest.length) byRunner.vitest.picked.push(...mine);
    /* The node run has no ignoreStatic, so a pick that runs only as its file loads is left out of it and read as static
       from it (`runsOnlyAsItLoads`, #2013): instrumented, a flag registry's line fails a test that reads it as written. */
    let node = false;
    if (r.node.length || !r.vitest.length) {
      const source = read(c.file);
      const loads = mine.filter((p) => runsOnlyAsItLoads(source, p));
      nodeStatic.push(...loads);
      const tested = mine.filter((p) => !loads.includes(p));
      byRunner.node.picked.push(...tested);
      node = tested.length > 0;
    }
    found.push({ file: c.file, mine, r, node });
  }
  const chosenBy = {};
  for (const k of ['vitest', 'node']) {
    const lists = found.filter((f) => (k === 'node' ? f.node : f.r.vitest.length)).map((f) => ({ file: f.file, tests: f.r[k] }));
    const got = budgetTests(lists, prTests, testBudget[k]);
    chosenBy[k] = new Map(got.map((g) => [g.file, g.tests]));
    for (const g of got) for (const t of g.tests) byRunner[k].tests.add(t);
  }
  for (const f of found) {
    const n = (k) => `${chosenBy[k].get(f.file)?.length ?? 0} of ${f.r[k].length}`;
    const loads = nodeStatic.filter((c) => c.file === f.file).length;
    const left = loads ? `; ${loads} pick(s) that run only as the file loads left out of the node run` : '';
    /* A file whose every node pick runs only as it loads asks the node run for no test: its node tests are not budgeted out. */
    if (!f.node && loads) log(`  ${f.file}: ${f.mine.length} sampled; ${n('vitest')} vitest file(s) chosen within the budget, no node test file asked for${left}`);
    else log(`  ${f.file}: ${f.mine.length} sampled; ${n('vitest')} vitest file(s), ${n('node')} node test file(s) chosen within the budget${left}`);
  }
  for (const k of ['vitest', 'node']) {
    const all = new Set(found.filter((f) => (k === 'node' ? f.node : true)).flatMap((f) => f.r[k]));
    if (byRunner[k].tests.size < all.size) log(`budget: ${byRunner[k].tests.size} of ${all.size} ${k} test file(s) run (${k.toUpperCase()}_TEST_BUDGET)`);
  }
  /* The vitest run is split into groups of test files, each group a run of its own over all of the picked vitest files. */
  const vitestTests = [...byRunner.vitest.tests].sort();
  const count = (t) => testCount(read(t));
  /* Each file weighs its run time, timed here by one vitest run of the chosen files (#2087). A count leaves out how slow
     a file's tests are: one that renders the whole Frame runs a hundred times as long a test as one that does not. A
     table of times kept in the repository would drift, and the PR that makes a file slower is the one it would weigh
     wrong, so the files are timed as they stand. No timing where each file has a group of its own. */
  let weigh = count;
  let timed = false;
  if (vitestTests.length > Math.max(1, Number.isNaN(workers) ? 1 : Math.floor(workers))) await withScratch(async (scratch) => {
    const minutes = Math.min(TIMING_LIMIT_MINUTES, Math.max(0, limitMinutes - usedMinutes()));
    const out = path.join(scratch, 'vitest-times.json');
    const t0 = Date.now();
    /* vitest reads each file as a filter on paths, so `x.test.ts` also runs `x.test.tsx`: such a file costs its time here
       and weighs nothing, since only the chosen files are weighed. A failed test still leaves its file's time. */
    const r = minutes > 0 ? await run(process.execPath, [vitestTimer, 'run', '--reporter=json', `--outputFile=${out}`, ...vitestTests], root, VITEST_ENV, minutes * 60_000) : null;
    let times = new Map();
    try { times = fileTimes(JSON.parse(fs.readFileSync(out, 'utf8')), fs.realpathSync(root)); } catch { /* no report: weighed by count below */ }
    const got = vitestTests.filter((t) => times.has(t)).length;
    const took = ((Date.now() - t0) / 1000).toFixed(1);
    if (got) {
      weigh = timeWeights(vitestTests, times, count);
      timed = true;
      log(`timing: ${got} vitest test file(s) timed in ${took} s${got < vitestTests.length ? `; ${vitestTests.length - got} not timed weigh their test count times the mean time per test` : ''}`);
    } else {
      const why = !r ? 'no minutes left' : r.error ? r.error.message : `exit ${r.status ?? r.signal}, no times`;
      log(`timing: no vitest test file timed in ${took} s (${why}); the groups are weighed by each file's test count`);
    }
  });
  const groups = vitestGroups(vitestTests, workers, weigh);
  const shown = (t) => (timed ? `${(weigh(t) / 1000).toFixed(1)} s` : `${count(t)} test(s)`);
  groups.forEach((g, i) => log(`  vitest ${i + 1}/${groups.length}: ${g.map((t) => `${t} (${shown(t)})`).join(', ')}`));
  /* A node run, if there is one, takes a process of the pool and runs beside the groups: they share the rest. */
  const hasNode = byRunner.node.picked.length > 0;
  const share = Math.max(1, Math.floor((testProcesses(cores, memoryBytes) - (hasNode ? 1 : 0)) / Math.max(1, groups.length)));
  /* Which picks go in which run, with the tests of that run: `vitest-1` ... `vitest-<n>` (each with every picked vitest file) and `node`. */
  const ids = (list) => { const s = new Set(list); return picks.filter((c) => s.has(c)).map(pickId); };
  const runs = groups.map((g, i) => ({ name: `vitest-${i + 1}`, label: `vitest ${i + 1}/${groups.length}`, runner: /** @type {const} */ ('vitest'), picked: ids(byRunner.vitest.picked), tests: g, concurrency: share }));
  if (hasNode) runs.push(/** @type {any} */ ({ name: 'node', label: 'node', runner: 'node', picked: ids(byRunner.node.picked), tests: [...byRunner.node.tests].sort() }));
  return planned({ picks, runs, chosen: Object.fromEntries(chosenBy.vitest), loads: ids(nodeStatic) });
}

/**
 * One run of a plan: Stryker on the run's picks against its tests, for the `left` minutes of the check's limit. Never
 * rejects: a run whose body throws (a file that cannot be written) is that run's problem, since groups that share a
 * machine run at once and the check must see every one of them end before it removes the scratch directory they work in.
 * @param {import('./mutation-judge.mjs').Plan} plan
 * @param {import('./mutation-judge.mjs').Run} planned
 * @param {{ root: string, scratch: string, stryker: string, left: number, concurrency?: number, log: (line: string) => void }} o
 * @returns {Promise<import('./mutation-judge.mjs').RunResult>}
 */
async function runPlanned(plan, { name, label, runner, picked, tests }, { root, scratch, stryker: strykerBin, left, concurrency, log }) {
  const { limitMinutes } = plan;
  try {
    if (left <= 0) return { problem: `stryker (${label}) was not started: the check had used its limit of ${limitMinutes} minutes (limitMinutes); its picks are untested: split the PR along its plan's tasks` };
    const mine = new Set(picked);
    const picks = plan.picks.filter((c) => mine.has(pickId(c)));
    const mutate = picks.map(sampleEntry);
    const cfg = strykerConfig({ runner, mutate, tests, scratch, name, dryRunTimeoutMinutes: left, concurrency });
    const sampleFile = path.join(scratch, `${name}.sample.json`);
    fs.writeFileSync(sampleFile, JSON.stringify(picks.map(babelPick)));
    const cfgPath = path.join(scratch, `${name}.conf.json`);
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
    log(`  stryker (${label}): ${mutate.join(' ')}`);
    const r = await run(process.execPath, [strykerBin, 'run', cfgPath], root, { STRYKER_SAMPLE_FILE: sampleFile, ...(runner === 'vitest' ? VITEST_ENV : {}) }, left * 60_000);
    const out = cfg.jsonReporter.fileName;
    const text = `${r.stdout}\n${r.stderr}`;
    const limited = (r.error && /^killed after/.test(r.error.message)) || /Initial test run timed out/.test(text);
    if (limited && !fs.existsSync(out)) return { problem: `stryker (${label}) ran past the limit of ${limitMinutes} minutes (limitMinutes), counted from the start of the check, and was ended; its picks are untested: split the PR along its plan's tasks (--limit-minutes N runs it locally with a higher limit)` };
    if (!fs.existsSync(out)) return { problem: `stryker (${label}) left no report (${r.error ? r.error.message : `exit ${r.status ?? r.signal}`}): ${why(r)}` };
    let report;
    try { report = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { return { problem: `stryker (${label}) left an unreadable report: ${e.message}` }; }
    /* Every placed mutant of a pick's node is read, keyed by id and replacement (`>=` to `<` and to `>` share an id); a pick's sibling (another mutator, or another replacement, on its node) is not a pick and is dropped. An Ignored mutant is not placed, except one `ignoreStatic` ignored as static (`STATIC`): code that runs only as its file loads. */
    const listed = new Map();
    for (const [file, x] of Object.entries(report.files ?? {})) {
      for (const m of x.mutants ?? []) {
        const key = pickKey({ file, line: m.location.start.line, column: m.location.start.column, mutatorName: m.mutatorName, replacement: m.replacement });
        if (m.status === 'Ignored' && m.static === true) listed.set(key, STATIC);
        else if (m.status !== 'Ignored') listed.set(key, m.status);
      }
    }
    return { listed };
  } catch (e) { return { problem: `stryker (${label}): ${e.message}` }; }
}

/**
 * One group of a planned check, on a machine of its own (#2462): the run `name` of the plan in `planFile`, its result written
 * to `out` for tools/mutation-judge.mjs. The picks are the plan's and are not chosen again, so the commit checked out must be
 * the one the plan was made on, and `head` the plan's. The run has the check's limit less the minutes the plan used: a
 * machine of its own raises no cap. A run with a problem writes it and is not ok, so its job fails; a refusal before the run
 * writes nothing, and removes what was at `out`. A survivor is no failure here: whether another group kills it is the judge's to say.
 *
 * It runs about one test process a core (`defaultConcurrency`; fewer where the memory holds fewer), not the pool's several: the pool is shared by groups whose
 * first runs overlap, while here the first run has the machine to itself, and mutants run four to a core after it would
 * each take several times as long as that run timed them. Stryker ends such a mutant as a `Timeout`, which reads as a kill.
 * @param {{ planFile: string, name: string, head: string, out: string, root?: string, stryker?: string, cores?: number, memoryBytes?: number, log?: (line: string) => void }} o
 * @returns {Promise<{ ok: boolean }>}
 */
export async function runGroup({ planFile, name, head, out, root = ROOT, stryker: strykerBin = stryker, cores = os.availableParallelism(), memoryBytes = os.totalmem(), log = console.log }) {
  const startedAt = Date.now();
  fs.rmSync(out, { force: true });
  const fail = (problem) => { log(`  PROBLEM   ${problem}`); return { ok: false }; };
  const got = readPlan(planFile, head);
  if ('problem' in got) return fail(got.problem);
  const { plan } = got;
  const planned = plan.runs.find((r) => r.name === name);
  if (!planned) return fail(`the plan has no run ${JSON.stringify(name)}: it has ${plan.runs.map((r) => r.name).join(', ') || 'none'}`);
  const tree = checkedOut(root);
  if (tree !== plan.tree) return fail(`the plan was made on ${plan.tree}, and ${tree} is checked out: its picks are not this tree's`);
  const left = plan.limitMinutes - plan.usedMinutes - (Date.now() - startedAt) / 60_000;
  log(`limit: ${plan.limitMinutes} minutes, ${plan.usedMinutes.toFixed(1)} used by the plan`);
  log(`  ${planned.label}: ${planned.tests.join(', ') || 'no test file'}`);
  const concurrency = Math.min(testProcesses(cores, memoryBytes), defaultConcurrency(cores));
  const r = await withScratch((scratch) => {
    writeVitestConfig(scratch);
    return runPlanned(plan, planned, { root, scratch, stryker: strykerBin, left: Math.max(0, left), concurrency, log });
  });
  const took = `in ${((Date.now() - startedAt) / 60_000).toFixed(1)} minutes`;
  fs.writeFileSync(out, JSON.stringify({ version: 1, plan: plan.id, head, run: name, ...('problem' in r ? r : { listed: [...r.listed] }) }));
  if ('problem' in r) return fail(`${r.problem} (${took})`);
  log(`  stryker (${planned.label}) ended ${took}: ${planned.picked.length} pick(s)`);
  return { ok: true };
}

/**
 * The check, whole, in one process: `planCheck`, then every run at once on this machine, then `judge`. Returns { ok, survivors: [{ key, answer }], stale, problems, sample, static, untested }; `log` receives each line. `sample` is each pick's
 * id, `path:line:column mutatorName`, sorted; `static` is the id of each static pick, sorted; `untested` is the id of each pick whose every run ended with a problem of its own, sorted. `limitMinutes` is the cap on the whole check (given, it wins; else the description's `descriptionLimit`), counted from the
 * call; `stryker` is the script that runs Stryker (a test's stand-in); `vitest` is the script that times the vitest files (a test's stand-in); `workers` bounds the number of vitest groups;
 * `cores` and `memoryBytes` are the pool's inputs. `head` is the commit the result is for (default `git rev-parse HEAD` in
 * `root`); `survivorsOut` is a path that, when the check ends with no problem, gets `{ version: 1, head, sample, survivors }`
 * (every survivor's id, answered or not, sorted; a static pick is in `sample` and not in `survivors`) for tools/mutation-answers.mjs's `recheck`; with a problem nothing is written.
 * @param {{
 *   base: string, answersText?: string, root?: string, log?: (line: string) => void, limitMinutes?: number,
 *   stryker?: string, vitest?: string, workers?: number, cores?: number, memoryBytes?: number, head?: string, survivorsOut?: string,
 *   testBudget?: Partial<{ vitest: number, node: number }>,
 * }} o
 */
export async function checkMutants({ root = ROOT, log = console.log, survivorsOut = null, stryker: strykerBin = stryker, ...o }) {
  const startedAt = Date.now();
  const made = await planCheck({ root, log, ...o });
  if ('problems' in made) return { ok: false, survivors: [], stale: [], problems: made.problems, sample: [], static: [], untested: [] };
  const { plan, given } = made;
  if (!plan.picks.length) {
    const stale = [...given].map(([k, r]) => `${k}: ${r}`);
    for (const s of stale) log(`  stale     ${s}  (names no survivor)`);
    return { ok: true, survivors: [], stale, problems: [], sample: [], static: [], untested: [] };
  }
  /* Every run starts together, the node run beside the vitest groups. `runPlanned` never rejects, so every run, node's included, has ended (its group killed) before the scratch directory goes. */
  const results = await withScratch((scratch) => {
    writeVitestConfig(scratch);
    return Promise.all(plan.runs.map((r) => runPlanned(plan, r, { root, scratch, stryker: strykerBin, left: Math.max(0, plan.limitMinutes - (Date.now() - startedAt) / 60_000), concurrency: r.concurrency, log })));
  });
  const r = judge(plan, new Map(plan.runs.map((x, i) => [x.name, results[i]])), given, log);
  if (survivorsOut) saveSurvivors(survivorsOut, plan.head, r);
  return r;
}

const USAGE = `usage: node tools/check-mutants.mjs --base <ref> [--answers <file>] [--limit-minutes <n>] [--head <sha>] [--survivors-out <file> | --plan-out <file>]
       node tools/check-mutants.mjs --run <name> --plan <file> --head <sha> --result-out <file>`;

/**
 * The whole check (`--base <ref>`), its plan alone (`--base <ref> --plan-out <file>`), or one run of a plan (`--run <name>
 * --plan <file> --head <sha> --result-out <file>`).
 */
export function parseArgs(argv) {
  /** @type {Record<string, string | null>} */
  const o = { base: null, answers: null, head: null, 'survivors-out': null, 'plan-out': null, run: null, plan: null, 'result-out': null, 'limit-minutes': null };
  let limitMinutes = CHECK_LIMIT_MINUTES;
  let limitGiven = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const name = Object.keys(o).find((n) => a === `--${n}` || a.startsWith(`--${n}=`));
    if (!name) throw new Error(`unknown argument ${a}`);
    const v = a === `--${name}` ? (argv[++i] ?? null) : a.slice(name.length + 3);
    if (name === 'limit-minutes') {
      if (typeof v !== 'string' || !/^\d+(?:\.\d+)?$/.test(v)) throw new Error(`--limit-minutes takes a number of minutes (got ${JSON.stringify(v)})`);
      limitMinutes = Number(v);
      limitGiven = true;
    }
    o[name] = v;
  }
  if (o.run !== null || o.plan !== null || o['result-out'] !== null) {
    if (!o.run || !o.plan || !o.head || !o['result-out'] || o.base !== null || o.answers !== null || limitGiven || o['survivors-out'] !== null || o['plan-out'] !== null) throw new Error(USAGE);
  } else if (!o.base || (o['plan-out'] !== null && o['survivors-out'] !== null)) throw new Error(USAGE);
  return { base: o.base, answersFile: o.answers, limitMinutes, limitGiven, head: o.head, survivorsOut: o['survivors-out'], planOut: o['plan-out'], run: o.run, plan: o.plan, resultOut: o['result-out'] };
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
  const root = process.cwd();
  if (args.run) process.exit((await runGroup({ planFile: args.plan, name: args.run, head: args.head, out: args.resultOut, root })).ok ? 0 : 1);
  const o = { base: args.base, answersText, root, ...(args.limitGiven ? { limitMinutes: args.limitMinutes } : {}), ...(args.head ? { head: args.head } : {}) };
  if (args.planOut) {
    fs.rmSync(args.planOut, { force: true });
    const made = await planCheck(o);
    if ('problems' in made) process.exit(1);
    fs.writeFileSync(args.planOut, JSON.stringify(made.plan));
    process.exit(0);
  }
  const r = await checkMutants({ ...o, ...(args.survivorsOut ? { survivorsOut: args.survivorsOut } : {}) });
  process.exit(r.ok ? 0 : 1);
}
