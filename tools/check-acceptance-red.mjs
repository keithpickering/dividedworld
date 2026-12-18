/**
 * Guard: a plan's acceptance tests are red on the base they were written against, and only the tests that say
 * `[holds]` are not.
 *
 *   node tools/check-acceptance-red.mjs --base <ref> <pack>...          (pack: docs/plans/<date>-<slug>-acceptance)
 *   node tools/check-acceptance-red.mjs --base <ref> <pack>:<id>[,<id>]...   (only those tasks of the pack: one PR of a plan)
 *   node tools/check-acceptance-red.mjs --base <ref> --typecheck=<npm script | none> <pack>...
 *   node tools/check-acceptance-red.mjs --base <ref> --amended <pack>...   (a pack a PR lays: its tests as amended)
 *
 * "Built means the plan's tests pass" (design docs/plans/2026-12-09-acceptance-tests-design.md, section 5). A test
 * written before its code proves nothing until it has been seen to fail, and a test that already passes on the base
 * would pass whatever the build does. So this check makes a scratch worktree of `<ref>` (`git worktree add --detach`
 * in os.tmpdir(), the repository's node_modules symlinked in), lays each pack there (layPack, so the stubs the pack
 * carries are there too), runs the type check there (`npm run typecheck`; a type error fails the run, by file), and
 * runs every acceptance test file with its own runner, reading a machine-readable report:
 *
 *   *.acceptance.test.ts    node --test, the junit reporter (and the spec reporter beside it, for the reason a file
 *                           that never loaded gives, which junit leaves out)
 *   *.acceptance.test.tsx   vitest run <file> --reporter=json
 *   e2e/*.acceptance.spec.ts  node tools/test-e2e.mjs <file> --reporter=json, Playwright's report at
 *                           PLAYWRIGHT_JSON_OUTPUT_NAME
 *   supabase/tests/*.acceptance.sql  node tools/test-sql.mjs <name> --report=<file>; the file is one case, and
 *                           `NNNN-*.holds.acceptance.sql` marks it `[holds]`
 *
 * Each case becomes { file, name, outcome: 'passed' | 'failed' | 'timedOut', error } and `judge` decides. A case is
 * red when it failed with an error that is not one of NOT_RED: a missing module or export, a syntax error,
 * `function … does not exist`, `relation … does not exist`, a timeout. Those are what a stub is there to prevent, so
 * a test that fails on one has not yet been seen to fail on the behavior it is about. The run fails unless every
 * case without `[holds]` is red and every `[holds]` case passed. A file whose runner leaves no report is every case
 * of the file not red, with the reason (a crash proves nothing). The worktree is removed in a `finally`, whatever
 * happens.
 *
 * `--amended` is for a pack a PR lays, where the tests are held to their newest amendment (tools/check-acceptance.mjs),
 * not to the pack's original files. The stubs' patches are laid with a 3-way apply where main has moved their context. Each test is laid as its newest amendment, found by the pairing check-acceptance
 * uses (`amendmentsOf`), and a test whose newest amendment is empty is not laid, so its cases are not judged. A `[holds]`
 * case that main broke after the pack was written can only be answered by an amendment, and without the flag this check
 * would fail it on the original text. The judgment is unchanged: an amended case without `[holds]` must still be red on
 * the base, so an amendment cannot make a weak test pass quietly. A planned pack is proved as written, without the flag.
 *
 * `--amended` also brings the tests of OTHER packs (those this run does not lay) that are already laid on the base to
 * the state the head holds them in (layOthersAmended), where the type check rejects them there: their newest amendment is
 * laid over them, or they are deleted where it is empty, and the type check runs again. Their cases are not judged. A stub of the pack being laid can change a type that an earlier
 * pack's laid test uses (a `summary` that may now be a function), and the head's amendment of that test is how it reads
 * now; without this the base's old text fails the type check for a reason the head has already answered.
 *
 * A pack argument may name tasks, `<pack>:<id>[,<id>]` (what `acceptance.mjs select` prints for a laid pack): only those
 * tasks' entries are laid on the base and only their tests are judged. A plan's later PR lays its own tasks, and the tests
 * an earlier PR laid are already on the base, so they are neither laid again (layPack would refuse the existing target) nor
 * judged. A task id with no manifest entry is a problem naming it. A pack with no tasks is the whole pack.
 *
 * Outside the build (tools/build.mjs's OUTSIDE_THE_BUILD): it needs a base ref, Postgres and a browser. Its judgment
 * and its parsers, and one real run on a fixture pack, are driven red in the build by tools/test-acceptance-red.mjs.
 * `--typecheck` exists so that test can use a cheaper check than the repository's own (about a minute).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readPack, layPack } from './acceptance.mjs';
import { amendmentsOf } from './check-acceptance.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** One runner's limit; a run that outlasts it is killed and has no report, so every case of its file is not red. */
const RUN_TIMEOUT_MS = 15 * 60_000;

export const FILE_LEVEL = 'the file failed before any case ran';
export const NO_REPORT = 'the runner produced no report';

/** [pattern, what it is]: a failure on one of these has not been seen to fail on the behavior, so it is not red. */
/** @type {[RegExp, string][]} */
export const NOT_RED = [
  [/ERR_MODULE_NOT_FOUND|Cannot find module|Failed to resolve import|Failed to load url/i, 'a missing module'],
  [/does not provide an export named|is not exported|__vite_ssr_import_\d+__\.[\w$]+\)? is not a (?:function|constructor)/i, 'a missing export'],
  [/\bSyntaxError\b/, 'a syntax error'],
  [/function\b.*\bdoes not exist/is, 'a missing SQL function'],
  [/relation\b.*\bdoes not exist/is, 'a missing SQL relation'],
  [new RegExp(FILE_LEVEL), 'a file that never ran its cases'],
  [new RegExp(NO_REPORT), 'a runner that left no report'],
  [/^skipped:/, 'a case that did not run'],
];

const isHolds = (name) => /\[holds\]/.test(name);

/**
 * Judge cases against the rule: every case without `[holds]` red, every `[holds]` case passed.
 * Verdicts: 'green' (passed), 'red' (failed, and not on a NOT_RED error), 'not-red' (a timeout, or a NOT_RED error).
 * @param {{ file: string, name: string, outcome: 'passed' | 'failed' | 'timedOut', error?: string | null }[]} cases
 * @returns {{ ok: boolean, verdicts: { file: string, name: string, verdict: 'green' | 'red' | 'not-red', ok: boolean, why: string }[] }}
 */
export function judge(cases) {
  const verdicts = cases.map((c) => {
    const holds = isHolds(c.name);
    const error = c.error ?? '';
    /** @type {'green' | 'red' | 'not-red'} */
    let verdict;
    let detail = '';
    if (c.outcome === 'passed') verdict = 'green';
    else if (c.outcome === 'timedOut') {
      verdict = 'not-red';
      detail = `timed out${error ? `: ${error}` : ''}`;
    } else {
      const hit = NOT_RED.find(([re]) => re.test(error));
      if (hit) {
        verdict = 'not-red';
        detail = `${hit[1]}: ${error}`;
      } else {
        verdict = 'red';
        detail = error;
      }
    }
    const ok = holds ? verdict === 'green' : verdict === 'red';
    let why = detail;
    if (!ok) {
      if (holds) why = verdict === 'red' ? `a [holds] case fails on the base: ${detail}` : `a [holds] case did not pass on the base (${detail})`;
      else if (verdict === 'green') why = 'passes on the base, so it would pass whatever the build does: make it fail on the behavior, or mark it [holds] if it pins what already works';
      else why = `fails on ${detail}, not on the behavior it is about: add the stub it needs`;
    }
    return { file: c.file, name: c.name, verdict, ok, why };
  });
  return { ok: verdicts.every((v) => v.ok), verdicts };
}

/* ---- Report parsers: runner output to cases. ---- */

const ANSI = /\u001b\[[0-9;]*m/g;
const firstLine = (s) => String(s ?? '').replace(ANSI, '').split('\n').find((l) => l.trim())?.trim() ?? '';
/** @typedef {{ file: string, name: string, outcome: 'passed' | 'failed' | 'timedOut', error?: string | null }} Case */
/** @param {string} file @param {string} why @returns {Case} */
const fileLevel = (file, why) => ({ file, name: file, outcome: 'failed', error: `${FILE_LEVEL}: ${why}` });
/** @param {string} file @param {string} why @returns {Case} */
export const noReport = (file, why) => ({ file, name: file, outcome: 'failed', error: `${NO_REPORT}: ${why}` });

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])]));

/**
 * node --test's junit report: a `<testcase>` a case, inside the `<testsuite>`s of its describe blocks. A file that
 * fails to load is one case named for the file's path, whose junit carries no reason ("test failed"), so `specText`,
 * the spec reporter's output of the same run, supplies the first `…Error` line it printed.
 * @param {string} xml
 * @param {string} file the test file, relative to the run's directory
 * @param {string} [specText]
 * @returns {Case[]}
 */
export function parseJunit(xml, file, specText = '') {
  /** @type {{ name: string, suites: string[], failure: { type: string, message: string } | null, skipped: boolean }[]} */
  const cases = [];
  const suites = [];
  let cur = null;
  /* An attribute's quoted value may hold a `>` (node writes it unescaped), so the tag ends at the first `>` outside quotes. */
  const TAG = /<(\/?)(testsuite|testcase|failure|error|skipped)\b((?:[^>"]|"[^"]*")*?)(\/?)>/g;
  for (const m of xml.matchAll(TAG)) {
    const [, close, tag, rest, self] = m;
    if (tag === 'testsuite') {
      if (close) suites.pop();
      else if (!self) suites.push(attrs(rest).name ?? '');
      continue;
    }
    if (tag === 'testcase') {
      if (close) {
        if (cur) cases.push(cur);
        cur = null;
      } else {
        const a = attrs(rest);
        cur = { name: a.name ?? '', suites: [...suites], failure: a.failure !== undefined ? { type: '', message: a.failure } : null, skipped: false };
        if (self) {
          cases.push(cur);
          cur = null;
        }
      }
      continue;
    }
    if (!cur || close) continue;
    if (tag === 'skipped') cur.skipped = true;
    else cur.failure = { type: attrs(rest).type ?? '', message: attrs(rest).message ?? cur.failure?.message ?? '' };
  }
  const reason = firstLine((specText.match(/^\w*Error\b.*$/m) ?? [''])[0]);
  return cases.map(/** @returns {Case} */ (c) => {
    const isFile = c.name === file || c.name.endsWith(`/${file}`);
    if (isFile) return c.failure ? fileLevel(file, reason || firstLine(c.failure.message)) : { file, name: file, outcome: 'passed', error: null };
    const name = [...c.suites, c.name].join(' > ');
    if (c.skipped) return { file, name, outcome: 'failed', error: 'skipped: the case did not run' };
    if (!c.failure) return { file, name, outcome: 'passed', error: null };
    const timed = c.failure.type === 'testTimeoutFailure';
    return { file, name, outcome: timed ? 'timedOut' : 'failed', error: firstLine(c.failure.message) };
  });
}

/**
 * vitest's `--reporter=json`: a case an assertionResult. A file that fails to load has none and a `message`
 * ("Failed to resolve import …"), which is one case named for the file.
 * @param {string} text
 * @param {string} file
 * @returns {Case[]}
 */
export function parseVitestJson(text, file) {
  const report = JSON.parse(text);
  /** @type {Case[]} */
  const cases = [];
  for (const r of report.testResults ?? []) {
    const results = r.assertionResults ?? [];
    if (!results.length) {
      if (r.status === 'failed' || r.message) cases.push(fileLevel(file, firstLine(r.message) || 'no case ran'));
      continue;
    }
    for (const a of results) {
      const name = a.fullName ?? [...(a.ancestorTitles ?? []), a.title].join(' ');
      if (a.status === 'passed') cases.push({ file, name, outcome: 'passed', error: null });
      else if (a.status === 'failed') {
        const message = firstLine((a.failureMessages ?? [])[0]);
        cases.push({ file, name, outcome: /timed out in \d+ms/i.test(message) ? 'timedOut' : 'failed', error: message });
      } else cases.push({ file, name, outcome: 'failed', error: 'skipped: the case did not run' });
    }
  }
  return cases;
}

/**
 * Playwright's json reporter: a case a spec in a (nested) suite, its outcome the last result's status. A file that
 * fails to load has no suite and an entry in the report's top-level `errors`, which is one case named for the file.
 * @param {string} text
 * @param {string} file
 * @returns {Case[]}
 */
export function parsePlaywrightJson(text, file) {
  const report = JSON.parse(text);
  /** @type {Case[]} */
  const cases = [];
  const walk = (suite, titles) => {
    const here = /\.spec\.[cm]?[jt]sx?$/.test(suite.title ?? '') || !suite.title ? titles : [...titles, suite.title];
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const name = [...here, spec.title].join(' > ');
        const last = (t.results ?? [])[(t.results ?? []).length - 1];
        const status = last?.status ?? t.status;
        const message = firstLine(last?.error?.message ?? last?.errors?.[0]?.message);
        if (status === 'passed') cases.push({ file, name, outcome: 'passed', error: null });
        else if (status === 'timedOut') cases.push({ file, name, outcome: 'timedOut', error: message });
        else if (status === 'skipped' || t.expectedStatus === 'skipped') cases.push({ file, name, outcome: 'failed', error: 'skipped: the case did not run' });
        else cases.push({ file, name, outcome: 'failed', error: message });
      }
    }
    for (const s of suite.suites ?? []) walk(s, here);
  };
  for (const s of report.suites ?? []) walk(s, []);
  for (const e of report.errors ?? []) cases.push(fileLevel(file, firstLine(e.message)));
  return cases;
}

/**
 * tools/test-sql.mjs's `--report` (`{ files: [{ name, outcome, error }] }`): a SQL acceptance file is one case, named
 * for the file, with `[holds]` appended when the file is `NNNN-*.holds.acceptance.sql`.
 * @param {string} text
 * @param {string} file
 * @returns {Case[]}
 */
export function parseSqlReport(text, file) {
  const report = JSON.parse(text);
  const base = path.posix.basename(file);
  const name = /\.holds\.acceptance\.sql$/.test(base) ? `${base} [holds]` : base;
  const entry = (report.files ?? []).find((f) => f.name === base);
  if (!entry) return [noReport(file, `the SQL report lists no file named ${base}`)];
  if (entry.outcome === 'passed') return [{ file, name, outcome: 'passed', error: null }];
  const error = entry.error ?? '';
  return [{ file, name, outcome: /did not finish within|was killed/.test(error) ? 'timedOut' : 'failed', error }];
}

/* ---- The run. ---- */

/** Children in flight, each the leader of its own process group, so a signal or a timeout reaches what they started too. */
const live = new Set();
const killGroup = (child, signal = 'SIGKILL') => {
  try { process.kill(-child.pid, signal); } catch { /* already gone */ }
};
/** Cleanups to run if the process is signalled: the worktree's removal. */
const cleanups = new Set();

/** Run a command to its end; the result is spawnSync's shape. A run past `timeout` has its whole group killed. */
const run = (cmd, args, cwd, env = {}, timeout = RUN_TIMEOUT_MS) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    live.add(child);
    let stdout = '';
    let stderr = '';
    let error = null;
    child.stdout.setEncoding('utf8').on('data', (d) => { if (stdout.length < 64 * 1024 * 1024) stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { if (stderr.length < 64 * 1024 * 1024) stderr += d; });
    const timer = setTimeout(() => { error = new Error(`killed after ${timeout / 1000} s`); killGroup(child); }, timeout);
    child.on('error', (e) => { error = e; });
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      live.delete(child);
      killGroup(child); // whatever the child left behind in its group
      resolve({ status, signal, stdout, stderr, error });
    });
  });

/** Leave on a signal: kill every group, run the cleanups, exit with the conventional status. */
export function leave(code) {
  for (const child of live) killGroup(child);
  for (const fn of [...cleanups]) { try { fn(); } catch { /* best effort */ } }
  process.exit(code);
}

const tail = (r) => firstLine(`${r.error ? `${r.error.message}\n` : ''}${r.stderr ?? ''}`.trim().split('\n').slice(-1)[0]) || `exit ${r.status ?? r.signal}`;

/** The runner of an acceptance test file, by its name. */
export function runnerOf(file) {
  if (/\.acceptance\.test\.ts$/.test(file)) return 'node';
  if (/\.acceptance\.test\.tsx$/.test(file)) return 'vitest';
  if (/^e2e\/.*\.acceptance\.spec\.ts$/.test(file)) return 'e2e';
  if (/^supabase\/tests\/\d{4}-.*\.acceptance\.sql$/.test(file)) return 'sql';
  throw new Error(`${file}: not an acceptance test name`);
}

/** Run one file with its runner in `wt`; its cases, or one not-red case if the runner left no report. */
async function runFile(file, wt, reports, n) {
  const kind = runnerOf(file);
  const out = path.join(reports, `${n}.${kind === 'node' ? 'xml' : 'json'}`);
  let r;
  let parse;
  if (kind === 'node') {
    const spec = path.join(reports, `${n}.spec.txt`);
    r = await run(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', '--test', '--test-reporter=junit', `--test-reporter-destination=${out}`, '--test-reporter=spec', `--test-reporter-destination=${spec}`, file], wt);
    parse = (text) => parseJunit(text, file, fs.existsSync(spec) ? fs.readFileSync(spec, 'utf8') : '');
  } else if (kind === 'vitest') {
    r = await run('npx', ['vitest', 'run', file, '--reporter=json', `--outputFile=${out}`], wt);
    parse = (text) => parseVitestJson(text, file);
  } else if (kind === 'e2e') {
    r = await run(process.execPath, ['tools/test-e2e.mjs', file, '--reporter=json'], wt, { PLAYWRIGHT_JSON_OUTPUT_NAME: out });
    parse = (text) => parsePlaywrightJson(text, file);
  } else {
    r = await run(process.execPath, ['tools/test-sql.mjs', path.posix.basename(file), `--report=${out}`], wt);
    parse = (text) => parseSqlReport(text, file);
  }
  if (!fs.existsSync(out)) return [noReport(file, tail(r))];
  try {
    const cases = parse(fs.readFileSync(out, 'utf8'));
    return cases.length ? cases : [noReport(file, 'the report holds no case')];
  } catch (e) {
    return [noReport(file, `the report is unreadable (${e.message})`)];
  }
}

/** The type errors of a tsc run, by file: `{ file, count, first }`. */
export function typeErrorsByFile(output) {
  const by = new Map();
  for (const line of output.split('\n')) {
    const m = /^(\S[^(]*?)\(\d+,\d+\): error TS\d+/.exec(line) ?? /^(\S+?):\d+:\d+ - error TS\d+/.exec(line);
    if (!m) continue;
    const at = by.get(m[1]) ?? { file: m[1], count: 0, first: line.trim() };
    at.count++;
    by.set(m[1], at);
  }
  return [...by.values()];
}

/**
 * The check. `typecheck` is the command run in the worktree after the packs are laid (an array: command, then args),
 * or null for none. `amended` lays each test as its newest amendment (layAmended). A pack is a directory (the whole pack) or
 * `{ dir, tasks }` (`tasks` null for the whole pack). Returns { ok, verdicts, problems }; `log` receives each line.
 * @param {{ base: string, packs: (string | { dir: string, tasks: string[] | null })[], typecheck?: string[] | null, amended?: boolean, root?: string, log?: (line: string) => void }} o
 */
export async function checkRed({ base, packs: given, typecheck = ['npm', 'run', 'typecheck'], amended = false, root = ROOT, log = console.log }) {
  const problems = [];
  const tests = [];
  const packs = given.map((p) => (typeof p === 'string' ? { dir: p, tasks: null } : p));
  for (const { dir, tasks } of packs) {
    const manifest = readPack(dir, root);
    for (const t of tasks ?? []) if (!manifest.files.some((e) => e.task === t)) problems.push(`${dir}: task ${t} has no entry in the manifest`);
    for (const e of manifest.files) if (e.kind === 'test' && (!tasks || tasks.includes(e.task)) && !tests.includes(e.target)) tests.push(e.target);
  }
  if (problems.length) return { ok: false, verdicts: [], problems };
  if (!tests.length) return { ok: false, verdicts: [], problems: ['the packs lay no acceptance test, so nothing is proven red'] };

  /* The base is resolved first, to a commit, so that a name that starts with `-` is never an option to git. */
  const rev = spawnSync('git', ['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`], { cwd: root, encoding: 'utf8' });
  if (rev.status !== 0 || !rev.stdout.trim()) return { ok: false, verdicts: [], problems: [`--base ${JSON.stringify(base)} is not a commit of this repository`] };
  const commit = rev.stdout.trim();

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'acceptance-red-'));
  const wt = path.join(scratch, 'tree');
  let added = false;
  const cleanup = () => {
    if (added) spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: root });
    spawnSync('git', ['worktree', 'prune'], { cwd: root });
    fs.rmSync(scratch, { recursive: true, force: true });
  };
  cleanups.add(cleanup);
  try {
    const add = spawnSync('git', ['worktree', 'add', '--detach', wt, commit], { cwd: root, encoding: 'utf8' });
    if (add.status !== 0) return { ok: false, verdicts: [], problems: [`git worktree add ${base} failed: ${firstLine(add.stderr)}`] };
    added = true;
    linkModules(root, wt);
    for (const { dir, tasks } of packs) {
      const laid = amended ? layAmended(dir, wt, root, tasks) : layPack(dir, wt, root, tasks ? { tasks } : {});
      for (const t of laid) log(`  laid  ${t}`);
      if (amended) for (const e of readPack(dir, root).files) if (e.kind === 'test' && (!tasks || tasks.includes(e.task)) && !laid.includes(e.target)) log(`  removed by amendment  ${e.target}`);
    }
    if (typecheck) {
      let tc = await run(typecheck[0], typecheck.slice(1), wt);
      /* A laid test of another pack, or of another task of a pack laid for some tasks, that the head amends and the type check rejects on the base, is laid as the head holds it, and checked again. */
      if (tc.status !== 0 && amended) {
        const failing = new Set(typeErrorsByFile(`${tc.stdout ?? ''}\n${tc.stderr ?? ''}`).map((f) => f.file));
        const { laid, removed } = layOthersAmended(packs, wt, root, failing);
        for (const t of laid) log(`  laid as amended (other pack)  ${t}`);
        for (const t of removed) log(`  removed by amendment (other pack)  ${t}`);
        if (laid.length || removed.length) tc = await run(typecheck[0], typecheck.slice(1), wt);
      }
      if (tc.status !== 0) {
        const byFile = typeErrorsByFile(`${tc.stdout ?? ''}\n${tc.stderr ?? ''}`);
        if (byFile.length) for (const f of byFile) problems.push(`type error in ${f.file} (${f.count}): ${f.first}`);
        else problems.push(`${typecheck.join(' ')} failed (${tail(tc)})`);
        return { ok: false, verdicts: [], problems };
      }
    }
    const reports = path.join(scratch, 'reports');
    fs.mkdirSync(reports);
    /** @type {Case[]} */
    const cases = [];
    /* An empty newest amendment removed a test (layAmended), so it is not there to run. */
    const present = tests.filter((file) => fs.existsSync(path.join(wt, file)));
    if (!present.length) return { ok: false, verdicts: [], problems: ['every test of the packs is removed by an empty amendment, so nothing is proven red'] };
    for (const [n, file] of present.entries()) cases.push(...(await runFile(file, wt, reports, n)));
    const { ok, verdicts } = judge(cases);
    for (const v of verdicts) log(`  ${v.ok ? 'PASS' : 'FAIL'}  ${v.verdict.padEnd(7)}  ${v.file} :: ${v.name}${v.ok ? '' : `\n          ${v.why}`}`);
    return { ok, verdicts, problems };
  } catch (e) {
    problems.push(e.message);
    return { ok: false, verdicts: [], problems };
  } finally {
    cleanup();
    cleanups.delete(cleanup);
  }
}

/** Where the runners write their caches: they get a directory of their own in the worktree, never the repository's. */
export const CACHE_DIRS = ['.vite', '.vite-temp', '.vitest-cache'];

/**
 * The worktree's node_modules: a real directory, each top-level entry of the repository's symlinked in except the cache
 * directories, so a runner that writes a cache through it writes into the worktree and not into the repository.
 */
export function linkModules(root, wt) {
  const from = path.join(root, 'node_modules');
  const to = path.join(wt, 'node_modules');
  fs.mkdirSync(to);
  for (const name of fs.readdirSync(from)) {
    if (CACHE_DIRS.includes(name)) continue;
    fs.symlinkSync(path.join(from, name), path.join(to, name));
  }
}

/**
 * layPack with `{ threeWay: true }`, and then each test as its newest amendment where it has one (the pairing is check-acceptance's, so the text
 * laid here is the text that check holds a laid test to). An empty newest amendment removes the test: it is not laid, and
 * its cases are not judged. Returns the targets laid. The stub patches are 3-way applied where they do not apply strictly: main
 * may have changed a patched file near a hunk's context since the pack was written, and a patch that conflicts is a problem
 * naming it. A planned pack (no --amended) is laid by layPack as written, strictly. With `tasks`, only those tasks' entries are
 * laid (layPack's `opts.tasks`), and the targets returned are theirs; the other tasks' amendments are not touched.
 */
export function layAmended(pack, wt, root, tasks = null) {
  const manifest = readPack(pack, root);
  const tests = manifest.files.filter((e) => e.kind === 'test');
  const { byTarget, problems } = amendmentsOf(pack, tests, root);
  if (problems.length) throw new Error(`${pack}: ${problems.join('; ')}`);
  const laid = layPack(pack, wt, root, tasks ? { tasks } : { threeWay: true });
  return laid.filter((target) => {
    const ams = byTarget.get(target);
    if (!ams) return true;
    const newest = ams[ams.length - 1].file;
    const to = path.join(wt, target);
    if (fs.statSync(newest).size === 0) {
      fs.rmSync(to);
      return false;
    }
    fs.copyFileSync(newest, to);
    return true;
  });
}

/**
 * For `--amended`: bring the tests this run does not lay to the state the head holds them in: every test of a pack not
 * in `packs`, and of a pack laid for some tasks (`{ dir, tasks }`), its other tasks' tests, which an earlier PR laid. A test of
 * another pack that is already laid on the base (its target exists in `wt`) and has an amendment in the head is laid as
 * its newest amendment, or deleted when that is empty; a test not laid on the base is left alone (its pack is planned,
 * not laid), and so is one that already reads as the head holds it. With `only` (a set of targets) just those are laid:
 * checkRed lays a test only where the type check rejects it on the base, because an amendment may be written for the
 * types the build will leave (a `describe` it drops), which the pack's stubs do not yet have. Nothing here is judged: the cases belong to packs or tasks this
 * PR does not lay. Returns { laid, removed }, the targets changed.
 */
export function layOthersAmended(packs, wt, root, only = null) {
  /* A pack laid whole is skipped; a pack laid for some tasks still has its other tasks' tests, laid by an earlier PR. */
  const mine = new Map(packs.map((p) => (typeof p === 'string' ? { dir: p, tasks: null } : p)).map((p) => [path.resolve(root, p.dir), p.tasks]));
  const plans = path.join(root, 'docs/plans');
  const dirs = fs.existsSync(plans) ? fs.readdirSync(plans).filter((d) => d.endsWith('-acceptance')).sort() : [];
  const laid = [];
  const removed = [];
  for (const d of dirs) {
    const dir = path.join(plans, d);
    if ((mine.has(dir) && mine.get(dir) === null) || !fs.existsSync(path.join(dir, 'manifest.json'))) continue;
    const tests = readPack(dir, root).files.filter((e) => e.kind === 'test');
    const theirs = new Set(tests.filter((e) => mine.get(dir)?.includes(e.task)).map((e) => e.target));
    const { byTarget, problems } = amendmentsOf(dir, tests, root);
    if (problems.length) throw new Error(`${path.relative(root, dir)}: ${problems.join('; ')}`);
    for (const [target, ams] of byTarget) {
      if (theirs.has(target)) continue;
      const to = path.join(wt, target);
      if (!fs.existsSync(to) || (only && !only.has(target))) continue;
      const newest = ams[ams.length - 1].file;
      if (fs.statSync(newest).size === 0) {
        fs.rmSync(to);
        removed.push(target);
      } else if (!fs.readFileSync(to).equals(fs.readFileSync(newest))) {
        fs.copyFileSync(newest, to);
        laid.push(target);
      }
    }
  }
  return { laid, removed };
}

/** `--base <ref>`, `--typecheck=<script | none>`, `--amended`, the rest packs: `<pack>` or `<pack>:<id>[,<id>]`, each `{ dir, tasks }` (tasks null for a bare pack). */
export function parseArgs(argv, root = ROOT) {
  let base = null;
  let typecheck = ['npm', 'run', 'typecheck'];
  let amended = false;
  const packs = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--amended') amended = true;
    else if (a === '--base') base = argv[++i] ?? null;
    else if (a.startsWith('--base=')) base = a.slice(7);
    else if (a.startsWith('--typecheck=')) {
      const v = a.slice(12);
      if (v !== 'none') {
        const scripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts ?? {};
        if (!/^[\w:.-]+$/.test(v) || !Object.hasOwn(scripts, v)) throw new Error(`--typecheck=${v}: not "none" and not a script of package.json`);
      }
      typecheck = v === 'none' ? null : ['npm', 'run', v];
    } else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else {
      const at = a.lastIndexOf(':');
      if (at < 0) packs.push({ dir: a, tasks: null });
      else {
        const tasks = a.slice(at + 1).split(',');
        if (tasks.some((t) => !t)) throw new Error(`${a}: the task list after ":" must be ids separated by commas, none empty`);
        packs.push({ dir: a.slice(0, at), tasks });
      }
    }
  }
  if (!base || !packs.length) throw new Error('usage: node tools/check-acceptance-red.mjs --base <ref> [--typecheck=<npm script | none>] [--amended] <pack>[:<id>[,<id>]]...');
  return { base, packs, typecheck, amended };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  process.on('SIGINT', () => leave(130));
  process.on('SIGTERM', () => leave(143));
  const r = await checkRed(args);
  for (const p of r.problems) console.error(`  PROBLEM  ${p}`);
  const bad = r.verdicts.filter((v) => !v.ok).length;
  console.log(`\nacceptance red on ${args.base}: ${r.verdicts.length} case(s), ${bad} not as required${r.problems.length ? `, ${r.problems.length} problem(s)` : ''}`);
  process.exit(r.ok ? 0 : 1);
}
