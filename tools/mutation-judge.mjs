/**
 * The mutation check's judgment, with no run: a plan of the check's groups and each group's result in, one answer out.
 *
 * tools/check-mutants.mjs plans a check once (the picks, and the test files dealt into groups) and runs the groups. On
 * one's own machine it does both and calls `judge` itself. In CI (.github/workflows/mutation.yml, #2462) each group runs
 * as a job on a machine of its own, and the last job, `mutation`, runs this file's command line over the files the other
 * jobs left. The same `judge` reads the results both ways, so the two cannot drift.
 *
 *   node tools/mutation-judge.mjs --dir <dir> --answers <file> --head <sha> --plan-job <result> --group-jobs <result>
 *                                 [--survivors-out <file>]
 *
 * `<dir>` holds `plan.json` (written by `check-mutants.mjs --plan-out`) and one `<run>.json` for each run the plan names
 * (written by `check-mutants.mjs --run`). The two job results are GitHub's own words for how those jobs ended.
 *
 * What makes a result count (`readParts`). A group that is missing is never a pass, so each of these is a PROBLEM:
 *   - the plan's job did not end in `success`, or its file is missing, unreadable, misshapen or for another head;
 *   - the group jobs did not all end in `success` (a failed, canceled, timed-out or skipped one; with no run planned they
 *     are rightly `skipped`);
 *   - a planned run's file is missing, unreadable or misshapen, or says it is for another head, another plan or another
 *     run. Each plan has a random `id` that every result carries, so a result left by an earlier attempt of the same
 *     workflow run, on the same head, is not read as this plan's.
 * A run with no usable result is judged like one that ended with a problem of its own: a pick only it was to test is
 * `untested`. A file in `<dir>` for a run the plan does not name is no evidence, and is not read.
 *
 * This file imports only Node's own modules and tools/mutation-answers.mjs, so the last job needs no `npm ci`. It logs what
 * tools/check-mutants.mjs logs and exits 0 when ok, 1 when not, 2 for a bad command line or an unreadable answers file. Each
 * refusal above is driven red by tools/test-mutation-judge.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { answers, report } from './mutation-answers.mjs';

/** Why a pick no run tested needs no answer. */
export const UNTESTED_REASON = 'every run that was to test it ended with a problem of its own (above); needs no answer';
/** Why a pick that runs only as its file loads is held to no test. */
export const STATIC_REASON =
  'code that runs only as its file loads: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")';
/** What a report's static `Ignored` mutant is read as, in place of a status. */
export const STATIC = 'static';
export const pickId = (c) => `${c.file}:${c.line}:${c.column} ${c.mutatorName}`;
/** A pick's key in a run's result: its id and its replacement (`>=` to `<` and to `>` share an id). */
export const pickKey = (c) => `${pickId(c)}\0${c.replacement}`;

/**
 * One run of a plan: its name, its name in the log, its runner, the ids of the picks it mutates, its test files, and its
 * share of the test processes when every run shares one machine.
 * @typedef {{ name: string, label: string, runner: 'vitest' | 'node', picked: string[], tests: string[], concurrency?: number }} Run
 */
/**
 * A check, planned: plain JSON, so that it is the same in one process and across jobs. `picks` is the sample; `chosen` is
 * each file's chosen vitest tests; `loads` is the ids of the picks the node run was not given, since they run only as
 * their file loads; `tree` is the commit checked out (in CI the PR's merge commit), `head` the commit the result is for;
 * `usedMinutes` is what planning took of `limitMinutes`.
 * @typedef {{ version: 1, id: string, head: string, tree: string, base: string, limitMinutes: number, usedMinutes: number,
 *   picks: { file: string, line: number, column: number, endLine: number, endColumn: number, mutatorName: string, replacement: string }[],
 *   runs: Run[], chosen: Record<string, string[]>, loads: string[] }} Plan
 */
/** What one run left: each mutant's status by `pickKey`, or the problem that ended it. @typedef {{ listed: Map<string, string> } | { problem: string }} RunResult */

/**
 * The answer for a plan and what its runs left. A pick no run's report lists is a problem, never a pass: the enumeration
 * and the run disagree. A pick survives only if every run that tested it lists it Survived or NoCoverage (a group runs only
 * some of the tests); tools/check-mutants.mjs's header says what "tested" means. `given` is the answers, by id.
 * @param {Plan} plan
 * @param {Map<string, RunResult>} results  one for each of the plan's runs, by name
 * @param {Map<string, string>} given
 * @param {(line: string) => void} log
 * @param {string[]} [problems]  problems found before the runs were read
 */
export function judge(plan, results, given, log, problems = []) {
  problems = [...problems];
  /** pick id -> the status each run that listed it gave it (a placed mutant, whatever its mutator) */
  const seen = new Map();
  const see = (id, x) => { if (!seen.has(id)) seen.set(id, []); seen.get(id).push(x); };
  /** the ids of the picks a run with a problem of its own was to test */
  const failed = new Set();
  const byId = new Map(plan.picks.map((c) => [pickId(c), c]));
  for (const run of plan.runs) {
    const r = results.get(run.name) ?? { problem: `stryker (${run.label}) left no result` };
    if ('problem' in r) { problems.push(r.problem); for (const id of run.picked) failed.add(id); continue; }
    for (const id of run.picked) {
      const c = byId.get(id);
      /* `loads`: the run holds one of the pick's file's chosen tests (the node run always does). A run that does not may still have tested the pick; see `got` below. */
      const loads = run.runner === 'node' || (plan.chosen[c.file] ?? []).some((t) => run.tests.includes(t));
      see(id, { run: run.label, loads, status: r.listed.get(pickKey(c)) ?? null });
    }
  }
  /* The node run lists each pick it was not given as static, as a vitest run with ignoreStatic would. */
  for (const id of plan.loads) see(id, { run: 'node', loads: true, status: STATIC });

  const survived = [];
  const statics = [];
  const untested = [];
  for (const id of byId.keys()) {
    const all = seen.get(id);
    /* A pick with a failed run of its file and no run that tested it is untested: the run that was to test it ended with a problem of its own. */
    const lost = failed.has(id);
    /* A group that holds none of the file's tests is disregarded only when it says NoCoverage or static Ignored (or omits the pick); a kill or any other status from it still counts. */
    const got = all?.filter((g) => g.loads || (g.status !== null && g.status !== 'NoCoverage' && g.status !== STATIC));
    if (!all) { if (lost) untested.push(id); else problems.push(`the pick ${id} was taken by no run (the enumeration and the runs disagree about which file it is in)`); continue; }
    if (!got.length) { if (lost) untested.push(id); else problems.push(`the pick ${id} was tested by no run (no run that listed it holds a test of its file)`); continue; }
    const omitted = got.filter((g) => g.status === null).map((g) => g.run);
    if (omitted.length) { problems.push(`the pick ${id} is in no report of ${omitted.join(', ')}, which mutated its file (the enumeration and the run disagree about the mutants of its node)`); continue; }
    /* The runs that tested it are those that did not list it as static. A pick no run tested is static; otherwise it survives when every run that tested it says Survived or NoCoverage. */
    const tested = got.filter((g) => g.status !== STATIC);
    if (!tested.length) { if (lost) untested.push(id); else statics.push(id); continue; } /* a failed run of its file may have been the only one to test it */
    if (tested.every((g) => g.status === 'Survived' || g.status === 'NoCoverage')) survived.push(id);
  }
  statics.sort();
  untested.sort();
  const survivors = survived.map((key) => ({ key, answer: given.get(key) ?? null })).sort((a, b) => a.key.localeCompare(b.key));
  const stale = [...given].filter(([k]) => !survivors.some((s) => s.key === k)).map(([k, r]) => `${k}: ${r}`);
  report({ survivors, stale, problems, base: plan.base }, log);
  for (const id of statics) log(`  static    ${id}  ${STATIC_REASON}`);
  for (const id of untested) log(`  untested  ${id}  ${UNTESTED_REASON}`);
  const open = survivors.filter((s) => s.answer === null).length;
  return { ok: !open && !problems.length, survivors, stale, problems, sample: [...byId.keys()].sort(), static: statics, untested };
}

/** Write a judged check's survivors for tools/mutation-answers.mjs's `recheck`; a check with a problem saves nothing. */
export function saveSurvivors(file, head, r) {
  if (!r.problems.length) fs.writeFileSync(file, JSON.stringify({ version: 1, head, sample: r.sample, survivors: r.survivors.map((s) => s.key) }));
}

/* ---- the files the jobs leave ---- */

const words = (x) => typeof x === 'string' && x !== '';
const strings = (x) => Array.isArray(x) && x.every((v) => typeof v === 'string');
const minutes = (x) => typeof x === 'number' && x >= 0;
/** A run's name is a file's name here and in the workflow, so it is one of the two forms and never a path. */
const RUN_NAME = /^(?:vitest-\d+|node)$/;

const isPick = (c) => words(c?.file) && words(c.mutatorName) && typeof c.replacement === 'string' && [c.line, c.column, c.endLine, c.endColumn].every(Number.isInteger);
function isPlan(p) {
  if (!p || typeof p !== 'object' || p.version !== 1 || ![p.id, p.head, p.tree, p.base].every(words) || !minutes(p.limitMinutes) || !minutes(p.usedMinutes)) return false;
  if (!Array.isArray(p.picks) || !p.picks.every(isPick) || !Array.isArray(p.runs) || !strings(p.loads)) return false;
  if (!p.chosen || typeof p.chosen !== 'object' || !Object.values(p.chosen).every(strings)) return false;
  const ids = new Set(p.picks.map(pickId));
  return p.loads.every((id) => ids.has(id)) && new Set(p.runs.map((r) => r?.name)).size === p.runs.length
    && p.runs.every((r) => RUN_NAME.test(r?.name) && words(r.label) && ['vitest', 'node'].includes(r.runner) && strings(r.tests) && strings(r.picked) && r.picked.every((id) => ids.has(id)));
}
const isResult = (r) => !!r && typeof r === 'object' && r.version === 1 && [r.plan, r.head, r.run].every(words)
  && (words(r.problem) || (Array.isArray(r.listed) && r.listed.every((e) => strings(e) && e.length === 2)));

/**
 * The plan in `file`, or the problem that keeps it from being this head's plan.
 * @param {string} file
 * @param {string} head
 * @returns {{ plan: Plan } | { problem: string }}
 */
export function readPlan(file, head) {
  if (!fs.existsSync(file)) return { problem: `the plan job left no plan (${path.basename(file)}): its log says why` };
  let plan;
  try { plan = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { problem: `the plan cannot be read: ${e.message}` }; }
  if (!isPlan(plan)) return { problem: 'the plan is misshapen: not what check-mutants.mjs --plan-out writes' };
  if (plan.head !== head) return { problem: `the plan is for ${plan.head}, not for ${head}` };
  return { plan };
}

/**
 * What the run `run` left in `dir`, or the problem that keeps its file from being this plan's result for it.
 * @param {string} dir
 * @param {Run} run
 * @param {Plan} plan
 * @returns {RunResult}
 */
export function readResult(dir, run, plan) {
  const bad = (what) => ({ problem: `stryker (${run.label}) ${what}; its picks are untested by it` });
  const file = path.join(dir, `${run.name}.json`);
  if (!fs.existsSync(file)) return bad('left no result: its job failed, was canceled or never ran (its log says which)');
  let r;
  try { r = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return bad(`left a result that cannot be read (${e.message})`); }
  if (!isResult(r)) return bad('left a misshapen result');
  if (r.head !== plan.head) return bad(`left a result for ${r.head}, not for ${plan.head}`);
  if (r.plan !== plan.id) return bad(`left a result for another plan (${r.plan}, not ${plan.id}): an earlier attempt's`);
  if (r.run !== run.name) return bad(`left a result for the run ${r.run}`);
  return words(r.problem) ? { problem: r.problem } : { listed: new Map(r.listed) };
}

/**
 * The check's answer from the files its jobs left in `dir`. `planJob` and `groupJobs` are how those jobs ended, in GitHub's
 * words (`needs.<job>.result`; a matrix has one for all its jobs, `success` only when each ended so).
 * @param {{ dir: string, answersText: string, head: string, planJob: string, groupJobs: string, survivorsOut?: string | null, log?: (line: string) => void }} o
 */
export function judgeParts({ dir, answersText, head, planJob, groupJobs, survivorsOut = null, log = console.log }) {
  const problems = [];
  if (planJob !== 'success') problems.push(`the plan job ended ${JSON.stringify(planJob)}, not "success"`);
  let given = new Map();
  try { given = answers(answersText); } catch (e) { problems.push(e.message); }
  const read = readPlan(path.join(dir, 'plan.json'), head);
  if ('problem' in read) {
    problems.push(read.problem);
    report({ survivors: [], stale: [], problems, base: head }, log);
    return { ok: false, survivors: [], stale: [], problems, sample: [], static: [], untested: [] };
  }
  const { plan } = read;
  /* With no run there is no matrix, and GitHub reports its job as skipped. */
  const wanted = plan.runs.length ? 'success' : 'skipped';
  if (groupJobs !== wanted) problems.push(`the group jobs ended ${JSON.stringify(groupJobs)}, not "${wanted}": a group's job failed, was canceled or did not run`);
  const results = new Map(plan.runs.map((run) => [run.name, readResult(dir, run, plan)]));
  const r = judge(plan, results, given, log, problems);
  if (survivorsOut) saveSurvivors(survivorsOut, head, r);
  return r;
}

const FLAGS = ['dir', 'answers', 'head', 'plan-job', 'group-jobs', 'survivors-out'];
function parseArgs(argv) {
  /** @type {Record<string, string | null>} */
  const o = Object.fromEntries(FLAGS.map((n) => [n, null]));
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const name = FLAGS.find((n) => a === `--${n}` || a.startsWith(`--${n}=`));
    if (!name) throw new Error(`unknown argument ${a}`);
    o[name] = a === `--${name}` ? (argv[++i] ?? null) : a.slice(name.length + 3);
  }
  /* A job's result may be empty (a job that never was); that is a problem for the judge to name, not a bad command line. */
  if (!o.dir || !o.answers || !o.head || o['plan-job'] === null || o['group-jobs'] === null) throw new Error('usage: node tools/mutation-judge.mjs --dir <dir> --answers <file> --head <sha> --plan-job <result> --group-jobs <result> [--survivors-out <file>]');
  return o;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let args;
  let answersText;
  try {
    args = parseArgs(process.argv.slice(2));
    answersText = fs.readFileSync(args.answers, 'utf8');
  } catch (e) {
    console.log(`  PROBLEM   ${e.message}`);
    process.exit(2);
  }
  const r = judgeParts({ dir: args.dir, answersText, head: args.head, planJob: args['plan-job'], groupJobs: args['group-jobs'], survivorsOut: args['survivors-out'] });
  process.exit(r.ok ? 0 : 1);
}
