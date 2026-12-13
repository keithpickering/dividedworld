/**
 * Tests for tools/check-mutants.mjs: the pure parts on literals (`changedLines`, `testsFor`, `survivors`,
 * `answers`), then the real check, Stryker included, on a scratch git repository that holds tools/fixtures/mutants/ on
 * changed lines: a base commit without the module and a head commit that adds it with one test.
 *
 *   weak test    leaves a survivor (the boundary of `age >= 18` is never tried): red, naming `path:line mutator`
 *   same, answered in an answers file: green
 *   strong test  kills it: green with no answers
 *
 * The scratch repository lives in os.tmpdir() and is removed in a finally.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import * as cm from './check-mutants.mjs';
import { PlanWriter } from './stryker-plan-reporter.mjs';
import { changedLines, testsFor, changedTests, survivors, answers, checkMutants, mutantCounts, globEscape, mutateEntry, VITEST_ENV, strykerConfig, estimateMinutes, defaultConcurrency, parseDryRun, parseArgs, planCostMs, MUTANT_OVERHEAD_MS, DRY_RUN_TIMEOUT_MINUTES, COUNT_TIMEOUT_MINUTES, globSpans, subtractRanges, dropGlobRanges, topFiles, ESTIMATE_LIMIT_MINUTES } from './check-mutants.mjs';

let pass = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
}
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const started = Date.now();


/* ---- .github/workflows/mutation.yml: the shape that keeps the job running on a description edit, safely ---- */
/** Every run step that uses `$(` or `<(` runs under pipefail: the workflow's or job's default shell, or `set -...pipefail` first. */
function pipefailProblems(doc) {
  const out = [];
  const dflt = (x) => x?.defaults?.run?.shell;
  for (const [name, j] of Object.entries(doc?.jobs ?? {})) {
    for (const s of Array.isArray(j?.steps) ? j.steps : []) {
      if (typeof s?.run !== 'string' || !/\$\(|<\(/.test(s.run)) continue;
      const shell = s.shell ?? dflt(j) ?? dflt(doc);
      const first = s.run.split('\n').find((l) => l.trim() && !l.trim().startsWith('#')) ?? '';
      if (!(/pipefail/.test(shell ?? '') || /^set\s+-\w*e\w*u?\w*\s*(-o\s+)?pipefail|^set\s+-[a-z]*o\s+pipefail/.test(first.trim()))) out.push(`job ${name}: a run step with $( or <( has no pipefail: ${first.trim()}`);
    }
  }
  return out;
}

/** Problems with the mutation workflow's text; [] when it is as it must be. */
function mutationWorkflowProblems(text) {
  const out = [];
  let doc;
  try { doc = parseYaml(text); } catch (e) { return [`does not parse: ${String(e.message).split('\n')[0]}`]; }
  out.push(...pipefailProblems(doc));
  if (![doc?.on?.pull_request?.types].flat().includes('edited')) out.push('pull_request types lack edited');
  const jobs = Object.values(doc?.jobs ?? {});
  for (const j of jobs) if (!/changes\.body/.test(String(j?.if))) out.push("the job's if does not reference changes.body, so a title-only edit would run it");
  if (!/changes\.body/.test(String(doc?.concurrency?.group))) out.push('the concurrency group does not reference changes.body, so a title-only edit can cancel a running job');
  for (const j of jobs) {
    if (!(typeof j?.['timeout-minutes'] === 'number' && j['timeout-minutes'] >= 70)) out.push(`timeout-minutes is ${JSON.stringify(j?.['timeout-minutes'])}, under Stryker's 60-minute run limit plus setup`);
    for (const s of Array.isArray(j?.steps) ? j.steps : []) {
      if (typeof s?.run !== 'string') continue;
      for (const line of s.run.split('\n')) {
        if (/github\.event\.pull_request\.body|\$\{\{[^}]*body/i.test(line)) out.push(`a run line interpolates the description: ${line.trim()}`);
      }
    }
  }
  return out;
}
const mutationYml = fs.readFileSync(path.join(here, '.github/workflows/mutation.yml'), 'utf8');
check('mutation.yml is as the plan holds it', mutationWorkflowProblems(mutationYml).length === 0, mutationWorkflowProblems(mutationYml).join('; '));
check('poison: dropping edited from mutation.yml fails the check', mutationWorkflowProblems(mutationYml.replace(', edited]', ']')).some((p) => /edited/.test(p)));
check('poison: the body interpolated into a run line fails the check', mutationWorkflowProblems(mutationYml.replace('printf \'%s\' "$BODY"', 'printf \'%s\' "${{ github.event.pull_request.body }}"')).some((p) => /interpolates/.test(p)));
check('poison: any ${{ }} naming body inside a run line fails the check', mutationWorkflowProblems(mutationYml.replace('printf \'%s\' "$BODY"', 'echo ${{ env.BODY }}')).some((p) => /interpolates/.test(p)));
check('poison: mutation.yml without pipefail fails the check', mutationWorkflowProblems(mutationYml.replace('bash -euo pipefail {0}', 'bash -e {0}')).some((p) => /pipefail/.test(p)));
check('poison: a job if without changes.body fails the check', mutationWorkflowProblems(mutationYml.replace(" && (github.event.action != 'edited' || github.event.changes.body != null)", '')).some((p) => /job's if/.test(p)));
check('poison: a concurrency group without changes.body fails the check', mutationWorkflowProblems(mutationYml.replace(/group: mutation-.*\n/, 'group: mutation-${{ github.ref }}\n')).some((p) => /concurrency/.test(p)));
check('poison: a timeout under 70 minutes in mutation.yml fails the check', mutationWorkflowProblems(mutationYml.replace('timeout-minutes: 75', 'timeout-minutes: 60')).some((p) => /timeout-minutes/.test(p)));

/* ---- changedLines ---- */
const hunk = (file, header, body = '+x') => `diff --git a/${file} b/${file}\nindex 1..2 100644\n--- a/${file}\n+++ b/${file}\n${header}\n${body}\n`;
const diff = [
  hunk('engine/rules/a.ts', '@@ -3,0 +4,2 @@ ctx', '+a\n+b') + '@@ -9 +11 @@\n-old\n+new\n' + '@@ -20,2 +22,0 @@\n-gone\n-gone',
  hunk('web/screen.tsx', '@@ -1 +1 @@'),
  hunk('engine/rules/a.test.ts', '@@ -1 +1 @@'),
  hunk('engine/ui/a.test.tsx', '@@ -1 +1 @@'),
  hunk('web/a.stories.tsx', '@@ -1 +1 @@'),
  hunk('engine/rules/a.acceptance.test.ts', '@@ -1 +1 @@'),
  hunk('web/b.acceptance.test.tsx', '@@ -1 +1 @@'),
  hunk('engine/README.md', '@@ -1 +1 @@'),
  hunk('tools/thing.ts', '@@ -1 +1 @@'),
  hunk('supabase/functions/f/index.ts', '@@ -0,0 +1,3 @@'),
  hunk('instances/x/cards/c.tsx', '@@ -1 +1 @@'),
  `diff --git a/engine/old.ts b/engine/old.ts\ndeleted file mode 100644\nindex 1..0\n--- a/engine/old.ts\n+++ /dev/null\n@@ -1,3 +0,0 @@\n-a\n`,
].join('');
const cl = changedLines(diff);
const byFile = Object.fromEntries(cl.map((c) => [c.file, c.ranges]));
check('changedLines keeps a changed engine line, as the added ranges of each hunk', JSON.stringify(byFile['engine/rules/a.ts']) === '[[4,5],[11,11]]', JSON.stringify(cl));
check('changedLines keeps web, supabase/functions and instances .ts/.tsx files', ['web/screen.tsx', 'supabase/functions/f/index.ts', 'instances/x/cards/c.tsx'].every((f) => f in byFile) && JSON.stringify(byFile['supabase/functions/f/index.ts']) === '[[1,3]]');
for (const f of ['engine/rules/a.test.ts', 'engine/ui/a.test.tsx', 'web/a.stories.tsx', 'engine/rules/a.acceptance.test.ts', 'web/b.acceptance.test.tsx', 'engine/README.md', 'tools/thing.ts', 'engine/old.ts']) {
  check(`poison: changedLines drops ${f}`, !(f in byFile), JSON.stringify(cl));
}
check('changedLines of a diff with only deletions and a markdown file is empty', changedLines(hunk('docs/x.md', '@@ -1 +1 @@') + hunk('engine/a.ts', '@@ -4,3 +3,0 @@')).length === 0);

/* ---- changedTests ---- */
const ct = changedTests([
  hunk('engine/rules/a.test.ts', '@@ -1 +1 @@'),
  hunk('web/b.acceptance.test.tsx', '@@ -0,0 +1,4 @@'),
  hunk('engine/rules/a.ts', '@@ -1 +1 @@'),
  hunk('README.md', '@@ -1 +1 @@'),
  `diff --git a/engine/old.test.ts b/engine/old.test.ts\ndeleted file mode 100644\n--- a/engine/old.test.ts\n+++ /dev/null\n@@ -1,3 +0,0 @@\n-a\n`,
].join(''));
check('changedTests lists the test files a diff adds or changes (acceptance ones too), and not a deleted test or a source file', JSON.stringify(ct.sort()) === '["engine/rules/a.test.ts","web/b.acceptance.test.tsx"]', JSON.stringify(ct));

/* ---- testsFor ---- */
const files = {
  'engine/a.ts': "export const a = 1;\n",
  'engine/mid.ts': "import { a } from './a.ts';\nexport const m = a;\n",
  'engine/top.ts': "export { m } from './mid';\n",
  'engine/deep.test.ts': "import { m } from './top.ts';\n",
  'engine/self.test.ts': "import { a } from './a.js';\n",
  'engine/other.test.ts': "import { z } from './z.ts';\n",
  'engine/ui/screen.test.tsx': "import { a } from '../a.ts';\n",
  'web/w.test.ts': "import { a } from '../engine/a.ts';\n",
  'engine/dyn.test.ts': "const x = await import('./a.ts');\n",
  'engine/z.ts': "export const z = 1;\n",
  'engine/lib/index.ts': "export const l = 1;\n",
  'engine/lib.test.ts': "import { l } from './lib';\n",
};
const read = (f) => files[f] ?? null;
const tests = Object.keys(files).filter((f) => /\.test\.tsx?$/.test(f));
const direct = testsFor('engine/a.ts', tests, read, []);
check('testsFor includes the tests that import the file directly: static, dynamic and a .js specifier for a .ts file',
  ['engine/self.test.ts', 'engine/dyn.test.ts'].every((f) => direct.node.includes(f)), JSON.stringify(direct));
check('poison: testsFor leaves out a test two imports away (test -> top -> mid -> a), and one that imports something else', !JSON.stringify(direct).includes('deep.test') && !JSON.stringify(direct).includes('other.test'), JSON.stringify(direct));
check('testsFor resolves a directory import to its index', testsFor('engine/lib/index.ts', tests, read, []).node.join() === 'engine/lib.test.ts');
check('testsFor splits .test.tsx (and web/ .test.ts) into vitest\'s and the rest into node\'s', JSON.stringify(direct.vitest.slice().sort()) === '["engine/ui/screen.test.tsx","web/w.test.ts"]' && direct.node.every((f) => f.endsWith('.test.ts') && !f.startsWith('web/')), JSON.stringify(direct));
const pf = { ...files, 'engine/new.acceptance.test.ts': "import { a } from './a.ts';\n", 'web/new.test.tsx': "import { l } from '../engine/lib';\n", 'engine/far.test.ts': "import { m } from './top.ts';\n", 'engine/nothing.test.ts': "import { z } from './z.ts';\n" };
const readPf = (f) => pf[f] ?? null;
const prOnly = testsFor('engine/a.ts', [], readPf, ['engine/new.acceptance.test.ts', 'web/new.test.tsx', 'engine/nothing.test.ts']);
check('a PR test that imports the file is included, split by runner; one that reaches nothing related is not', prOnly.node.join() === 'engine/new.acceptance.test.ts' && prOnly.vitest.length === 0, JSON.stringify(prOnly));
check('a PR test that reaches the file two imports deep (test -> top -> mid -> a) is included', testsFor('engine/a.ts', [], readPf, ['engine/far.test.ts']).node.join() === 'engine/far.test.ts');
check('a PR test is not counted for a file it does not reach, though it reaches others', testsFor('engine/a.ts', [], readPf, ['engine/nothing.test.ts']).node.length === 0 && testsFor('engine/lib/index.ts', [], readPf, ['web/new.test.tsx']).vitest.join() === 'web/new.test.tsx');
/* A test that hands vitest a stand-in for the file (vi.mock, with or without a factory) never runs the file's code, so it
   cannot kill a mutant there; counted, it made Stryker's vitest dry run find no related test and stop ("No tests were executed"). */
const mk = { ...files, 'engine/ui/mocked.test.tsx': "vi.mock('../a.ts', () => ({ a: 2 }));\nimport { a } from '../a.ts';\n", 'engine/ui/auto.test.tsx': "vi.mock(\"../a.ts\");\nimport { a } from '../a.ts';\n", 'engine/ui/other-mock.test.tsx': "vi.mock('../z.ts', () => ({}));\nimport { a } from '../a.ts';\n", 'web/pr.test.tsx': "vi.doMock('../engine/a.ts', () => ({}));\nimport { m } from '../engine/top.ts';\n" };
mk['engine/ui/partial.test.tsx'] = "vi.mock('../a.ts', async (orig) => ({ ...(await orig()), b: 1 }));\nimport { a } from '../a.ts';\n";
mk['engine/ui/actual.test.tsx'] = "vi.mock('../a.ts', async () => ({ ...(await vi.importActual('../a.ts')), b: 1 }));\nimport { a } from '../a.ts';\n";
const readMk = (f) => mk[f] ?? null;
const mocked = testsFor('engine/a.ts', ['engine/ui/mocked.test.tsx', 'engine/ui/auto.test.tsx', 'engine/ui/other-mock.test.tsx', 'engine/ui/screen.test.tsx'], readMk, ['web/pr.test.tsx']);
const partial = testsFor('engine/a.ts', ['engine/ui/partial.test.tsx', 'engine/ui/actual.test.tsx'], readMk, []);
check('poison: a test whose mock of the file takes the original (importOriginal, by any name, or vi.importActual) runs its code and still counts',
  JSON.stringify(partial.vitest) === '["engine/ui/actual.test.tsx","engine/ui/partial.test.tsx"]', JSON.stringify(partial));
check('poison: testsFor leaves out a test that mocks the file, with a factory or without, and a PR test that mocks it; one that mocks another file still counts',
  JSON.stringify(mocked.vitest) === '["engine/ui/other-mock.test.tsx","engine/ui/screen.test.tsx"]', JSON.stringify(mocked));
const cyc = spawnSync(process.execPath, ['--input-type=module', '-e', `import { testsFor } from ${JSON.stringify(path.join(here, 'tools/check-mutants.mjs'))}; const c = { 'engine/p.ts': "import './q.ts';", 'engine/q.ts': "import './p.ts';", 'engine/c.test.ts': "import './p.ts';" }; const r = testsFor('engine/zz.ts', [], (f) => c[f] ?? null, ['engine/c.test.ts']); process.exit(r.node.length === 0 ? 0 : 3);`], { timeout: 10_000 });
check('poison: a PR test in an import cycle does not hang the walk (run under a 10 s timeout)', cyc.status === 0, JSON.stringify({ status: cyc.status, signal: cyc.signal }));
check('the reach walk is made once for each test file: asking again for the same test gives the same set, which holds the modules it reaches, itself left out', (() => { const g = { 'engine/m0.ts': "import './m1.ts';", 'engine/m1.ts': 'export {}', 'engine/t.test.ts': "import './m0.ts';" }; const rd = (f) => g[f] ?? null; const s1 = cm.reachable?.('engine/t.test.ts', rd); return s1 instanceof Set && s1 === cm.reachable('engine/t.test.ts', rd) && [...s1].sort().join() === 'engine/m0.ts,engine/m1.ts'; })());
check('a test that is both an importer and a PR test is listed once', testsFor('engine/a.ts', ['engine/self.test.ts'], read, ['engine/self.test.ts']).node.length === 1);
check('testsFor of a file nothing imports, with no PR tests, is empty for both', (() => { const r = testsFor('engine/mid.ts', ['engine/other.test.ts'], read, []); return r.node.length === 0 && r.vitest.length === 0; })());
check('a test under tools/rehearse/database/ (needs a cluster and libfaketime) is never put in the node run, as importer or as PR test', (() => {
  const rd = (x) => ({ 'engine/rules/jobs.ts': '', 'tools/rehearse/database/job-health.test.ts': "import '../../../engine/rules/jobs.ts';", 'engine/jobs.test.ts': "import './rules/jobs.ts';" })[x] ?? null;
  const r = testsFor('engine/rules/jobs.ts', ['tools/rehearse/database/job-health.test.ts', 'engine/jobs.test.ts'], rd, ['tools/rehearse/database/job-health.test.ts']);
  return r.node.join() === 'engine/jobs.test.ts' && r.vitest.length === 0;
})());
check('testsFor survives a missing file', testsFor('engine/q.ts', ['engine/c.test.ts'], (x) => ({ 'engine/q.ts': '', 'engine/c.test.ts': "import './nope.ts';\nimport './q.ts';\n" })[x] ?? null, []).node.length === 1);

/* ---- the node command stops at its first failing file ---- */
const cmd = (t) => /** @type {any} */ (strykerConfig({ runner: 'node', mutate: ['x'], tests: t, scratch: '/s', name: 'node' })).commandRunner.command;
const three = cmd(['engine/a b.test.ts', 'engine/c.test.ts', "engine/it's.test.ts"]);
check('the node command runs the test files one at a time joined with &&, each quoted', three.split(' && ').length === 3 && three.split(' && ').every((c) => /^node --experimental-strip-types --no-warnings=ExperimentalWarning --test '/.test(c)) && three.includes("'engine/a b.test.ts'") && three.includes(`'engine/it'\\''s.test.ts'`), three);
check('the node command for one file has no &&, and for none tests nothing', !cmd(['engine/a.test.ts']).includes('&&') && cmd([]).startsWith('node -e'));

/* ---- the bound, checked before the long run ---- */
check('defaultConcurrency is Stryker\'s: all cores up to 4, then one fewer', defaultConcurrency(2) === 2 && defaultConcurrency(4) === 4 && defaultConcurrency(8) === 7 && defaultConcurrency(1) === 1);
const MIN = 60_000;
const big = estimateMinutes([{ mutantMs: 5279 * 8000, dryRunMs: 8000, spentMs: 9000 }], 4);
check('estimateMinutes: the size of #1237 (5,279 mutants, an 8 s command, 4 workers) is about 176 minutes, over the limit', Math.abs(big - 176.25) < 0.01 && big > ESTIMATE_LIMIT_MINUTES, String(big));
check('estimateMinutes: a small run (20 mutants of a 3 s command, 4 workers, a 4 s first pass) is about 0.4 minutes, under the limit', Math.abs(estimateMinutes([{ mutantMs: 20 * 3000, dryRunMs: 3000, spentMs: 4000 }], 4) - (4000 + 3000 + 15000) / MIN) < 1e-9);
check('estimateMinutes takes each run\'s mutant time as given (the command runner\'s is mutants x the whole dry run), and sums the runs', Math.abs(estimateMinutes([{ mutantMs: 600 * 6000, dryRunMs: 6000, spentMs: 0 }, { mutantMs: 60 * 1000, dryRunMs: 1000, spentMs: 0 }], 2) - (6000 + 600 * 6000 / 2 + 1000 + 60 * 1000 / 2) / MIN) < 1e-9);
check('estimateMinutes of no runs is 0, and of a run with no mutants is its two dry runs', estimateMinutes([], 4) === 0 && estimateMinutes([{ mutantMs: 0, dryRunMs: 5000, spentMs: 7000 }], 4) === 12000 / MIN);
const sum15 = estimateMinutes([{ mutantMs: 10 * 15 * MIN, dryRunMs: 15 * MIN, spentMs: 15 * MIN }, { mutantMs: 3 * 2 * MIN, dryRunMs: 2 * MIN, spentMs: 2 * MIN }], 4);
check('poison: a 15-minute vitest dry run and a 2-minute node one, with 39 minutes of mutants, are over the limit (the dry runs count, the first pass and the second)', Math.abs(sum15 - 73) < 1e-9 && sum15 > ESTIMATE_LIMIT_MINUTES && 39 < ESTIMATE_LIMIT_MINUTES, String(sum15));
check('the limit leaves room under the 60-minute run kill and the 75-minute job', ESTIMATE_LIMIT_MINUTES === 40 && ESTIMATE_LIMIT_MINUTES < 60 && ESTIMATE_LIMIT_MINUTES < Number(/timeout-minutes: (\d+)/.exec(mutationYml)[1]) - 30);
const dryText = ['11:00:00 (1) INFO Instrumenter Instrumented 2 source file(s) with 9 mutant(s)', '11:00:00 (1) DEBUG Instrumenter Instrumented engine/a.ts (4 mutant(s))', '11:00:00 (1) DEBUG Instrumenter Instrumented web/[id] x.tsx (5 mutant(s))', '11:00:05 (1) INFO DryRunExecutor Initial test run succeeded. Ran 3 tests in 5 seconds (net 3.88 ms, overhead 1200.5 ms).'].join('\n');
const pd = parseDryRun(dryText);
check('parseDryRun reads the mutant count, the test count and the gross time (net and overhead may be fractions)', pd?.mutants === 9 && pd.tests === 3 && Math.abs(pd.dryRunMs - 1204.38) < 0.001, JSON.stringify(pd));
check('poison: parseDryRun of a log with no initial test run is null, and one with no tests is null', parseDryRun('nothing') === null && parseDryRun(dryText.replace('Ran 3 tests', 'x')) === null);
check('poison: a log with the count line but no initial test run, or the reverse, or only garbage, is null (never 0 mutants)', parseDryRun('Instrumented 2 source file(s) with 9 mutant(s)') === null && parseDryRun('Initial test run succeeded. Ran 3 tests in 5 seconds (net 4 ms, overhead 1 ms).') === null && parseDryRun('\u001b[31m???\u001b[39m') === null);
check('parseArgs refuses an empty, non-numeric, negative or missing --limit-minutes', ['--limit-minutes=', '--limit-minutes=abc', '--limit-minutes=-1', '--limit-minutes=1e', '--limit-minutes= '].every((a) => throws(() => parseArgs(['--base', 'x', a]), /--limit-minutes/)) && throws(() => parseArgs(['--base', 'x', '--limit-minutes']), /--limit-minutes/) && throws(() => parseArgs(['--base', 'x', '--limit-minutes', '']), /--limit-minutes/) && parseArgs(['--base', 'x', '--limit-minutes=2.5']).limitMinutes === 2.5 && parseArgs(['--base', 'x']).limitMinutes === ESTIMATE_LIMIT_MINUTES);
check('topFiles lists the five files with the most mutants, summed over runs, largest first', topFiles([{ a: 3, b: 9, c: 1 }, { a: 4, d: 2, e: 5, f: 6, g: 7 }]).join() === 'b (9),a (7),g (7),f (6),e (5)', topFiles([{ a: 3, b: 9, c: 1 }, { a: 4, d: 2, e: 5, f: 6, g: 7 }]).join());

/* ---- mutantCounts: what the count pass's log says, read as written ---- */
const mc = (lines, files) => mutantCounts(lines.join('\n'), files);
const mcTotal = (n, k = 2) => `11:00:00 (1) INFO Instrumenter Instrumented ${k} source file(s) with ${n} mutant(s)`;
const mcLine = (f, n) => `11:00:00 (1) DEBUG Instrumenter Instrumented ${f} (${n} mutant(s))`;
const mcOk = mc([mcLine('engine/a.ts', 7), mcLine('engine/b.ts', 0), mcTotal(7)], ['engine/a.ts', 'engine/b.ts']);
check('mutantCounts reads each file\'s count, a 0 included', JSON.stringify(mcOk) === '{"counts":{"engine/a.ts":7,"engine/b.ts":0}}', JSON.stringify(mcOk));
const mcColor = mc([mcLine('engine/a.ts', 7), mcLine('engine/b.ts', 0), mcTotal(7)].map((l) => `\u001b[34m${l}\u001b[39m`), ['engine/a.ts', 'engine/b.ts']);
check('mutantCounts ignores ANSI colors around a line', JSON.stringify(mcColor) === JSON.stringify(mcOk), JSON.stringify(mcColor));
check('mutantCounts reads a path with spaces and brackets', JSON.stringify(mc([mcLine('web/my dir/[id].tsx', 3), mcTotal(3, 1)], ['web/my dir/[id].tsx'])) === '{"counts":{"web/my dir/[id].tsx":3}}');
const mcMissing = mc([mcLine('engine/a.ts', 7), mcTotal(7, 1)], ['engine/a.ts', 'engine/b.ts']);
check('poison: mutantCounts of a file with no line is a problem naming it, never a count of 0', 'problem' in mcMissing && mcMissing.problem.includes('engine/b.ts'), JSON.stringify(mcMissing));
const mcSum = mc([mcLine('engine/a.ts', 7), mcLine('engine/b.ts', 0), mcTotal(9)], ['engine/a.ts', 'engine/b.ts']);
check('poison: mutantCounts of lines that add up to other than the total is a problem naming both sums', 'problem' in mcSum && /\b7\b/.test(mcSum.problem) && /\b9\b/.test(mcSum.problem), JSON.stringify(mcSum));
check('poison: mutantCounts of a log with no total is a problem, and so is one with two', 'problem' in mc([mcLine('engine/a.ts', 7)], ['engine/a.ts']) && 'problem' in mc([mcLine('engine/a.ts', 2), mcTotal(2, 1), mcTotal(2, 1)], ['engine/a.ts']));
const mcTwice = mc([mcLine('engine/a.ts', 2), mcLine('engine/a.ts', 2), mcTotal(4, 1)], ['engine/a.ts']);
check('poison: mutantCounts of a file with two lines is a problem naming it, though the sum agrees', 'problem' in mcTwice && mcTwice.problem.includes('engine/a.ts'), JSON.stringify(mcTwice));
const mcNear = mc([mcLine('engine/a.tsx', 2), mcTotal(2, 1)], ['engine/a.ts']);
check('poison: mutantCounts matches a path only to itself (a.tsx is not a.ts)', 'problem' in mcNear && mcNear.problem.includes('engine/a.ts'), JSON.stringify(mcNear));
check('mutantCounts counts the lines of files it was not asked about in the sum, and leaves them out of counts', JSON.stringify(mc([mcLine('engine/a.ts', 1), mcLine('engine/other.ts', 4), mcTotal(5)], ['engine/a.ts'])) === '{"counts":{"engine/a.ts":1}}');

/* ---- the vitest price: Stryker's own plan (mutants/mutant-test-planner.js planMutant) ---- */
const plan = { tests: [{ id: 't1', timeSpentMs: 100 }, { id: 't2', timeSpentMs: 300 }, { id: 't3', timeSpentMs: 50 }], perTest: { t1: ['1', '2'], t2: ['2', '4'], t3: [] }, static: ['3', '4'] };
const pc = planCostMs(plan, 900);
check('planCostMs: a perTest mutant costs its covering tests (1: 100; 2: 100 + 300), a static one the dry run\'s whole gross time, 900, which is more than its tests\' 450 (3 and 4, the static price winning for 4), each plus the overhead', pc?.covered === 4 && pc.mutantMs === 100 + 400 + 900 + 900 + 4 * MUTANT_OVERHEAD_MS, JSON.stringify(pc));
check('planCostMs: a mutant no test covers (5, in no list) costs nothing, and a plan with no tests costs nothing', planCostMs({ tests: [], perTest: {}, static: [] }, 900)?.mutantMs === 0 && planCostMs({ ...plan, static: [] }, 900)?.covered === 3);
check('poison: planCostMs of a plan that is not one is null', [null, {}, { tests: [] }, { tests: [], perTest: {} }, 'x', { tests: 1, perTest: {}, static: [] }].every((p) => planCostMs(/** @type {any} */ (p), 900) === null));
check('the overhead per mutant is the measured upper figure, 800 ms', MUTANT_OVERHEAD_MS === 800);
check('the count pass and the first pass are capped so the count, two dry runs and the limit fit the 75-minute job with 8 minutes to spare, and the cap is the one Stryker is given', COUNT_TIMEOUT_MINUTES < DRY_RUN_TIMEOUT_MINUTES && COUNT_TIMEOUT_MINUTES + DRY_RUN_TIMEOUT_MINUTES * 2 + ESTIMATE_LIMIT_MINUTES <= Number(/timeout-minutes: (\d+)/.exec(mutationYml)[1]) - 8 && /** @type {any} */ (strykerConfig({ runner: 'node', mutate: ['x'], tests: [], scratch: '/s', name: 'n' })).dryRunTimeoutMinutes === DRY_RUN_TIMEOUT_MINUTES && /** @type {any} */ (strykerConfig({ runner: 'node', mutate: ['x'], tests: [], scratch: '/s', name: 'n', dryRunTimeoutMinutes: 0.5 })).dryRunTimeoutMinutes === 0.5);
check('mutation.yml names the refused run\'s way out', /split the PR, or the owner merges it with this check red/.test(mutationYml));

/* ---- the plan-writer plugin: what it writes ---- */
const planDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-writer-'));
const planOut = path.join(planDir, 'plan.json');
process.env.STRYKER_PLAN_FILE = planOut;
new PlanWriter(null).onDryRunCompleted({ result: { tests: [{ id: 't1', timeSpentMs: 12, name: 'x' }, { id: 't2', timeSpentMs: 30 }], mutantCoverage: { static: { 3: 2, 9: 0 }, perTest: { t1: { 1: 3, 2: 0 }, t2: { 2: 1 } } } } });
const written = JSON.parse(fs.readFileSync(planOut, 'utf8'));
check('the plan writer writes each test\'s id and time, the mutants each test hit (hits above 0), and the static mutants (hits above 0)', JSON.stringify(written) === JSON.stringify({ tests: [{ id: 't1', timeSpentMs: 12 }, { id: 't2', timeSpentMs: 30 }], perTest: { t1: ['1'], t2: ['2'] }, static: ['3'] }), JSON.stringify(written));
fs.rmSync(planOut);
delete process.env.STRYKER_PLAN_FILE;
new PlanWriter(null).onDryRunCompleted({ result: { tests: [], mutantCoverage: undefined } });
check('the plan writer writes nothing when no plan file is named', !fs.existsSync(planOut));
fs.rmSync(planDir, { recursive: true, force: true });

/* ---- import.meta.glob calls are not mutated ---- */
const globSrc = ['const a = 1;', 'export const m = import.meta.glob(', "  './x/*.ts',", '  { eager: true },', ');', 'export const n = a + 1;', 'const other = glob(1);'].join('\n');
check('globSpans finds the lines of an import.meta.glob call, however many it spans, and not another glob', JSON.stringify(globSpans(globSrc, 'web/g.ts')) === '[[2,5]]' && globSpans('const x = 1;', 'web/h.ts').length === 0, JSON.stringify(globSpans(globSrc, 'web/g.ts')));
check('subtractRanges takes the spans out of the ranges, splitting one and dropping one that is wholly inside', JSON.stringify(subtractRanges([[1, 7]], [[2, 5]])) === '[[1,1],[6,7]]' && JSON.stringify(subtractRanges([[3, 4]], [[2, 5]])) === '[]' && JSON.stringify(subtractRanges([[4, 9]], [[2, 5]])) === '[[6,9]]' && JSON.stringify(subtractRanges([[8, 9]], [[2, 5]])) === '[[8,9]]');
const dg = dropGlobRanges([{ file: 'web/g.ts', ranges: [[2, 5]] }, { file: 'web/g2.ts', ranges: [[1, 6]] }, { file: 'web/n.ts', ranges: [[1, 1]] }], (f) => ({ 'web/g.ts': globSrc, 'web/g2.ts': globSrc, 'web/n.ts': 'x' })[f] ?? null);
check('dropGlobRanges: a file whose only changed lines are a glob call is dropped; one with a glob call beside a normal changed line keeps the normal lines', JSON.stringify(dg) === '[{"file":"web/g2.ts","ranges":[[1,1],[6,6]]},{"file":"web/n.ts","ranges":[[1,1]]}]', JSON.stringify(dg));

/* ---- survivors ---- */
const report = {
  schemaVersion: '2', thresholds: { high: 80, low: 60 },
  files: {
    'engine/a.ts': { language: 'typescript', source: '', mutants: [
      { id: '1', mutatorName: 'EqualityOperator', status: 'Survived', location: { start: { line: 7, column: 3 }, end: { line: 7, column: 9 } } },
      { id: '2', mutatorName: 'ConditionalExpression', status: 'Killed', location: { start: { line: 7, column: 3 }, end: { line: 7, column: 9 } } },
      { id: '3', mutatorName: 'BlockStatement', status: 'NoCoverage', location: { start: { line: 9, column: 1 }, end: { line: 11, column: 2 } } },
      { id: '4', mutatorName: 'StringLiteral', status: 'Timeout', location: { start: { line: 12, column: 1 }, end: { line: 12, column: 2 } } },
      { id: '5', mutatorName: 'ArithmeticOperator', status: 'Ignored', location: { start: { line: 13, column: 1 }, end: { line: 13, column: 2 } } },
      { id: '6', mutatorName: 'ArithmeticOperator', status: 'CompileError', location: { start: { line: 14, column: 1 }, end: { line: 14, column: 2 } } },
      { id: '7', mutatorName: 'EqualityOperator', status: 'Survived', location: { start: { line: 7, column: 15 }, end: { line: 7, column: 20 } } },
    ] },
  },
};
check('survivors lists Survived and NoCoverage mutants as "path:line:column mutator" (two of one mutator on one line are two), and nothing else', JSON.stringify(survivors(report)) === '["engine/a.ts:7:3 EqualityOperator","engine/a.ts:9:1 BlockStatement","engine/a.ts:7:15 EqualityOperator"]', JSON.stringify(survivors(report)));
check('survivors of a report with no files is empty', survivors({ files: {} }).length === 0);

/* ---- answers ---- */
const pr = [
  'Some text', '', '## Equivalent mutants', '',
  '<!-- one line each -->',
  '- engine/a.ts:7:3 EqualityOperator: the branch returns n either way',
  'web/b.tsx:2:9 StringLiteral: a label no reader sees', '',
  '## Notes', 'engine/c.ts:1:1 X: not an answer, another heading',
].join('\n');
const ans = answers(pr);
check('answers reads the lines under the heading, with or without a bullet, and stops at the next heading',
  ans.size === 2 && ans.get('engine/a.ts:7:3 EqualityOperator') === 'the branch returns n either way' && ans.get('web/b.tsx:2:9 StringLiteral') === 'a label no reader sees', JSON.stringify([...ans]));
check('poison: answers refuses a line with no reason', throws(() => answers('## Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator:\n'), /no reason/) && throws(() => answers('## Equivalent mutants\nengine/a.ts:7:3 EqualityOperator\n'), /engine\/a\.ts:7:3/) && throws(() => answers('## Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator:   \n'), /no reason/));
const crlf = answers('Intro\r\n\r\n## Equivalent mutants\r\n\r\n- engine/a.ts:7:3 EqualityOperator: one\r\n`web/b.tsx:2:9 StringLiteral`: two\r\n- `engine/my dir/c d.ts:10:4 BlockStatement`: three: with a colon 1:2 X\r\n\r\n## Next\r\n');
check('answers reads a CRLF body, a backticked id, and a path with spaces; a reason may hold colons', crlf.size === 3 && crlf.get('engine/a.ts:7:3 EqualityOperator') === 'one' && crlf.get('web/b.tsx:2:9 StringLiteral') === 'two'
  && crlf.get('engine/my dir/c d.ts:10:4 BlockStatement') === 'three: with a colon 1:2 X', JSON.stringify([...crlf]));
check('poison: a line with no column is not an id, and is refused', throws(() => answers('## Equivalent mutants\n- engine/a.ts:7 EqualityOperator: old style\n'), /not "path:line:column mutator: reason"/));
check('answers only reads the heading "## Equivalent mutants": any other level reads as missing, so the survivors stay unanswered', answers('### Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator: r\n').size === 0 && answers('# Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator: r\n').size === 0 && answers('## Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator: r\n').size === 1);
check('answers of a description with no such heading is empty', answers('## Summary\nx').size === 0 && answers('').size === 0);

check('the TZ Stryker\'s vitest run gets is the one vitest.config.ts sets', fs.readFileSync(path.join(here, 'vitest.config.ts'), 'utf8').includes(`const env = { TZ: '${VITEST_ENV.TZ}' }`));

/* ---- glob characters in a path ---- */
check('globEscape makes [ ] * ? { } ! literal, and leaves a plain path alone', globEscape('web/[id].tsx') === 'web/[[]id[]].tsx' && globEscape('web/a*b?{c}!.ts') === 'web/a[*]b[?][{]c[}][!].ts' && globEscape('engine/rules/a.ts') === 'engine/rules/a.ts');
check('mutateEntry is the escaped path, then :start-end', mutateEntry('web/[id].tsx', 3, 4) === 'web/[[]id[]].tsx:3-4');

/* ---- end to end: the real check, Stryker and all, on a scratch repository ---- */
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'mutants-test-'));
const git = (cwd, ...args) => { const r = spawnSync('git', args, { cwd, encoding: 'utf8' }); if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
/** A repository whose base has no module and whose head adds the fixture's `age.ts` and one test. */
function repoWith(name, testFile, module = 'age.ts', source = 'age.ts') {
  const dir = path.join(scratch, name);
  fs.mkdirSync(path.join(dir, 'engine/mutants'), { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 't@example.invalid');
  git(dir, 'config', 'user.name', 't');
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "scratch", "private": true, "type": "module" }\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  const base = git(dir, 'rev-parse', 'HEAD');
  fs.copyFileSync(path.join(here, `tools/fixtures/mutants/${source}`), path.join(dir, `engine/mutants/${module}`));
  fs.writeFileSync(path.join(dir, `engine/mutants/${testFile}`), fs.readFileSync(path.join(here, `tools/fixtures/mutants/${testFile}`), 'utf8').replace(`'./${source}'`, `'./${module}'`));
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'head');
  return { dir, base };
}
/** A repository whose head adds `web/age.ts` (the fixture) and one vitest test of it. */
function vitestRepoWith(name, testFile) {
  const dir = path.join(scratch, name);
  fs.mkdirSync(path.join(dir, 'web'), { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 't@example.invalid');
  git(dir, 'config', 'user.name', 't');
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "scratch", "private": true, "type": "module" }\n');
  fs.writeFileSync(path.join(dir, 'vitest.config.ts'), 'export default {};\n');
  fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  const base = git(dir, 'rev-parse', 'HEAD');
  fs.symlinkSync(path.join(here, 'node_modules'), path.join(dir, 'node_modules'));
  fs.copyFileSync(path.join(here, 'tools/fixtures/mutants/age.ts'), path.join(dir, 'web/age.ts'));
  fs.writeFileSync(path.join(dir, 'web/age.test.tsx'), fs.readFileSync(path.join(here, `tools/fixtures/mutants/${testFile}`), 'utf8').replace("'./age.ts'", "'./age.ts'"));
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'head');
  return { dir, base };
}
/* ---- the sample's candidates (enumerateMutants), and the rank ---- */
{
  /** Run `fn`; a throw is a failed check that says what it threw, not a crash that hides the checks after it. */
  const attempt = async (fn) => { try { return await fn(); } catch (e) { return { thrown: String(e?.message ?? e) }; } };
  const ageSrc0 = fs.readFileSync(path.join(here, 'tools/fixtures/mutants/age.ts'), 'utf8');
  const sampleDir = path.join(scratch, 'sample');
  fs.mkdirSync(path.join(sampleDir, 'engine/mutants'), { recursive: true });
  fs.writeFileSync(path.join(sampleDir, 'package.json'), '{ "name": "scratch", "private": true, "type": "module" }\n');
  fs.writeFileSync(path.join(sampleDir, 'engine/mutants/age.ts'), ageSrc0);
  const conf = path.join(sampleDir, 'stryker.conf.json');
  fs.writeFileSync(conf, JSON.stringify(strykerConfig({ runner: 'node', mutate: ['engine/mutants/age.ts:1-3'], tests: [], scratch: sampleDir, name: 'age' })));
  const run = spawnSync(process.execPath, [path.join(here, 'node_modules/@stryker-mutator/core/bin/stryker.js'), 'run', conf], { cwd: sampleDir, encoding: 'utf8' });
  const reported = JSON.parse(fs.readFileSync(path.join(sampleDir, 'age.json'), 'utf8')).files['engine/mutants/age.ts'].mutants
    .filter((m) => m.status !== 'Ignored')
    .map((m) => `${m.location.start.line}:${m.location.start.column}-${m.location.end.line}:${m.location.end.column} ${m.mutatorName} ${m.replacement}`).sort();
  const listed = await attempt(() => cm.enumerateMutants([{ file: 'engine/mutants/age.ts', ranges: [[1, 3]] }], () => ageSrc0));
  const shown = listed.candidates?.map((c) => `${c.line}:${c.column}-${c.endLine}:${c.endColumn} ${c.mutatorName} ${c.replacement}`).sort();
  check('the candidates of the fixture age.ts are what a real Stryker run of it reports: the same locations, mutators and replacements', reported.length > 0 && JSON.stringify(shown) === JSON.stringify(reported), `${JSON.stringify(listed)} vs ${JSON.stringify(reported)} ${run.stderr.slice(0, 300)}`);
  const bad = await attempt(() => cm.enumerateMutants([{ file: 'engine/mutants/broken.ts', ranges: [[1, 1]] }], () => 'export const = ;\n'));
  check('a file that does not parse is a problem that names it', typeof bad.problem === 'string' && bad.problem.includes('engine/mutants/broken.ts'), JSON.stringify(bad));
  const withBlank = `\n${ageSrc0}`;
  const lowAt = async (src, lines) => (await attempt(() => cm.enumerateMutants([{ file: 'engine/mutants/age.ts', ranges: [lines] }], () => src))).candidates;
  const before = await lowAt(ageSrc0, [1, 3]);
  const after = await lowAt(withBlank, [2, 4]);
  const picksBefore = before && attempt(() => cm.sampleMutants(before, () => ageSrc0));
  const picksAfter = after && attempt(() => cm.sampleMutants(after, () => withBlank));
  const pb = await picksBefore;
  const pa = await picksAfter;
  check('the rank of a candidate does not change when a line is inserted above it: the same picks, one line lower', Array.isArray(pb) && Array.isArray(pa) && pb.length > 0
    && JSON.stringify(pa) === JSON.stringify(pb.map((c) => ({ ...c, line: c.line + 1, endLine: c.endLine + 1 }))), JSON.stringify([pb, pa]));
}

const leftovers = () => fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith('check-mutants-'));
try {
  /* The runs are independent, so they start together; Stryker's start-up, twice a run now, is most of the time. */
  const weak = repoWith('weak', 'weak.test.ts');
  const strong = repoWith('strong', 'strong.test.ts');
  const bracket = repoWith('bracket', 'weak.test.ts', '[age].ts');
  const vweak = vitestRepoWith('vweak', 'weak.vitest.test.tsx');
  const vstrong = vitestRepoWith('vstrong', 'strong.vitest.test.tsx');
  const band = repoWith('band', 'band.test.ts', 'band.ts', 'band.ts');
  const odd = repoWith('odd', 'weak.test.ts', 'é age.ts');
  const globRepo = repoWith('glob', 'strong.test.ts');
  globRepo.base = git(globRepo.dir, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(globRepo.dir, 'engine/mutants/g.ts'), "export const m = import.meta.glob(\n  './x/*.ts',\n);\n");
  git(globRepo.dir, 'add', '.');
  git(globRepo.dir, 'commit', '-q', '-m', 'glob');
  /* The count pass runs first, at debug level, and every stand-in answers it as Stryker does: a line for each file in `mutate`, then the total. */
  const COUNT_PASS = "const conf = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));\nif (conf.logLevel === 'debug') { const named = [...new Set(conf.mutate.map((e) => e.replace(/:\\d+-\\d+$/, '').replace(/\\[([\\[\\]*?{}!])\\]/g, '$1')))]; for (const f of named) console.log('DEBUG Instrumenter Instrumented ' + f + ' (5 mutant(s))'); console.log('INFO Instrumenter Instrumented ' + named.length + ' source file(s) with ' + 5 * named.length + ' mutant(s)'); process.exit(0); }\n";
  const noPlan = path.join(scratch, 'fake-noplan.mjs');
  fs.writeFileSync(noPlan, "import fs from 'node:fs';\n" + COUNT_PASS + "console.log('Instrumented 1 source file(s) with 5 mutant(s)');\nconsole.log('Initial test run succeeded. Ran 1 tests in 0 seconds (net 2.5 ms, overhead 200 ms).');\n");
  const vlog = [];
  /* B1: the vitest dry run reports 10 minutes and 100 mutants, and a plan that prices each mutant at 1 ms of test: the estimate is the plan's, not 100 x 10 minutes. */
  const fakePlan = path.join(scratch, 'fake-plan.mjs');
  fs.writeFileSync(fakePlan, "import fs from 'node:fs';\n" + COUNT_PASS + "console.log('Instrumented 1 source file(s) with 100 mutant(s)');\nconsole.log('Initial test run succeeded. Ran 1 tests in 600 seconds (net 300000 ms, overhead 300000 ms).');\nfs.writeFileSync(process.env.STRYKER_PLAN_FILE, JSON.stringify({ tests: [{ id: 't', timeSpentMs: 1 }], perTest: { t: Array.from({ length: 100 }, (_, i) => String(i)) }, static: [] }));\n");
  /* B3: the vitest dry run is garbled and the node one is fine; the node run's real run would write a marker. */
  const halfMarker = path.join(scratch, 'half.marker');
  const fakeHalf = path.join(scratch, 'fake-half.mjs');
  fs.writeFileSync(fakeHalf, `import fs from 'node:fs';\n${COUNT_PASS}const confPath = process.argv[3];\nif (!confPath.includes('.dry.')) fs.appendFileSync(${JSON.stringify(halfMarker)}, 'real run of ' + confPath + '\\n');\nelse if (confPath.includes('node.')) { console.log('Instrumented 1 source file(s) with 5 mutant(s)'); console.log('Initial test run succeeded. Ran 1 tests in 0 seconds (net 2 ms, overhead 200 ms).'); }\nelse console.log('garbled');\n`);
  const both = vitestRepoWith('both', 'weak.vitest.test.tsx');
  fs.mkdirSync(path.join(both.dir, 'engine/mutants'), { recursive: true });
  fs.copyFileSync(path.join(here, 'tools/fixtures/mutants/age.ts'), path.join(both.dir, 'engine/mutants/age.ts'));
  fs.writeFileSync(path.join(both.dir, 'engine/mutants/age.test.ts'), fs.readFileSync(path.join(here, 'tools/fixtures/mutants/weak.test.ts'), 'utf8'));
  git(both.dir, 'add', '.');
  git(both.dir, 'commit', '-q', '-m', 'node too');
  /* G: two vitest test files (the strong one sorts first, the weak one second) over the one module, so two groups; and stand-ins that answer both groups' first pass with a plan. */
  const vtwo = vitestRepoWith('vtwo', 'weak.vitest.test.tsx');
  fs.copyFileSync(path.join(here, 'tools/fixtures/mutants/strong.vitest.test.tsx'), path.join(vtwo.dir, 'web/age.strong.test.tsx'));
  git(vtwo.dir, 'add', '.');
  git(vtwo.dir, 'commit', '-q', '-m', 'second test');
  const groupPlan = "console.log('Instrumented 1 source file(s) with 100 mutant(s)');\nconsole.log('Initial test run succeeded. Ran 1 tests in 600 seconds (net 300000 ms, overhead 300000 ms).');\nfs.writeFileSync(process.env.STRYKER_PLAN_FILE, JSON.stringify({ tests: [{ id: 't', timeSpentMs: 1 }], perTest: { t: Array.from({ length: 100 }, (_, i) => String(i)) }, static: [] }));\n";
  const fakeGroups = path.join(scratch, 'fake-groups.mjs');
  fs.writeFileSync(fakeGroups, "import fs from 'node:fs';\n" + COUNT_PASS + groupPlan);
  const fakeGroupTimeout = path.join(scratch, 'fake-group-timeout.mjs');
  fs.writeFileSync(fakeGroupTimeout, "import fs from 'node:fs';\n" + COUNT_PASS + "if (process.argv[3].includes('vitest-2.dry')) { console.log('ERROR Initial test run timed out!'); process.exit(1); }\n" + groupPlan);
  /* A stand-in whose runs are told by a table: for each run (`vitest-1`, `node`...) the statuses its report gives to four mutants of age.ts line 2 (columns 10, 20, 30, 40), or null for no report. */
  const reportStryker = (file, table, extra = '') => {
    fs.writeFileSync(file, "import fs from 'node:fs';\nimport path from 'node:path';\n" + COUNT_PASS + `const c = process.argv[3];\nconst name = /([a-z]+(?:-\\d)?)\\.(?:dry\\.)?conf\\.json$/.exec(c)[1];\nif (c.includes('.dry.')) {\n${extra.replace(/^/, '')}console.log('Instrumented 1 source file(s) with 100 mutant(s)');\nconsole.log('Initial test run succeeded. Ran 1 tests in 1 seconds (net 500 ms, overhead 500 ms).');\nif (process.env.STRYKER_PLAN_FILE) fs.writeFileSync(process.env.STRYKER_PLAN_FILE, JSON.stringify({ tests: [{ id: 't', timeSpentMs: 1 }], perTest: { t: ['1'] }, static: [] }));\nprocess.exit(0);\n}\nconst table = ${JSON.stringify(table)};\nconst cfg = JSON.parse(fs.readFileSync(c, 'utf8'));\nif (name === 'vitest-1' && process.env.GROUP_PID_FILE) { fs.writeFileSync(process.env.GROUP_PID_FILE, String(process.pid)); await new Promise((r) => setTimeout(r, 2500)); fs.writeFileSync(process.env.GROUP_PID_FILE + '.done', 'ended'); }\nconst statuses = table[name];\nif (!statuses) process.exit(1);\nfs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: { 'engine/mutants/age.ts': { mutants: statuses.map((status, i) => ({ id: String(i), mutatorName: 'EqualityOperator', status, location: { start: { line: 2, column: 10 * (i + 1) } } })) } } }));\n`);
  };
  /* Q2: group 2's real run leaves no report. */
  const fakeNoReport = path.join(scratch, 'fake-noreport.mjs');
  reportStryker(fakeNoReport, { 'vitest-1': ['Killed'], 'vitest-2': null });
  /* Q3: two vitest groups and the node run over one file with tests of both kinds: only the mutant every run saw survive is a survivor. */
  const three = repoWith('three', 'weak.test.ts');
  for (const n of ['a', 'b']) fs.writeFileSync(path.join(three.dir, `engine/mutants/${n}.test.tsx`), "import './age.ts';\n");
  git(three.dir, 'add', '.');
  git(three.dir, 'commit', '-q', '-m', 'vitest tests');
  const fakeThree = path.join(scratch, 'fake-three.mjs');
  reportStryker(fakeThree, { 'vitest-1': ['Survived', 'Survived', 'Survived', 'Survived'], 'vitest-2': ['Survived', 'Survived', 'Survived', 'Killed'], node: ['Killed', 'Survived', 'Killed', 'Survived'] });
  /* Q1: group 2's real-run body throws (its config's path is a directory, made by group 1's dry run) while group 1's real run is still going. */
  const groupPid = path.join(scratch, 'group.pid');
  const fakeThrow = path.join(scratch, 'fake-throw.mjs');
  reportStryker(fakeThrow, { 'vitest-1': [], 'vitest-2': [] }, "if (name === 'vitest-1') fs.mkdirSync(path.join(path.dirname(c), 'vitest-2.conf.json'));\n");
  process.env.GROUP_PID_FILE = groupPid;
  const pidAlive = (pid) => { try { process.kill(pid, 0); } catch { return false; } try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; } };
  const groupPidNow = () => Number(fs.existsSync(groupPid) ? fs.readFileSync(groupPid, 'utf8') : 0);
  /* N2: a test that never ends, with a dry run timeout of 0.25 minutes (the count pass before it has its own cap). */
  const slow = repoWith('slow', 'weak.test.ts');
  fs.writeFileSync(path.join(slow.dir, 'engine/mutants/weak.test.ts'), "import './age.ts';\nimport test from 'node:test';\ntest('never ends', async () => { await new Promise(() => setInterval(() => {}, 1000)); });\n");
  git(slow.dir, 'commit', '-q', '-am', 'slow');
  const bail = repoWith('bail', 'strong.test.ts');
  fs.writeFileSync(path.join(bail.dir, 'engine/mutants/z-marker.test.ts'), "import fs from 'node:fs';\nimport test from 'node:test';\nimport './age.ts';\ntest('marker', () => { fs.appendFileSync(process.env.MUTANTS_MARKER!, 'ran\\n'); });\n");
  git(bail.dir, 'add', '.');
  git(bail.dir, 'commit', '-q', '-m', 'marker');
  const marker = path.join(scratch, 'bail.marker');
  process.env.MUTANTS_MARKER = marker;
  /* Q2: a count pass that never ends, under a dry run cap of 0.01 minutes: it is killed, with its process group, and no other run starts. */
  const countHangPid = path.join(scratch, 'counthang.pid');
  const countHangRuns = path.join(scratch, 'counthang.runs');
  const fakeCountHang = path.join(scratch, 'fake-counthang.mjs');
  fs.writeFileSync(fakeCountHang, `import fs from 'node:fs';\nconst conf = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));\nfs.appendFileSync(${JSON.stringify(countHangRuns)}, conf.logLevel + '\\n');\nif (conf.logLevel === 'debug') { fs.writeFileSync(${JSON.stringify(countHangPid)}, String(process.pid)); setInterval(() => {}, 1000); } else process.exit(0);\n`);
  const fakeStryker = path.join(scratch, 'fake-stryker.mjs');
  fs.writeFileSync(fakeStryker, "console.log('Stryker says nothing a reader could count');\n");
  const want = 'engine/mutants/age.ts:2:10 EqualityOperator';
  const tmpBefore = leftovers();
  const lines = [];
  const answered = [];
  const quiet = [];
  const over = [];
  const garbledLog = [];
  const groupLog = [];
  const oneGroupLog = [];
  const timeoutLog = [];
  const rp = {
    red: checkMutants({ base: weak.base, root: weak.dir, log: (l) => lines.push(l) }),
    green: checkMutants({ base: weak.base, root: weak.dir, answersText: `## Equivalent mutants\n- ${want}: the fixture's author says so\n- engine/mutants/age.ts:99:1 StringLiteral: a stale answer\n`, log: (l) => answered.push(l) }),
    killed: checkMutants({ base: strong.base, root: strong.dir, log: (l) => quiet.push(l) }),
    bred: checkMutants({ base: bracket.base, root: bracket.dir, log: () => {} }),
    vred: checkMutants({ base: vweak.base, root: vweak.dir, log: (l) => vlog.push(l) }),
    planRun: checkMutants({ base: vweak.base, root: vweak.dir, stryker: fakePlan, limitMinutes: 1000, log: () => {} }),
    halfRun: checkMutants({ base: both.base, root: both.dir, stryker: fakeHalf, log: () => {} }),
    /* Its own deadline: if the cap stopped reaching Stryker, the dry run would run to 12 or 45 minutes; fail at 120 s instead. */
    slowRun: Promise.race([
      checkMutants({ base: slow.base, root: slow.dir, dryRunTimeoutMinutes: 0.25, log: () => {} }),
      new Promise((resolve) => setTimeout(() => resolve({ ok: false, problems: ['the dry-run cap did not reach Stryker: still running after 120 s'] }), 120_000).unref()),
    ]),
    countHang: Promise.race([
      checkMutants({ base: weak.base, root: weak.dir, stryker: fakeCountHang, countTimeoutMinutes: 0.01, log: () => {} }),
      new Promise((resolve) => setTimeout(() => resolve({ ok: false, problems: ['the count pass was not bounded: still running after 120 s'] }), 120_000).unref()),
    ]),
    noPlanRun: checkMutants({ base: vweak.base, root: vweak.dir, stryker: noPlan, log: () => {} }),
    globOnly: checkMutants({ base: globRepo.base, root: globRepo.dir, stryker: noPlan, log: () => {} }),
    vgreen: checkMutants({ base: vstrong.base, root: vstrong.dir, log: () => {} }),
    bandRed: checkMutants({ base: band.base, root: band.dir, log: () => {} }),
    twoGroups: checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, log: (l) => groupLog.push(l) }),
    oneGroup: checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 1, log: (l) => oneGroupLog.push(l) }),
    groupEstimate: checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, stryker: fakeGroups, limitMinutes: 1000, log: () => {} }),
    groupTimeout: checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, stryker: fakeGroupTimeout, log: (l) => timeoutLog.push(l) }),
    noReport: checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, stryker: fakeNoReport, limitMinutes: 1e9, log: () => {} }),
    threeRuns: checkMutants({ base: three.base, root: three.dir, workers: 2, stryker: fakeThree, limitMinutes: 1e9, log: () => {} }),
    throwRun: checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, stryker: fakeThrow, limitMinutes: 1e9, log: () => {} }).then((r) => ({ ...r, groupEndedOnReturn: fs.existsSync(`${groupPid}.done`) })),
    oneAnswer: null, bothAnswers: null,
    oddRed: checkMutants({ base: odd.base, root: odd.dir, log: () => {} }),
    bailRun: checkMutants({ base: bail.base, root: bail.dir, log: () => {} }),
    garbled: checkMutants({ base: weak.base, root: weak.dir, stryker: fakeStryker, log: (l) => garbledLog.push(l) }),
    overRun: checkMutants({ base: weak.base, root: weak.dir, limitMinutes: 0, log: (l) => over.push(l) }),
  };
  const cliOverP = new Promise((r) => { const c = spawn(process.execPath, [path.join(here, 'tools/check-mutants.mjs'), '--base', weak.base, '--limit-minutes', '0'], { cwd: weak.dir }); let stdout = ''; let stderr = ''; c.stdout.on('data', (d) => { stdout += d; }); c.stderr.on('data', (d) => { stderr += d; }); c.on('close', (status) => r({ status, stdout, stderr })); });
  const cliBadP = new Promise((r) => { const c = spawn(process.execPath, [path.join(here, 'tools/check-mutants.mjs'), '--base', weak.base, '--limit-minutes='], { cwd: weak.dir }); let stdout = ''; c.stdout.on('data', (d) => { stdout += d; }); c.on('close', (status) => r({ status, stdout })); });
  const done0 = { planRun: await rp.planRun, halfRun: await rp.halfRun, slowRun: await rp.slowRun, countHang: await rp.countHang, noPlanRun: await rp.noPlanRun, globOnly: await rp.globOnly, cliBad: await cliBadP, bailRun: await rp.bailRun, garbled: await rp.garbled, red: await rp.red, green: await rp.green, killed: await rp.killed, bred: await rp.bred, vred: await rp.vred, vgreen: await rp.vgreen, bandRed: await rp.bandRed, oddRed: await rp.oddRed, overRun: await rp.overRun, cliOver: await cliOverP, twoGroups: await rp.twoGroups, oneGroup: await rp.oneGroup, groupEstimate: await rp.groupEstimate, groupTimeout: await rp.groupTimeout, noReport: await rp.noReport, threeRuns: await rp.threeRuns, throwRun: await rp.throwRun };
  delete process.env.GROUP_PID_FILE;
  const red = done0.red;
  check('poison: the weak test leaves a survivor, and the check is red, naming it as unanswered', !red.ok && red.survivors.length === 1 && red.survivors[0].key === want && red.survivors[0].answer === null
    && lines.some((l) => l.includes(want) && l.includes('unanswered')), JSON.stringify(red) + '\n' + lines.join('\n'));
  check('the check leaves nothing of its own in os.tmpdir()', leftovers().length === tmpBefore.length, leftovers().join());

  const green = done0.green;
  check('the same survivor, answered, is green and printed with its answer', green.ok && green.survivors[0].answer === "the fixture's author says so" && answered.some((l) => l.includes(want) && l.includes("the fixture's author says so")), JSON.stringify(green) + '\n' + answered.join('\n'));
  check('an answer naming no survivor is printed as stale and does not fail the run', green.stale.length === 1 && answered.some((l) => /stale/.test(l) && l.includes('age.ts:99:1')));

  const killed = done0.killed;
  check('the strong test kills the mutant, and the check is green with no answers', killed.ok && killed.survivors.length === 0, JSON.stringify(killed) + '\n' + quiet.join('\n'));

  const bred = done0.bred;
  check('a file named engine/mutants/[age].ts is mutated as itself (its glob characters escaped), and its survivor is named', !bred.ok && bred.problems.length === 0 && bred.survivors.length === 1 && bred.survivors[0].key === 'engine/mutants/[age].ts:2:10 EqualityOperator', JSON.stringify(bred));

  const vred = done0.vred;
  check('vitest: a weak .test.tsx leaves a survivor in web/age.ts, and the check is red, naming it', !vred.ok && vred.survivors.length === 1 && vred.survivors[0].key === 'web/age.ts:2:10 EqualityOperator', JSON.stringify(vred));
  const vgreen = done0.vgreen;
  check('vitest: a strong .test.tsx kills it, and the check is green', vgreen.ok && vgreen.survivors.length === 0 && vgreen.problems.length === 0, JSON.stringify(vgreen));

  /* Two mutants of one mutator on one line are two survivors, so one answer cannot hide the other. */
  const bandRed = done0.bandRed;
  const bandKeys = bandRed.survivors.map((s) => s.key);
  check('poison: two survivors of one mutator on one line have two ids', !bandRed.ok && bandKeys.length === 2 && new Set(bandKeys).size === 2 && bandKeys.every((k) => /^engine\/mutants\/band\.ts:1:\d+ EqualityOperator$/.test(k)), JSON.stringify(bandRed));
  const oneAnswer = await checkMutants({ base: band.base, root: band.dir, answersText: `## Equivalent mutants\n- ${bandKeys[0]}: only this one\n`, log: () => {} });
  check('poison: answering one of the two leaves the other unanswered, and the check is red', !oneAnswer.ok && oneAnswer.survivors.filter((s) => s.answer === null).map((s) => s.key).join() === bandKeys[1], JSON.stringify(oneAnswer));
  const bothAnswers = await checkMutants({ base: band.base, root: band.dir, answersText: `## Equivalent mutants\n${bandKeys.map((k) => `- \`${k}\`: r`).join('\n')}\n`, log: () => {} });
  check('answering both (backticked ids) is green', bothAnswers.ok, JSON.stringify(bothAnswers));

  /* A path with a space and a non-ASCII letter: git must not quote it, and the diff reader must not drop it. */
  const oddRed = done0.oddRed;
  check('poison: a file named "é age.ts" is not skipped: its survivor is named', !oddRed.ok && oddRed.survivors.map((s) => s.key).join() === 'engine/mutants/é age.ts:2:10 EqualityOperator', JSON.stringify(oddRed));

  /* The CLI says why it failed: a refused answer line is printed, never a bare exit 1 (PR #1511's first mutation run
     failed in 0.1 s with no output, on a prose line under the heading). */
  const badAnswers = path.join(scratch, 'bad-answers.md');
  fs.writeFileSync(badAnswers, '## Equivalent mutants\n\nNone: this PR changes no TypeScript.\n');
  const said = spawnSync(process.execPath, [path.join(here, 'tools/check-mutants.mjs'), '--base', odd.base, '--answers', badAnswers], { cwd: odd.dir, encoding: 'utf8' });
  check('poison: a refused answer line exits 1 and says why', said.status === 1 && /PROBLEM .*path:line:column mutator/.test(said.stdout + said.stderr), JSON.stringify({ status: said.status, stdout: said.stdout, stderr: said.stderr }));

  /* A signal during a run: exit code, the scratch directory, and the process group. */
  const hang = repoWith('hang', 'weak.test.ts');
  fs.writeFileSync(path.join(hang.dir, 'engine/mutants/weak.test.ts'), "import './age.ts';\nimport test from 'node:test';\nimport fs from 'node:fs';\ntest('hangs', async () => {\n  fs.writeFileSync(process.env.MUTANTS_HANG_FILE!, String(process.pid));\n  await new Promise(() => setInterval(() => {}, 1000));\n});\n");
  git(hang.dir, 'commit', '-q', '-am', 'hang');
  for (const sig of ['SIGTERM', 'SIGHUP']) {
    const pidFile = path.join(scratch, `hang-${sig}.pid`);
    const inTmp = leftovers().length;
    const cli = spawn(process.execPath, [path.join(here, 'tools/check-mutants.mjs'), '--base', hang.base], { cwd: hang.dir, env: { ...process.env, MUTANTS_HANG_FILE: pidFile }, stdio: 'ignore' });
    const exited = new Promise((r) => cli.on('close', (code, s) => r({ code, sig: s })));
    const t0 = Date.now();
    while (!fs.existsSync(pidFile) && Date.now() - t0 < 60_000) await new Promise((r) => setTimeout(r, 50));
    const hungPid = Number(fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8') : 0);
    cli.kill(/** @type {NodeJS.Signals} */ (sig));
    const done = await Promise.race([exited, new Promise((r) => setTimeout(() => r({ code: 'still running' }), 30_000))]);
    if (done.code === 'still running') { cli.kill('SIGKILL'); if (hungPid) try { process.kill(hungPid, 'SIGKILL'); } catch { /* gone */ } }
    await new Promise((r) => setTimeout(r, 300));
    const alive = (pid) => { try { process.kill(pid, 0); } catch { return false; } try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; } };
    check(`${sig} during a run exits ${sig === 'SIGTERM' ? 143 : 129}`, hungPid > 0 && done.code === (sig === 'SIGTERM' ? 143 : 129), JSON.stringify(done));
    check(`${sig} removes the scratch directory`, leftovers().length === inTmp, leftovers().join());
    check(`${sig} leaves no child: the hanging test is dead`, hungPid > 0 && !alive(hungPid), `pid ${hungPid}`);
  }

  /* Over the limit: the long run is not started, the PROBLEM names the count, the estimate, the limit and the biggest files; the CLI exits 1. */
  check('poison: a Stryker that prints no count is a PROBLEM and a red check, never an estimate of 0 and a pass', !done0.garbled.ok && done0.garbled.problems.length === 1 && /count pass.*0 lines that give the total/.test(done0.garbled.problems[0]) && !garbledLog.some((l) => /estimate:|^  stryker \(|survivor /.test(l)), JSON.stringify(done0.garbled) + garbledLog.join('\n'));
  const marks = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').split('\n').filter(Boolean).length : -1;
  check('the node command stops at the first failing file: the second file ran only in the two dry runs, never for a killed mutant', done0.bailRun.ok && marks === 2, `${marks} runs of the second file; ${JSON.stringify(done0.bailRun)}`);
  check('poison: --limit-minutes= (empty) is refused with a PROBLEM line and no run', done0.cliBad.status === 2 && /PROBLEM .*--limit-minutes/.test(done0.cliBad.stdout) && !/estimate:/.test(done0.cliBad.stdout), JSON.stringify(done0.cliBad));
  check('poison: a vitest dry run that wrote no plan is a PROBLEM that says so, and nothing is estimated or run', !done0.noPlanRun.ok && done0.noPlanRun.problems.length === 1 && /no plan of its tests/.test(done0.noPlanRun.problems[0]), JSON.stringify(done0.noPlanRun));
  check('a file whose only changed lines are an import.meta.glob call is left out: no Stryker, and the check passes', done0.globOnly.ok && done0.globOnly.problems.length === 0, JSON.stringify(done0.globOnly));
  check('the vitest run is priced from the plan the plugin wrote (the estimate line is printed), and the real dry run stays green', vlog.some((l) => /estimate: 5 mutants/.test(l)), vlog.join('\n'));
  const cores = defaultConcurrency(os.availableParallelism());
  const planWant = 10 + (100 * (1 + MUTANT_OVERHEAD_MS)) / cores / MIN;
  check('the vitest estimate is made from the plan\'s price (about 10 minutes of dry run and the plan\'s mutants), not from 100 mutants x the dry run (which is about 260)', Math.abs(done0.planRun.estimate - planWant) < 0.5, JSON.stringify({ estimate: done0.planRun.estimate, planWant }));
  const halfMarks = fs.existsSync(halfMarker) ? fs.readFileSync(halfMarker, 'utf8') : '';
  check('poison: when one runner\'s dry run has no count and the other\'s has, neither real run starts (no marker is written) and the check is red', !done0.halfRun.ok && done0.halfRun.problems.length === 1 && halfMarks === '', JSON.stringify(done0.halfRun) + halfMarks);
  const hungCount = Number(fs.existsSync(countHangPid) ? fs.readFileSync(countHangPid, 'utf8') : 0);
  const aliveCount = (() => { try { process.kill(hungCount, 0); } catch { return false; } try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${hungCount}/stat`, 'utf8')); } catch { return false; } })();
  check('poison: a count pass past its own cap (the dry run cap left at its default) is killed and is one PROBLEM that says it timed out and names the cap; no other run starts', !done0.countHang.ok && done0.countHang.problems.length === 1 && /count pass timed out.*0\.01 minutes \(countTimeoutMinutes\)/.test(done0.countHang.problems[0]) && fs.readFileSync(countHangRuns, 'utf8') === 'debug\n' && hungCount > 0 && !aliveCount, JSON.stringify(done0.countHang) + ` pid ${hungCount} alive ${aliveCount}`);
  check('poison: a first-pass dry run past its timeout is a PROBLEM that names the timeout and the way out', !done0.slowRun.ok && done0.slowRun.problems.length === 1 && /dry run timed out.*0\.25 minutes.*owner decides: split the PR, or merge it with this check red/.test(done0.slowRun.problems[0]), JSON.stringify(done0.slowRun));
  /* The vitest run in groups: the real Stryker, two test files (strong, weak), one group for each file, or both in one. */
  const groupLines = (log) => log.filter((l) => /^  stryker \(vitest \d+\/\d+\)/.test(l));
  check('groups: workers 2 over two vitest test files runs two groups, and workers 1 runs one', groupLines(groupLog).length === 2 && /vitest 1\/2/.test(groupLines(groupLog)[0] + groupLines(groupLog)[1]) && /vitest 2\/2/.test(groupLines(groupLog).join()) && groupLines(oneGroupLog).length === 1 && /vitest 1\/1/.test(groupLines(oneGroupLog)[0]), groupLog.join('\n') + '\n--\n' + oneGroupLog.join('\n'));
  check('groups: the survivors of two groups are the survivors of one run (the weak file\'s group leaves a survivor the strong file\'s group kills, so there is none), and none is a problem', JSON.stringify(done0.twoGroups.survivors) === JSON.stringify(done0.oneGroup.survivors) && done0.twoGroups.survivors.length === 0 && done0.twoGroups.ok && done0.oneGroup.ok && done0.twoGroups.problems.length === 0, JSON.stringify(done0.twoGroups) + JSON.stringify(done0.oneGroup));
  check('poison: a group\'s dry run past its timeout is a PROBLEM that names the group (vitest 2/2) and says it timed out, and no real run starts', !done0.groupTimeout.ok && done0.groupTimeout.problems.length === 1 && /vitest 2\/2/.test(done0.groupTimeout.problems[0]) && /timed out/.test(done0.groupTimeout.problems[0]) && !timeoutLog.some((l) => /^  stryker \(/.test(l)), JSON.stringify(done0.groupTimeout) + timeoutLog.join('\n'));
  const groupWant = 10 + (2 * 100 * (1 + MUTANT_OVERHEAD_MS)) / 2 / MIN;
  check('poison: two groups with 10-minute dry runs are one phase (10 minutes of dry run, not 20) and their mutants sum over the workers', Math.abs(done0.groupEstimate.estimate - groupWant) < 0.5, JSON.stringify({ estimate: done0.groupEstimate.estimate, groupWant }));

  check('poison: a group whose real run leaves no report is a PROBLEM naming that group (vitest 2/2), and the check is red, never a pass', !done0.noReport.ok && done0.noReport.problems.length === 1 && /vitest 2\/2/.test(done0.noReport.problems[0]) && /left no report/.test(done0.noReport.problems[0]), JSON.stringify(done0.noReport));
  check('two vitest groups and the node run: a mutant survives only if it survived in all three runs (the other three were killed by one run each)', done0.threeRuns.problems.length === 0 && done0.threeRuns.survivors.map((s) => s.key).join() === 'engine/mutants/age.ts:2:20 EqualityOperator' && done0.threeRuns.survivors.length === 1, JSON.stringify(done0.threeRuns));
  const groupPidN = groupPidNow();
  check('poison: a group whose body throws is one problem naming it, and every other group had ended when the check returned (no Stryker is left running in a removed scratch directory)', !done0.throwRun.ok && done0.throwRun.problems.length === 1 && /vitest 2\/2/.test(done0.throwRun.problems[0]) && groupPidN > 0 && done0.throwRun.groupEndedOnReturn, JSON.stringify(done0.throwRun) + ` pid ${groupPidN}`);
  if (pidAlive(groupPidN)) try { process.kill(groupPidN, 'SIGKILL'); } catch { /* gone */ }

  const overRun = done0.overRun;
  const overLine = over.find((l) => /PROBLEM/.test(l)) ?? '';
  check('poison: with the limit lowered, the check does not run, and the PROBLEM line names the mutants, the estimate, the limit, the biggest file and the owner', !overRun.ok && overRun.survivors.length === 0 && /\d+ mutants/.test(overLine) && /estimated \d+(\.\d+)? minutes/.test(overLine) && /limit of 0 minutes/.test(overLine) && overLine.includes('engine/mutants/age.ts (') && /owner decides/.test(overLine), over.join('\n'));
  check('the over-limit check never started the mutation run', !over.some((l) => /^  survivor /.test(l)) && !over.some((l) => /^  stryker \(/.test(l)));
  const cliOver = done0.cliOver;
  check('the CLI with --limit-minutes 0 prints the PROBLEM line and exits 1', cliOver.status === 1 && /PROBLEM .*owner decides/.test(cliOver.stdout), JSON.stringify({ status: cliOver.status, stdout: cliOver.stdout.slice(-600), stderr: cliOver.stderr.slice(-300) }));
  check('the default limit lets the fixtures through, with the estimate printed', lines.some((l) => /estimate: \d+ mutants/.test(l)), lines.join('\n'));

  /* The count pass leaves out a file with no mutants: a change that is only a type runs no dry run and passes; beside a change with mutants, it does not stop the survivors being named. */
  const typeOnly = repoWith('typeonly', 'strong.test.ts');
  typeOnly.base = git(typeOnly.dir, 'rev-parse', 'HEAD');
  const agePath = path.join(typeOnly.dir, 'engine/mutants/age.ts');
  const ageSrc = fs.readFileSync(agePath, 'utf8');
  fs.writeFileSync(agePath, `${ageSrc}export interface Person {\n  readonly age: number;\n}\n`);
  const typeLog = [];
  const typeRun = await checkMutants({ base: typeOnly.base, root: typeOnly.dir, log: (l) => typeLog.push(l) });
  check('a change that is only a type (an interface in the fixture module) runs no dry run and passes, and the log names the file with 0 mutants', typeRun.ok && typeRun.problems.length === 0 && typeRun.estimate == null && typeLog.some((l) => l.includes('engine/mutants/age.ts') && l.includes('0 mutants')) && !typeLog.some((l) => /^  (?:stryker \(|estimate:)/.test(l)), JSON.stringify(typeRun) + '\n' + typeLog.join('\n'));
  const typeStale = await checkMutants({ base: typeOnly.base, root: typeOnly.dir, answersText: '## Equivalent mutants\n- engine/mutants/age.ts:2:10 EqualityOperator: gone\n', log: () => {} });
  check('with every changed file at 0 mutants, an answer is returned as stale', typeStale.ok && typeStale.stale.length === 1, JSON.stringify(typeStale));
  const mixed = repoWith('mixed', 'weak.test.ts');
  mixed.base = git(mixed.dir, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(mixed.dir, 'engine/mutants/age.ts'), `${ageSrc}export interface Person {\n  readonly age: number;\n}\nexport const isMinor = (age: number): boolean => age < 18;\n`);
  const mixedLog = [];
  const mixedRun = await checkMutants({ base: mixed.base, root: mixed.dir, log: (l) => mixedLog.push(l) });
  check('a type beside a change with mutants still runs, and names its survivors', !mixedRun.ok && mixedRun.problems.length === 0 && mixedRun.survivors.length > 0 && mixedRun.survivors.every((x) => x.key.startsWith('engine/mutants/age.ts:7:')) && mixedLog.some((l) => /^  stryker \(node\)/.test(l)) && mixedLog.some((l) => /age\.ts: \d+ mutants/.test(l)), JSON.stringify(mixedRun) + '\n' + mixedLog.join('\n'));

  const none = [];
  const nothing = await checkMutants({ base: 'HEAD', root: here, log: (l) => none.push(l) });
  check('no changed lines is printed and passes', nothing.ok && none.some((l) => /no changed lines/.test(l)), none.join('\n'));
  const staleLines = [];
  const staleOnly = await checkMutants({ base: 'HEAD', root: here, answersText: '## Equivalent mutants\n- engine/x.ts:1:1 Y: gone\n', log: (l) => staleLines.push(l) });
  check('with no changed lines, the answers are still printed as stale', staleOnly.ok && staleOnly.stale.length === 1 && staleLines.some((l) => /stale/.test(l) && l.includes('engine/x.ts:1:1')), staleLines.join('\n'));
  const noRef = await checkMutants({ base: 'no-such-ref-anywhere', root: here, log: () => {} });
  check('a base ref that does not exist fails the run', !noRef.ok && noRef.problems[0].includes('no-such-ref-anywhere'), JSON.stringify(noRef));
  const dash = await checkMutants({ base: '--output=/tmp/should-not-exist-mutants', root: here, log: () => {} });
  check('poison: a --base that starts with "-" is refused before git sees it as an option', !dash.ok && /not a commit/.test(dash.problems[0]) && !fs.existsSync('/tmp/should-not-exist-mutants'), JSON.stringify(dash));
  check('no scratch directory is left behind', leftovers().length === tmpBefore.length);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log(`  (took ${((Date.now() - started) / 1000).toFixed(1)} s)`);
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
