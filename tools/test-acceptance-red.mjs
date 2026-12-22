/**
 * Tests for tools/check-acceptance-red.mjs: `judge` on literal cases, the four report parsers on literal reports
 * (their shapes copied from real runs) and on a runner's real output for a missing import, and one end-to-end run of
 * the check on a fixture pack of node tests against HEAD. The real runs use scratch directories in os.tmpdir(), and
 * everything is removed in a finally.
 *
 * The end-to-end run skips the repository's own type check (`typecheck: null`), which is about a minute a run; the
 * type-check path is driven on a command that fails the way tsc does. The check's CI default stays the full one.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { layPack } from './acceptance.mjs';
import {
  judge, parseJunit, parseVitestJson, parsePlaywrightJson, parseSqlReport, parseArgs, runnerOf, typeErrorsByFile, checkRed, linkModules, CACHE_DIRS, layAmended,
} from './check-acceptance-red.mjs';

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

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ---- .github/workflows/acceptance.yml: the shape that keeps the job looking at a pack ---- */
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

/** Problems with the acceptance workflow's text; [] when it is as it must be. */
function acceptanceWorkflowProblems(text) {
  const out = [];
  let doc;
  try { doc = parseYaml(text); } catch (e) { return [`does not parse: ${String(e.message).split('\n')[0]}`]; }
  out.push(...pipefailProblems(doc));
  const pr = doc?.on?.pull_request;
  for (const key of ['paths-ignore', 'paths']) {
    const globs = [pr?.[key]].flat().filter((g) => typeof g === 'string');
    if (globs.some((g) => /^!?docs\/(plans\/)?\*\*|^docs\/plans/.test(g)) || (key === 'paths-ignore' && globs.length)) out.push(`pull_request has ${key} ${JSON.stringify(globs)}, which can skip a PR that only touches docs/plans/**`);
  }
  const steps = Object.values(doc?.jobs ?? {}).flatMap((j) => (Array.isArray(j?.steps) ? j.steps : []));
  const checkout = steps.find((s) => typeof s?.uses === 'string' && s.uses.startsWith('actions/checkout'));
  if (!checkout || checkout.with?.['fetch-depth'] !== 0) out.push('checkout lacks fetch-depth: 0');
  if (!steps.some((s) => typeof s?.run === 'string' && /\bremoved\b/.test(s.run) && /\bamendment\b/.test(s.run) && /process\.exit|exit 1/.test(s.run))) out.push('no step fails on a removed entry without an amendment');
  /* The camera's laid tests open a headless shell, which only this job installs, so no other runner picks them up (#2155). */
  const install = steps.findIndex((s) => typeof s?.run === 'string' && /playwright install\b[^\n]*chromium/.test(s.run));
  const camera = steps.findIndex((s) => typeof s?.run === 'string' && /--test\b[^\n]*tools\/hype\/\*\.test\.ts/.test(s.run));
  if (camera < 0) out.push('no step runs the camera\'s tests (tools/hype/*.test.ts) on the head');
  else if (install < 0 || install > camera) out.push('the step running tools/hype/*.test.ts comes before Chromium is installed');
  /* The camera's video clock decodes its clips with ffmpeg and ffprobe, which the runner does not have. */
  const ffmpeg = steps.findIndex((s) => typeof s?.run === 'string' && /apt-get install\b[^\n]*\bffmpeg\b/.test(s.run));
  if (camera >= 0 && (ffmpeg < 0 || ffmpeg > camera)) out.push('no step installs ffmpeg before the camera\'s tests run');
  const t = Object.values(doc?.jobs ?? {})[0]?.['timeout-minutes'];
  if (!(typeof t === 'number' && t >= 60)) out.push(`timeout-minutes is ${JSON.stringify(t)}, under 60`);
  return out;
}
const acceptanceYml = fs.readFileSync(path.join(here, '.github/workflows/acceptance.yml'), 'utf8');
check('acceptance.yml is as the plan holds it', acceptanceWorkflowProblems(acceptanceYml).length === 0, acceptanceWorkflowProblems(acceptanceYml).join('; '));
check('poison: a paths-ignore of docs/plans/** in acceptance.yml fails the check', acceptanceWorkflowProblems(acceptanceYml.replace('    types: [opened, synchronize, reopened, ready_for_review]\n', "    types: [opened, synchronize, reopened, ready_for_review]\n    paths-ignore: ['docs/plans/**']\n")).some((p) => /paths-ignore/.test(p)));
check('poison: acceptance.yml without pipefail fails the check', acceptanceWorkflowProblems(acceptanceYml.replace('bash -euo pipefail {0}', 'bash -e {0}')).some((p) => /pipefail/.test(p)));
check('poison: acceptance.yml with a timeout under 60 fails the check', acceptanceWorkflowProblems(acceptanceYml.replace('timeout-minutes: 60', 'timeout-minutes: 30')).some((p) => /timeout/.test(p)));
check('poison: a shallow checkout in acceptance.yml fails the check', acceptanceWorkflowProblems(acceptanceYml.replace('fetch-depth: 0', 'fetch-depth: 1')).some((p) => /fetch-depth/.test(p)));
check('poison: acceptance.yml without the step running the camera\'s tests fails the check', acceptanceWorkflowProblems(acceptanceYml.replaceAll('tools/hype/*.test.ts', 'tools/hype/none')).some((p) => /camera/.test(p)));
check('poison: acceptance.yml without ffmpeg installed before the camera\'s tests fails the check', acceptanceWorkflowProblems(acceptanceYml.replaceAll('ffmpeg', 'ffnothing')).some((p) => /ffmpeg/.test(p)));
check('poison: no step failing on a removed test without an amendment fails the check', acceptanceWorkflowProblems(acceptanceYml.replaceAll('amendment', 'amend')).some((p) => /removed/.test(p)));

/* The laid-packs step proves the amended tests red; the planned-packs step proves the pack as written. */
{
  const steps = Object.values(parseYaml(acceptanceYml)?.jobs ?? {}).flatMap((j) => j?.steps ?? []);
  const laidStep = steps.find((s) => s?.name === 'Laid packs are red on the merge base');
  const plannedStep = steps.find((s) => s?.name === 'Planned packs are red on the base');
  check('acceptance.yml: the laid-packs step passes --amended', /check-acceptance-red\.mjs\b[^\n]*--amended/.test(laidStep?.run ?? ''), laidStep?.run);
  check('acceptance.yml: the planned-packs step does not pass --amended', !!plannedStep && /check-acceptance-red\.mjs/.test(plannedStep.run) && !/--amended/.test(plannedStep.run), plannedStep?.run);
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'acceptance-red-test-'));
const F = 'x.acceptance.test.ts';
const c = (name, outcome, error = null) => ({ file: F, name, outcome, error });
const verdictOf = (cases, i = 0) => judge(cases).verdicts[i];

try {
  /* ---- judge, on literal cases ---- */
  check('a case that fails on its behavior is red, and the run passes', (() => { const j = judge([c('answers 42', 'failed', 'not built')]); return j.ok && j.verdicts[0].verdict === 'red'; })());
  check('poison: a case that passes on the base, without [holds], fails the run, by name', (() => {
    const j = judge([c('answers 42', 'failed', 'not built'), c('already works', 'passed')]);
    return !j.ok && j.verdicts[1].ok === false && j.verdicts[1].name === 'already works' && j.verdicts[1].verdict === 'green' && j.verdicts[1].why.includes('passes on the base');
  })());
  for (const [what, error] of [
    ['a missing module', "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/t/probe.ts' imported from /t/x.acceptance.test.ts"],
    ['a missing module (Cannot find module)', "Cannot find module './probe' imported from /t/x.acceptance.test.tsx"],
    ['a missing module (vite)', 'Failed to resolve import "./probe" from "web/x.acceptance.test.tsx". Does the file exist?'],
    ['a missing export', "SyntaxError: The requested module './probe.ts' does not provide an export named 'probe'"],
    ['a missing export (is not exported)', 'Error: "probe" is not exported by "probe.ts"'],
    ['a syntax error', 'SyntaxError: Unexpected token }'],
    ['a missing function', 'psql:<stdin>:12: ERROR:  function public.make_thing(integer) does not exist'],
    ['a missing relation', 'psql:<stdin>:3: ERROR:  relation "public.things" does not exist'],
  ]) {
    const v = verdictOf([c('answers 42', 'failed', error)]);
    check(`poison: a case that fails on ${what} is not red, and fails the run`, v.verdict === 'not-red' && !v.ok, JSON.stringify(v));
  }
  check('a timed-out case is not red', (() => { const v = verdictOf([c('answers 42', 'timedOut', 'test timed out after 100ms')]); return v.verdict === 'not-red' && !v.ok; })());
  check('a [holds] case that fails is red, so the run fails', (() => { const v = verdictOf([c('keeps working [holds]', 'failed', 'expected 1 to be 2')]); return v.verdict === 'red' && !v.ok; })());
  check('a [holds] case that passes is green, so the run passes', (() => { const j = judge([c('keeps working [holds]', 'passed')]); return j.ok && j.verdicts[0].verdict === 'green'; })());
  check('a [holds] case that fails on a missing module is not red and fails the run', (() => { const v = verdictOf([c('keeps working [holds]', 'failed', 'Cannot find module')]); return v.verdict === 'not-red' && !v.ok; })());
  check('a file that never loaded, a runner with no report and a skipped case are each not red', (() => {
    const j = judge([c('a', 'failed', 'the file failed before any case ran: boom'), c('b', 'failed', 'the runner produced no report: exit 1'), c('c', 'failed', 'skipped: the case did not run')]);
    return j.verdicts.every((v) => v.verdict === 'not-red');
  })());
  check('judge of no cases passes (the caller refuses an empty run)', judge([]).ok === true);

  /* ---- parsers, on literal reports (shapes copied from real runs) ---- */
  const junit = `<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="passes" time="0.001235" classname="test"/>
	<testcase name="fails" time="0.000460" classname="test" failure="1 == 2">
		<failure type="testCodeFailure" message="1 == 2">
[Error [ERR_TEST_FAILURE]: 1 == 2] { code: 'ERR_TEST_FAILURE' }
		</failure>
	</testcase>
	<testsuite name="group" time="0.001349" disabled="0" errors="0" tests="2" failures="1" skipped="0" hostname="vm">
		<testcase name="inner [holds]" time="0.000156" classname="test" failure="x &lt; y &amp; z">
			<failure type="testCodeFailure" message="x &lt; y &amp; z">
Error: x
			</failure>
		</testcase>
	</testsuite>
	<testcase name="tm" time="0.100771" classname="test" failure="test timed out after 100ms">
		<failure type="testTimeoutFailure" message="test timed out after 100ms">
[Error] x
		</failure>
	</testcase>
	<testcase name="skipped" time="0.000093" classname="test">
		<skipped type="skipped" message="true"/>
	</testcase>
	<!-- tests 5 -->
</testsuites>`;
  const jc = parseJunit(junit, F);
  check('junit: passed, failed (with its message), nested (suite > case, entities decoded), timed out and skipped',
    jc.length === 5 && jc[0].outcome === 'passed' && jc[1].outcome === 'failed' && jc[1].error === '1 == 2'
    && jc[2].name === 'group > inner [holds]' && jc[2].error === 'x < y & z' && jc[3].outcome === 'timedOut' && jc[4].error.startsWith('skipped:'), JSON.stringify(jc));
  const fileJunit = `<testsuites>\n\t<testcase name="/tmp/t/${F}" time="0.06" classname="test" failure="test failed">\n\t\t<failure type="testCodeFailure" message="test failed">\n[Error: test failed] { code: 'ERR_TEST_FAILURE' }\n\t\t</failure>\n\t</testcase>\n</testsuites>`;
  const spec = "node:internal/modules/esm/resolve:275\n    throw new ERR_MODULE_NOT_FOUND(\n\nError [ERR_MODULE_NOT_FOUND]: Cannot find module '/tmp/t/probe.ts' imported from /tmp/t/x.acceptance.test.ts\n    at finalizeResolution\n";
  const fc = parseJunit(fileJunit, F, spec);
  check('junit: a file that failed to load is one case named for the file, with the spec reporter\'s reason, and is not red',
    fc.length === 1 && fc[0].name === F && fc[0].error.includes('ERR_MODULE_NOT_FOUND') && verdictOf(fc).verdict === 'not-red', JSON.stringify(fc));

  const vitest = JSON.stringify({ testResults: [{ status: 'failed', message: '', name: '/t/b.test.tsx', assertionResults: [
    { ancestorTitles: ['g'], fullName: 'g passes [holds]', status: 'passed', title: 'passes [holds]', failureMessages: [] },
    { ancestorTitles: ['g'], fullName: 'g fails', status: 'failed', title: 'fails', failureMessages: ['AssertionError: expected 1 to be 2 // Object.is equality\n    at /t/b.test.tsx:5:33'] },
    { ancestorTitles: ['g'], fullName: 'g slow', status: 'failed', title: 'slow', failureMessages: ['Error: Test timed out in 5000ms.\n    at x'] },
    { ancestorTitles: ['g'], fullName: 'g uses missing export', status: 'failed', title: 'uses missing export', failureMessages: ['TypeError: (0 , __vite_ssr_import_1__.y) is not a function\n    at x'] },
    { ancestorTitles: ['g'], fullName: 'g sk', status: 'skipped', title: 'sk', failureMessages: [] },
  ] }] });
  const vc = parseVitestJson(vitest, 'web/b.test.tsx');
  check('vitest json: passed, failed (first line), timed out, a missing export seen through vite, skipped',
    vc.length === 5 && vc[0].outcome === 'passed' && vc[1].error === 'AssertionError: expected 1 to be 2 // Object.is equality' && vc[2].outcome === 'timedOut'
    && verdictOf(vc, 3).verdict === 'not-red' && vc[4].error.startsWith('skipped:') && verdictOf(vc, 1).verdict === 'red', JSON.stringify(vc));
  const vfile = parseVitestJson(JSON.stringify({ testResults: [{ assertionResults: [], status: 'failed', message: 'Failed to resolve import "./missing" from "web/a.acceptance.test.tsx". Does the file exist?', name: '/t/a.acceptance.test.tsx' }] }), 'web/a.acceptance.test.tsx');
  check('vitest json: a file that failed to load is one case, not red', vfile.length === 1 && verdictOf(vfile).verdict === 'not-red', JSON.stringify(vfile));

  const pw = JSON.stringify({ suites: [{ title: 'zy.acceptance.spec.ts', file: 'zy.acceptance.spec.ts', specs: [
    { title: 'sk', tests: [{ expectedStatus: 'skipped', results: [{ status: 'skipped', errors: [] }], status: 'skipped' }] },
    { title: 'slow', tests: [{ expectedStatus: 'passed', results: [{ status: 'timedOut', error: { message: '\u001b[31mTest timeout of 300ms exceeded.\u001b[39m' } }], status: 'unexpected' }] },
  ], suites: [{ title: 'grp', specs: [
    { title: 'passes', tests: [{ expectedStatus: 'passed', results: [{ status: 'passed', errors: [] }], status: 'expected' }] },
    { title: 'fails [holds]', tests: [{ expectedStatus: 'passed', results: [{ status: 'failed', error: { message: 'Error: \u001b[2mexpect(\u001b[22m\u001b[31mreceived\u001b[39m\u001b[2m).\u001b[22mtoBe\u001b[2m(\u001b[22mexpected) // Object.is equality\n\nExpected: 2' } }], status: 'unexpected' }] },
  ] }] }], errors: [] });
  const pc = parsePlaywrightJson(pw, 'e2e/zy.acceptance.spec.ts');
  check('playwright json: nested names, ANSI removed, timed out, skipped',
    pc.length === 4 && pc.some((x) => x.name === 'grp > passes' && x.outcome === 'passed') && pc.some((x) => x.name === 'grp > fails [holds]' && x.error === 'Error: expect(received).toBe(expected) // Object.is equality')
    && pc.some((x) => x.name === 'slow' && x.outcome === 'timedOut') && pc.some((x) => x.name === 'sk' && x.error.startsWith('skipped:')), JSON.stringify(pc));
  const pfile = parsePlaywrightJson(JSON.stringify({ suites: [], errors: [{ message: "Error: Cannot find module '/t/e2e/nothere.ts' imported from /t/e2e/zz.acceptance.spec.ts" }] }), 'e2e/zz.acceptance.spec.ts');
  check('playwright json: a file that failed to load is one case, not red', pfile.length === 1 && verdictOf(pfile).verdict === 'not-red', JSON.stringify(pfile));

  const sqlReport = JSON.stringify({ shard: { i: 1, n: 1 }, files: [
    { name: '0042-thing.holds.acceptance.sql', outcome: 'passed', error: null, seconds: 1 },
    { name: '0043-thing.acceptance.sql', outcome: 'failed', error: 'psql:<stdin>:7: ERROR:  not built', seconds: 1 },
    { name: '0044-thing.acceptance.sql', outcome: 'failed', error: 'did not finish within 120s and was killed: a hang', seconds: 120 },
    { name: '0045-thing.acceptance.sql', outcome: 'failed', error: 'psql:<stdin>:7: ERROR:  function public.make() does not exist', seconds: 1 },
  ] });
  const s1 = parseSqlReport(sqlReport, 'supabase/tests/0042-thing.holds.acceptance.sql');
  const s2 = parseSqlReport(sqlReport, 'supabase/tests/0043-thing.acceptance.sql');
  const s3 = parseSqlReport(sqlReport, 'supabase/tests/0044-thing.acceptance.sql');
  const s4 = parseSqlReport(sqlReport, 'supabase/tests/0045-thing.acceptance.sql');
  check('sql report: a file is one case; .holds. marks [holds]; its error is the report\'s',
    s1.length === 1 && s1[0].name === '0042-thing.holds.acceptance.sql [holds]' && s1[0].outcome === 'passed' && s2[0].name === '0043-thing.acceptance.sql' && s2[0].error.includes('not built')
    && verdictOf(s1).ok && verdictOf(s2).verdict === 'red', JSON.stringify([s1, s2]));
  check('sql report: a killed file is timed out, a missing function is not red, an absent file is a runner with no report',
    s3[0].outcome === 'timedOut' && verdictOf(s4).verdict === 'not-red' && parseSqlReport(sqlReport, 'supabase/tests/0099-x.acceptance.sql')[0].error.startsWith('the runner produced no report'));

  /* Small pieces. */
  check('runnerOf picks each runner by name', runnerOf('a/b.acceptance.test.ts') === 'node' && runnerOf('web/b.acceptance.test.tsx') === 'vitest' && runnerOf('e2e/b.acceptance.spec.ts') === 'e2e' && runnerOf('supabase/tests/0042-b.acceptance.sql') === 'sql');
  check('parseArgs reads --base, --typecheck and the packs', (() => {
    const a = parseArgs(['--base', 'origin/main', '--typecheck=none', 'p1', 'p2']);
    const b = parseArgs(['--base=HEAD', 'p1']);
    return a.base === 'origin/main' && a.typecheck === null && a.packs.map((x) => x.dir).join() === 'p1,p2' && a.packs.every((x) => x.tasks === null) && b.typecheck.join(' ') === 'npm run typecheck';
  })());
  check('parseArgs refuses no base and no pack', (() => { try { parseArgs(['p']); return false; } catch { /* expected */ } try { parseArgs(['--base', 'HEAD']); return false; } catch { return true; } })());
  check('parseArgs: --amended is opt-in', (() => {
    const a = parseArgs(['--base', 'HEAD', '--amended', 'p1']);
    const b = parseArgs(['--base', 'HEAD', 'p1']);
    return a.amended === true && a.packs[0].dir === 'p1' && b.amended === false;
  })());
  check('parseArgs: <pack>:<ids> gives { dir, tasks }, a bare pack tasks null, and an empty list is refused', (() => {
    const a = parseArgs(['--base', 'HEAD', 'p1:1,2', 'p2', 'p3:3']);
    let refused = false;
    try { parseArgs(['--base', 'HEAD', 'p1:']); } catch { refused = true; }
    return JSON.stringify(a.packs) === JSON.stringify([{ dir: 'p1', tasks: ['1', '2'] }, { dir: 'p2', tasks: null }, { dir: 'p3', tasks: ['3'] }]) && refused;
  })());
  check('type errors are grouped by file', (() => {
    const e = typeErrorsByFile("a/b.ts(3,5): error TS2322: Type 'x' is not assignable.\na/b.ts(9,1): error TS2304: Cannot find name 'y'.\nc.ts(1,1): error TS1005: ';' expected.\nFound 3 errors.");
    return e.length === 2 && e[0].file === 'a/b.ts' && e[0].count === 2 && e[1].file === 'c.ts';
  })());

  /* ---- laying with amendments: the newest amendment's text, and an empty newest one leaves the test out ---- */
  {
    const tree = path.join(scratch, 'amended');
    const w = (rel, text) => { const f = path.join(tree, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    w('docs/plans/plan.md', '# plan\n');
    const pk = path.join(tree, 'docs/plans/x-acceptance');
    const entry = (name, kind = 'test') => ({ source: `files/tools/${name}`, target: `tools/${name}`, task: '1', kind });
    const names = ['a', 'b', 'c', 'd'].map((n) => `${n}.acceptance.test.ts`);
    fs.mkdirSync(path.join(pk, 'files/tools'), { recursive: true });
    fs.mkdirSync(path.join(pk, 'amendments'));
    fs.writeFileSync(path.join(pk, 'manifest.json'), JSON.stringify({ plan: 'docs/plans/plan.md', boundary: { 1: [] }, files: [...names.map((n) => entry(n)), entry('stub.ts', 'stub')] }));
    for (const n of [...names, 'stub.ts']) fs.writeFileSync(path.join(pk, 'files/tools', n), `original ${n}\n`);
    const am = (file, text) => fs.writeFileSync(path.join(pk, 'amendments', file), text);
    am('01-a.acceptance.test.ts', 'first a\n');
    am('02-a.acceptance.test.ts', 'second a\n');
    am('01-b.acceptance.test.ts', '');
    am('01-c.acceptance.test.ts', 'first c\n');
    am('02-c.acceptance.test.ts', '');
    fs.writeFileSync(path.join(pk, 'amendments/README.md'), ['# Amendments',
      '01 tools/a.acceptance.test.ts (Task 1): one', '02 tools/a.acceptance.test.ts (Task 1): two',
      '01 tools/b.acceptance.test.ts (Task 1): removed', '01 tools/c.acceptance.test.ts (Task 1): one', '02 tools/c.acceptance.test.ts (Task 1): removed', ''].join('\n'));
    const lay = (fn, name) => { const dest = path.join(scratch, name); fs.mkdirSync(dest); fn(pk, dest, tree); return (rel) => (fs.existsSync(path.join(dest, rel)) ? fs.readFileSync(path.join(dest, rel), 'utf8') : null); };
    const amended = lay(layAmended, 'laid-amended');
    check('layAmended lays the newest amendment where there is one', amended('tools/a.acceptance.test.ts') === 'second a\n', String(amended('tools/a.acceptance.test.ts')));
    check('layAmended leaves a test with an empty newest amendment out', amended('tools/b.acceptance.test.ts') === null && amended('tools/c.acceptance.test.ts') === null);
    check('layAmended lays the original of a test with no amendment, and the stubs', amended('tools/d.acceptance.test.ts') === 'original d.acceptance.test.ts\n' && amended('tools/stub.ts') === 'original stub.ts\n');
    const plain = lay(layPack, 'laid-plain');
    check('layPack, without the flag, lays every original', plain('tools/a.acceptance.test.ts') === 'original a.acceptance.test.ts\n' && plain('tools/b.acceptance.test.ts') === 'original b.acceptance.test.ts\n');
    /* A README line for a target the manifest does not name is a problem amendmentsOf reports, and laying refuses on it. */
    fs.appendFileSync(path.join(pk, 'amendments/README.md'), '01 tools/not-in-manifest.acceptance.test.ts (Task 1): stray\n');
    fs.writeFileSync(path.join(pk, 'amendments/01-not-in-manifest.acceptance.test.ts'), 'stray\n');
    check('layAmended throws, naming the pack, when amendmentsOf reports a problem', (() => {
      const dest = path.join(scratch, 'laid-bad');
      fs.mkdirSync(dest);
      try { layAmended(pk, dest, tree); return false; } catch (e) { return e.message.startsWith(`${pk}: `) && e.message.length > pk.length + 2; }
    })());
  }

  /* ---- --amended also lays the head's newest amendment of another pack's test that is laid on the base ---- */
  {
    const repo = path.join(scratch, 'otherpack');
    fs.mkdirSync(repo);
    fs.symlinkSync(path.join(here, 'node_modules'), path.join(repo, 'node_modules'), 'dir');
    const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo, encoding: 'utf8' });
    const w = (rel, text) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    git('init', '-q');
    w('.gitignore', 'node_modules\n');
    w('docs/plans/plan.md', '# plan\n');
    const mk = (dir, tests) => {
      dir = path.relative(repo, path.resolve(repo, dir));
      for (const t of tests) w(`${dir}/files/tools/${t.name}`, t.text);
      w(`${dir}/manifest.json`, JSON.stringify({ plan: 'docs/plans/plan.md', boundary: { 1: [] }, files: tests.map((t) => ({ source: `files/tools/${t.name}`, target: `tools/${t.name}`, task: '1', kind: 'test' })) }));
    };
    const A = 'docs/plans/a-acceptance';
    const B = path.join(repo, 'docs/plans/b-acceptance');
    mk(A, [{ name: 'a.acceptance.test.ts', text: '// OLD\n' }, { name: 'gone.acceptance.test.ts', text: '// OLD\n' }]);
    mk(B, [{ name: 'b.acceptance.test.ts', text: "import test from 'node:test';\ntest('b answers 42', () => { throw new Error('not built'); });\n" }]);
    /* Pack A's tests are laid on the base as their originals. */
    w('tools/a.acceptance.test.ts', '// OLD\n');
    w('tools/gone.acceptance.test.ts', '// OLD\n');
    git('add', '-A');
    git('commit', '-qm', 'base');
    /* The head amends A's tests: one is rewritten, one is removed. */
    w(`${A}/amendments/01-a.acceptance.test.ts`, '// NEW\n');
    w(`${A}/amendments/01-gone.acceptance.test.ts`, '');
    w(`${A}/amendments/README.md`, '# Amendments\n01 tools/a.acceptance.test.ts (Task 1): reads the new type\n01 tools/gone.acceptance.test.ts (Task 1): removed\n');
    /* The type check stands in for tsc: it fails, as tsc does, on a test of A that still reads the old type. */
    const tc = [process.execPath, '-e', "const fs=require('fs');let bad=0;for(const f of ['tools/a.acceptance.test.ts','tools/gone.acceptance.test.ts']){if(fs.existsSync(f)&&/OLD/.test(fs.readFileSync(f,'utf8'))){console.log(f+\"(1,1): error TS2345: the old type\");bad=1}}process.exit(bad)"];
    const lines = [];
    const r = await checkRed({ base: 'HEAD', packs: [B], typecheck: tc, amended: true, root: repo, log: (l) => lines.push(l) });
    check('--amended: another pack\'s test the head amends is laid as amended on the base, so no type problem is reported for it', r.problems.length === 0 && r.ok && r.verdicts.length === 1, JSON.stringify(r.problems) + lines.join('\n'));
    check('--amended: that is logged, for the rewritten test and the removed one', lines.some((l) => /laid as amended \(other pack\)\s+tools\/a\.acceptance\.test\.ts/.test(l)) && lines.some((l) => /removed by amendment \(other pack\)\s+tools\/gone\.acceptance\.test\.ts/.test(l)), lines.join('\n'));
    check('--amended: another pack\'s cases are not judged', r.verdicts.every((v) => v.file === 'tools/b.acceptance.test.ts'), JSON.stringify(r.verdicts));
    const plain = await checkRed({ base: 'HEAD', packs: [B], typecheck: tc, root: repo, log: () => {} });
    check('poison: without --amended the old text stays, and the type check reports it', !plain.ok && plain.problems.some((p) => p.includes('tools/a.acceptance.test.ts')), JSON.stringify(plain.problems));
  }

  /* ---- a runner's real output for a missing import, then judged ---- */
  const real = path.join(scratch, 'real');
  fs.mkdirSync(real);
  fs.symlinkSync(path.join(here, 'node_modules'), path.join(real, 'node_modules'), 'dir');
  const put = (name, text) => fs.writeFileSync(path.join(real, name), text);
  put('mod.ts', 'export const y = 1;\n');
  put('a.acceptance.test.ts', "import test from 'node:test';\nimport { probe } from './nowhere.ts';\ntest('uses a missing module', () => { probe(); });\n");
  put('c.acceptance.test.ts', "import test from 'node:test';\nimport { probe } from './mod.ts';\ntest('uses a missing export', () => { probe(); });\n");
  put('a.acceptance.test.tsx', "import { test } from 'vitest';\nimport { probe } from './nowhere';\ntest('uses a missing module', () => { probe(); });\n");
  put('a.acceptance.spec.ts', "import { test } from '@playwright/test';\nimport { probe } from './nowhere.ts';\ntest('uses a missing module', async () => { probe(); });\n");
  const sh = (cmd, args, env = {}) => spawnSync(cmd, args, { cwd: real, encoding: 'utf8', env: { ...process.env, ...env } });
  const node = (file, tag) => {
    sh(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', '--test', '--test-reporter=junit', `--test-reporter-destination=${tag}.xml`, '--test-reporter=spec', `--test-reporter-destination=${tag}.spec`, file]);
    return parseJunit(fs.readFileSync(path.join(real, `${tag}.xml`), 'utf8'), file, fs.readFileSync(path.join(real, `${tag}.spec`), 'utf8'));
  };
  const rn = node('a.acceptance.test.ts', 'n1');
  check('node, real output: a missing import is one file-level case, and judge calls it not red', rn.length === 1 && rn[0].error.includes('ERR_MODULE_NOT_FOUND') && verdictOf(rn).verdict === 'not-red', JSON.stringify(rn));
  const re = node('c.acceptance.test.ts', 'n2');
  check('node, real output: a missing export is not red', re.length === 1 && /does not provide an export named/.test(re[0].error) && verdictOf(re).verdict === 'not-red', JSON.stringify(re));
  sh('npx', ['vitest', 'run', 'a.acceptance.test.tsx', '--reporter=json', '--outputFile=v.json']);
  const rv = parseVitestJson(fs.readFileSync(path.join(real, 'v.json'), 'utf8'), 'a.acceptance.test.tsx');
  check('vitest, real output: a missing import is one file-level case, and judge calls it not red', rv.length === 1 && /Cannot find module|Failed to resolve import/.test(rv[0].error) && verdictOf(rv).verdict === 'not-red', JSON.stringify(rv));
  sh(process.execPath, [path.join(real, 'node_modules/@playwright/test/cli.js'), 'test', 'a.acceptance.spec.ts', '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: path.join(real, 'p.json') });
  const rp = parsePlaywrightJson(fs.readFileSync(path.join(real, 'p.json'), 'utf8'), 'a.acceptance.spec.ts');
  check('playwright, real output: a missing import is one file-level case, and judge calls it not red', rp.length >= 1 && /Cannot find module/.test(rp[0].error) && judge(rp).verdicts.every((v) => v.verdict === 'not-red'), JSON.stringify(rp));

  /* ---- end to end, on the fixture pack, against HEAD ---- */
  const worktrees = () => spawnSync('git', ['worktree', 'list', '--porcelain'], { cwd: here, encoding: 'utf8' }).stdout;
  const before = worktrees();
  const pack = path.join(here, 'tools/fixtures/acceptance-red/good');
  const quiet = [];
  const started = Date.now();
  const good = await checkRed({ base: 'HEAD', packs: [pack], typecheck: null, root: here, log: (l) => quiet.push(l) });
  check('end to end: the stub that throws "not built" and its test pass the check on HEAD', good.ok && good.verdicts.length === 2
    && good.verdicts.some((v) => v.name === 'probe answers 42' && v.verdict === 'red') && good.verdicts.some((v) => v.name.includes('[holds]') && v.verdict === 'green'),
  JSON.stringify(good) + quiet.join('\n'));
  check('end to end: the worktree is gone after a passing run', worktrees() === before && !fs.readdirSync(os.tmpdir()).some((d) => d.startsWith('acceptance-red-') && fs.existsSync(path.join(os.tmpdir(), d, 'tree'))));

  /* The same pack with its stub entry left out: a copy of the pack whose manifest names only the test. */
  const bare = path.join(scratch, 'bare');
  fs.cpSync(pack, bare, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(bare, 'manifest.json'), 'utf8'));
  m.files = m.files.filter((e) => e.kind !== 'stub');
  fs.writeFileSync(path.join(bare, 'manifest.json'), JSON.stringify(m));
  const lines = [];
  const bad = await checkRed({ base: 'HEAD', packs: [bare], typecheck: null, root: here, log: (l) => lines.push(l) });
  check('end to end: the same pack with its stub left out fails the check, on the missing module', !bad.ok && bad.verdicts.length > 0 && bad.verdicts.every((v) => v.verdict === 'not-red' && !v.ok)
    && /ERR_MODULE_NOT_FOUND|Cannot find module/.test(bad.verdicts[0].why), JSON.stringify(bad.verdicts));
  check('end to end: the worktree is gone after a failing run', worktrees() === before && !fs.readdirSync(os.tmpdir()).some((d) => d.startsWith('acceptance-red-') && fs.existsSync(path.join(os.tmpdir(), d, 'tree'))));
  console.log(`  (both runs took ${((Date.now() - started) / 1000).toFixed(1)} s)`);

  /* --amended, with the pack's only test removed by an empty amendment: nothing is left to prove red. */
  {
    const gone = path.join(scratch, 'gone');
    fs.cpSync(pack, gone, { recursive: true });
    const gm = JSON.parse(fs.readFileSync(path.join(gone, 'manifest.json'), 'utf8'));
    gm.files = gm.files.filter((e) => e.kind === 'test');
    fs.writeFileSync(path.join(gone, 'manifest.json'), JSON.stringify(gm));
    const target = gm.files[0].target;
    fs.mkdirSync(path.join(gone, 'amendments'));
    fs.writeFileSync(path.join(gone, 'amendments', `01-${path.posix.basename(target)}`), '');
    fs.writeFileSync(path.join(gone, 'amendments/README.md'), `# Amendments\n01 ${target} (Task ${gm.files[0].task}): removed\n`);
    const glines = [];
    const g = await checkRed({ base: 'HEAD', packs: [gone], typecheck: null, amended: true, root: here, log: (l) => glines.push(l) });
    check('--amended: a pack whose only test is removed by an empty amendment fails, proving nothing red', !g.ok && g.verdicts.length === 0
      && g.problems.includes('every test of the packs is removed by an empty amendment, so nothing is proven red'), JSON.stringify(g));
    check('--amended: the removed test is logged, and not as laid', glines.includes(`  removed by amendment  ${target}`) && !glines.some((l) => l.startsWith('  laid  ') && l.endsWith(target)), glines.join('\n'));
    check('--amended: the worktree is gone after that run', worktrees() === before && !fs.readdirSync(os.tmpdir()).some((d) => d.startsWith('acceptance-red-') && fs.existsSync(path.join(os.tmpdir(), d, 'tree'))));
  }

  /* A plan PR: the plan and its pack are new in the head commit, so the base has neither. The pack is read from the head
     checkout (where its plan exists) and laid into the base's worktree (where it does not). */
  {
    const repo = path.join(scratch, 'planpr');
    fs.mkdirSync(repo);
    fs.symlinkSync(path.join(here, 'node_modules'), path.join(repo, 'node_modules'), 'dir');
    const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo, encoding: 'utf8' });
    git('init', '-q');
    fs.writeFileSync(path.join(repo, 'README.md'), 'base\n');
    git('add', 'README.md');
    git('commit', '-qm', 'base');
    const planned = path.join(repo, 'docs/plans/2026-12-20-demo-plan.md');
    fs.mkdirSync(path.dirname(planned), { recursive: true });
    fs.writeFileSync(planned, '# Demo plan\n');
    const dest = path.join(repo, 'docs/plans/2026-12-20-demo-acceptance');
    fs.cpSync(pack, dest, { recursive: true });
    const mp = path.join(dest, 'manifest.json');
    fs.writeFileSync(mp, JSON.stringify({ ...JSON.parse(fs.readFileSync(mp, 'utf8')), plan: 'docs/plans/2026-12-20-demo-plan.md' }));
    git('add', '-A');
    git('commit', '-qm', 'plan and pack');
    const lines = [];
    const r = await checkRed({ base: 'HEAD~1', packs: [dest], typecheck: null, root: repo, log: (l) => lines.push(l) });
    check('end to end: a plan and its pack added together (neither on the base) pass the check', r.ok && r.verdicts.length === 2 && r.problems.length === 0, JSON.stringify(r) + lines.join('\n'));
  }

  /* A pack's stub-patch is laid with a 3-way apply under --amended only: main may have changed a patched file near a hunk's context since the pack was written. */
  {
    const repo = path.join(scratch, 'threeway');
    fs.mkdirSync(repo);
    fs.symlinkSync(path.join(here, 'node_modules'), path.join(repo, 'node_modules'), 'dir');
    const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo, encoding: 'utf8' });
    const w = (rel, text) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    const probe = 'tools/acceptance-red-probe/probe.ts';
    const body = (head, ret) => `// ${head}\n// two\n// three\n// four\n// five\nexport function probe(): number {\n  return ${ret};\n}\n// eight\n// nine\n`;
    git('init', '-q');
    w('.gitignore', 'node_modules\n');
    w('docs/plans/plan.md', '# plan\n');
    w(probe, body('one', 0));
    git('add', '-A');
    git('commit', '-qm', 'base');
    /* The patch is written against the first commit: probe() returns 41. */
    w(probe, body('one', 41));
    const patchText = git('diff').stdout;
    git('checkout', '--', '.');
    const pk = path.join(repo, 'docs/plans/x-acceptance');
    const testRel = 'tools/acceptance-red-probe/probe.acceptance.test.ts';
    fs.mkdirSync(path.join(pk, 'files/tools/acceptance-red-probe'), { recursive: true });
    fs.copyFileSync(path.join(pack, 'files', testRel), path.join(pk, 'files', testRel));
    fs.writeFileSync(path.join(pk, 'files/probe.patch'), patchText);
    fs.writeFileSync(path.join(pk, 'manifest.json'), JSON.stringify({ plan: 'docs/plans/plan.md', boundary: { 1: [probe] }, files: [
      { source: `files/${testRel}`, target: testRel, task: '1', kind: 'test' },
      { source: 'files/probe.patch', target: probe, task: '1', kind: 'stub-patch' },
    ] }));
    const trial = async (label, change, opts) => {
      const dest = path.join(scratch, `threeway-${label}`);
      w(probe, change);
      git('commit', '-qam', label);
      const lines = [];
      const r = await checkRed({ base: 'HEAD', packs: [pk], typecheck: null, root: repo, log: (l) => lines.push(l), ...opts });
      spawnSync('git', ['clone', '-q', repo, dest]);
      let laidError = null;
      try { (opts.amended ? layAmended : layPack)(pk, dest, repo); } catch (e) { laidError = e.message; }
      const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dest, encoding: 'utf8' }).stdout;
      git('reset', '-q', '--hard', 'HEAD~1');
      return { r, lines, laidError, status };
    };
    /* A context line above the hunk changed on the base: the strict apply fails, the 3-way applies cleanly. */
    const moved = body('one', 0).replace('// two\n', '// two\n// inserted\n').replace('// four\n', '// four changed\n');
    const m1 = await trial('moved', moved, { amended: true });
    check('--amended: a stub-patch whose context moved on the base is 3-way applied, and the pack is proven red', m1.r.ok && m1.r.problems.length === 0 && m1.r.verdicts.some((v) => v.name === 'probe answers 42' && v.verdict === 'red'), JSON.stringify(m1.r) + m1.lines.join('\n'));
    check('--amended: the 3-way lay keeps the base\'s change and applies the patch', m1.laidError === null && m1.status.includes(probe), `${m1.laidError} ${m1.status}`);
    /* The patched line itself changed on the base: a conflict, and nothing is laid. */
    const m2 = await trial('conflict', body('one', 7), { amended: true });
    check('--amended: a stub-patch that conflicts with the base is a problem naming the target and the conflict', !m2.r.ok && m2.r.problems.length === 1 && m2.r.problems[0].includes(probe) && /conflict/.test(m2.r.problems[0]), JSON.stringify(m2.r.problems));
    check('--amended: a conflicting stub-patch lays nothing, the test included', m2.laidError !== null && /conflict/.test(m2.laidError) && m2.status === '', `${m2.laidError} | ${m2.status}`);
    /* A planned pack stays strict. */
    const m3 = await trial('planned', moved, {});
    check('a planned pack (no --amended) with a moved stub-patch context still fails: the patches do not apply', !m3.r.ok && m3.r.problems.length === 1 && m3.r.problems[0].includes('the patches do not apply'), JSON.stringify(m3.r.problems));
    check('layPack without the option fails strictly on the moved context and lays nothing', m3.laidError !== null && m3.laidError.includes('the patches do not apply') && m3.status === '', `${m3.laidError} | ${m3.status}`);
  }

  /* The type check: a failing one stops the run by file, before any test runs, and the worktree is still gone. */
  const tcFail = await checkRed({ base: 'HEAD', packs: [pack], typecheck: [process.execPath, '-e', "console.log(\"engine/x.ts(3,5): error TS2322: Type 'a' is not assignable to 'b'.\"); process.exit(2)"], root: here, log: () => {} });
  check('poison: a type error fails the run, by file, and no test ran', !tcFail.ok && tcFail.verdicts.length === 0 && tcFail.problems.length === 1 && tcFail.problems[0].includes('engine/x.ts'), JSON.stringify(tcFail));
  check('the worktree is gone after a type error too', worktrees() === before);
  const noRef = await checkRed({ base: 'no-such-ref-anywhere', packs: [pack], typecheck: null, root: here, log: () => {} });
  check('a base ref that does not exist fails the run, leaving no worktree', !noRef.ok && noRef.problems[0].includes('no-such-ref-anywhere') && worktrees() === before, JSON.stringify(noRef));

  /* ---- fixes from review ---- */
  /* A `>` inside an attribute (node writes it unescaped) must not end the tag early and hide the message. */
  const gt = `<testsuites>\n\t<testcase name="uses &lt;x&gt;" classname="test" failure="Cannot find module <x> bad">\n\t\t<failure type="testCodeFailure" message="Cannot find module <x> bad">\nE\n\t\t</failure>\n\t</testcase>\n</testsuites>`;
  const gc = parseJunit(gt, F);
  check('poison: "Cannot find module <x> bad" (a > inside the attribute) is read whole, and is not red', gc.length === 1 && gc[0].error === 'Cannot find module <x> bad' && verdictOf(gc).verdict === 'not-red', JSON.stringify(gc));

  /* The worktree's node_modules is a directory of links, with none for the caches, so a runner cannot write into the repository's. */
  const fakeRoot = path.join(scratch, 'fakeroot');
  const fakeWt = path.join(scratch, 'fakewt');
  fs.mkdirSync(path.join(fakeRoot, 'node_modules', 'pkg'), { recursive: true });
  for (const d of [...CACHE_DIRS, '.bin']) fs.mkdirSync(path.join(fakeRoot, 'node_modules', d));
  fs.mkdirSync(fakeWt);
  linkModules(fakeRoot, fakeWt);
  const nm = path.join(fakeWt, 'node_modules');
  check('node_modules in the worktree is a real directory, linking every entry but the cache directories', fs.lstatSync(nm).isDirectory() && !fs.lstatSync(nm).isSymbolicLink()
    && fs.lstatSync(path.join(nm, 'pkg')).isSymbolicLink() && fs.lstatSync(path.join(nm, '.bin')).isSymbolicLink() && CACHE_DIRS.every((d) => !fs.existsSync(path.join(nm, d))), fs.readdirSync(nm).join());
  const repoNm = path.join(here, 'node_modules');
  const mtimes = () => CACHE_DIRS.map((d) => (fs.existsSync(path.join(repoNm, d)) ? fs.statSync(path.join(repoNm, d)).mtimeMs : null)).join();
  const mBefore = mtimes();
  await checkRed({ base: 'HEAD', packs: [pack], typecheck: null, root: here, log: () => {} });
  check('an end-to-end run leaves the repository\'s node_modules caches untouched', mtimes() === mBefore, `${mBefore} -> ${mtimes()}`);

  /* Option injection. */
  const dash = await checkRed({ base: '--output=/tmp/should-not-exist', packs: [pack], typecheck: null, root: here, log: () => {} });
  check('poison: a --base that starts with "-" is refused before git sees it as an option', !dash.ok && /not a commit/.test(dash.problems[0]) && !fs.existsSync('/tmp/should-not-exist') && worktrees() === before, JSON.stringify(dash));
  const tcThrows = (v) => { try { parseArgs(['--base', 'HEAD', `--typecheck=${v}`, 'p'], here); return false; } catch { return true; } };
  check('poison: --typecheck must be "none" or a script of package.json', tcThrows('--prefix=/tmp') && tcThrows('no-such-script') && tcThrows('typecheck; id') && tcThrows('') && !tcThrows('typecheck') && !tcThrows('none'));

  /* A later PR of a plan: the base already holds task 1's test and its stub patch applied. Proving PR 2 lays only task 2. */
  {
    const repo = path.join(scratch, 'laterpr');
    fs.mkdirSync(repo);
    fs.symlinkSync(path.join(here, 'node_modules'), path.join(repo, 'node_modules'), 'dir');
    const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo, encoding: 'utf8' });
    const w = (rel, text) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    const stubFile = 'tools/later/stub.mjs';
    const t1 = 'tools/later/one.acceptance.test.ts';
    const t2 = 'tools/later/two.acceptance.test.ts';
    const failing = (n) => `import test from 'node:test';\ntest(${JSON.stringify(n)}, () => { throw new Error('not built'); });\n`;
    git('init', '-q');
    w('.gitignore', 'node_modules\n');
    w('docs/plans/plan.md', '# plan\n');
    w(stubFile, 'export const v = 0;\n');
    git('add', '-A');
    git('commit', '-qm', 'main');
    w(stubFile, 'export const v = 1;\n');
    const patchText = git('diff').stdout;
    git('checkout', '--', '.');
    const pk = path.join(repo, 'docs/plans/later-acceptance');
    w('docs/plans/later-acceptance/files/one.ts', failing('one is red'));
    w('docs/plans/later-acceptance/files/two.ts', failing('two is red'));
    w('docs/plans/later-acceptance/files/stub.patch', patchText);
    w('docs/plans/later-acceptance/manifest.json', JSON.stringify({ plan: 'docs/plans/plan.md', boundary: { 1: [], 2: [] }, files: [
      { source: 'files/one.ts', target: t1, task: '1', kind: 'test' },
      { source: 'files/stub.patch', target: stubFile, task: '1', kind: 'stub-patch' },
      { source: 'files/two.ts', target: t2, task: '2', kind: 'test' },
    ] }));
    git('add', '-A');
    git('commit', '-qm', 'pack');
    /* PR 1 lands: its test and its stub patch, as they would be on main. */
    w(t1, failing('one is red'));
    w(stubFile, 'export const v = 1;\n');
    git('add', '-A');
    git('commit', '-qm', 'pr 1');
    const lines = [];
    const r = await checkRed({ base: 'HEAD', packs: [{ dir: pk, tasks: ['2'] }], typecheck: null, amended: true, root: repo, log: (l) => lines.push(l) });
    check('a later PR: task 1 already on the base (test and stub patch) is not laid again, judged, or refused', r.ok && r.problems.length === 0 && r.verdicts.length === 1 && r.verdicts[0].file === t2 && !lines.some((l) => l.includes(t1)), JSON.stringify(r) + lines.join('\n'));
    const whole = await checkRed({ base: 'HEAD', packs: [pk], typecheck: null, root: repo, log: () => {} });
    check('poison: the whole pack on that base is refused, because task 1\'s test is already there', !whole.ok && whole.problems.some((p) => p.includes(t1)), JSON.stringify(whole.problems));
    const unknown = await checkRed({ base: 'HEAD', packs: [{ dir: pk, tasks: ['2', '8'] }], typecheck: null, root: repo, log: () => {} });
    check('a task id with no manifest entry is a problem naming it', !unknown.ok && unknown.problems.some((p) => p.includes('8')), JSON.stringify(unknown.problems));
    /* The head amends task 1's test, and the base's old text of it fails the type check: under --amended it is laid as the
       head holds it, as another pack's would be, and still not judged. */
    w('docs/plans/later-acceptance/amendments/01-one.acceptance.test.ts', failing('one is red, amended'));
    w('docs/plans/later-acceptance/amendments/README.md', '# Amendments\n01 tools/later/one.acceptance.test.ts (Task 1): reads the new type\n');
    const tc = [process.execPath, '-e', `const fs=require('fs');if(!fs.readFileSync(${JSON.stringify(t1)},'utf8').includes('amended')){console.log(${JSON.stringify(t1)}+"(1,1): error TS2345: the old type");process.exit(1)}`];
    const amendLines = [];
    const am = await checkRed({ base: 'HEAD', packs: [{ dir: pk, tasks: ['2'] }], typecheck: tc, amended: true, root: repo, log: (l) => amendLines.push(l) });
    check('a later PR: an earlier task\'s test the head amends is laid as amended where the type check rejects it, and not judged', am.ok && am.problems.length === 0 && am.verdicts.length === 1 && am.verdicts[0].file === t2 && amendLines.some((l) => l.includes('laid as amended') && l.includes(t1)), JSON.stringify(am) + amendLines.join('\n'));
  }

  /* A SIGTERM: exit 143, the worktree gone, and no child left (a test that hangs is the child). */
  const hang = path.join(scratch, 'hang');
  fs.cpSync(pack, hang, { recursive: true });
  fs.writeFileSync(path.join(hang, 'files/tools/acceptance-red-probe/probe.acceptance.test.ts'),
    "import test from 'node:test';\nimport fs from 'node:fs';\ntest('hangs', async () => {\n  fs.writeFileSync(process.env.ACCEPTANCE_RED_HANG_FILE!, String(process.pid));\n  await new Promise(() => setInterval(() => {}, 1000));\n});\n");
  const pidFile = path.join(scratch, 'hang.pid');
  const cli = spawn(process.execPath, [path.join(here, 'tools/check-acceptance-red.mjs'), '--base', 'HEAD', '--typecheck=none', hang], { cwd: here, env: { ...process.env, ACCEPTANCE_RED_HANG_FILE: pidFile }, stdio: 'ignore' });
  const exited = new Promise((r) => cli.on('close', (code, sig) => r({ code, sig })));
  const t0 = Date.now();
  while (!fs.existsSync(pidFile) && Date.now() - t0 < 60_000) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 200));
  const hungPid = Number(fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8') : 0);
  cli.kill('SIGTERM');
  const done = await Promise.race([exited, new Promise((r) => setTimeout(() => r({ code: 'still running' }), 30_000))]);
  if (done.code === 'still running') { cli.kill('SIGKILL'); if (hungPid) try { process.kill(hungPid, 'SIGKILL'); } catch { /* gone */ } }
  await new Promise((r) => setTimeout(r, 300));
  /* A killed process nobody has reaped yet is a zombie: dead, though kill(pid, 0) still finds it. */
  const alive = (pid) => { try { process.kill(pid, 0); } catch { return false; } try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; } };
  check('SIGTERM during a run exits 143', hungPid > 0 && done.code === 143, JSON.stringify(done));
  check('SIGTERM removes the worktree and its scratch directory', worktrees() === before && !fs.readdirSync(os.tmpdir()).some((d) => d.startsWith('acceptance-red-') && fs.existsSync(path.join(os.tmpdir(), d, 'tree'))));
  check('SIGTERM leaves no child: the hanging test is dead', hungPid > 0 && !alive(hungPid), `pid ${hungPid}`);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
  spawnSync('git', ['worktree', 'prune'], { cwd: here });
}
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
