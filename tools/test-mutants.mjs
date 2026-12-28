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
import * as ma from './mutation-answers.mjs';
import { changedLines, testsFor, changedTests, survivors, answers, checkMutants, globEscape, mutateEntry, VITEST_ENV, VITEST_SANDBOX_CONFIG, strykerConfig, defaultConcurrency, parseArgs, globSpans, subtractRanges, dropGlobRanges, CHECK_LIMIT_MINUTES, MAX_LIMIT_MINUTES, descriptionLimit } from './check-mutants.mjs';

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
  if (JSON.stringify(doc?.permissions) !== '{"contents":"read","actions":"read"}') out.push('permissions are not contents: read and actions: read, and no more');
  const jobs = doc?.jobs ?? {};
  /* Three jobs, and the last is the check: its name is the one a reader of the PR's checks looks for (#2462). */
  if (Object.keys(jobs).join() !== 'plan,group,mutation') return [...out, `the jobs are ${Object.keys(jobs).join(', ')}, not plan, group, mutation`];
  const { plan, group, mutation } = jobs;
  const group0 = String(doc?.concurrency?.group);
  if (!/changes\.body/.test(group0)) out.push('the concurrency group does not reference changes.body, so a title-only edit can cancel a running job');
  const kindOf = (action, body) => {
    try {
      const expr = group0.replace(/\$\{\{([^}]*)\}\}/g, (_, e) => '${' + e.replace(/==/g, '===') + '}');
      return new Function('github', 'return `' + expr + '`;')({ ref: 'R', event: { action, changes: { body } } }).replace(/^mutation-R-/, '');
    } catch (e) { return `unevaluable: ${e.message}`; }
  };
  const kinds = [kindOf('edited', null), kindOf('edited', { from: 'x' }), kindOf('synchronize', null), kindOf('opened', null)];
  if (kinds[0] === kinds[1] || kinds[1] === kinds[2] || kinds[0] === kinds[2] || kinds[2] !== kinds[3]) out.push(`the concurrency group does not give a body edit its own kind, apart from a title edit and full runs: ${kinds.join(', ')}`);
  if (doc?.concurrency?.['cancel-in-progress'] !== true) out.push('concurrency does not cancel in progress');

  for (const [name, j] of Object.entries(jobs)) {
    const steps = Array.isArray(j?.steps) ? j.steps : [];
    if (j?.permissions !== undefined) out.push(`job ${name} sets permissions of its own`);
    if ([j, ...steps].some((x) => x?.['continue-on-error'] !== undefined)) out.push(`job ${name} has a continue-on-error, so a failure in it could read as a pass`);
    for (const s of steps) {
      if (typeof s?.run === 'string') {
        for (const line of s.run.split('\n')) {
          if (/github\.event\.pull_request\.body|\$\{\{[^}]*body/i.test(line)) out.push(`a run line interpolates the description: ${line.trim()}`);
          else if (/\$\{\{[^}]*head/i.test(line)) out.push(`a run line interpolates the head: ${line.trim()}`);
          else if (/\$\{\{/.test(line)) out.push(`a run line interpolates an expression (pass it by env): ${line.trim()}`);
        }
        if (/artifacts\?name=/.test(s.run)) {
          if (!/workflow_run\.head_sha\s*==\s*\$/.test(s.run)) out.push("the lookup does not require the artifact's producing run to be on the PR's head (.workflow_run.head_sha == the head)");
          if (!/\.expired\s*==\s*false/.test(s.run)) out.push('the lookup does not skip an expired artifact');
          if (!/\)\s*\|\|\s*id=/.test(s.run) || !/^\s*if\b[^\n]*unzip/m.test(s.run)) out.push('a failed lookup, download or unzip would fail the job instead of falling back to the full run');
        }
      }
      if (/^actions\/upload-artifact@/.test(String(s?.uses))) {
        if (!/head\.sha/.test(String(s.with?.name))) out.push(`the artifact's name has no head sha: ${String(s.with?.name)}`);
        if (s.with?.['retention-days'] !== 14) out.push(`retention-days is ${JSON.stringify(s.with?.['retention-days'])}, not 14`);
        if (!/always\(\)/.test(String(s.if))) out.push('the upload does not run if: always()');
        if (s.with?.overwrite !== true) out.push('the upload lacks overwrite: true, so a re-run of a run that uploaded would fail with a 409');
      }
    }
  }
  const stepsOf = (j) => (Array.isArray(j?.steps) ? j.steps : []);
  const uploads = (j) => stepsOf(j).filter((s) => /^actions\/upload-artifact@/.test(String(s?.uses))).map((s) => String(s.with?.name));

  /* The jobs that read the event: neither runs on a draft or a title-only edit. */
  for (const [name, j] of [['plan', plan], ['mutation', mutation]]) {
    if (!/changes\.body/.test(String(j?.if))) out.push(`the ${name} job's if does not reference changes.body, so a title-only edit would run it`);
    if (!/pull_request\.draft == false/.test(String(j?.if))) out.push(`the ${name} job's if does not skip a draft`);
  }

  /* Each `if` whole: one more condition on the last job (`&& needs.group.result == 'success'`) would skip the check when a group failed. */
  const fires = "github.event.pull_request.draft == false && (github.event.action != 'edited' || github.event.changes.body != null)";
  for (const [name, j, want] of /** @type {[string, any, string][]} */ ([['plan', plan, fires], ['group', group, "needs.plan.outputs.found != 'true' && needs.plan.outputs.runs != '[]'"], ['mutation', mutation, `always() && ${fires}`]])) {
    if (j?.if !== want) out.push(`the ${name} job's if is not exactly ${want}: ${String(j?.if)}`);
  }

  /* plan: everything after the lookup is skipped when the saved result was found, so an answers run takes seconds. */
  if (!stepsOf(plan).some((s) => /artifacts\?name=/.test(String(s?.run)))) out.push('the plan job does not look for the saved result');
  for (const s of stepsOf(plan)) {
    if (s?.id === 'saved' || /^actions\/upload-artifact@/.test(String(s?.uses))) continue;
    if (!/found != 'true'/.test(String(s?.if))) out.push(`a step of the plan job runs on an answers run too (its if must hold found != 'true'): ${s?.name ?? s?.uses ?? s?.run}`);
  }
  if (!stepsOf(plan).some((s) => /check-mutants\.mjs[^\n]*--plan-out/.test(String(s?.run)))) out.push('the plan job does not write the plan');
  if (!uploads(plan).some((n) => /^mutation-part-plan-/.test(n))) out.push('the plan job does not upload its part');

  /* group: one job a run, each to its end whatever the others do, on the plan's own list. */
  if (group?.needs !== 'plan') out.push('the group job does not need the plan');
  if (group?.strategy?.['fail-fast'] !== false) out.push("fail-fast is not false, so one group's failure would cancel the others");
  if (group?.strategy?.matrix?.run !== '${{ fromJSON(needs.plan.outputs.runs) }}') out.push("the group matrix is not the plan's list of runs");
  if (group?.strategy?.['max-parallel'] !== undefined) out.push('max-parallel would make the groups wait for each other');
  if (!/needs\.plan\.outputs\.found != 'true'/.test(String(group?.if))) out.push('the full run is not skipped when the saved result was found (the group job\'s if must hold found != \'true\')');
  if (/always\(\)/.test(String(group?.if))) out.push('the group job runs though the plan failed');
  if (!(typeof group?.['timeout-minutes'] === 'number' && group['timeout-minutes'] >= MAX_LIMIT_MINUTES + 10)) out.push(`timeout-minutes is ${JSON.stringify(group?.['timeout-minutes'])}, under the ${MAX_LIMIT_MINUTES} minutes a description may raise the check's limit to, plus 10 for setup`);
  if (/body/i.test(JSON.stringify(group ?? {}))) out.push('the group job is given the description, which it has no use for');
  if (!stepsOf(group).some((s) => /check-mutants\.mjs --run "\$RUN"/.test(String(s?.run)))) out.push('the group job does not run its group');
  if (!uploads(group).some((n) => /^mutation-part-\$\{\{ matrix\.run \}\}-/.test(n))) out.push('the group job does not upload its part under its own name');

  /* mutation: the check. It runs however the others ended (a skipped required check reads as a pass), reads how they ended from
     GitHub and not from their files, and reads the files of this run alone. */
  if (mutation?.name !== undefined) out.push(`the check's name is ${JSON.stringify(mutation.name)}, not the job's own, mutation`);
  if (!['plan', 'group'].every((n) => [mutation?.needs].flat().includes(n))) out.push('the mutation job does not need both plan and group');
  if (!/^(?:\$\{\{\s*)?always\(\) && /.test(String(mutation?.if))) out.push("the mutation job's if does not start with always(), so a failed or canceled group would skip the check, and a skipped check is no failure");
  const judge = stepsOf(mutation).find((s) => /node tools\/mutation-judge\.mjs\b/.test(String(s?.run)));
  if (!judge) out.push('no step runs mutation-judge.mjs');
  else {
    if (judge.if !== "needs.plan.outputs.found != 'true'") out.push(`the judge does not run whenever no saved result was found: ${String(judge.if)}`);
    if (judge.env?.PLAN_JOB !== '${{ needs.plan.result }}' || judge.env?.GROUP_JOBS !== '${{ needs.group.result }}' || !/--plan-job "\$PLAN_JOB" --group-jobs "\$GROUP_JOBS"/.test(judge.run)) out.push('the judge is not given how the plan and group jobs ended');
    if (!/--head "\$HEAD_SHA"/.test(judge.run)) out.push('the judge is not given the head');
  }
  /* Each verdict's command whole: a `|| true` after it would be a check that never fails. */
  for (const want of [
    'node tools/mutation-judge.mjs --dir "$RUNNER_TEMP/parts" --answers "$RUNNER_TEMP/body.md" --head "$HEAD_SHA" --plan-job "$PLAN_JOB" --group-jobs "$GROUP_JOBS" --survivors-out "$RUNNER_TEMP/survivors.json"',
    'node tools/mutation-answers.mjs --saved "$RUNNER_TEMP/parts/saved.json" --answers "$RUNNER_TEMP/body.md" --head "$HEAD_SHA"',
  ]) if (!stepsOf(mutation).some((s) => typeof s?.run === 'string' && s.run.trim() === want)) out.push(`no step's whole command is ${want}`);
  if (!stepsOf(mutation).some((s) => /node tools\/mutation-answers\.mjs\b/.test(String(s?.run)) && s.if === "needs.plan.outputs.found == 'true'")) out.push('no answers step runs mutation-answers.mjs when the saved result was found');
  if (stepsOf(mutation).some((s) => /\bnpm ci\b|check-mutants\.mjs/.test(String(s?.run)))) out.push('the mutation job installs or runs mutants, so an answers run would take minutes: npm ci');
  for (const s of stepsOf(mutation)) {
    if (/^actions\/checkout@/.test(String(s?.uses)) && s.with?.['fetch-depth'] !== undefined) out.push('the checkout is deep on an answers run too');
    if (/^actions\/setup-node@/.test(String(s?.uses)) && s.with?.cache !== undefined) out.push('setup-node caches npm on an answers run too');
  }
  if (!uploads(mutation).some((n) => /^mutation-survivors-/.test(n))) out.push('no step uploads the survivors artifact');
  const downloads = Object.entries(jobs).flatMap(([name, j]) => stepsOf(j).filter((s) => /^actions\/download-artifact@/.test(String(s?.uses))).map((s) => ({ name, w: s.with ?? {} })));
  for (const n of ['group', 'mutation']) if (!downloads.some((d) => d.name === n)) out.push(`the ${n} job downloads no part`);
  for (const { w } of downloads) {
    if (!/head\.sha/.test(String(w.name ?? w.pattern))) out.push(`a download's name has no head sha: ${String(w.name ?? w.pattern)}`);
    if (w['run-id'] !== undefined || w['github-token'] !== undefined || w.repository !== undefined) out.push('a download reaches past this workflow run');
  }
  if (/ESTIMATE_LIMIT_MINUTES|COUNT_TIMEOUT_MINUTES/.test(text)) out.push('the header names ESTIMATE_LIMIT_MINUTES or COUNT_TIMEOUT_MINUTES, which no longer exist');
  return out;
}
const mutationYml = fs.readFileSync(path.join(here, '.github/workflows/mutation.yml'), 'utf8');
const mutProblems = (t) => mutationWorkflowProblems(t);
check('mutation.yml is as the plan holds it', mutProblems(mutationYml).length === 0, mutProblems(mutationYml).join('; '));
/** Each poison: what it does, the edit, and the problem it must raise. An edit that changes nothing is a failure of the poison itself. */
/** @type {[string, (t: string) => string, RegExp][]} */
const wfPoisons = [
  ['dropping edited', (t) => t.replace(', edited]', ']'), /edited/],
  ['the body interpolated into a run line', (t) => t.replace('printf \'%s\' "$BODY"', 'printf \'%s\' "${{ github.event.pull_request.body }}"'), /interpolates the description/],
  ['any ${{ }} naming body inside a run line', (t) => t.replace('printf \'%s\' "$BODY"', 'echo ${{ env.BODY }}'), /interpolates the description/],
  ['the head interpolated into a run line', (t) => t.replace('--head "$HEAD_SHA"', '--head "${{ github.event.pull_request.head.sha }}"'), /interpolates the head/],
  ['the matrix interpolated into a run line', (t) => t.replace('--run "$RUN"', '--run "${{ matrix.run }}"'), /interpolates an expression/],
  ['no pipefail', (t) => t.replace('bash -euo pipefail {0}', 'bash -e {0}'), /pipefail/],
  ['a plan job if without changes.body', (t) => t.replace(/(\n  plan:\n    if: .*?) && \(github\.event\.action.*\n/, '$1\n'), /the plan job's if does not reference changes\.body/],
  ['a mutation job if without changes.body', (t) => t.replace(/(    if: always\(\).*?) && \(github\.event\.action.*\n/, '$1\n'), /the mutation job's if does not reference changes\.body/],
  ['a check that runs on a draft', (t) => t.replace('always() && github.event.pull_request.draft == false', 'always()'), /skip a draft/],
  ['a concurrency group without changes.body', (t) => t.replace(/group: mutation-\$.*\n/, 'group: mutation-${{ github.ref }}\n'), /concurrency/],
  ['a concurrency group that puts a body edit with full runs', (t) => t.replace("'meta' || 'answers'", "'meta' || 'run'"), /own kind/],
  ['cancel-in-progress false', (t) => t.replace('cancel-in-progress: true', 'cancel-in-progress: false'), /cancel/],
  ['a group timeout under the largest limit a description may ask for, plus 10 for setup', (t) => t.replace('timeout-minutes: 55', `timeout-minutes: ${MAX_LIMIT_MINUTES + 9}`), /timeout-minutes/],
  ['actions: write', (t) => t.replace('actions: read', 'actions: write'), /permissions/],
  ['contents: write', (t) => t.replace('contents: read', 'contents: write'), /permissions/],
  ['one more permission', (t) => t.replace('  actions: read\n', '  actions: read\n  checks: write\n'), /permissions/],
  ['a job with permissions of its own', (t) => t.replace('\n  group:\n', '\n  group:\n    permissions: { contents: write }\n'), /permissions of its own/],
  ['npm ci on the answers path', (t) => t.replace("        if: steps.saved.outputs.found != 'true'\n        run: npm ci", '        run: npm ci'), /answers run too/],
  ['a deep checkout on the answers path', (t) => t.replace("        if: steps.saved.outputs.found != 'true'\n        with: { fetch-depth: 0 }", '        with: { fetch-depth: 0 }'), /answers run too/],
  ['the plan made on the answers path', (t) => t.replace("        if: steps.saved.outputs.found != 'true'\n        env:\n          BASE_REF", '        env:\n          BASE_REF'), /answers run too/],
  ['the groups run on the answers path', (t) => t.replace("needs.plan.outputs.found != 'true' && needs.plan.outputs.runs", 'needs.plan.outputs.runs'), /full run/],
  ['npm ci in the last job', (t) => t.replace('        run: node tools/mutation-answers.mjs', '        run: npm ci && node tools/mutation-answers.mjs'), /npm ci/],
  ['a deep checkout in the last job', (t) => t.replace(/(\n  mutation:[\s\S]*actions\/checkout@v4\n)/, '$1        with: { fetch-depth: 0 }\n'), /checkout is deep/],
  ['an npm cache in the last job', (t) => t.replace(/(\n  mutation:[\s\S]*node-version: 22)/, '$1, cache: npm'), /caches npm/],
  ['a survivors artifact without the head sha', (t) => t.replace(/name: mutation-survivors-\$\{\{[^}]*\}\}/, 'name: mutation-survivors'), /head sha/],
  ['a group\'s artifact without the head sha', (t) => t.replace(/name: (mutation-part-\$\{\{ matrix\.run \}\})-\$\{\{[^}]*\}\}/, 'name: $1-x'), /head sha/],
  ['a retention-days other than 14', (t) => t.replace('retention-days: 14', 'retention-days: 90'), /retention-days/],
  ['no overwrite on an upload', (t) => t.replace('          overwrite: true\n', ''), /overwrite/],
  ['an upload that is not if: always()', (t) => t.replace('if: always()\n        uses: actions/upload-artifact', 'if: success()\n        uses: actions/upload-artifact'), /always/],
  ['a lookup without the head filter', (t) => t.replace(/ and \.workflow_run\.head_sha == \$h/, ''), /producing run/],
  ['a lookup that takes an expired artifact', (t) => t.replace('.expired == false and ', ''), /expired/],
  ['a lookup that can fail the job', (t) => t.replace(/\) \|\| id=""/, ')'), /fall(ing)? back|would fail the job/],
  ['a stale mention of the estimate limit', (t) => t + '\n# ESTIMATE_LIMIT_MINUTES\n', /ESTIMATE_LIMIT/],
  /* the ways a group could go missing with the check green (#2462) */
  ['a last job without always(), which a failed group would skip', (t) => t.replace('if: always() && github', 'if: github'), /always\(\)/],
  ['a last job on !cancelled(), which a canceled run would skip', (t) => t.replace('if: always() && github', 'if: ${{ !cancelled() && github').replace(/(if: \$\{\{ !cancelled\(\).*)\n/, '$1 }}\n'), /always\(\)/],
  ['a last job that wants the groups to have passed, which a failed group would skip', (t) => t.replace(/(\n    if: always\(\).*)\n/, "$1 && needs.group.result == 'success'\n"), /the mutation job's if is not exactly/],
  ['a plan job with one more condition', (t) => t.replace(/(\n  plan:\n    if: .*)\n/, '$1 && false\n'), /the plan job's if is not exactly/],
  ['groups with one more condition', (t) => t.replace("outputs.runs != '[]'", "outputs.runs != '[]' && false"), /the group job's if is not exactly/],
  ['a judge whose failure is swallowed', (t) => t.replace('--survivors-out "$RUNNER_TEMP/survivors.json"', '--survivors-out "$RUNNER_TEMP/survivors.json" || true'), /whole command is node tools\/mutation-judge/],
  ['an answers step whose failure is swallowed', (t) => t.replace(/(run: node tools\/mutation-answers\.mjs.*)\n/, '$1 || true\n'), /whole command is node tools\/mutation-answers/],
  ['a last job that does not wait for the groups', (t) => t.replace('needs: [plan, group]', 'needs: [plan]'), /need both/],
  ['a judge not told how the group jobs ended', (t) => t.replace('${{ needs.group.result }}', 'success'), /how the plan and group jobs ended/],
  ['a judge not told how the plan job ended', (t) => t.replace('${{ needs.plan.result }}', 'success'), /how the plan and group jobs ended/],
  ['a judge that a condition could skip', (t) => t.replace("        if: needs.plan.outputs.found != 'true'\n        env:\n          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n          PLAN_JOB", "        if: needs.group.result == 'success'\n        env:\n          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n          PLAN_JOB"), /judge does not run/],
  ['a group job allowed to fail', (t) => t.replace('\n  group:\n', '\n  group:\n    continue-on-error: true\n'), /continue-on-error/],
  ['a download allowed to fail', (t) => t.replace('      - uses: actions/download-artifact@v4\n', '      - uses: actions/download-artifact@v4\n        continue-on-error: true\n'), /continue-on-error/],
  ['fail-fast on, so one group cancels the rest', (t) => t.replace('fail-fast: false', 'fail-fast: true'), /fail-fast/],
  ['a list of groups written into the workflow', (t) => t.replace('${{ fromJSON(needs.plan.outputs.runs) }}', '[vitest-1, vitest-2]'), /plan's list of runs/],
  ['groups that run though the plan failed', (t) => t.replace("if: needs.plan.outputs.found != 'true' && needs", "if: always() && needs.plan.outputs.found != 'true' && needs"), /though the plan failed/],
  ['groups that upload under one name', (t) => t.replace('mutation-part-${{ matrix.run }}', 'mutation-part-group'), /its own name/],
  ['parts downloaded from another run', (t) => t.replace('          merge-multiple: true\n', '          merge-multiple: true\n          run-id: 1\n'), /past this workflow run/],
  ['parts downloaded for any head', (t) => t.replace(/pattern: mutation-part-\*-\$\{\{[^}]*\}\}/, 'pattern: mutation-part-*'), /head sha/],
  ['the check under another name', (t) => t.replace('\n  mutation:\n', '\n  mutation:\n    name: mutation result\n'), /check's name/],
  ['the last job renamed', (t) => t.replace('\n  mutation:\n', '\n  judge:\n'), /the jobs are/],
  ['the description given to the groups', (t) => t.replace('          RUN: ${{ matrix.run }}\n', '          RUN: ${{ matrix.run }}\n          BODY: ${{ github.event.pull_request.body }}\n'), /given the description/],
];
for (const [name, edit, re] of wfPoisons) {
  const t = edit(mutationYml);
  check(`poison: mutation.yml with ${name} fails the check`, t !== mutationYml && mutProblems(t).some((p) => re.test(p)), t === mutationYml ? 'the poison changed nothing' : mutProblems(t).join('; '));
}
check('the largest limit a description may ask for is 45 minutes, and the cap is 30', MAX_LIMIT_MINUTES === 45 && CHECK_LIMIT_MINUTES === 30);
check('check-mutants and the command line write their lines with one report function', typeof ma.report === 'function' && cm.report === ma.report);

/* ---- tools/mutation-answers.mjs's command line ---- */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'answers-cli-'));
  const w = (n, t) => { const f = path.join(dir, n); fs.writeFileSync(f, t); return f; };
  const savedF = w('saved.json', JSON.stringify({ version: 1, head: 'abc', sample: ['a.ts:1:1 X'], survivors: ['a.ts:1:1 X'] }));
  const yes = w('yes.md', '## Equivalent mutants\n- a.ts:1:1 X: same\n');
  const no = w('no.md', '');
  const cli = (...args) => spawnSync(process.execPath, [path.join(here, 'tools/mutation-answers.mjs'), ...args], { encoding: 'utf8' });
  const ok = cli('--saved', savedF, '--answers', yes, '--head', 'abc');
  check('mutation-answers CLI: an answered survivor exits 0 and logs the check\'s lines', ok.status === 0 && /survivor  a\.ts:1:1 X  answered: same/.test(ok.stdout) && /1 survivor\(s\), 0 unanswered/.test(ok.stdout), ok.stdout);
  const open = cli('--saved', savedF, '--answers', no, '--head', 'abc');
  check('mutation-answers CLI: an unanswered survivor exits 1 and says so', open.status === 1 && /unanswered/.test(open.stdout), open.stdout);
  const other = cli(`--saved=${savedF}`, `--answers=${yes}`, '--head=def');
  check('mutation-answers CLI: the = forms read, and another head exits 1 with a PROBLEM', other.status === 1 && /PROBLEM/.test(other.stdout) && /abc/.test(other.stdout) && /def/.test(other.stdout), other.stdout);
  check('mutation-answers CLI: a bad command line exits 2', cli('--saved', savedF).status === 2 && cli('--nope').status === 2 && cli().status === 2);
  check('mutation-answers CLI: an unreadable file exits 2', cli('--saved', path.join(dir, 'missing.json'), '--answers', yes, '--head', 'abc').status === 2 && cli('--saved', savedF, '--answers', path.join(dir, 'missing.md'), '--head', 'abc').status === 2);
  fs.rmSync(dir, { recursive: true, force: true });
}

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
check('a web/ .acceptance.test.ts is node\'s, as the acceptance runner runs it', testsFor('engine/a.ts', ['web/w.acceptance.test.ts'], (f) => (f === 'web/w.acceptance.test.ts' ? files['web/w.test.ts'] : read(f)), []).node.join() === 'web/w.acceptance.test.ts');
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
check('poison: testsFor leaves out a test that reaches the file only by type imports (import type, export type), which run nothing, directly or through a module; a mixed import with a value still counts',
  (() => {
    const g = {
      'engine/a.ts': 'export const a = 1;',
      'engine/face.tsx': "import type { A } from './a.ts';\nexport const f = 1;",
      'engine/reexport.ts': "export type { A } from './a.ts';",
      'engine/ui/face.test.tsx': "import { f } from '../face.tsx';\nimport type { A } from '../a.ts';",
      'engine/ui/re.test.tsx': "import type * as R from '../reexport.ts';",
      'engine/ui/mixed.test.tsx': "import { type A, a } from '../a.ts';",
    };
    const rd = (f) => g[f] ?? null;
    const pr = ['engine/ui/face.test.tsx', 'engine/ui/re.test.tsx', 'engine/ui/mixed.test.tsx'];
    const r = testsFor('engine/a.ts', pr, rd, pr);
    return r.vitest.join() === 'engine/ui/mixed.test.tsx' && r.node.length === 0;
  })());
check('testsFor survives a missing file', testsFor('engine/q.ts', ['engine/c.test.ts'], (x) => ({ 'engine/q.ts': '', 'engine/c.test.ts': "import './nope.ts';\nimport './q.ts';\n" })[x] ?? null, []).node.length === 1);

/* ---- the node command stops at its first failing file ---- */
const cmd = (t) => /** @type {any} */ (strykerConfig({ runner: 'node', mutate: ['x'], tests: t, scratch: '/s', name: 'node' })).commandRunner.command;
const three = cmd(['engine/a b.test.ts', 'engine/c.test.ts', "engine/it's.test.ts"]);
check('the node command runs the test files one at a time joined with &&, each quoted', three.split(' && ').length === 3 && three.split(' && ').every((c) => /^node --experimental-strip-types --no-warnings=ExperimentalWarning --test '/.test(c)) && three.includes("'engine/a b.test.ts'") && three.includes(`'engine/it'\\''s.test.ts'`), three);
check('the node command for one file has no &&, and for none tests nothing', !cmd(['engine/a.test.ts']).includes('&&') && cmd([]).startsWith('node -e'));

/* ---- the bound, checked before the long run ---- */
check('defaultConcurrency is Stryker\'s: all cores up to 4, then one fewer', defaultConcurrency(2) === 2 && defaultConcurrency(4) === 4 && defaultConcurrency(8) === 7 && defaultConcurrency(1) === 1);
check('parseArgs refuses an empty, non-numeric, negative or missing --limit-minutes', ['--limit-minutes=', '--limit-minutes=abc', '--limit-minutes=-1', '--limit-minutes=1e', '--limit-minutes= '].every((a) => throws(() => parseArgs(['--base', 'x', a]), /--limit-minutes/)) && throws(() => parseArgs(['--base', 'x', '--limit-minutes']), /--limit-minutes/) && throws(() => parseArgs(['--base', 'x', '--limit-minutes', '']), /--limit-minutes/) && parseArgs(['--base', 'x', '--limit-minutes=2.5']).limitMinutes === 2.5 && parseArgs(['--base', 'x']).limitMinutes === CHECK_LIMIT_MINUTES);
check('parseArgs says whether --limit-minutes was given, so a description\'s limit applies only when it was not', parseArgs(['--base', 'x']).limitGiven === false && parseArgs(['--base', 'x', '--limit-minutes', '40']).limitGiven === true);
/* ---- a raised limit is a line in the PR's description, citing where the owner approved it (#2087) ---- */
{
  const dl = (t) => JSON.stringify(descriptionLimit(t));
  check('descriptionLimit: no line keeps the cap, with no reason', dl('## Summary\nnothing here\n') === JSON.stringify({ minutes: CHECK_LIMIT_MINUTES, reason: null }) && dl('') === dl(null), dl(''));
  check('descriptionLimit: 45 minutes with an issue cited is 45, and the reason is kept', dl('x\nMutation limit: 45 minutes (owner approved on #2087)\ny') === JSON.stringify({ minutes: 45, reason: 'owner approved on #2087' }), dl('Mutation limit: 45 minutes (owner approved on #2087)'));
  check('descriptionLimit: a limit over the most is held to it (90 is 45)', descriptionLimit('Mutation limit: 90 minutes (#2087)').minutes === MAX_LIMIT_MINUTES, dl('Mutation limit: 90 minutes (#2087)'));
  check('descriptionLimit: a limit under the cap keeps the cap', descriptionLimit('Mutation limit: 20 minutes (#2087)').minutes === CHECK_LIMIT_MINUTES);
  const garbage = ['Mutation limit: lots (#2087)', 'Mutation limit: 45 minutes', 'Mutation limit: 45 minutes (the owner said so)', 'Mutation limit: 45 minutes ()', 'Mutation limit: 4.5e1 minutes (#2087)', 'See: Mutation limit: 45 minutes (#2087)', '`Mutation limit: 45 minutes (#2087)`'];
  check('descriptionLimit: a malformed line, one with no issue or PR cited, or one not at a line\'s start keeps the cap', garbage.every((g) => descriptionLimit(g).minutes === CHECK_LIMIT_MINUTES && descriptionLimit(g).reason === null), garbage.map(dl).join(' '));
  check('descriptionLimit: a body with CRLF line ends, trailing spaces, and spaces inside the parentheses still reads, reason trimmed', JSON.stringify(descriptionLimit('x\r\nMutation limit: 45 minutes ( approved on #2087 )  \r\ny')) === JSON.stringify({ minutes: 45, reason: 'approved on #2087' }), dl('x\r\nMutation limit: 45 minutes ( approved on #2087 )  \r\ny'));
  check('descriptionLimit: an indented or listed line keeps the cap', ['  Mutation limit: 45 minutes (#2087)', '- Mutation limit: 45 minutes (#2087)'].every((g) => descriptionLimit(g).minutes === CHECK_LIMIT_MINUTES));
  check('descriptionLimit: a line that starts as one but cannot be read is named, so a typo shows', descriptionLimit('Mutation limit: 45 minutes (https://github.com/x/y/issues/2087)').malformed === 'Mutation limit: 45 minutes (https://github.com/x/y/issues/2087)' && descriptionLimit('nothing').malformed === undefined && descriptionLimit('Mutation limit: 45 minutes (#2087)').malformed === undefined, dl('Mutation limit: 45 minutes (https://github.com/x/y/issues/2087)'));
  check('descriptionLimit: the first line counts', descriptionLimit('Mutation limit: 40 minutes (#1)\nMutation limit: 45 minutes (#2)').minutes === 40);
}
check('parseArgs reads --head and --survivors-out, both forms, and defaults them to null', (() => { const a = parseArgs(['--base', 'x', '--head', 'abc', '--survivors-out', '/t/s.json']); const b = parseArgs(['--base', 'x', '--head=def', '--survivors-out=/t/o.json']); const c = parseArgs(['--base', 'x']); return a.head === 'abc' && a.survivorsOut === '/t/s.json' && b.head === 'def' && b.survivorsOut === '/t/o.json' && c.head === null && c.survivorsOut === null; })());
check('mutation.yml names the way out of a run the cap ends', /A run the cap ends leaves its picks untested: the build splits the PR along its plan's tasks; a one-task PR that still runs past the cap is the owner's question\./.test(mutationYml.replace(/\n# /g, ' ')) && !/the owner merges it with this check red/.test(mutationYml));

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

/* ---- runsOnlyAsItLoads: a pick the node run holds to no test, since its command runner has no ignoreStatic (#2013) ---- */
{
  /** The pick on `line` whose code starts at `column` (both 1-based), as a candidate in report form. */
  const loadsOnly = (source, line, text, file = 'engine/x.ts') => {
    const lines = source.split('\n');
    const column = lines[line - 1].indexOf(text) + 1;
    if (column < 1) throw new Error(`${text} is not on line ${line}`);
    /* the span's end: `text` on one line */
    const c = { file, line, column, endLine: line, endColumn: column + text.length, mutatorName: 'X', replacement: 'y' };
    return typeof cm.runsOnlyAsItLoads === 'function' ? cm.runsOnlyAsItLoads(source, c) : 'missing';
  };
  const reg = "export const engineFlags = flags({ 'window-toy': { plan: 'docs/plans/2026-12-18-x-plan.md' } });\n";
  check('runsOnlyAsItLoads: a flag registry\'s entry, written at module level, runs only as its file loads', loadsOnly(reg, 1, "{ plan: 'docs/plans/2026-12-18-x-plan.md' }") === true, String(loadsOnly(reg, 1, "{ plan: 'docs/plans/2026-12-18-x-plan.md' }")));
  check('runsOnlyAsItLoads: the registry\'s whole object, too', loadsOnly(reg, 1, "{ 'window-toy': { plan: 'docs/plans/2026-12-18-x-plan.md' } }") === true);
  const fn = 'export function isAdult(age: number): boolean {\n  return age >= 18;\n}\n';
  check('runsOnlyAsItLoads: a comparison inside a function body runs when it is called, not as its file loads', loadsOnly(fn, 2, 'age >= 18') === false);
  check('runsOnlyAsItLoads: a function\'s body block is the function\'s', loadsOnly('export function f() { return 1; }\n', 1, '{ return 1; }') === false);
  const arrow = 'export const isMinor = (age: number): boolean => age < 18;\n';
  check('runsOnlyAsItLoads: a module-level arrow function, mutated whole, holds code a test calls, so it is not load-only', loadsOnly(arrow, 1, '(age: number): boolean => age < 18') === false);
  check('runsOnlyAsItLoads: an arrow\'s concise body runs when it is called', loadsOnly(arrow, 1, 'age < 18') === false);
  check('runsOnlyAsItLoads: a module-level object that holds a method holds code a test calls', loadsOnly('export const o = { f() { return 1; } };\n', 1, '{ f() { return 1; } }') === false);
  check('runsOnlyAsItLoads: a parameter\'s default runs when the function is called', loadsOnly('export function f(n = 1 + 2) { return n; }\n', 1, '1 + 2') === false);
  check('runsOnlyAsItLoads: an instance field\'s initializer runs when the class is constructed', loadsOnly('export class Box { label = 1 + 2; }\n', 1, '1 + 2') === false);
  check('runsOnlyAsItLoads: a static field\'s initializer runs as its file loads', loadsOnly('export class Box { static label = 1 + 2; }\n', 1, '1 + 2') === true);
  check('runsOnlyAsItLoads: a module-level expression in a .tsx file runs as its file loads', loadsOnly('export const n = <b>{1 + 2}</b>;\n', 1, '1 + 2', 'web/x.tsx') === true);
  check('runsOnlyAsItLoads: a span that holds an instance field holds code a construction runs', loadsOnly('export class A { x = 1 + 2; }\n', 1, 'x = 1 + 2;') === false);
  check('runsOnlyAsItLoads: a span over several parameters holds their defaults, which run when the function is called', loadsOnly('export function f(a = 1 + 2, b = 3 + 4) { return a + b; }\n', 1, 'a = 1 + 2, b = 3 + 4') === false);
  check('runsOnlyAsItLoads: a span over several instance fields holds code a construction runs', loadsOnly('export class A { x = 1; y = 2; }\n', 1, 'x = 1; y = 2;') === false);
  check('runsOnlyAsItLoads: a module-level call whose argument is a function holds code a test calls', loadsOnly('register(() => 1 + 2);\n', 1, '() => 1 + 2') === false);
  check('runsOnlyAsItLoads: a getter\'s body runs when it is read', loadsOnly('export const o = { get n() { return 1 + 2; } };\n', 1, '1 + 2') === false);
  check('runsOnlyAsItLoads: a class static block runs as its file loads', loadsOnly('export class A { static { init(1 + 2); } }\n', 1, '1 + 2') === true);
  {
    /* A registry written over several lines, as a flag registry grows: its entry's object spans lines 2 to 4. */
    const multi = "export const engineFlags = flags({\n  'window-toy': {\n    plan: 'docs/plans/2026-12-18-x-plan.md',\n  },\n});\n";
    const ls = multi.split('\n');
    const c = { file: 'engine/flags.ts', line: 2, column: ls[1].indexOf('{') + 1, endLine: 4, endColumn: ls[3].indexOf('}') + 2, mutatorName: 'ObjectLiteral', replacement: '{}' };
    check('runsOnlyAsItLoads: a registry entry written over several lines runs only as its file loads', typeof cm.runsOnlyAsItLoads === 'function' && cm.runsOnlyAsItLoads(multi, c) === true);
  }
}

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
  const gone = pb && await attempt(() => cm.sampleMutants(pb, () => null));
  check('a file gone between the listing and the sample throws, naming it, rather than ranking empty lines', typeof gone?.thrown === 'string' && gone.thrown.includes('engine/mutants/age.ts'), JSON.stringify(gone));
}

/* ---- a run mutates only the sample: the real Stryker on the fixtures, with the sample ignorer ---- */
{
  const attempt = async (fn) => { try { return await fn(); } catch (e) { return { thrown: String(e?.message ?? e) }; } };
  const ageSrc = fs.readFileSync(path.join(here, 'tools/fixtures/mutants/age.ts'), 'utf8');
  const strykerBin = path.join(here, 'node_modules/@stryker-mutator/core/bin/stryker.js');
  const apiUrl = import.meta.resolve('@stryker-mutator/api/plugin');
  /** A sample ignorer that ignores ${what} instead of the sample's complement: a poison for the real one. */
  const poisonPlugin = (name, body) => {
    const p = path.join(scratch, name);
    fs.writeFileSync(p, `import { declareValuePlugin, PluginKind } from ${JSON.stringify(apiUrl)};\nexport const strykerPlugins = [declareValuePlugin(PluginKind.Ignore, 'sample', { shouldIgnore: ${body} })];\n`);
    return p;
  };
  const ignoresNothing = poisonPlugin('poison-ignores-nothing.mjs', '() => undefined');
  const ignoresAll = poisonPlugin('poison-ignores-all.mjs', "(p) => (p.node.type === 'Program' ? undefined : 'poison: everything')");
  const inBabel = (c) => ({ file: c.file, start: { line: c.line, column: c.column - 1 }, end: { line: c.endLine, column: c.endColumn - 1 } });
  const idOf = (c) => `${c.file}:${c.line}:${c.column} ${c.mutatorName}`;
  const picksIn = async (file, src) => {
    const n = src.split('\n').length - 1;
    const r = await cm.enumerateMutants([{ file, ranges: [[1, n]] }], () => src);
    return cm.sampleMutants(/** @type {any} */ (r).candidates, () => src);
  };
  /** One real Stryker run of the picks; the report's mutants that were placed (not Ignored), each as an id with its status. */
  const sampleRun = (dir, runner, picks, tests, name, plugin = null) => {
    const sd = path.join(scratch, `sample-${name}`);
    fs.mkdirSync(sd, { recursive: true });
    cm.writeVitestConfig(sd);
    const sampleFile = path.join(sd, 'sample.json');
    fs.writeFileSync(sampleFile, JSON.stringify(picks.map(inBabel)));
    const cfg = strykerConfig({ runner, mutate: picks.map(cm.sampleEntry), tests, scratch: sd, name, ...(runner === 'vitest' ? { concurrency: 1 } : {}) });
    if (plugin) cfg.plugins = ['@stryker-mutator/*', plugin];
    const conf = path.join(sd, 'stryker.conf.json');
    fs.writeFileSync(conf, JSON.stringify(cfg));
    const r = spawnSync(process.execPath, [strykerBin, 'run', conf], { cwd: dir, encoding: 'utf8', env: { ...process.env, STRYKER_SAMPLE_FILE: sampleFile, ...(runner === 'vitest' ? VITEST_ENV : {}) } });
    try {
      const report = JSON.parse(fs.readFileSync(cfg.jsonReporter.fileName, 'utf8'));
      const placed = [];
      for (const [file, x] of Object.entries(report.files)) for (const m of x.mutants) if (m.status !== 'Ignored') placed.push({ id: `${file}:${m.location.start.line}:${m.location.start.column} ${m.mutatorName}`, at: `${file}:${m.location.start.line}:${m.location.start.column}`, status: m.status });
      return { placed };
    } catch (e) {
      return { thrown: `${e.message}: ${(r.stdout + r.stderr).slice(-400)}` };
    }
  };
  const atOf = (c) => `${c.file}:${c.line}:${c.column}`;
  const onlyPicked = (x, picks) => Array.isArray(x.placed) && x.placed.length > 0 && x.placed.every((m) => picks.some((c) => atOf(c) === m.at));
  const survivorsOf = (x, picks) => x.placed.filter((m) => picks.some((c) => idOf(c) === m.id) && (m.status === 'Survived' || m.status === 'NoCoverage')).map((m) => m.id).sort();

  const nodeRepo = repoWith('sample-node', 'weak.test.ts');
  const nodePicks = await picksIn('engine/mutants/age.ts', ageSrc);
  const block = nodePicks.find((c) => c.mutatorName === 'BlockStatement');
  const compare = nodePicks.find((c) => c.mutatorName === 'EqualityOperator');
  check('the fixture age.ts is sampled as the sample cases need: its block on line 1 and its comparison on line 2', nodePicks.length === 2 && block?.line === 1 && compare?.line === 2 && block.endLine > compare.line, JSON.stringify(nodePicks));
  const both = await attempt(() => sampleRun(nodeRepo.dir, 'node', nodePicks, ['engine/mutants/weak.test.ts'], 'node-both'));
  check('sample run (node): the report holds mutants on the picked nodes only, and the survivors are the picks the weak test leaves', onlyPicked(both, nodePicks) && JSON.stringify(survivorsOf(both, nodePicks)) === JSON.stringify([idOf(compare)]), JSON.stringify(both));
  check('sample run (node): a pick on a line inside another pick\'s span (the block on line 1, the comparison on line 2) is placed, and so is the outer pick', Array.isArray(both.placed) && both.placed.some((m) => m.id === idOf(compare)) && both.placed.some((m) => m.id === idOf(block)), JSON.stringify(both));
  const outer = await attempt(() => sampleRun(nodeRepo.dir, 'node', [block], ['engine/mutants/weak.test.ts'], 'node-outer'));
  check('sample run (node): with only the block picked, the comparison inside its span has no mutant placed', onlyPicked(outer, [block]) && !outer.placed.some((m) => m.at === atOf(compare)), JSON.stringify(outer));
  const nothing = await attempt(() => sampleRun(nodeRepo.dir, 'node', [block], ['engine/mutants/weak.test.ts'], 'node-nothing', ignoresNothing));
  check('poison: a sample ignorer that ignores nothing places the comparison inside the block\'s span, and the first case fails', !onlyPicked(nothing, [block]) && nothing.placed?.some((m) => m.at === atOf(compare)), JSON.stringify(nothing));
  const vrepo = vitestRepoWith('sample-vitest', 'weak.vitest.test.tsx');
  const vsrc = fs.readFileSync(path.join(vrepo.dir, 'web/age.ts'), 'utf8');
  const vpicks = await picksIn('web/age.ts', vsrc);
  const vboth = await attempt(() => sampleRun(vrepo.dir, 'vitest', vpicks, ['web/age.test.tsx'], 'vitest-both'));
  check('sample run (vitest): the report holds mutants on the picked nodes only, and the survivors are the picks the weak test leaves', onlyPicked(vboth, vpicks) && JSON.stringify(survivorsOf(vboth, vpicks)) === JSON.stringify(vpicks.filter((c) => c.mutatorName === 'EqualityOperator').map(idOf)) && vboth.placed.some((m) => m.id === idOf(vpicks.find((c) => c.mutatorName === 'BlockStatement'))), JSON.stringify(vboth));
  const vouter = await attempt(() => sampleRun(vrepo.dir, 'vitest', vpicks.filter((c) => c.mutatorName === 'BlockStatement'), ['web/age.test.tsx'], 'vitest-outer'));
  check('sample run (vitest): with only the block picked, no mutant is placed inside it', onlyPicked(vouter, vpicks.filter((c) => c.mutatorName === 'BlockStatement')) && vouter.placed.length >= 1, JSON.stringify(vouter));
  const all = await attempt(() => sampleRun(nodeRepo.dir, 'node', nodePicks, ['engine/mutants/weak.test.ts'], 'node-all', ignoresAll));
  check('poison: a sample ignorer that ignores the picks themselves leaves a report that lists none of them', Array.isArray(all.placed) ? !all.placed.some((m) => nodePicks.some((c) => idOf(c) === m.id)) : /left no report|ENOENT|Unexpected|thrown/.test(JSON.stringify(all)), JSON.stringify(all));
  /* and through the check: the pick no report lists is a problem that names it */
  const wrapper = path.join(scratch, 'stryker-ignores-picks.mjs');
  fs.writeFileSync(wrapper, `import fs from 'node:fs';\nconst p = process.argv[3];\nconst cfg = JSON.parse(fs.readFileSync(p, 'utf8'));\ncfg.plugins = ['@stryker-mutator/*', ${JSON.stringify(ignoresAll)}];\nfs.writeFileSync(p, JSON.stringify(cfg));\nawait import(${JSON.stringify(strykerBin)});\n`);
  const missingOut = path.join(scratch, 'missing-survivors.json');
  const missing = await checkMutants({ base: nodeRepo.base, root: nodeRepo.dir, stryker: wrapper, survivorsOut: missingOut, log: () => {} });
  check('survivorsOut: a run that ends with a problem writes nothing', !missing.ok && missing.problems.length > 0 && !fs.existsSync(missingOut), JSON.stringify(missing.problems));
  check('poison: a pick no report lists is a PROBLEM that names it, and the check is red', !missing.ok && nodePicks.every((c) => missing.problems.some((p) => p.includes(idOf(c)))), JSON.stringify(missing));
  /* the ignorer's own rule, on literals: a node's span against the picks' */
  const sampleMod = await attempt(() => import('./stryker-sample.mjs'));
  const mkNode = (type, loc, filename = 'engine/mutants/age.ts') => ({ node: { type, loc }, hub: { file: { opts: { filename } } }, getFunctionParent: () => ({}), findParent: () => null });
  const span = (l1, c1, l2, c2) => ({ start: { line: l1, column: c1 }, end: { line: l2, column: c2 } });
  const ign = sampleMod.makeSampleIgnorer?.(new Map([['engine/mutants/age.ts', [span(1, 46, 3, 1), span(2, 9, 2, 18)]]]));
  const asks = (n) => { try { return ign.shouldIgnore(n); } catch (e) { return `threw: ${e.message}`; } };
  check('the sample ignorer leaves a pick (its loc equal to a pick\'s span) and an ancestor of a pick alone, and ignores any other node inside a pick\'s span', asks(mkNode('BlockStatement', span(1, 46, 3, 1))) === undefined && asks(mkNode('BinaryExpression', span(2, 9, 2, 18))) === undefined && asks(mkNode('ReturnStatement', span(2, 2, 2, 19))) === undefined && /not in the mutation sample/.test(asks(mkNode('NumericLiteral', span(2, 16, 2, 18))) ?? '') && /not in the mutation sample/.test(asks(mkNode('ExpressionStatement', span(1, 50, 1, 52))) ?? ''), JSON.stringify(sampleMod));
  check('the sample ignorer leaves alone a node outside every pick\'s span and a node of a file with no pick', asks(mkNode('Identifier', span(5, 0, 5, 3))) === undefined && asks(mkNode('NumericLiteral', span(2, 16, 2, 18), 'engine/mutants/other.ts')) === undefined);
  check('the sample ignorer makes an absolute filename relative to the working directory, and never throws on a node with no loc or no file', asks(mkNode('NumericLiteral', span(2, 16, 2, 18), path.join(process.cwd(), 'engine/mutants/age.ts'))) !== undefined && asks(mkNode('NumericLiteral', undefined)) === undefined && asks({ node: { type: 'NumericLiteral', loc: span(2, 16, 2, 18) } }) === undefined && asks({ node: { type: 'Program' } }) === undefined);
  check('the sample ignorer gives the module-string reason where isModuleString holds', asks({ node: { type: 'StringLiteral' }, getFunctionParent: () => null, findParent: () => null }) === cm.MODULE_STRING_REASON);
  check('the sample ignorer reads a relative filename normalized: a leading ./ and backslashes name the same file', ['./engine/mutants/age.ts', 'engine\\mutants\\age.ts', 'engine/mutants/../mutants/age.ts'].every((n) => /not in the mutation sample/.test(asks(mkNode('NumericLiteral', span(2, 16, 2, 18), n)) ?? '')));
  const unreadable = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(path.join(here, 'tools/stryker-sample.mjs'))});`], { encoding: 'utf8', env: { ...process.env, STRYKER_SAMPLE_FILE: '/nonexistent/sample.json' } });
  check('the sample ignorer fails loudly when STRYKER_SAMPLE_FILE is set and unreadable, naming the variable and the path', unreadable.status !== 0 && /STRYKER_SAMPLE_FILE/.test(unreadable.stderr) && unreadable.stderr.includes('/nonexistent/sample.json'), JSON.stringify({ status: unreadable.status, stderr: unreadable.stderr.slice(0, 300) }));
  /* the config carries the sample ignorer, the plugin and the cap */
  const cfgNode = strykerConfig({ runner: 'node', mutate: ['x'], tests: [], scratch: '/s', name: 'n' });
  const cfgVitest = /** @type {any} */ (strykerConfig({ runner: 'vitest', mutate: ['x'], tests: ['a.test.tsx'], scratch: '/s', name: 'v', concurrency: 3, dryRunTimeoutMinutes: 0.5 }));
  check('strykerConfig carries the cap (CHECK_LIMIT_MINUTES by default, or what it is given), the sample ignorer and its plugin, and a vitest run\'s concurrency', cfgNode.dryRunTimeoutMinutes === CHECK_LIMIT_MINUTES && cfgVitest.dryRunTimeoutMinutes === 0.5
    && cfgNode.ignorers.includes('sample') && cfgVitest.ignorers.includes('sample') && cfgNode.plugins.includes(path.join(here, 'tools/stryker-sample.mjs')) && cfgVitest.concurrency === 3, JSON.stringify([cfgNode, cfgVitest]));
check('strykerConfig gives the node run one worker: the one slot of the pool the vitest groups leave it (#1945)', cfgNode.concurrency === 1, JSON.stringify(cfgNode));
}

/* ---- the vitest sandbox reads node_modules: a ?url import of a package file, through the real check (#1821) ---- */
{
  const strykerBin = path.join(here, 'node_modules/@stryker-mutator/core/bin/stryker.js');
  /**
   * A repository whose node_modules is a real directory (Stryker gives a sandbox no node_modules when the project's is a
   * symlink): each entry of this project's, and its .bin, symlinked in, beside `fake-wasm` with a real enc.wasm. The base
   * holds vitest.config.ts (jsdom, and a setup file that sets a global); the head adds web/enc.ts, which imports
   * `fake-wasm/enc.wasm?url` dynamically, and its test, which mocks that id and asserts the global.
   */
  const wasmRepoWith = (name) => {
    const dir = path.join(scratch, name);
    fs.mkdirSync(path.join(dir, 'web'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'node_modules/fake-wasm'), { recursive: true });
    for (const entry of fs.readdirSync(path.join(here, 'node_modules'))) fs.symlinkSync(path.join(here, 'node_modules', entry), path.join(dir, 'node_modules', entry));
    fs.writeFileSync(path.join(dir, 'node_modules/fake-wasm/package.json'), '{ "name": "fake-wasm", "version": "1.0.0" }\n');
    fs.writeFileSync(path.join(dir, 'node_modules/fake-wasm/enc.wasm'), Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.email', 't@example.invalid');
    git(dir, 'config', 'user.name', 't');
    fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "scratch", "private": true, "type": "module" }\n');
    fs.writeFileSync(path.join(dir, 'vitest.config.ts'), "export default { test: { environment: 'jsdom', setupFiles: ['web/setup.ts'] } };\n");
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules\n');
    fs.copyFileSync(path.join(here, 'tools/fixtures/mutants/wasm-url.setup.ts'), path.join(dir, 'web/setup.ts'));
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'base');
    const base = git(dir, 'rev-parse', 'HEAD');
    fs.copyFileSync(path.join(here, 'tools/fixtures/mutants/wasm-url.ts'), path.join(dir, 'web/enc.ts'));
    fs.copyFileSync(path.join(here, 'tools/fixtures/mutants/wasm-url.vitest.test.tsx'), path.join(dir, 'web/enc.test.tsx'));
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'head');
    return { dir, base };
  };
  /** A stand-in for Stryker: `edit` is JS over `cfg` (the run's config); then the real Stryker runs the edited config. */
  const standIn = (name, edit) => {
    const p = path.join(scratch, name);
    fs.writeFileSync(p, `import fs from 'node:fs';\nconst p = process.argv[3];\nconst cfg = JSON.parse(fs.readFileSync(p, 'utf8'));\n${edit}\nfs.writeFileSync(p, JSON.stringify(cfg));\nawait import(${JSON.stringify(strykerBin)});\n`);
    return p;
  };
  const onlyAllow = path.join(scratch, 'only-allow.config.mjs');
  fs.writeFileSync(onlyAllow, "import fs from 'node:fs';\nimport path from 'node:path';\nexport default { server: { fs: { allow: [process.cwd(), fs.realpathSync(path.join(process.cwd(), 'node_modules'))] } } };\n");
  const mainsConfig = standIn('stryker-main-config.mjs', "cfg.vitest.configFile = 'vitest.config.ts';");
  const dropsRepoConfig = standIn('stryker-drops-repo-config.mjs', `cfg.vitest.configFile = ${JSON.stringify(onlyAllow)};`);
  const reps = { clean: wasmRepoWith('wasm-clean'), main: wasmRepoWith('wasm-main'), drops: wasmRepoWith('wasm-drops') };
  const logs = { clean: [], main: [], drops: [] };
  const [clean, main, drops] = await Promise.all([
    checkMutants({ base: reps.clean.base, root: reps.clean.dir, workers: 1, log: (l) => logs.clean.push(l) }),
    checkMutants({ base: reps.main.base, root: reps.main.dir, workers: 1, stryker: mainsConfig, log: (l) => logs.main.push(l) }),
    checkMutants({ base: reps.drops.base, root: reps.drops.dir, workers: 1, stryker: dropsRepoConfig, log: (l) => logs.drops.push(l) }),
  ]);
  check('a ?url import of a package file, mocked by the test, runs through the real check: no problem, no survivor, a sample', clean.ok && clean.problems.length === 0 && clean.survivors.length === 0 && clean.sample.length > 0, JSON.stringify({ problems: clean.problems, survivors: clean.survivors }) + '\n' + logs.clean.join('\n'));
  check('poison: a Stryker run on main\'s config (vitest.config.ts, with no wrapper) is red with a problem holding Denied ID', !main.ok && main.problems.some((p) => /Denied ID/.test(p)), JSON.stringify(main.problems) + '\n' + logs.main.join('\n'));
  check('poison: a wrapper that drops the repository\'s config (only the allow) leaves its setup file unrun, and the case is red on that test (not for a Denied ID)', !drops.ok && drops.problems.some((p) => /setup file ran/.test(p)) && !drops.problems.some((p) => /Denied ID/.test(p)), JSON.stringify(drops) + '\n' + logs.drops.join('\n'));
  const wcfg = /** @type {any} */ (strykerConfig({ runner: 'vitest', mutate: ['x'], tests: ['a.test.tsx'], scratch: '/s', name: 'v' }));
  const ncfg = /** @type {any} */ (strykerConfig({ runner: 'node', mutate: ['x'], tests: [], scratch: '/s', name: 'n' }));
  check('strykerConfig: a vitest run\'s configFile is the wrapper in the scratch directory, and a node run has no vitest key', wcfg.vitest.configFile === path.join('/s', VITEST_SANDBOX_CONFIG) && !('vitest' in ncfg), JSON.stringify([wcfg.vitest, ncfg.vitest]));
}

/* ---- sweeps, doubles, the nearest few, and a sample dealt by file (docs/plans/2026-12-18-smaller-prs-design.md, 2.8 to 2.10) ---- */
const tracked = spawnSync('git', ['ls-files'], { cwd: here, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
check('SWEEPS and NEAREST_PER_FILE hold the values the design names', cm.SWEEPS.join() === 'web/a11y-screens.test.tsx,web/a11y.test.tsx' && Object.isFrozen(cm.SWEEPS) && cm.NEAREST_PER_FILE === 6);
for (const s of cm.SWEEPS) check(`self-test: the sweep ${s} is a file of the repository`, tracked.includes(s));
check('self-test: every DOUBLES pattern matches at least one file git lists', cm.DOUBLES.length > 0 && Object.isFrozen(cm.DOUBLES) && cm.DOUBLES.every((re) => tracked.some((f) => re.test(f))), cm.DOUBLES.filter((re) => !tracked.some((f) => re.test(f))).join());
const isDouble = (f) => cm.DOUBLES.some((re) => re.test(f));
check('DOUBLES match exactly the dev and test doubles on main', JSON.stringify(tracked.filter(isDouble)) === JSON.stringify(tracked.filter((f) => /^engine\/ui\/data\/fake\.ts$|^web\/src\/demo\.ts$|^web\/src\/data\/fixtures\/|\.fixtures?\.tsx?$|(^|\/)test-[^/]*\.tsx?$/.test(f))) && tracked.filter(isDouble).length > 10, tracked.filter(isDouble).join());
check('DOUBLES leave a fixtures folder outside web/src/data, the real data layer and a name that only holds "test-" inside', ['instances/divided-world/system/fixtures/hype-man.ts', 'engine/ui/data/api.ts', 'web/src/data/backend.ts', 'engine/ui/router.tsx', 'engine/rules/latest-thing.ts', 'engine/rules/my-test-x.ts'].every((f) => !isDouble(f)));
const docs = ['engine/ui/data/fake.ts', 'web/src/demo.ts', 'web/src/data/fixtures/boards.ts', 'engine/bbcode/phrase.fixtures.ts', 'engine/ui/test-world.tsx', 'engine/ui/data/api.ts', 'instances/divided-world/system/fixtures/hype-man.ts'];
check('changedLines leaves out a double as it does a test file, and keeps its neighbors', JSON.stringify(changedLines(docs.map((f) => hunk(f, '@@ -1 +1 @@')).join('')).map((c) => c.file)) === '["engine/ui/data/api.ts","instances/divided-world/system/fixtures/hype-man.ts"]');
const swFiles = {
  'engine/s.ts': 'export const s = 1;\n',
  'web/a11y.test.tsx': "import { s } from '../engine/s.ts';\n",
  'web/a11y-screens.test.tsx': "import { s } from '../engine/s.ts';\n",
  'engine/s.test.ts': "import { s } from './s.ts';\n",
};
const readSw = (f) => swFiles[f] ?? null;
const sw = testsFor('engine/s.ts', ['web/a11y.test.tsx', 'web/a11y-screens.test.tsx', 'engine/s.test.ts'], readSw, ['web/a11y.test.tsx', 'web/a11y-screens.test.tsx']);
check('testsFor never returns a sweep, whether it imports the file or is among the PR tests', sw.vitest.length === 0 && sw.node.join() === 'engine/s.test.ts', JSON.stringify(sw));
const tn = (n, pre = 't') => Array.from({ length: n }, (_, i) => `engine/${pre}${String(i).padStart(2, '0')}.test.ts`);
const hub = { file: 'engine/hub.ts', tests: tn(10) };
const bn = (lists, pr, n) => Object.fromEntries(cm.budgetTests(lists, pr, n).map((e) => [e.file, e.tests]));
const rankedHub = cm.rankTests(hub.file, hub.tests);
check('budgetTests: a big budget takes a file\'s first NEAREST_PER_FILE tests and no further', JSON.stringify(bn([hub], [], 100)[hub.file]) === JSON.stringify(rankedHub.slice(0, 6)), JSON.stringify(bn([hub], [], 100)));
const prHub = [rankedHub[9], rankedHub[8]];
check('budgetTests: the PR\'s tests are all chosen and do not count toward the nearest six', JSON.stringify(bn([hub], prHub, 100)[hub.file]) === JSON.stringify(rankedHub.filter((t, i) => i < 6 || prHub.includes(t))), JSON.stringify(bn([hub], prHub, 100)));
check('budgetTests: a PR test inside the head of the list is not counted among the nearest six', JSON.stringify(bn([hub], [rankedHub[0]], 100)[hub.file]) === JSON.stringify(rankedHub.slice(0, 7)), JSON.stringify(bn([hub], [rankedHub[0]], 100)));
const sa = { file: 'engine/a.ts', tests: [...tn(6), 'engine/zshared.test.ts'] };
const sb = { file: 'engine/b.ts', tests: ['engine/zshared.test.ts', 'engine/zz.test.ts'] };
const rs = bn([sa, sb], [], 100);
check('budgetTests: a test chosen for b is listed for b, and is not listed for a whose nearest six do not include it', cm.rankTests(sa.file, sa.tests).indexOf('engine/zshared.test.ts') >= 6 && rs[sb.file].includes('engine/zshared.test.ts') && !rs[sa.file].includes('engine/zshared.test.ts'), JSON.stringify(rs));
const sc = bn([{ file: 'engine/c.ts', tests: [...tn(5), 'engine/zshared.test.ts'] }, sb], [], 100);
check('budgetTests: a test chosen for one file is listed for every file whose nearest six include it', sc['engine/c.ts'].includes('engine/zshared.test.ts') && sc[sb.file].includes('engine/zshared.test.ts'), JSON.stringify(sc));
const other = { file: 'engine/z.ts', tests: tn(8, 'u') };
check('budgetTests: the result does not depend on the order of the lists, their tests or the PR tests', JSON.stringify(cm.budgetTests([hub, other], ['engine/t09.test.ts', 'engine/u07.test.ts'], 9)) === JSON.stringify(cm.budgetTests([{ file: other.file, tests: [...other.tests].reverse() }, { file: hub.file, tests: [...hub.tests].reverse() }], ['engine/u07.test.ts', 'engine/t09.test.ts'], 9)));
const dealSrc = { 'engine/a.ts': Array.from({ length: 10 }, (_, i) => `export const a${i} = ${i} + 1;`).join('\n') + '\n', 'engine/b.ts': Array.from({ length: 3 }, (_, i) => `export const b${i} = ${i} + 1;`).join('\n') + '\n', 'engine/c.ts': Array.from({ length: 10 }, (_, i) => `export const c${i} = ${i} + 1;`).join('\n') + '\n' };
const cand = (file, line) => ({ file, line, column: 1, endLine: line, endColumn: 30, mutatorName: 'ArithmeticOperator', replacement: '-' });
const allCands = Object.keys(dealSrc).flatMap((f) => Array.from({ length: dealSrc[f].split('\n').length - 1 }, (_, i) => cand(f, i + 1)));
const perFile = (xs) => JSON.stringify(Object.fromEntries(['a', 'b', 'c'].map((k) => [k, xs.filter((x) => x.file === `engine/${k}.ts`).length])));
check('sampleMutants deals across files: 9 of 23 lines is 3 from each of three files', perFile(cm.sampleMutants(allCands, (f) => dealSrc[f], 9)) === '{"a":3,"b":3,"c":3}', perFile(cm.sampleMutants(allCands, (f) => dealSrc[f], 9)));
check('sampleMutants: a file with fewer lines than its share leaves its rounds to the others', perFile(cm.sampleMutants(allCands, (f) => dealSrc[f], 15)) === '{"a":6,"b":3,"c":6}', perFile(cm.sampleMutants(allCands, (f) => dealSrc[f], 15)));
check('sampleMutants: the limit stops the deal mid-round, in path order', perFile(cm.sampleMutants(allCands, (f) => dealSrc[f], 10)) === '{"a":4,"b":3,"c":3}', perFile(cm.sampleMutants(allCands, (f) => dealSrc[f], 10)));
const lowRank = (f, n) => allCands.filter((c) => c.file === f).map((c) => ({ c, r: cm.sampleRank(f, dealSrc[f].split('\n')[c.line - 1], c.mutatorName, c.replacement, 0) })).sort((x, y) => (x.r < y.r ? -1 : 1)).slice(0, n).map((x) => x.c.line).sort((x, y) => x - y).join();
check('sampleMutants: a file\'s share is its lowest-ranked lines', cm.sampleMutants(allCands, (f) => dealSrc[f], 9).filter((c) => c.file === 'engine/a.ts').map((c) => c.line).join() === lowRank('engine/a.ts', 3));
check('sampleMutants: files are dealt in plain string order, not locale order (B before a)', (() => {
  const src = { 'engine/B.ts': dealSrc['engine/b.ts'], 'engine/a.ts': dealSrc['engine/b.ts'] };
  const r = cm.sampleMutants(['engine/a.ts', 'engine/B.ts'].flatMap((f) => [cand(f, 1), cand(f, 2)]), (f) => src[f], 1);
  return r.length === 1 && r[0].file === 'engine/B.ts';
})());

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
  /* A test that loads the module and asserts nothing: every pick is covered or not, and none is killed, so each is a survivor, whichever mutant of its line the sample picked. */
  const assertsNothing = (repo, testPath, imported, vitest = false) => {
    fs.writeFileSync(path.join(repo.dir, testPath), vitest ? `import { test } from 'vitest';\nimport ${JSON.stringify(imported)};\ntest('loads, asserts nothing', () => {});\n` : `import test from 'node:test';\nimport ${JSON.stringify(imported)};\ntest('loads, asserts nothing', () => {});\n`);
    git(repo.dir, 'commit', '-q', '-am', 'asserts nothing');
  };
  assertsNothing(bracket, 'engine/mutants/weak.test.ts', './[age].ts');
  assertsNothing(odd, 'engine/mutants/weak.test.ts', './é age.ts');
  assertsNothing(vweak, 'web/age.test.tsx', './age.ts', true);
  const globRepo = repoWith('glob', 'strong.test.ts');
  globRepo.base = git(globRepo.dir, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(globRepo.dir, 'engine/mutants/g.ts'), "export const m = import.meta.glob(\n  './x/*.ts',\n);\n");
  git(globRepo.dir, 'add', '.');
  git(globRepo.dir, 'commit', '-q', '-m', 'glob');
  const vlog = [];
  /* G: two vitest test files (the strong one sorts first, the weak one second) over the one module, so two groups. */
  const vtwo = vitestRepoWith('vtwo', 'weak.vitest.test.tsx');
  fs.copyFileSync(path.join(here, 'tools/fixtures/mutants/strong.vitest.test.tsx'), path.join(vtwo.dir, 'web/age.strong.test.tsx'));
  git(vtwo.dir, 'add', '.');
  git(vtwo.dir, 'commit', '-q', '-m', 'second test');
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
  const fakeStryker = path.join(scratch, 'fake-stryker.mjs');
  fs.writeFileSync(fakeStryker, "console.log('Stryker says nothing a reader could count');\n");
  const want = 'engine/mutants/age.ts:2:10 EqualityOperator';
  const tmpBefore = leftovers();
  const lines = [];
  const answered = [];
  const quiet = [];
  const garbledLog = [];
  const groupLog = [];
  const oneGroupLog = [];
  const rp = {
    red: checkMutants({ base: weak.base, root: weak.dir, survivorsOut: path.join(scratch, 'weak-survivors.json'), log: (l) => lines.push(l) }),
    green: checkMutants({ base: weak.base, root: weak.dir, answersText: `## Equivalent mutants\n- ${want}: the fixture's author says so\n- engine/mutants/age.ts:99:1 StringLiteral: a stale answer\n`, log: (l) => answered.push(l) }),
    killed: checkMutants({ base: strong.base, root: strong.dir, log: (l) => quiet.push(l) }),
    bred: checkMutants({ base: bracket.base, root: bracket.dir, log: () => {} }),
    vred: checkMutants({ base: vweak.base, root: vweak.dir, log: (l) => vlog.push(l) }),
    /* Its own deadline: if the cap stopped reaching the run, a test that never ends would run to 30 minutes; fail at 120 s instead. */
    slowRun: Promise.race([
      checkMutants({ base: slow.base, root: slow.dir, limitMinutes: 0.25, log: () => {} }),
      new Promise((resolve) => setTimeout(() => resolve({ ok: false, problems: ['the cap did not reach Stryker: still running after 120 s'] }), 120_000).unref()),
    ]),
    globOnly: checkMutants({ base: globRepo.base, root: globRepo.dir, stryker: fakeStryker, log: () => {} }),
    vgreen: checkMutants({ base: vstrong.base, root: vstrong.dir, log: () => {} }),
    bandRed: checkMutants({ base: band.base, root: band.dir, log: () => {} }),
    twoGroups: checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, log: (l) => groupLog.push(l) }),
    oneGroup: checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 1, log: (l) => oneGroupLog.push(l) }),
    oddRed: checkMutants({ base: odd.base, root: odd.dir, log: () => {} }),
    bailRun: checkMutants({ base: bail.base, root: bail.dir, log: () => {} }),
    garbled: checkMutants({ base: weak.base, root: weak.dir, stryker: fakeStryker, log: (l) => garbledLog.push(l) }),
  };
  const cliBadP = new Promise((r) => { const c = spawn(process.execPath, [path.join(here, 'tools/check-mutants.mjs'), '--base', weak.base, '--limit-minutes='], { cwd: weak.dir }); let stdout = ''; c.stdout.on('data', (d) => { stdout += d; }); c.on('close', (status) => r({ status, stdout })); });
  const done0 = { slowRun: await rp.slowRun, globOnly: await rp.globOnly, cliBad: await cliBadP, bailRun: await rp.bailRun, garbled: await rp.garbled, red: await rp.red, green: await rp.green, killed: await rp.killed, bred: await rp.bred, vred: await rp.vred, vgreen: await rp.vgreen, bandRed: await rp.bandRed, oddRed: await rp.oddRed, twoGroups: await rp.twoGroups, oneGroup: await rp.oneGroup };

  const red = done0.red;
  check('poison: the weak test leaves a survivor, and the check is red, naming it as unanswered', !red.ok && red.survivors.length === 1 && red.survivors[0].key === want && red.survivors[0].answer === null
    && lines.some((l) => l.includes(want) && l.includes('unanswered')), JSON.stringify(red) + '\n' + lines.join('\n'));
  const savedFile = path.join(scratch, 'weak-survivors.json');
  const savedJson = fs.existsSync(savedFile) ? JSON.parse(fs.readFileSync(savedFile, 'utf8')) : null;
  check('survivorsOut: a run with no problem writes { version: 1, head, sample, survivors } (head by default git rev-parse HEAD, survivors every id sorted)', savedJson !== null && savedJson.version === 1 && savedJson.head === git(weak.dir, 'rev-parse', 'HEAD') && JSON.stringify(savedJson.sample) === JSON.stringify(red.sample) && JSON.stringify(savedJson.survivors) === JSON.stringify(red.survivors.map((x) => x.key).sort()) && red.sample.length > 0, JSON.stringify(savedJson));
  check('the check leaves nothing of its own in os.tmpdir()', leftovers().length === tmpBefore.length, leftovers().join());

  const green = done0.green;
  check('the same survivor, answered, is green and printed with its answer', green.ok && green.survivors[0].answer === "the fixture's author says so" && answered.some((l) => l.includes(want) && l.includes("the fixture's author says so")), JSON.stringify(green) + '\n' + answered.join('\n'));
  check('an answer naming no survivor is printed as stale and does not fail the run', green.stale.length === 1 && answered.some((l) => /stale/.test(l) && l.includes('age.ts:99:1')));

  const killed = done0.killed;
  check('the strong test kills the mutant, and the check is green with no answers', killed.ok && killed.survivors.length === 0, JSON.stringify(killed) + '\n' + quiet.join('\n'));

  const bred = done0.bred;
  check('a file named engine/mutants/[age].ts is mutated as itself (its glob characters escaped): every pick is in a report and survives a test that asserts nothing, and is named', !bred.ok && bred.problems.length === 0 && bred.sample.length === 2 && bred.sample.every((id) => id.startsWith('engine/mutants/[age].ts:')) && bred.survivors.map((s) => s.key).join() === bred.sample.join(), JSON.stringify(bred));

  const vred = done0.vred;
  check('vitest: a .test.tsx that asserts nothing leaves every pick in web/age.ts a survivor, and the check is red, naming them', !vred.ok && vred.problems.length === 0 && vred.sample.length === 2 && vred.sample.every((id) => id.startsWith('web/age.ts:')) && vred.survivors.map((s) => s.key).join() === vred.sample.join(), JSON.stringify(vred));
  const vgreen = done0.vgreen;
  check('vitest: a strong .test.tsx kills it, and the check is green', vgreen.ok && vgreen.survivors.length === 0 && vgreen.problems.length === 0, JSON.stringify(vgreen));

  /* Two mutants of one mutator on one line are two survivors, so one answer cannot hide the other. */
  const bandRed = done0.bandRed;
  /* One pick on each line, so the line's several mutants (two comparisons, a logical operator, a conditional) are one. */
  check('a line with many mutants (band.ts: two comparisons joined by &&) has one pick, and nothing is a problem', bandRed.problems.length === 0 && bandRed.sample.length === 1 && bandRed.sample[0].startsWith('engine/mutants/band.ts:1:'), JSON.stringify(bandRed));

  /* A path with a space and a non-ASCII letter: git must not quote it, and the diff reader must not drop it. */
  const oddRed = done0.oddRed;
  check('poison: a file named "é age.ts" is not skipped: its picks are in a report and survive a test that asserts nothing', !oddRed.ok && oddRed.problems.length === 0 && oddRed.sample.length === 2 && oddRed.survivors.map((s) => s.key).join() === oddRed.sample.join(), JSON.stringify(oddRed));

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

  /* What a run that is not a real run, or past the limit, or a pick that goes missing, says. */
  check('poison: a Stryker that prints nothing and leaves no report is a PROBLEM that says so, and a red check, never a pass', !done0.garbled.ok && done0.garbled.problems.some((p) => /left no report/.test(p)) && !garbledLog.some((l) => /^  survivor /.test(l)), JSON.stringify(done0.garbled) + garbledLog.join('\n'));
  const marks = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').split('\n').filter(Boolean).length : -1;
  check('the node command stops at the first failing file: the second file ran only in Stryker\'s own initial run, never for a killed mutant', done0.bailRun.ok && marks === 1, `${marks} runs of the second file; ${JSON.stringify(done0.bailRun)}`);
  check('poison: --limit-minutes= (empty) is refused with a PROBLEM line and no run', done0.cliBad.status === 2 && /PROBLEM .*--limit-minutes/.test(done0.cliBad.stdout), JSON.stringify(done0.cliBad));
  check('a file whose only changed lines are an import.meta.glob call is left out: no Stryker, and the check passes', done0.globOnly.ok && done0.globOnly.problems.length === 0, JSON.stringify(done0.globOnly));
  check('poison: a run past the limit (a test that never ends, 0.25 minutes) is a PROBLEM that names the run and the limit', !done0.slowRun.ok && done0.slowRun.problems.some((p) => /\(node\)/.test(p) && /limit/.test(p)), JSON.stringify(done0.slowRun));
  /* The vitest run in groups: the real Stryker, two test files (strong, weak), one group for each file, or both in one. */
  const groupLines = (log) => log.filter((l) => /^  stryker \(vitest \d+\/\d+\)/.test(l));
  check('groups: workers 2 over two vitest test files runs two groups, and workers 1 runs one', groupLines(groupLog).length === 2 && /vitest 1\/2/.test(groupLines(groupLog)[0] + groupLines(groupLog)[1]) && /vitest 2\/2/.test(groupLines(groupLog).join()) && groupLines(oneGroupLog).length === 1 && /vitest 1\/1/.test(groupLines(oneGroupLog)[0]), groupLog.join('\n') + '\n--\n' + oneGroupLog.join('\n'));
  check('groups: the survivors of two groups are the survivors of one run (the weak file\'s group leaves a survivor the strong file\'s group kills, so there is none), and none is a problem', JSON.stringify(done0.twoGroups.survivors) === JSON.stringify(done0.oneGroup.survivors) && done0.twoGroups.survivors.length === 0 && done0.twoGroups.ok && done0.oneGroup.ok && done0.twoGroups.problems.length === 0, JSON.stringify(done0.twoGroups) + JSON.stringify(done0.oneGroup));
  /* A pick that one group lists and another group, which mutated its file, omits is a problem naming the pick and that group. */
  {
    const vsrc2 = fs.readFileSync(path.join(vtwo.dir, 'web/age.ts'), 'utf8');
    const lst = await cm.enumerateMutants([{ file: 'web/age.ts', ranges: [[1, vsrc2.split('\n').length - 1]] }], () => vsrc2);
    const vp = cm.sampleMutants(/** @type {any} */ (lst).candidates, () => vsrc2);
    const omitStryker = path.join(scratch, 'fake-omit.mjs');
    fs.writeFileSync(omitStryker, `import fs from 'node:fs';\nconst c = process.argv[3];\nconst cfg = JSON.parse(fs.readFileSync(c, 'utf8'));\nconst picks = ${JSON.stringify(vp)};\nconst mutants = c.includes('vitest-1.') ? picks.map((p) => ({ mutatorName: p.mutatorName, replacement: p.replacement, status: 'Killed', location: { start: { line: p.line, column: p.column } } })) : [];\nfs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: { 'web/age.ts': { mutants } } }));\n`);
    const omit = await checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, stryker: omitStryker, log: () => {} });
    const ids = vp.map((c) => `web/age.ts:${c.line}:${c.column} ${c.mutatorName}`);
    check('poison: a pick one group lists and the other omits is a PROBLEM naming the pick and the group that omitted it, never silently neither survivor nor pass', !omit.ok && ids.every((id) => omit.problems.some((p) => p.includes(id) && p.includes('vitest 2/2') && !p.includes('vitest 1/2'))), JSON.stringify(omit));
    const noneStryker = path.join(scratch, 'fake-none.mjs');
    fs.writeFileSync(noneStryker, "process.exit(1);\n");
    const none2 = await checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, stryker: noneStryker, log: () => {} });
    check('a pick every run that would have mutated it failed to report is not a problem of its own: the failed runs are the problems', none2.problems.length === 2 && none2.problems.every((p) => /left no report/.test(p)), JSON.stringify(none2));
  }
  /* A group whose body throws: vitest-2 reports a mutant with no location (reading it throws in the run's body), while vitest-1 is still running. */
  const throwPid = path.join(scratch, 'throw.pid');
  const fakeThrow = path.join(scratch, 'fake-throw.mjs');
  fs.writeFileSync(fakeThrow, `import fs from 'node:fs';\nconst c = process.argv[3];\nconst cfg = JSON.parse(fs.readFileSync(c, 'utf8'));\nif (c.includes('vitest-1.')) { fs.writeFileSync(${JSON.stringify(throwPid)}, String(process.pid)); await new Promise((r) => setTimeout(r, 2500)); fs.writeFileSync(${JSON.stringify(throwPid + '.done')}, 'ended'); fs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: {} })); }\nelse fs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: { 'web/age.ts': { mutants: [{ mutatorName: 'X', replacement: 'y', status: 'Killed' }] } } }));\n`);
  const throwRun = await checkMutants({ base: vtwo.base, root: vtwo.dir, workers: 2, stryker: fakeThrow, log: () => {} });
  const throwEnded = fs.existsSync(throwPid + '.done');
  check('poison: a group whose body throws is one problem naming it, and every other group had ended when the check returned (no Stryker is left running in a removed scratch directory)', !throwRun.ok && throwRun.problems.filter((p) => /vitest 2\/2/.test(p)).length === 1 && !throwRun.problems.some((p) => /^stryker \(vitest 1\/2\)/.test(p)) && throwEnded, JSON.stringify({ throwRun, throwEnded }));


  /* The count pass leaves out a file with no mutants: a change that is only a type runs no dry run and passes; beside a change with mutants, it does not stop the survivors being named. */
  const typeOnly = repoWith('typeonly', 'strong.test.ts');
  typeOnly.base = git(typeOnly.dir, 'rev-parse', 'HEAD');
  const agePath = path.join(typeOnly.dir, 'engine/mutants/age.ts');
  const ageSrc = fs.readFileSync(agePath, 'utf8');
  fs.writeFileSync(agePath, `${ageSrc}export interface Person {\n  readonly age: number;\n}\n`);
  const typeLog = [];
  const typeRun = await checkMutants({ base: typeOnly.base, root: typeOnly.dir, log: (l) => typeLog.push(l) });
  check('a change that is only a type (an interface in the fixture module) runs nothing and passes, and the log names the file with 0 sampled', typeRun.ok && typeRun.problems.length === 0 && typeLog.some((l) => l.includes('engine/mutants/age.ts') && l.includes('0 sampled')) && !typeLog.some((l) => /^  stryker \(/.test(l)), JSON.stringify(typeRun) + '\n' + typeLog.join('\n'));
  const typeStale = await checkMutants({ base: typeOnly.base, root: typeOnly.dir, answersText: '## Equivalent mutants\n- engine/mutants/age.ts:2:10 EqualityOperator: gone\n', log: () => {} });
  check('with every changed file at 0 mutants, an answer is returned as stale', typeStale.ok && typeStale.stale.length === 1, JSON.stringify(typeStale));
  const mixed = repoWith('mixed', 'weak.test.ts');
  mixed.base = git(mixed.dir, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(mixed.dir, 'engine/mutants/age.ts'), `${ageSrc}export interface Person {\n  readonly age: number;\n}\nexport const isMinor = (age: number): boolean => age < 18;\n`);
  const mixedLog = [];
  const mixedRun = await checkMutants({ base: mixed.base, root: mixed.dir, log: (l) => mixedLog.push(l) });
  check('a type beside a change with a pick still runs, and names its survivors', !mixedRun.ok && mixedRun.problems.length === 0 && mixedRun.survivors.length > 0 && mixedRun.survivors.every((x) => x.key.startsWith('engine/mutants/age.ts:7:')) && mixedLog.some((l) => /^  stryker \(node\)/.test(l)) && mixedLog.some((l) => /age\.ts: \d+ sampled/.test(l)), JSON.stringify(mixedRun) + '\n' + mixedLog.join('\n'));

  /* A flag registry's line in the node run (#2013): its test reads the module's source as a plain literal, as
     tools/check-flags.mjs does, so a sandbox that instruments the line fails the dry run. The node run has no
     ignoreStatic, so the check itself must hold the pick static and leave it out of the node run. */
  {
    const regRepo = repoWith('registry', 'registry.test.ts', 'registry.ts', 'registry.ts');
    const regLog = [];
    const reg = await checkMutants({ base: regRepo.base, root: regRepo.dir, log: (l) => regLog.push(l) });
    check('static (node): a module-level registry line a node test reads as a literal is static, no Stryker run instruments it, and the check is green', reg.ok && reg.problems.length === 0 && reg.sample.length === 1 && reg.static.join() === reg.sample[0] && reg.survivors.length === 0 && !regLog.some((l) => /^  stryker \(node\)/.test(l)) && regLog.some((l) => /^  static /.test(l) && l.includes(reg.sample[0])) && regLog.some((l) => l.includes('registry.ts: 1 sampled') && l.includes('no node test file asked for') && l.includes('1 pick(s) that run only as the file loads left out of the node run')), JSON.stringify(reg) + '\n' + regLog.join('\n'));
    /* Beside a pick the node run tests, the registry's pick is still left out of the run's mutate list. */
    /* The head adds both lines, so both are changed and each has a pick. */
    const both = repoWith('registry-both', 'registry.test.ts', 'registry.ts', 'registry.ts');
    fs.appendFileSync(path.join(both.dir, 'engine/mutants/registry.ts'), 'export const twice = (n: number): number => n * 2;\n');
    fs.appendFileSync(path.join(both.dir, 'engine/mutants/registry.test.ts'), "import { twice } from './registry.ts';\ntest('twice', () => assert.equal(twice(3), 6));\n");
    git(both.dir, 'commit', '-q', '--amend', '--no-edit', '-a');
    const bothLog = [];
    const br = await checkMutants({ base: both.base, root: both.dir, log: (l) => bothLog.push(l) });
    const nodeLine = bothLog.find((l) => /^  stryker \(node\)/.test(l)) ?? '';
    check('static (node): beside a function the node run tests, the registry line is static and not in the node run\'s mutate list, the function\'s pick is, and the check is green', br.ok && br.problems.length === 0 && br.sample.length === 2 && br.static.length === 1 && br.static[0].startsWith('engine/mutants/registry.ts:1:') && nodeLine.includes('registry.ts:2:') && !nodeLine.includes('registry.ts:1:'), JSON.stringify(br) + '\n' + bothLog.join('\n'));
  }

  /* Static picks: code that runs only as its file loads is held to no test (STATIC_REASON). */
  {
    /** A vitest repository whose head adds web/<mod>.ts and its test (the fixture's, imported as ./<mod>.ts). */
    const staticRepo = (name, mod, extraTests = [], baseTests = [], more = []) => {
      const dir = path.join(scratch, name);
      fs.mkdirSync(path.join(dir, 'web'), { recursive: true });
      git(dir, 'init', '-q', '-b', 'main');
      git(dir, 'config', 'user.email', 't@example.invalid');
      git(dir, 'config', 'user.name', 't');
      fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "scratch", "private": true, "type": "module" }\n');
      fs.writeFileSync(path.join(dir, 'vitest.config.ts'), 'export default {};\n');
      fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules\n');
      /* tests that are already there at the base: the PR does not change them */
      for (const t of baseTests) fs.copyFileSync(path.join(here, `tools/fixtures/mutants/${mod}.vitest.test.tsx`), path.join(dir, `web/${mod}${t}.test.tsx`));
      git(dir, 'add', '.');
      git(dir, 'commit', '-q', '-m', 'base');
      const base = git(dir, 'rev-parse', 'HEAD');
      fs.symlinkSync(path.join(here, 'node_modules'), path.join(dir, 'node_modules'));
      fs.copyFileSync(path.join(here, `tools/fixtures/mutants/${mod}.ts`), path.join(dir, `web/${mod}.ts`));
      for (const t of ['', ...extraTests]) fs.copyFileSync(path.join(here, `tools/fixtures/mutants/${mod}.vitest.test.tsx`), path.join(dir, `web/${mod}${t}.test.tsx`));
      for (const m of more) {
        fs.copyFileSync(path.join(here, `tools/fixtures/mutants/${m}.ts`), path.join(dir, `web/${m}.ts`));
        fs.copyFileSync(path.join(here, `tools/fixtures/mutants/${m}.vitest.test.tsx`), path.join(dir, `web/${m}.test.tsx`));
      }
      git(dir, 'add', '.');
      git(dir, 'commit', '-q', '-m', 'head');
      return { dir, base };
    };
    const { dir: sdir, base: sbase } = staticRepo('static', 'sizes');
    /* A copy of the check that lives in its own tree, with `edit` applied to its source: a poison for the real one. */
    const poisoned = async (name, edit, file = 'check-mutants.mjs') => {
      const tree = path.join(scratch, name);
      fs.mkdirSync(path.join(tree, 'tools'), { recursive: true });
      fs.writeFileSync(path.join(tree, 'package.json'), '{ "type": "module" }\n');
      fs.symlinkSync(path.join(here, 'node_modules'), path.join(tree, 'node_modules'));
      for (const f of ['mutation-answers.mjs', 'stryker-sample.mjs']) fs.symlinkSync(path.join(here, 'tools', f), path.join(tree, 'tools', f));
      for (const f of ['check-mutants.mjs', 'mutation-judge.mjs']) {
        const src = fs.readFileSync(path.join(here, 'tools', f), 'utf8');
        const out = f === file ? edit(src) : src;
        if (f === file && out === src) throw new Error(`poison ${name} changed nothing`);
        fs.writeFileSync(path.join(tree, 'tools', f), out);
      }
      return import(path.join(tree, 'tools/check-mutants.mjs'));
    };
    const sLog = [];
    const real = await checkMutants({ base: sbase, root: sdir, log: (l) => sLog.push(l) });
    const sizeId = real.sample[0];
    const ranVitest = (log) => log.filter((l) => /^  stryker \(/.test(l));
    check('static: a module-level array a test reads is listed as static, is neither a survivor nor a problem, and the check is green', real.ok && real.sample.length === 1 && real.static.join() === sizeId && real.survivors.length === 0 && real.problems.length === 0 && sLog.some((l) => l.includes(sizeId) && l.includes('held to no test')), JSON.stringify(real) + '\n' + sLog.join('\n'));
    check('static: an answer naming a static pick is stale', (await checkMutants({ base: sbase, root: sdir, answersText: `## Equivalent mutants\n- ${sizeId}: x\n`, log: () => {} })).stale.length === 1);
    const noIgnore = await poisoned('poison-no-ignorestatic', (src) => src.replace('ignoreStatic: true, ', ''));
    const pNo = await noIgnore.checkMutants({ base: sbase, root: sdir, log: () => {} });
    check('poison: a strykerConfig without ignoreStatic runs the static pick: it was tested (a survivor, since the test never kills it), so it is not static and the case above goes red', pNo.static.length === 0 && pNo.problems.length === 0 && pNo.survivors.map((x) => x.key).join() === sizeId, JSON.stringify(pNo));
    /* A stand-in that reports every pick Ignored without `static`: the enumeration and the run disagree. */
    const lst = await cm.enumerateMutants([{ file: 'web/sizes.ts', ranges: [[1, 1]] }], () => fs.readFileSync(path.join(sdir, 'web/sizes.ts'), 'utf8'));
    const sp = cm.sampleMutants(/** @type {any} */ (lst).candidates, () => fs.readFileSync(path.join(sdir, 'web/sizes.ts'), 'utf8'));
    const ignoredStryker = path.join(scratch, 'fake-ignored.mjs');
    fs.writeFileSync(ignoredStryker, `import fs from 'node:fs';\nconst cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));\nconst picks = ${JSON.stringify(sp)};\nfs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: { 'web/sizes.ts': { mutants: picks.map((p) => ({ mutatorName: p.mutatorName, replacement: p.replacement, status: 'Ignored', location: { start: { line: p.line, column: p.column } } })) } } }));\n`);
    const nonStatic = await checkMutants({ base: sbase, root: sdir, stryker: ignoredStryker, log: () => {} });
    check('static: a pick listed Ignored with no static flag is a PROBLEM that holds its id, not static, and the check is red', !nonStatic.ok && nonStatic.static.length === 0 && nonStatic.problems.some((p) => p.includes(sizeId)), JSON.stringify(nonStatic));
    const allStatic = await poisoned('poison-all-ignored-static', (src) => src.replace("m.status === 'Ignored' && m.static === true", "m.status === 'Ignored'"));
    const pAll = await allStatic.checkMutants({ base: sbase, root: sdir, stryker: ignoredStryker, log: () => {} });
    check('poison: reading every Ignored as static turns the non-static Ignored pick into a pass, so the case above goes red', pAll.ok && pAll.static.join() === sizeId, JSON.stringify(pAll));
    /* A failed run may have been the only one to test the pick: another group's static listing must not make it static. */
    const twoDir = staticRepo('static-two', 'sizes', ['.other']);
    const halfStryker = path.join(scratch, 'fake-half.mjs');
    fs.writeFileSync(halfStryker, `import fs from 'node:fs';\nconst c = process.argv[3];\nconst cfg = JSON.parse(fs.readFileSync(c, 'utf8'));\nconst picks = ${JSON.stringify(sp)};\nif (c.includes('vitest-1.')) fs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: { 'web/sizes.ts': { mutants: picks.map((p) => ({ mutatorName: p.mutatorName, replacement: p.replacement, status: 'Ignored', static: true, location: { start: { line: p.line, column: p.column } } })) } } }));\nelse process.exit(1);\n`);
    const halfLog = [];
    const half = await checkMutants({ base: twoDir.base, root: twoDir.dir, workers: 2, stryker: halfStryker, log: (l) => halfLog.push(l) });
    check('static: a pick one group lists static while the other group fails is not static (that group may have tested it), is not logged as static, and the check is red', !half.ok && half.static.length === 0 && half.problems.length > 0 && !halfLog.some((l) => /^  static /.test(l)), JSON.stringify(half) + halfLog.join('\n'));
    /* A group that loads none of the pick's file's tests did not test it (#1750): the real run, sizes and other, two groups. */
    const mixedDir = staticRepo('static-mixed', 'sizes', [], [], ['other']);
    const mixLog = [];
    const mix = await checkMutants({ base: mixedDir.base, root: mixedDir.dir, workers: 2, log: (l) => mixLog.push(l) });
    check('static: with two groups, a static pick whose file\'s test is in one group is static, not a survivor of the group that holds only another file\'s test', mix.ok && mix.problems.length === 0 && mix.static.join() === sizeId && mix.survivors.length === 0, JSON.stringify(mix) + mixLog.join('\n'));
    /* The same with a stand-in: which group reports what. `rules` is run index -> file -> status. */
    const otherSrc = fs.readFileSync(path.join(mixedDir.dir, 'web/other.ts'), 'utf8');
    const otherLst = await cm.enumerateMutants([{ file: 'web/other.ts', ranges: [[1, 1]] }], () => otherSrc);
    const allPicks = [...sp, ...cm.sampleMutants(/** @type {any} */ (otherLst).candidates, () => otherSrc)];
    const fakeGroups = (name, rules) => {
      const f = path.join(scratch, name);
      fs.writeFileSync(f, `import fs from 'node:fs';\nconst c = process.argv[3];\nconst cfg = JSON.parse(fs.readFileSync(c, 'utf8'));\nconst rules = ${JSON.stringify(rules)};\nconst picks = ${JSON.stringify(allPicks)};\nconst r = rules[c.match(/vitest-(\\d)\\./)[1]];\nconst files = {};\nfor (const [file, status] of Object.entries(r)) files[file] = { mutants: picks.filter((p) => p.file === file).map((p) => ({ mutatorName: p.mutatorName, replacement: p.replacement, status, ...(status === 'static' ? { status: 'Ignored', static: true } : {}), location: { start: { line: p.line, column: p.column } } })) };\nfs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files }));\n`);
      return f;
    };
    const noTest = await checkMutants({ base: mixedDir.base, root: mixedDir.dir, workers: 2, stryker: fakeGroups('fake-notest.mjs', { 1: { 'web/sizes.ts': 'NoCoverage', 'web/other.ts': 'Killed' }, 2: { 'web/sizes.ts': 'static', 'web/other.ts': 'NoCoverage' } }), log: () => {} });
    check('static: a group that holds none of the file\'s tests and reports NoCoverage leaves the pick static (group 2 holds the file\'s test and lists it static)', noTest.static.join() === sizeId && noTest.survivors.length === 0, JSON.stringify(noTest));
    const killedElsewhere = await checkMutants({ base: mixedDir.base, root: mixedDir.dir, workers: 2, stryker: fakeGroups('fake-killed-elsewhere.mjs', { 1: { 'web/sizes.ts': 'Killed', 'web/other.ts': 'Killed' }, 2: { 'web/sizes.ts': 'Survived', 'web/other.ts': 'NoCoverage' } }), log: () => {} });
    check('static: a kill in a group that holds none of the file\'s tests still counts (D1): the holding group says Survived, the other Killed, and the pick is no survivor', killedElsewhere.ok && killedElsewhere.survivors.length === 0 && killedElsewhere.static.length === 0 && killedElsewhere.problems.length === 0, JSON.stringify(killedElsewhere));
    /* The two other ways a group that holds none of the file's tests leaves a pick alone: it omits it, or lists it static. */
    const omits = await checkMutants({ base: mixedDir.base, root: mixedDir.dir, workers: 2, stryker: fakeGroups('fake-omits.mjs', { 1: { 'web/other.ts': 'Killed' }, 2: { 'web/sizes.ts': 'static', 'web/other.ts': 'NoCoverage' } }), log: () => {} });
    check('static: a group that holds none of the file\'s tests and omits the pick leaves it static, with no problem', omits.ok && omits.static.join() === sizeId && omits.problems.length === 0, JSON.stringify(omits));
    const bothStatic = await checkMutants({ base: mixedDir.base, root: mixedDir.dir, workers: 2, stryker: fakeGroups('fake-both-static.mjs', { 1: { 'web/sizes.ts': 'static', 'web/other.ts': 'Killed' }, 2: { 'web/sizes.ts': 'static', 'web/other.ts': 'NoCoverage' } }), log: () => {} });
    check('static: a group that holds none of the file\'s tests and lists the pick static leaves it static, with no problem', bothStatic.ok && bothStatic.static.join() === sizeId && bothStatic.problems.length === 0, JSON.stringify(bothStatic));
    const countsOmission = await poisoned('poison-counts-omission', (src) => src.replace('(g.status !== null && g.status', '(g.status'), 'mutation-judge.mjs');
    const pOm = await countsOmission.checkMutants({ base: mixedDir.base, root: mixedDir.dir, workers: 2, stryker: path.join(scratch, 'fake-omits.mjs'), log: () => {} });
    check('poison: counting a non-holding group that omits the pick makes the omits case above go red', !(pOm.ok && pOm.static.join() === sizeId && pOm.problems.length === 0), JSON.stringify(pOm));
    const holds = await checkMutants({ base: twoDir.base, root: twoDir.dir, workers: 2, stryker: fakeGroups('fake-holds.mjs', { 1: { 'web/sizes.ts': 'static' }, 2: { 'web/sizes.ts': 'NoCoverage' } }), log: () => {} });
    check('static: a group that holds a test of the file and reports NoCoverage still counts: the pick is a survivor, not static', holds.static.length === 0 && holds.survivors.map((x) => x.key).join() === sizeId, JSON.stringify(holds));
    /* Hybrid: a function called at load and from a test is tested, not held. */
    const hy = staticRepo('static-hybrid', 'hybrid');
    const hyLog = [];
    const hyRun = await checkMutants({ base: hy.base, root: hy.dir, log: (l) => hyLog.push(l) });
    check('static: a hybrid pick (a function called as its file loads and by a test) is killed by the test: in neither static nor survivors, no problem, and green', hyRun.ok && hyRun.problems.length === 0 && hyRun.sample.length > 0 && hyRun.static.length === 0 && hyRun.survivors.length === 0, JSON.stringify(hyRun) + hyLog.join('\n'));
    /* The test budget: pure parts on the spec's tables, then the real check with a budget of 1. */
    const rk = (f, t) => cm.rankTests(f, t);
    check('rankTests: a namesake first, then more shared folders, then path order', rk('engine/ui/data/api.ts', ['web/src/App.test.tsx', 'engine/ui/data/api.test.ts', 'engine/ui/log/Log.test.tsx', 'engine/ui/data/fake.test.ts', 'engine/rules/api.acceptance.test.ts', 'engine/ui/board/Board.test.tsx']).join() === 'engine/ui/data/api.test.ts,engine/rules/api.acceptance.test.ts,engine/ui/data/fake.test.ts,engine/ui/board/Board.test.tsx,engine/ui/log/Log.test.tsx,web/src/App.test.tsx');
    check('rankTests: empty, no-folder and duplicate inputs', rk('x.ts', []).length === 0 && rk('engine/ui/data', ['b.test.ts', 'a.test.ts', 'b.test.ts']).join() === 'a.test.ts,b.test.ts');
    const LA = { file: 'engine/a.ts', tests: ['web/w.test.ts', 'engine/x2.test.ts', 'engine/a.test.ts', 'engine/x1.test.ts', 'engine/x3.test.ts'] };
    const LB = { file: 'engine/b.ts', tests: ['web/w.test.ts', 'engine/b.test.ts', 'web/v.test.ts', 'engine/x1.test.ts'] };
    const bt = (pr, n, lists = [LB, LA]) => cm.budgetTests(lists, pr, n).map((e) => `${e.file}=${e.tests.join('|')}`).join(' ');
    check('budgetTests: PR tests first, then each file\'s first, then round-robin (budget 4)', bt(['web/v.test.ts'], 4) === 'engine/a.ts=engine/a.test.ts|engine/x1.test.ts engine/b.ts=engine/b.test.ts|engine/x1.test.ts|web/v.test.ts', bt(['web/v.test.ts'], 4));
    check('budgetTests: rules 1 and 2 hold past the budget (budget 1)', bt(['web/v.test.ts'], 1) === 'engine/a.ts=engine/a.test.ts engine/b.ts=engine/b.test.ts|web/v.test.ts');
    check('budgetTests: budget 2 and 3 with no PR tests', bt([], 2) === 'engine/a.ts=engine/a.test.ts engine/b.ts=engine/b.test.ts' && bt([], 3) === 'engine/a.ts=engine/a.test.ts|engine/x1.test.ts engine/b.ts=engine/b.test.ts|engine/x1.test.ts');
    check('budgetTests: a big budget chooses all; a PR test in no list is not chosen; empty cases', cm.budgetTests([LA, LB], [], 100).map((e) => e.tests.length).join() === '5,4' && bt(['tools/elsewhere.test.ts'], 2) === 'engine/a.ts=engine/a.test.ts engine/b.ts=engine/b.test.ts' && cm.budgetTests([{ file: 'q.ts', tests: [] }], [], 3)[0].tests.length === 0 && cm.budgetTests([], [], 3).length === 0);
    check('budgetTests: budget 2.9 acts as 2; NaN and -1 act as 0', bt([], 2.9) === bt([], 2) && bt([], NaN) === bt([], 0) && bt([], -1) === bt([], 0));
    const rec = path.join(scratch, 'fake-record.mjs');
    fs.writeFileSync(rec, `import fs from 'node:fs';\nconst cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));\nfs.appendFileSync(${JSON.stringify(path.join(scratch, 'tests.log'))}, JSON.stringify(cfg.testFiles ?? cfg.commandRunner) + '\\n');\nconst picks = ${JSON.stringify(sp)};\nfs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: { 'web/sizes.ts': { mutants: picks.map((p) => ({ mutatorName: p.mutatorName, replacement: p.replacement, status: 'Killed', location: { start: { line: p.line, column: p.column } } })) } } }));\n`);
    const bud = staticRepo('budget', 'sizes', [], ['2', '']);
    const budLogs = [];
    fs.rmSync(path.join(scratch, 'tests.log'), { force: true });
    const budRun = await checkMutants({ base: bud.base, root: bud.dir, workers: 1, stryker: rec, testBudget: { vitest: 1, node: 40 }, log: (l) => budLogs.push(l) });
    const ranTests = fs.existsSync(path.join(scratch, 'tests.log')) ? fs.readFileSync(path.join(scratch, 'tests.log'), 'utf8') : '';
    check('budget: a vitest budget of 1 runs the namesake test and not the other importer, and the log says 1 of 2', budRun.problems.length === 0 && ranTests.includes('web/sizes.test.tsx') && !ranTests.includes('sizes2') && budLogs.some((l) => l.includes('web/sizes.ts') && l.includes('1 of 2')) && budLogs.filter((l) => l.startsWith('budget:')).length === 1 && /VITEST_TEST_BUDGET/.test(budLogs.find((l) => l.startsWith('budget:')) ?? ''), ranTests + budLogs.join('\n'));
    fs.rmSync(path.join(scratch, 'tests.log'), { force: true });
    const partRun = await checkMutants({ base: bud.base, root: bud.dir, workers: 1, stryker: rec, testBudget: { node: 40 }, log: () => {} });
    const partTests = fs.existsSync(path.join(scratch, 'tests.log')) ? fs.readFileSync(path.join(scratch, 'tests.log'), 'utf8') : '';
    check('budget: a testBudget that leaves a runner out takes that runner\'s default, not 0', partRun.problems.length === 0 && partTests.includes('web/sizes.test.tsx') && partTests.includes('sizes2'), partTests);
    const noRule2 = await poisoned('poison-no-rule2', (src) => src.replace('export function budgetTests(lists, prTests, budget) {\n', 'export function budgetTests(lists, prTests, budget) {\n  return lists.map((l) => ({ file: l.file, tests: [] }));\n'));
    check('poison: a budgetTests that skips rule 2 leaves a file with no test, so the table case goes red', noRule2.budgetTests([LA], [], 1)[0].tests.length === 0 && cm.budgetTests([LA], [], 1)[0].tests.length === 1);
    const noNs = await poisoned('poison-no-namesake', (src) => src.replace('export function rankTests(file, tests) {\n', 'export function rankTests(file, tests) {\n  return [...new Set(tests)].sort();\n'));
    check('poison: a rankTests that drops namesake-first ranks the far test first, so the ranking case goes red', noNs.rankTests('web/sizes.ts', ['web/a.test.ts', 'web/sizes.test.ts'])[0] === 'web/a.test.ts' && cm.rankTests('web/sizes.ts', ['web/a.test.ts', 'web/sizes.test.ts'])[0] === 'web/sizes.test.ts');
    const cfgV = /** @type {any} */ (strykerConfig({ runner: 'vitest', mutate: ['x'], tests: ['a.test.tsx'], scratch: '/s', name: 'v' }));
    const cfgN = /** @type {any} */ (strykerConfig({ runner: 'node', mutate: ['x'], tests: [], scratch: '/s', name: 'n' }));
    check('strykerConfig: a vitest run has ignoreStatic true and a node run has no such key', cfgV.ignoreStatic === true && !('ignoreStatic' in cfgN), JSON.stringify([cfgV, cfgN]));
    check('static: the check runs nothing but picks (a PR with only a static pick has one vitest run and no node run)', ranVitest(sLog).length === 1 && !sLog.some((l) => /^  stryker \(node\)/.test(l)), sLog.join('\n'));
  }

  /* ---- the node run beside the vitest groups, and a capped pick being untested (a stand-in for Stryker) ---- */
  {
    const dir = path.join(scratch, 'beside');
    fs.mkdirSync(path.join(dir, 'engine'), { recursive: true });
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.email', 't@example.invalid');
    git(dir, 'config', 'user.name', 't');
    fs.writeFileSync(path.join(dir, 'engine/g.ts'), '// old\n');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'base');
    const base = git(dir, 'rev-parse', 'HEAD');
    const gSrc = 'export function f(a: number, b: number): number {\n  return a + b;\n}\nexport const g = (a: number) => a >= 1;\n';
    fs.writeFileSync(path.join(dir, 'engine/g.ts'), gSrc);
    fs.writeFileSync(path.join(dir, 'engine/t1.test.tsx'), "import { f } from './g.ts';\nexport const x = f;\n");
    fs.writeFileSync(path.join(dir, 'engine/t2.test.tsx'), "import { f } from './g.ts';\nexport const y = f;\n");
    fs.writeFileSync(path.join(dir, 'engine/g.test.ts'), "import { g } from './g.ts';\nexport const z = g;\n");
    const lst = await cm.enumerateMutants([{ file: 'engine/g.ts', ranges: [[1, 4]] }], () => gSrc);
    const picked = cm.sampleMutants(/** @type {any} */ (lst).candidates, () => gSrc);
    const pid = (c) => `${c.file}:${c.line}:${c.column} ${c.mutatorName}`;
    const rec = path.join(scratch, 'beside.rec');
    const standIn = path.join(scratch, 'beside-stryker.mjs');
    /* Records each run's start and end; MUTANTS_STAND_IN names what it does: sleep, which runners leave no report, which first test leaves none. */
    fs.writeFileSync(standIn, `import fs from 'node:fs';
const cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const b = JSON.parse(process.env.MUTANTS_STAND_IN);
const id = process.pid;
const log = (o) => fs.appendFileSync(${JSON.stringify(rec)}, JSON.stringify({ id, ...o }) + '\\n');
log({ kind: 'start', at: Date.now(), runner: cfg.testRunner, concurrency: cfg.concurrency ?? null, first: cfg.testFiles?.[0] ?? null });
const end = (code) => { log({ kind: 'end', at: Date.now() }); process.exit(code); };
if (b.sleep) await new Promise((r) => setTimeout(r, b.sleep));
if ((b.noReportRunners ?? []).includes(cfg.testRunner) || (b.noReportFirst ?? []).includes(cfg.testFiles?.[0])) end(0);
const sample = JSON.parse(fs.readFileSync(process.env.STRYKER_SAMPLE_FILE, 'utf8'));
const mutants = sample.map((s) => ({ mutatorName: b.names[s.start.line + ':' + (s.start.column + 1)], replacement: b.replacements[s.start.line + ':' + (s.start.column + 1)], status: (b.static ?? {})[cfg.testFiles?.[0]] ? 'Ignored' : 'Killed', ...((b.static ?? {})[cfg.testFiles?.[0]] ? { static: true } : {}), location: { start: { line: s.start.line, column: s.start.column + 1 } } }));
fs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: { 'engine/g.ts': { mutants } } }));
end(0);
`);
    const names = Object.fromEntries(picked.map((c) => [`${c.line}:${c.column}`, c.mutatorName]));
    const replacements = Object.fromEntries(picked.map((c) => [`${c.line}:${c.column}`, c.replacement]));
    const go = async (stand, o = {}) => {
      fs.rmSync(rec, { force: true });
      process.env.MUTANTS_STAND_IN = JSON.stringify({ names, replacements, ...stand });
      const lg = [];
      const r = await checkMutants({ base, root: dir, stryker: standIn, workers: 2, cores: 8, memoryBytes: 16 * 2 ** 30, log: (l) => lg.push(l), ...o });
      const runs = new Map();
      for (const l of (fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8') : '').split('\n').filter(Boolean)) { const j = JSON.parse(l); if (j.kind === 'start') runs.set(j.id, { ...j, end: Infinity }); else runs.get(j.id).end = j.at; }
      return { r, lg, runs: [...runs.values()] };
    };
    const ids = picked.map(pid).sort();
    const a = await go({ sleep: 400 });
    const vit = a.runs.filter((x) => x.runner === 'vitest');
    const cmd = a.runs.filter((x) => x.runner === 'command');
    check('beside: the node run starts before any vitest run has ended', vit.length === 2 && cmd.length === 1 && cmd[0].at < Math.min(...vit.map((v) => v.end)), JSON.stringify(a.runs));
    check('beside: each vitest run takes (pool - 1) / groups processes, and the node run takes one', vit.every((v) => v.concurrency === Math.max(1, Math.floor((cm.testProcesses(8, 16 * 2 ** 30) - 1) / 2))) && cmd[0].concurrency === 1, JSON.stringify(a.runs));
    check('beside: a check that ends well has an empty untested', a.r.ok && a.r.untested.length === 0 && !a.lg.some((l) => l.startsWith('  untested  ')), JSON.stringify(a.r));
    const c = await go({ noReportRunners: ['vitest', 'command'] });
    check('untested: picks no run reported are untested, sorted, in no survivors and no static, each logged', !c.r.ok && JSON.stringify(c.r.untested) === JSON.stringify(ids) && c.r.survivors.length === 0 && c.r.static.length === 0 && ids.every((id) => c.lg.some((l) => l.startsWith('  untested  ') && l.includes(id))), JSON.stringify(c.r) + c.lg.join('\n'));
    const ans = await go({ noReportRunners: ['vitest', 'command'] }, { answersText: `## Equivalent mutants\n- ${ids[0]}: why\n` });
    check('untested: an answer naming an untested pick is stale', ans.r.stale.length === 1 && ans.r.stale[0].startsWith(ids[0]), JSON.stringify(ans.r));
    const part = await go({ noReportRunners: ['command'] });
    check('untested: a pick the vitest runs tested is judged by them though the node run of its file left no report', !part.r.ok && part.r.problems.length === 1 && part.r.problems[0].includes('node') && part.r.untested.length === 0 && part.r.survivors.length === 0, JSON.stringify(part.r));
    const groupsFirst = cm.vitestGroups(['engine/t1.test.tsx', 'engine/t2.test.tsx'], 2).map((g) => g[0]);
    const st = await go({ noReportFirst: [groupsFirst[1]], static: { [groupsFirst[0]]: true }, noReportRunners: ['command'] });
    check('untested: a pick one run lists as static while another run of its file ended is untested, not static', st.r.static.length === 0 && st.r.untested.length > 0 && st.r.untested.every((id) => ids.includes(id)), JSON.stringify(st.r));
    const lim = await go({ sleep: 10_000 }, { limitMinutes: 0.03 });
    check('limit: a run ended at the limit is a problem that names the run and the limit, says to split the PR along its plan\'s tasks, and never says merge; its picks are untested', !lim.r.ok && ['vitest 1/2', 'vitest 2/2', 'node'].every((n) => lim.r.problems.some((p) => p.includes(n) && /limit/.test(p) && p.includes("split the PR along its plan's tasks") && !/merge/i.test(p))) && lim.r.untested.length > 0, JSON.stringify(lim.r));
    const nostart = await go({}, { limitMinutes: 0 });
    check('limit: a run not started for the limit is a problem of the same kind, and runs nothing', nostart.runs.length === 0 && nostart.r.problems.length === 3 && nostart.r.problems.every((p) => /limit/.test(p) && p.includes("split the PR along its plan's tasks") && !/merge/i.test(p)) && nostart.r.untested.length === ids.length, JSON.stringify(nostart.r));
    const refusal = await checkMutants({ base: 'no-such-ref-here', root: dir, log: () => {} });
    check('every result shape has untested: an early refusal, and no changed lines', Array.isArray(refusal.untested) && refusal.untested.length === 0 && Array.isArray((await checkMutants({ base: 'HEAD', root: here, log: () => {} })).untested));
    check('no scratch directory is left behind by a run ended at the limit', leftovers().length === tmpBefore.length, leftovers().join());
    delete process.env.MUTANTS_STAND_IN;
  }

  /* ---- the vitest groups are balanced by weight, a file's test count (#2055) ---- */
  {
    const w = (o) => (t) => o[t];
    /* Round robin over the sorted names deals both heavy files into group 1: [a, c] weighs 200 and [b, d] weighs 2. */
    const heavy = { 'e/a.test.tsx': 100, 'e/b.test.tsx': 1, 'e/c.test.tsx': 100, 'e/d.test.tsx': 1 };
    const hv = cm.vitestGroups(Object.keys(heavy), 2, w(heavy));
    check('vitestGroups: two heavy files that round robin deals together go to different groups', JSON.stringify(hv) === JSON.stringify([['e/a.test.tsx', 'e/b.test.tsx'], ['e/c.test.tsx', 'e/d.test.tsx']]), JSON.stringify(hv));
    /* Heaviest first, each to the lightest group: e (10) to group 1, then d, c, b and a to group 2 (4, 7, 9, 10). */
    const lpt = { a: 1, b: 2, c: 3, d: 4, e: 10 };
    const lp = cm.vitestGroups(['c', 'a', 'e', 'b', 'd'], 2, w(lpt));
    check('vitestGroups: the heaviest file first, each to the lightest group, each group in path order', JSON.stringify(lp) === JSON.stringify([['e'], ['a', 'b', 'c', 'd']]), JSON.stringify(lp));
    /* Ties: equal weights go in path order, and a file goes to the lowest-numbered of the lightest groups, which is round robin. */
    const eq = cm.vitestGroups(['c', 'a', 'b', 'e', 'd'], 2, () => 7);
    check('vitestGroups: equal weights deal as round robin over the sorted names, as with no weights', JSON.stringify(eq) === JSON.stringify([['a', 'c', 'e'], ['b', 'd']]) && JSON.stringify(cm.vitestGroups(['c', 'a', 'b', 'e', 'd'], 2)) === JSON.stringify(eq), JSON.stringify(eq));
    const tie = { 'x/b': 5, 'x/a': 5, 'x/c': 9, 'x/d': 1 };
    const orders = [['x/a', 'x/b', 'x/c', 'x/d'], ['x/d', 'x/c', 'x/b', 'x/a'], ['x/b', 'x/d', 'x/a', 'x/c', 'x/a']];
    const tied = orders.map((o) => JSON.stringify(cm.vitestGroups(o, 2, w(tie))));
    check('vitestGroups: deterministic, whatever order the files come in (ties by path)', new Set(tied).size === 1 && tied[0] === JSON.stringify([['x/c', 'x/d'], ['x/a', 'x/b']]), tied.join(' '));
    /* A weight that is not a positive number (unreadable file, no test found) weighs 1. */
    const odd = cm.vitestGroups(['a', 'b', 'c', 'd'], 2, w({ a: 0, b: NaN, c: 3, d: undefined }));
    check('vitestGroups: a weight below 1 or not a number counts as 1', JSON.stringify(odd) === JSON.stringify([['c'], ['a', 'b', 'd']]), JSON.stringify(odd));
    const src = [
      "import { test, it, describe } from 'vitest';",
      "describe('x', () => {",
      "  test('one', () => {});",
      "  it('two', async () => {});",
      "  test.each([1, 2])('three %s', () => {});",
      "  it.skip('four', () => {});",
      '  expect(/a/.test(s)).toBe(true);',
      '  // keep it (for now): a word in a comment is no test',
      '  submit(x);',
      '});',
      "test('five', () => {});",
      '  it.each`',
      '    a    | b',
      '    ${1} | ${2}',
      "  `('six $a', () => {});",
    ].join('\n');
    check('testCount: counts test and it calls at a line\'s start, modifiers and a tagged .each included, and nothing else', cm.testCount(src) === 6, String(cm.testCount(src)));
    check('testCount: no source, or none found, is 0', cm.testCount(null) === 0 && cm.testCount('export const a = 1;\n') === 0);

    /* The check itself deals its groups by the test files' counts, read from the PR's tree. */
    const dir = path.join(scratch, 'weighed');
    fs.mkdirSync(path.join(dir, 'engine'), { recursive: true });
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.email', 't@example.invalid');
    git(dir, 'config', 'user.name', 't');
    fs.writeFileSync(path.join(dir, 'engine/g.ts'), '// old\n');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'base');
    const base = git(dir, 'rev-parse', 'HEAD');
    fs.writeFileSync(path.join(dir, 'engine/g.ts'), 'export const g = (a: number) => a >= 1;\n');
    const body = (n) => "import { g } from './g.ts';\n" + Array.from({ length: n }, (_, i) => `test('t${i}', () => g(${i}));\n`).join('');
    const counts = { 'engine/a.test.tsx': 40, 'engine/b.test.tsx': 1, 'engine/c.test.tsx': 40, 'engine/d.test.tsx': 1 };
    for (const [f, n] of Object.entries(counts)) fs.writeFileSync(path.join(dir, f), body(n));
    const log = path.join(scratch, 'weighed.log');
    const standIn = path.join(scratch, 'weighed-stryker.mjs');
    fs.writeFileSync(standIn, `import fs from 'node:fs';\nconst cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));\nif (cfg.testFiles) fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify([...cfg.testFiles].sort()) + '\\n');\nfs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: {} }));\n`);
    /* No vitest to time the files with: each weighs its test count (the timing's fallback, #2087). */
    await checkMutants({ base, root: dir, stryker: standIn, vitest: path.join(scratch, 'no-such-vitest.mjs'), workers: 2, cores: 8, memoryBytes: 16 * 2 ** 30, testBudget: { vitest: 40, node: 40 }, log: () => {} });
    const ran = (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '').split('\n').filter(Boolean).sort();
    const want = [JSON.stringify(['engine/a.test.tsx', 'engine/b.test.tsx'].map(cm.globEscape)), JSON.stringify(['engine/c.test.tsx', 'engine/d.test.tsx'].map(cm.globEscape))].sort();
    check('checkMutants: with no times, the vitest groups are dealt by each test file\'s test count, so the two heavy files run in different groups', JSON.stringify(ran) === JSON.stringify(want), ran.join('\n'));
  }

  /* ---- the vitest groups are balanced by each file's run time, timed when the check runs (#2087) ---- */
  try {
    const root = '/r';
    const report = { testResults: [
      { name: '/r/e/a.test.tsx', startTime: 1000, endTime: 4500.5 },
      { name: '/r/e/b.test.tsx', startTime: 10, endTime: 10 },
      { name: '/r/e/c.test.tsx', startTime: 'x', endTime: 9 },
      { name: '/elsewhere/d.test.tsx', startTime: 0, endTime: 9 },
      { startTime: 0, endTime: 9 },
    ] };
    const ft = cm.fileTimes(report, root);
    check('fileTimes: each file under the root, by its path from the root, in milliseconds; a time that is not a number, or a file outside the root, is left out', JSON.stringify([...ft]) === JSON.stringify([['e/a.test.tsx', 3500.5], ['e/b.test.tsx', 0]]), JSON.stringify([...ft]));
    /* vitest.config.ts runs web/a11y.test.tsx once for each of its parts, each a project: the report names the file once a part. */
    const parts = cm.fileTimes({ testResults: [{ name: '/r/w/a11y.test.tsx', startTime: 0, endTime: 300 }, { name: '/r/w/a11y.test.tsx', startTime: 50, endTime: 250 }] }, root);
    check('fileTimes: a file the report names more than once weighs the sum of its times', parts.get('w/a11y.test.tsx') === 500, JSON.stringify([...parts]));
    check('fileTimes: no report, or one with no test results, is an empty map', cm.fileTimes(null, root).size === 0 && cm.fileTimes({}, root).size === 0 && cm.fileTimes({ testResults: 'x' }, root).size === 0);
    /* a and b are slow, c and d fast. By count, c (3) goes first, then a and b (2 each) together, so the slow pair shares a group. */
    const counts = { 'e/a.test.tsx': 2, 'e/b.test.tsx': 2, 'e/c.test.tsx': 3, 'e/d.test.tsx': 1 };
    const files = Object.keys(counts);
    const byCount = cm.vitestGroups(files, 2, (t) => counts[t]);
    check('fixture: dealt by count, the two slow files share a group', JSON.stringify(byCount) === JSON.stringify([['e/c.test.tsx', 'e/d.test.tsx'], ['e/a.test.tsx', 'e/b.test.tsx']]), JSON.stringify(byCount));
    const times = new Map([['e/a.test.tsx', 9000], ['e/b.test.tsx', 8000], ['e/c.test.tsx', 1000], ['e/d.test.tsx', 20]]);
    const w1 = cm.timeWeights(files, times, (t) => counts[t]);
    check('timeWeights: a timed file weighs its milliseconds', w1('e/a.test.tsx') === 9000 && w1('e/d.test.tsx') === 20, String(w1('e/a.test.tsx')));
    const byTime = cm.vitestGroups(files, 2, w1);
    check('vitestGroups by time: the two slow files go to different groups', JSON.stringify(byTime) === JSON.stringify([['e/a.test.tsx', 'e/d.test.tsx'], ['e/b.test.tsx', 'e/c.test.tsx']]), JSON.stringify(byTime));
    /* A file the timing left out weighs its count times the timed files' milliseconds per test: (9000 + 8000 + 1000) / (2 + 2 + 3) per test. */
    const w2 = cm.timeWeights(files, new Map([...times].filter(([f]) => f !== 'e/d.test.tsx')), (t) => counts[t]);
    check('timeWeights: a file with no time weighs its test count times the timed files\' mean time per test', Math.abs(w2('e/d.test.tsx') - 18000 / 7) < 1e-9, String(w2('e/d.test.tsx')));
    const w3 = cm.timeWeights(files, new Map(), (t) => counts[t]);
    check('timeWeights: with no time at all, a file weighs its test count', files.every((f) => w3(f) === counts[f]), files.map(w3).join());

    /* The check times the chosen vitest files with one vitest run and deals its groups by those times. */
    const dir = path.join(scratch, 'timed');
    fs.mkdirSync(path.join(dir, 'engine'), { recursive: true });
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.email', 't@example.invalid');
    git(dir, 'config', 'user.name', 't');
    fs.writeFileSync(path.join(dir, 'engine/g.ts'), '// old\n');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'base');
    const base = git(dir, 'rev-parse', 'HEAD');
    fs.writeFileSync(path.join(dir, 'engine/g.ts'), 'export const g = (a: number) => a >= 1;\n');
    const body = (n) => "import { g } from './g.ts';\n" + Array.from({ length: n }, (_, i) => `test('t${i}', () => g(${i}));\n`).join('');
    const tc = { 'engine/a.test.tsx': 2, 'engine/b.test.tsx': 2, 'engine/c.test.tsx': 3, 'engine/d.test.tsx': 1 };
    for (const [f, n] of Object.entries(tc)) fs.writeFileSync(path.join(dir, f), body(n));
    const ms = { 'engine/a.test.tsx': 9000, 'engine/b.test.tsx': 8000, 'engine/c.test.tsx': 1000, 'engine/d.test.tsx': 20 };
    const strykerLog = path.join(scratch, 'timed-stryker.log');
    const vitestLog = path.join(scratch, 'timed-vitest.log');
    const standIn = path.join(scratch, 'timed-stryker.mjs');
    fs.writeFileSync(standIn, `import fs from 'node:fs';\nconst cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));\nif (cfg.testFiles) fs.appendFileSync(${JSON.stringify(strykerLog)}, JSON.stringify([...cfg.testFiles].sort()) + '\\n');\nfs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: {} }));\n`);
    /* The vitest stand-in records its argv, its cwd and TZ, then, as TIMED_STAND_IN says, sleeps, leaves no report, or writes the times. */
    const vitestStandIn = path.join(scratch, 'timed-vitest.mjs');
    fs.writeFileSync(vitestStandIn, `import fs from 'node:fs';
import path from 'node:path';
const b = JSON.parse(process.env.TIMED_STAND_IN);
fs.appendFileSync(${JSON.stringify(vitestLog)}, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), tz: process.env.TZ }) + '\\n');
if (b.sleep) await new Promise((r) => setTimeout(r, b.sleep));
const out = process.argv.find((a) => a.startsWith('--outputFile=')).slice('--outputFile='.length);
if (!b.noReport) fs.writeFileSync(out, JSON.stringify({ testResults: Object.entries(b.ms).map(([f, t]) => ({ name: path.join(process.cwd(), f), startTime: 5, endTime: 5 + t })) }));
process.exit(b.status ?? 0);
`);
    const go = async (stand, o = {}) => {
      for (const f of [strykerLog, vitestLog]) fs.rmSync(f, { force: true });
      process.env.TIMED_STAND_IN = JSON.stringify({ ms, ...stand });
      const lg = [];
      const r = await checkMutants({ base, root: dir, stryker: standIn, vitest: vitestStandIn, workers: 2, cores: 8, memoryBytes: 16 * 2 ** 30, testBudget: { vitest: 40, node: 40 }, log: (l) => lg.push(l), ...o });
      const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '').split('\n').filter(Boolean);
      return { r, lg, ran: read(strykerLog).sort(), timed: read(vitestLog).map((l) => JSON.parse(l)) };
    };
    const pair = (x, y) => JSON.stringify([x, y].map(cm.globEscape));
    const wantTime = [pair('engine/a.test.tsx', 'engine/d.test.tsx'), pair('engine/b.test.tsx', 'engine/c.test.tsx')].sort();
    const wantCount = [pair('engine/a.test.tsx', 'engine/b.test.tsx'), pair('engine/c.test.tsx', 'engine/d.test.tsx')].sort();
    const t = await go({});
    check('checkMutants: the vitest groups are dealt by each test file\'s run time, so the two slow files run in different groups', JSON.stringify(t.ran) === JSON.stringify(wantTime), t.ran.join('\n') + '\n' + t.lg.join('\n'));
    const argv = t.timed[0]?.argv ?? [];
    check('checkMutants: one vitest run times the chosen files, in the repository, with the JSON reporter, in the zone the groups run in', t.timed.length === 1 && argv[0] === 'run' && argv.includes('--reporter=json') && argv.some((a) => a.startsWith('--outputFile=') && !a.startsWith(`--outputFile=${dir}`)) && JSON.stringify(argv.filter((a) => a.endsWith('.test.tsx')).sort()) === JSON.stringify(Object.keys(tc)) && t.timed[0].cwd === fs.realpathSync(dir) && t.timed[0].tz === cm.VITEST_ENV.TZ, JSON.stringify(t.timed));
    check('checkMutants: a timing line says how many files were timed and how long it took, and each group\'s files are logged with their weights', t.lg.some((l) => /^timing: 4 vitest test file\(s\) timed in \d/.test(l)) && t.lg.some((l) => l.includes('vitest 1/2') && l.includes('engine/a.test.tsx (9.0 s)') && l.includes('engine/d.test.tsx (0.0 s)')), t.lg.join('\n'));
    const none = await go({ noReport: true, status: 1 });
    check('checkMutants: timing that leaves no report falls back to each file\'s test count, says so, and is no problem', JSON.stringify(none.ran) === JSON.stringify(wantCount) && !none.r.problems.some((p) => /tim/.test(p)) && none.lg.some((l) => /^timing: .*test count/.test(l)), none.ran.join('\n') + none.lg.join('\n'));
    const started = Date.now();
    const slow = await go({ sleep: 20_000 }, { limitMinutes: 0.05 });
    check('checkMutants: timing is ended at the minutes left, and falls back to the test count', Date.now() - started < 15_000 && slow.lg.some((l) => /^timing: .*test count/.test(l)), `${Date.now() - started} ms ` + slow.lg.join('\n'));
    const few = await go({}, { workers: 4 });
    check('checkMutants: no file is timed when each file has a group of its own', few.timed.length === 0 && few.ran.length === 4, JSON.stringify(few.timed));
    const partial = await go({ ms: { 'engine/a.test.tsx': 9000, 'engine/b.test.tsx': 8000, 'engine/c.test.tsx': 1000 } });
    check('checkMutants: a file the timing left out is said so, and weighs its test count times the mean time per test', partial.lg.some((l) => /^timing: 3 vitest test file\(s\) timed in .*; 1 not timed weigh their test count/.test(l)) && partial.lg.some((l) => l.includes('engine/d.test.tsx (2.6 s)')), partial.lg.join('\n'));
  } finally {
    delete process.env.TIMED_STAND_IN;
  }

  const raised = [];
  await checkMutants({ base: 'HEAD', root: here, answersText: 'Mutation limit: 45 minutes (approved on #2087)\n', log: (l) => raised.push(l) });
  check('checkMutants: a description\'s limit is the limit, logged with its reason', raised.some((l) => /^limit: 45 minutes, from the description: approved on #2087$/.test(l)), raised.join('\n'));
  const typo = [];
  await checkMutants({ base: 'HEAD', root: here, answersText: 'Mutation limit: 45 mins (#2087)\r\n', log: (l) => typo.push(l) });
  check('checkMutants: a Mutation limit line it cannot read keeps the cap and says so, quoting the line', typo.some((l) => l === `limit: ${CHECK_LIMIT_MINUTES} minutes; the description's line "Mutation limit: 45 mins (#2087)" is not \`Mutation limit: <N> minutes (<reason citing #<issue or PR>>)\`, so it was not used`), typo.join('\n'));
  const plain = [];
  await checkMutants({ base: 'HEAD', root: here, log: (l) => plain.push(l) });
  check('checkMutants: with no line the limit is the cap, logged', plain.some((l) => l === `limit: ${CHECK_LIMIT_MINUTES} minutes`), plain.join('\n'));
  const given = [];
  await checkMutants({ base: 'HEAD', root: here, limitMinutes: 60, answersText: 'Mutation limit: 45 minutes (#2087)\n', log: (l) => given.push(l) });
  check('checkMutants: a limit given to it (--limit-minutes) wins over the description\'s', given.some((l) => l === 'limit: 60 minutes, given to the check'), given.join('\n'));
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
