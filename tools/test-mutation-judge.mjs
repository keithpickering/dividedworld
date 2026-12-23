/**
 * Tests for the mutation check run as separate jobs (#2462): tools/check-mutants.mjs's `planCheck` and `runGroup`, and
 * tools/mutation-judge.mjs, which reads what those jobs leave. "A guard that has never been red is not known to work":
 * every way a group's result can go missing, be stale or belong to another head is a poison here that must turn the
 * check red.
 *
 *   judge, on literals     each poison starts from a set of files that passes, changes one thing, and must fail
 *   split against whole    a plan, its runs and the judge give what `checkMutants` gives in one process (a stand-in for
 *                          Stryker), over kills, survivors, static picks and a run that leaves no report
 *   the command lines      the three commands the workflow runs, with the real Stryker, on tools/fixtures/mutants/
 *
 * The workflow's own shape is held by tools/test-mutants.mjs.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkMutants, parseArgs, planCheck, runGroup, defaultConcurrency } from './check-mutants.mjs';
import { judgeParts } from './mutation-judge.mjs';
import { recheck } from './mutation-answers.mjs';

let pass = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) { pass++; console.log('  PASS  ' + name); return; }
  failures.push(name + (detail ? '  <- ' + detail : ''));
  console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
}

/** `planCheck`'s answer, read as either of its shapes. @returns {Promise<any>} */
const planned = (o) => planCheck(o);
const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'mutation-judge-test-'));
/* A temporary directory of this test's own, so that what the check leaves in it is this test's doing and no other step's. */
process.env.TMPDIR = path.join(scratch, 'tmp');
fs.mkdirSync(process.env.TMPDIR);
const git = (cwd, ...args) => { const r = spawnSync('git', args, { cwd, encoding: 'utf8' }); if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const newRepo = (name, files) => {
  const dir = path.join(scratch, name);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 't@example.invalid');
  git(dir, 'config', 'user.name', 't');
  const commit = (set, message) => {
    for (const [f, text] of Object.entries(set)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', message);
    return git(dir, 'rev-parse', 'HEAD');
  };
  return { dir, base: commit(files, 'base'), commit };
};

try {
  /* ---- the judge, on literals ---- */
  const HEAD = 'a'.repeat(40);
  const OTHER = 'b'.repeat(40);
  const pick = (line) => ({ file: 'engine/g.ts', line, column: 1, endLine: line, endColumn: 9, mutatorName: 'EqualityOperator', replacement: '<' });
  const idOf = (line) => `engine/g.ts:${line}:1 EqualityOperator`;
  const row = (line, status) => [`${idOf(line)}\0<`, status];
  /** Files that pass: two vitest groups that both hold a test of the file, and a node run. Line 1 is killed by one group alone. */
  const good = () => ({
    'plan.json': {
      version: 1, id: 'plan-1', head: HEAD, tree: 't', base: 'base', limitMinutes: 30, usedMinutes: 1, picks: [pick(1), pick(2)],
      runs: [
        { name: 'vitest-1', label: 'vitest 1/2', runner: 'vitest', picked: [idOf(1), idOf(2)], tests: ['engine/t1.test.tsx'], concurrency: 1 },
        { name: 'vitest-2', label: 'vitest 2/2', runner: 'vitest', picked: [idOf(1), idOf(2)], tests: ['engine/t2.test.tsx'], concurrency: 1 },
        { name: 'node', label: 'node', runner: 'node', picked: [idOf(1), idOf(2)], tests: ['engine/g.test.ts'], concurrency: 1 },
      ],
      chosen: { 'engine/g.ts': ['engine/t1.test.tsx', 'engine/t2.test.tsx'] }, loads: [],
    },
    'vitest-1.json': { version: 1, plan: 'plan-1', head: HEAD, run: 'vitest-1', listed: [row(1, 'Survived'), row(2, 'Killed')] },
    'vitest-2.json': { version: 1, plan: 'plan-1', head: HEAD, run: 'vitest-2', listed: [row(1, 'Killed'), row(2, 'Survived')] },
    'node.json': { version: 1, plan: 'plan-1', head: HEAD, run: 'node', listed: [row(1, 'Survived'), row(2, 'Survived')] },
  });
  let n = 0;
  /** Judge `files` (a string is written as it is, null is left out) with the CLI's own function. */
  const judged = (files, o = {}) => {
    const dir = path.join(scratch, `parts-${n++}`);
    fs.mkdirSync(dir);
    for (const [f, v] of Object.entries(files)) if (v !== null) fs.writeFileSync(path.join(dir, f), typeof v === 'string' ? v : JSON.stringify(v));
    const out = path.join(dir, 'survivors-out.json');
    const log = [];
    const r = judgeParts({ dir, answersText: '', head: HEAD, planJob: 'success', groupJobs: 'success', survivorsOut: out, log: (l) => log.push(l), ...o });
    return { r, log: log.join('\n'), saved: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null };
  };
  const g0 = judged(good());
  check('judge: a pick each run tested and one killed is no survivor; the check passes, and saves the result for the head', g0.r.ok && g0.r.survivors.length === 0 && g0.r.problems.length === 0 && JSON.stringify(g0.saved) === JSON.stringify({ version: 1, head: HEAD, sample: [idOf(1), idOf(2)], survivors: [] }), JSON.stringify(g0));
  const surviving = () => { const f = good(); f['vitest-2.json'].listed = [row(1, 'NoCoverage'), row(2, 'Survived')]; return f; };
  const s0 = judged(surviving());
  check('judge: a pick every run that tested it lists as Survived or NoCoverage is a survivor, unanswered, and the check is red', !s0.r.ok && s0.r.survivors.map((s) => s.key).join() === idOf(1) && s0.r.problems.length === 0 && s0.log.includes(`survivor  ${idOf(1)}  unanswered`), JSON.stringify(s0));
  check('judge: its survivors are saved, answered or not, for a description edit', s0.saved?.survivors.join() === idOf(1), JSON.stringify(s0.saved));
  const s1 = judged(surviving(), { answersText: `## Equivalent mutants\n- ${idOf(1)}: why\n` });
  check('judge: the same survivor, answered, passes', s1.r.ok && s1.r.survivors[0]?.answer === 'why', JSON.stringify(s1));
  const s2 = judged(good(), { answersText: '## Equivalent mutants\nNone.\n' });
  check('judge: an answers line it cannot read is a problem, and the check is red', !s2.r.ok && /not "path:line:column/.test(s2.r.problems.join()), JSON.stringify(s2));

  /** The poisons: from the files that pass, one change, and what the problem must say. Nothing may be saved. */
  const set = (f, o) => { const g = good(); g[f] = { ...g[f], ...o }; return g; };
  const without = (f, k) => { const g = good(); delete g[f][k]; return g; };
  /** @type {any[][]} */
  const poisons = [
    /* missing */
    ['a group that left no result (its job was canceled, or died before it wrote one)', { ...good(), 'vitest-2.json': null }, {}, /vitest 2\/2.*left no result/],
    ['the node run that left no result', { ...good(), 'node.json': null }, {}, /\(node\).*left no result/],
    ['no group left a result', { ...good(), 'vitest-1.json': null, 'vitest-2.json': null, 'node.json': null }, {}, /vitest 1\/2.*left no result/],
    ['a missing plan', { ...good(), 'plan.json': null }, {}, /left no plan/],
    ['an empty directory (nothing was downloaded)', {}, {}, /left no plan/],
    /* the jobs' own ends, whatever the files hold */
    ...['failure', 'cancelled', 'skipped', ''].map((w) => [`a group job that ended "${w}" though every result is there`, good(), { groupJobs: w }, /group jobs ended/]),
    ...['failure', 'cancelled', 'skipped', ''].map((w) => [`a plan job that ended "${w}" though its plan is there`, good(), { planJob: w }, /plan job ended/]),
    /* a group that ran and has a problem of its own */
    ['a group whose Stryker was ended at the limit', { ...good(), 'vitest-1.json': { version: 1, plan: 'plan-1', head: HEAD, run: 'vitest-1', problem: 'stryker (vitest 1/2) ran past the limit' } }, {}, /ran past the limit/],
    /* stale: an earlier attempt's result, on the same head */
    ['a result of another plan (an earlier attempt of the same run)', set('vitest-1.json', { plan: 'plan-0' }), {}, /vitest 1\/2.*another plan/],
    ['a result that names no plan', without('vitest-1.json', 'plan'), {}, /vitest 1\/2.*misshapen/],
    /* another head */
    ['a result for another head', set('node.json', { head: OTHER }), {}, new RegExp(`\\(node\\).*${OTHER}`)],
    ['a result that names no head', without('node.json', 'head'), {}, /\(node\).*misshapen/],
    ['a plan for another head', set('plan.json', { head: OTHER }), {}, new RegExp(`plan.*${OTHER}`)],
    ['every file for another head, agreeing with each other', Object.fromEntries(Object.entries(good()).map(([f, v]) => [f, { ...v, head: OTHER }])), {}, new RegExp(OTHER)],
    /* another run's result under this run's name */
    ['one group\'s result in another\'s place', { ...good(), 'vitest-2.json': good()['vitest-1.json'] }, {}, /vitest 2\/2.*vitest-1/],
    /* files that cannot be read */
    ['a result cut off mid-file', { ...good(), 'vitest-1.json': '{ "version": 1, "plan": "pl' }, {}, /vitest 1\/2.*cannot be read/],
    ['an empty result file', { ...good(), 'vitest-1.json': '' }, {}, /vitest 1\/2.*cannot be read/],
    ['a result that is null', { ...good(), 'vitest-1.json': 'null' }, {}, /vitest 1\/2.*misshapen/],
    ['a result of another version', set('vitest-1.json', { version: 2 }), {}, /vitest 1\/2.*misshapen/],
    ['a result with neither a list nor a problem', without('vitest-1.json', 'listed'), {}, /vitest 1\/2.*misshapen/],
    ['a result whose list is not pairs of strings', set('vitest-1.json', { listed: [[idOf(1)]] }), {}, /vitest 1\/2.*misshapen/],
    ['a plan cut off mid-file', { ...good(), 'plan.json': '{ "version": 1,' }, {}, /plan.*cannot be read/],
    ['a plan of another version', set('plan.json', { version: 2 }), {}, /plan.*misshapen/],
    ['a plan with no list of runs', without('plan.json', 'runs'), {}, /plan.*misshapen/],
    ['a plan with no id, so no result can be tied to it', set('plan.json', { id: '' }), {}, /plan.*misshapen/],
    ['a plan whose run name is a path', (() => { const g = good(); g['plan.json'].runs[0].name = '../x'; return g; })(), {}, /plan.*misshapen/],
    /* each part of a plan's shape */
    ...[
      ['no limit', (p) => { delete p.limitMinutes; }],
      ['a limit that is not a number', (p) => { p.limitMinutes = '30'; }],
      ['no minutes used', (p) => { delete p.usedMinutes; }],
      ['fewer than no minutes used, which would raise the cap', (p) => { p.usedMinutes = -20; }],
      ['no tree', (p) => { delete p.tree; }],
      ['no base', (p) => { delete p.base; }],
      ['no list of picks', (p) => { delete p.picks; }],
      ['a pick with no file', (p) => { p.picks.push({ ...pick(3), file: '' }); }],
      ['a pick with no mutator', (p) => { p.picks.push({ ...pick(3), mutatorName: '' }); }],
      ['a pick with no replacement', (p) => { delete p.picks[0].replacement; }],
      ...['line', 'column', 'endLine', 'endColumn'].map((k) => [`a pick whose ${k} is no number`, (p) => { p.picks.push({ ...pick(3), [k]: '1' }); }]),
      ['no list of static picks', (p) => { delete p.loads; }],
      ['a static pick that is no pick', (p) => { p.loads = [idOf(9)]; }],
      ['no chosen tests', (p) => { delete p.chosen; }],
      ['chosen tests that are null', (p) => { p.chosen = null; }],
      ['chosen tests that are a word', (p) => { p.chosen = ''; }],
      ['chosen tests that are a number', (p) => { p.chosen = 7; }],
      ['no head', (p) => { delete p.head; }],
      ['chosen tests that are no list', (p) => { p.chosen = { 'engine/g.ts': 'engine/t1.test.tsx' }; }],
      ['two runs of one name', (p) => { p.runs[1].name = 'vitest-1'; }],
      ['a run with no label', (p) => { p.runs[0].label = ''; }],
      ['a run of no known runner', (p) => { p.runs[0].runner = 'jest'; }],
      ['a run with no tests listed', (p) => { delete p.runs[0].tests; }],
      ['a run with no picks listed', (p) => { delete p.runs[0].picked; }],
      ['a run of a pick the plan has not got', (p) => { p.runs[0].picked.push(idOf(9)); }],
      ['a run name that starts as one and goes on', (p) => { p.runs[0].name = 'vitest-1/x'; }],
      ['a run name that ends as one', (p) => { p.runs[2].name = 'x/node'; }],
    ].map(([what, edit]) => { const g = good(); /** @type {any} */ (edit)(g['plan.json']); return [`a plan with ${what}`, g, {}, /plan.*misshapen/]; }),
    /* files that read well and disagree */
    ['a plan with picks and no run to test them', set('plan.json', { runs: [] }), { groupJobs: 'skipped' }, /taken by no run/],
    ['a pick a group that mutated its file does not list', set('vitest-1.json', { listed: [row(1, 'Killed')] }), {}, /is in no report of vitest 1\/2/],
  ];
  for (const [name, files, o, re] of poisons) {
    const p = judged(files, o);
    check(`poison: ${name} is a PROBLEM, red, and nothing is saved`, !p.r.ok && p.r.problems.some((x) => re.test(x)) && /PROBLEM/.test(p.log) && p.saved === null, JSON.stringify(p.r));
  }
  /* What a lost group does to its picks: judged by the runs that tested them, untested where none did. */
  const lost = good();
  lost['vitest-2.json'] = null;
  const l1 = judged(lost);
  check('judge: with a group lost, a pick another run killed is judged by it, and the check is still red', !l1.r.ok && l1.r.untested.length === 0 && !l1.r.survivors.some((s) => s.key === idOf(2)), JSON.stringify(l1.r));
  const l2 = judged({ 'plan.json': good()['plan.json'] });
  check('judge: with every group lost, every pick is untested, in no survivors, and logged so', !l2.r.ok && l2.r.untested.join() === [idOf(1), idOf(2)].join() && l2.r.survivors.length === 0 && l2.log.includes(`untested  ${idOf(1)}`), JSON.stringify(l2.r));
  /* Nothing to run: no matrix, so the group jobs are skipped, and that is a pass. */
  const empty = { 'plan.json': { ...good()['plan.json'], picks: [], runs: [], chosen: {} } };
  const e1 = judged(empty, { groupJobs: 'skipped' });
  check('judge: a plan with nothing to run passes with the group jobs skipped, and saves an empty result', e1.r.ok && e1.saved?.survivors.length === 0, JSON.stringify(e1));
  check('poison: a plan with nothing to run, with the group jobs canceled, is red', !judged(empty, { groupJobs: 'cancelled' }).r.ok);
  const loads = { 'plan.json': { ...good()['plan.json'], runs: [], chosen: {}, loads: [idOf(1), idOf(2)] } };
  const e2 = judged(loads, { groupJobs: 'skipped' });
  check('judge: picks that run only as their file loads are static with no run at all', e2.r.ok && e2.r.static.length === 2, JSON.stringify(e2));
  const extra = judged({ ...good(), 'vitest-3.json': { version: 1, plan: 'plan-0', head: HEAD, run: 'vitest-3', listed: [row(1, 'Killed')] } });
  check('judge: a file for a run the plan does not name is not read', extra.r.ok && extra.r.problems.length === 0, JSON.stringify(extra.r));
  const extra2 = judged({ ...surviving(), 'vitest-3.json': { version: 1, plan: 'plan-1', head: HEAD, run: 'vitest-3', listed: [row(1, 'Killed')] } });
  check('poison: a kill in a file the plan does not name saves no pick', !extra2.r.ok && extra2.r.survivors.map((s) => s.key).join() === idOf(1), JSON.stringify(extra2.r));

  /* ---- a plan, its runs and the judge, against the whole check in one process ---- */
  {
    const src = 'export function f(a: number, b: number): number {\n  return a + b;\n}\nexport const g = (a: number) => a >= 1;\nexport const table = [1 + 2];\n';
    const repo = newRepo('split', { 'engine/g.ts': '// old\n' });
    const head = repo.commit({
      'engine/g.ts': src,
      'engine/t1.test.tsx': "import { f } from './g.ts';\nexport const x = f;\n",
      'engine/t2.test.tsx': "import { f } from './g.ts';\nexport const y = f;\n",
      'engine/g.test.ts': "import { g } from './g.ts';\nexport const z = g;\n",
    }, 'head');
    const rec = path.join(scratch, 'split.rec');
    /* `rules`: the run's first test file, or `node`, then the pick's line -> the status it reports; `none` leaves no report. */
    const standIn = path.join(scratch, 'split-stryker.mjs');
    fs.writeFileSync(standIn, `import fs from 'node:fs';
const cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const b = JSON.parse(process.env.SPLIT_STAND_IN);
const me = cfg.testFiles?.[0] ?? 'node';
const sample = JSON.parse(fs.readFileSync(process.env.STRYKER_SAMPLE_FILE, 'utf8'));
fs.appendFileSync(${JSON.stringify(rec)}, JSON.stringify({ me, concurrency: cfg.concurrency, minutes: cfg.dryRunTimeoutMinutes, sample: sample.map((s) => s.start.line) }) + '\\n');
if (b.sleep) await new Promise((r) => setTimeout(r, b.sleep));
if (b.rules[me] === 'none') process.exit(1);
const mutants = sample.map((s) => {
  const k = s.start.line + ':' + (s.start.column + 1);
  const status = (b.rules[me] ?? {})[s.start.line] ?? 'Killed';
  return { mutatorName: b.names[k], replacement: b.replacements[k], status: status === 'static' ? 'Ignored' : status, ...(status === 'static' ? { static: true } : {}), location: { start: { line: s.start.line, column: s.start.column + 1 } } };
});
fs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify({ files: { 'engine/g.ts': { mutants } } }));
`);
    const common = { base: repo.base, root: repo.dir, workers: 2, cores: 8, memoryBytes: 16 * 2 ** 30, head };
    const first = await planned({ ...common, log: () => {} });
    const names = Object.fromEntries(first.plan.picks.map((c) => [`${c.line}:${c.column}`, c.mutatorName]));
    const replacements = Object.fromEntries(first.plan.picks.map((c) => [`${c.line}:${c.column}`, c.replacement]));
    check('plan: the runs are the vitest groups and the node run, each with its picks and tests; the plan holds the head, the tree, the limit and the minutes it used', first.plan.runs.map((r) => r.name).join() === 'vitest-1,vitest-2,node' && first.plan.picks.length === 4 && first.plan.head === head && first.plan.tree === head && first.plan.limitMinutes === 30 && first.plan.usedMinutes > 0 && first.plan.usedMinutes < 1, JSON.stringify(first.plan));
    const second = await planned({ ...common, log: () => {} });
    check('plan: two plans of one head hold the same picks and the same groups, and each has an id of its own', JSON.stringify({ ...first.plan, id: 0, usedMinutes: 0 }) === JSON.stringify({ ...second.plan, id: 0, usedMinutes: 0 }) && first.plan.id !== second.plan.id && first.plan.id.length >= 16, `${first.plan.id} ${second.plan.id}`);

    const recorded = () => (fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8') : '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    let k = 0;
    /** The check as the workflow runs it: one plan file, each run by itself from that file, then the judge. */
    const split = async (rules, answersText = '', edit = /** @type {(p: any) => void} */ (() => {}), o = /** @type {any} */ ({})) => {
      process.env.SPLIT_STAND_IN = JSON.stringify({ names, replacements, rules, ...o.stand });
      fs.rmSync(rec, { force: true });
      const dir = path.join(scratch, `split-${k++}`);
      fs.mkdirSync(dir);
      const made = await planned({ ...common, answersText, log: () => {} });
      if (!made.plan) return { made };
      edit(made.plan);
      const planFile = path.join(dir, 'plan.json');
      fs.writeFileSync(planFile, JSON.stringify(made.plan));
      const ends = [];
      for (const run of made.plan.runs) ends.push(await runGroup({ planFile, name: run.name, head, out: path.join(dir, `${run.name}.json`), root: repo.dir, stryker: standIn, cores: 4, memoryBytes: 16 * 2 ** 30, log: () => {} }));
      const groupJobs = !ends.length ? 'skipped' : ends.every((e) => e.ok) ? 'success' : 'failure';
      const r = judgeParts({ dir, answersText, head, planJob: 'success', groupJobs, log: () => {} });
      return { r, ends, dir, runs: recorded(), plan: made.plan };
    };
    const whole = async (rules, answersText = '') => {
      process.env.SPLIT_STAND_IN = JSON.stringify({ names, replacements, rules });
      return checkMutants({ ...common, stryker: standIn, answersText, log: () => {} });
    };
    const T1 = 'engine/t1.test.tsx';
    const T2 = 'engine/t2.test.tsx';
    const all = (s) => ({ 1: s, 2: s, 4: s, 5: s });
    const cases = {
      'every pick killed': {},
      'a pick only one group kills, and one no run kills': { [T1]: { 2: 'Survived', 4: 'Survived' }, [T2]: { 4: 'NoCoverage' }, node: { 2: 'Survived', 4: 'Survived' } },
      'static in both vitest groups': { [T1]: { 5: 'static' }, [T2]: { 5: 'static' } },
      'every pick surviving': { [T1]: all('Survived'), [T2]: all('NoCoverage'), node: all('Survived') },
      'one group with no report': { [T1]: 'none' },
      'no run with a report': { [T1]: 'none', [T2]: 'none', node: 'none' },
    };
    const shape = (r) => JSON.stringify({ ...r, problems: r.problems.filter((p) => !/group jobs ended/.test(p)) });
    const answer = `## Equivalent mutants\n- ${first.plan.picks[2] ? `engine/g.ts:4:${first.plan.picks[2].column} ${first.plan.picks[2].mutatorName}` : 'x:1:1 X'}: said\n`;
    for (const [name, rules] of Object.entries(cases)) for (const text of ['', answer]) {
      const a = await split(rules, text);
      const b = await whole(rules, text);
      check(`split: ${name}${text ? ', one answered' : ''}: the same answer as the check in one process`, shape(a.r) === shape(b) && a.r.ok === b.ok && b.sample.length === 4, `${JSON.stringify(a.r)}\n vs ${JSON.stringify(b)}`);
    }
    const ran = await split({});
    check('split: each run is given exactly the plan\'s picks, and the vitest groups the same ones', ran.runs.length === 3 && JSON.stringify(ran.runs[0].sample) === JSON.stringify([1, 2, 4, 5]) && JSON.stringify(ran.runs[1].sample) === JSON.stringify([1, 2, 4, 5]) && JSON.stringify(ran.runs[2].sample) === JSON.stringify([1, 2, 4]), JSON.stringify(ran.runs));
    check('split: a vitest group alone on its machine runs one test process a core, never more (a mutant slowed by the others would end as a timeout, which reads as a kill), and the node run one', ran.runs.slice(0, 2).every((r) => r.concurrency === defaultConcurrency(4)) && ran.runs[2]?.concurrency === 1, JSON.stringify(ran.runs));
    const used = await split({}, '', (p) => { p.usedMinutes = 29; });
    check('split: a group has the limit less the minutes the plan used, so a machine of its own raises no cap', used.runs.length === 3 && used.runs.every((r) => r.minutes <= 1 && r.minutes > 0.5), JSON.stringify(used.runs));
    const small = await runGroup({ planFile: path.join(ran.dir, 'plan.json'), name: 'vitest-1', head, out: path.join(ran.dir, 'small.json'), root: repo.dir, stryker: standIn, cores: 4, memoryBytes: 2 * 2 ** 30, log: () => {} });
    check('split: on a machine with little memory a group runs only the processes it holds', small.ok && recorded().at(-1).concurrency === 2, JSON.stringify(recorded().at(-1)));
    /* What the plan's own time costs the groups: a timing run of 1.5 s is in the minutes used. */
    const slowTimer = path.join(scratch, 'slow-vitest.mjs');
    fs.writeFileSync(slowTimer, 'await new Promise((r) => setTimeout(r, 1500));\n');
    const slow = await planned({ ...common, workers: 1, vitest: slowTimer, log: () => {} });
    check('plan: the minutes used hold the timing run, so no group is given them again', slow.plan.usedMinutes >= 1.5 / 60, String(slow.plan.usedMinutes));
    const spent = await split({}, '', (p) => { p.usedMinutes = 30; });
    check('poison: a plan that used the whole limit leaves its groups not started, each a problem naming the limit, and the check red', spent.runs.length === 0 && !spent.r.ok && spent.r.problems.filter((p) => /was not started/.test(p) && /30 minutes/.test(p)).length === 3 && spent.r.untested.length > 0, JSON.stringify(spent.r));
    const cut = await split({}, '', (p) => { p.usedMinutes = 29.95; }, { stand: { sleep: 8000 } });
    check('poison: a group past the limit is ended, its job fails, and the judge is red with its picks untested', cut.ends.every((e) => !e.ok) && !cut.r.ok && cut.r.problems.some((p) => /ran past the limit of 30 minutes/.test(p)) && cut.r.untested.length > 0, JSON.stringify(cut.r));

    /* What a group's job refuses, leaving a result that says so or none. */
    const pdir = path.join(scratch, 'refuse');
    fs.mkdirSync(pdir);
    const planFile = path.join(pdir, 'plan.json');
    const out = path.join(pdir, 'vitest-1.json');
    const one = async (plan, o = {}) => {
      process.env.SPLIT_STAND_IN = JSON.stringify({ names, replacements, rules: {} });
      fs.rmSync(rec, { force: true });
      fs.writeFileSync(planFile, typeof plan === 'string' ? plan : JSON.stringify(plan));
      fs.writeFileSync(out, 'a result left by an earlier step');
      const lg = [];
      const r = await runGroup({ planFile, name: 'vitest-1', head, out, root: repo.dir, stryker: standIn, cores: 4, memoryBytes: 16 * 2 ** 30, log: (l) => lg.push(l), ...o });
      return { ok: r.ok, log: lg.join('\n'), left: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null, ran: recorded().length };
    };
    const fine = await one(first.plan);
    check('group: a good run leaves its result, tied to the plan, the head and the run', fine.ok && fine.ran === 1 && (() => { const j = JSON.parse(fine.left); return j.version === 1 && j.plan === first.plan.id && j.head === head && j.run === 'vitest-1' && j.listed.length === 4; })(), JSON.stringify(fine));
    for (const [name, plan, o, re] of /** @type {any[][]} */ ([
      ['a plan for another head', { ...first.plan, head: OTHER }, {}, new RegExp(OTHER)],
      ['a plan made on another tree', { ...first.plan, tree: OTHER }, {}, new RegExp(OTHER)],
      ['a plan that cannot be read', '{', {}, /cannot be read/],
      ['a run the plan does not name', first.plan, { name: 'vitest-9' }, /vitest-9/],
    ])) {
      const x = await one(plan, o);
      check(`poison: group: ${name} runs nothing, fails, and leaves no result that could pass`, !x.ok && x.ran === 0 && re.test(x.log) && x.left === null, JSON.stringify(x));
    }
    const badAnswers = await split({}, '## Equivalent mutants\nNone.\n');
    check('plan: an answers line it cannot read stops the check before any group starts', !badAnswers.made?.plan && /not "path:line:column/.test(badAnswers.made?.problems?.join() ?? ''), JSON.stringify(badAnswers));
    const nothing = await planned({ ...common, base: head, log: () => {} });
    check('plan: no changed lines is a plan with no runs', nothing.plan?.runs.length === 0 && nothing.plan?.picks.length === 0 && nothing.plan?.head === head, JSON.stringify(nothing));
    check('plan: a base that is no commit is a problem and no plan', await planned({ ...common, base: 'no-such-ref', log: () => {} }).then((x) => !x.plan && /no-such-ref/.test(x.problems.join())));
    delete process.env.SPLIT_STAND_IN;
  }

  /* ---- the commands the workflow runs, with the real Stryker ---- */
  {
    const fixture = (f) => fs.readFileSync(path.join(here, 'tools/fixtures/mutants', f), 'utf8');
    const repo = newRepo('cli', { 'package.json': '{ "name": "scratch", "private": true, "type": "module" }\n', 'vitest.config.ts': 'export default {};\n', '.gitignore': 'node_modules\n' });
    fs.symlinkSync(path.join(here, 'node_modules'), path.join(repo.dir, 'node_modules'));
    /* One file in the node run, which its weak test leaves a survivor in, and one in a vitest group, which its strong test kills. */
    const head = repo.commit({ 'engine/mutants/age.ts': fixture('age.ts'), 'engine/mutants/weak.test.ts': fixture('weak.test.ts'), 'web/age.ts': fixture('age.ts'), 'web/age.test.tsx': fixture('strong.vitest.test.tsx') }, 'head');
    const dir = path.join(scratch, 'cli-parts');
    fs.mkdirSync(dir);
    const tool = (file, ...args) => { const r = spawnSync(process.execPath, [path.join(here, 'tools', file), ...args], { cwd: repo.dir, encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
    const text = (name, t) => { const f = path.join(scratch, name); fs.writeFileSync(f, t); return f; };
    const none = text('none.md', '');
    const want = 'engine/mutants/age.ts:2:10 EqualityOperator';
    const yes = text('yes.md', `Mutation limit: 40 minutes (#1)\n## Equivalent mutants\n- ${want}: a fixture\n`);
    const p = tool('check-mutants.mjs', '--base', repo.base, '--answers', yes, '--head', head, '--plan-out', path.join(dir, 'plan.json'));
    const plan = fs.existsSync(path.join(dir, 'plan.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'plan.json'), 'utf8')) : null;
    check('CLI: --plan-out writes the plan, runs nothing, and reads the limit from the description', p.status === 0 && plan?.runs?.map((r) => r.name).join() === 'vitest-1,node' && plan.limitMinutes === 40 && plan.head === head && /^limit: 40 minutes, from the description: #1$/m.test(p.out) && !/stryker \(/.test(p.out), p.out);
    const run = tool('check-mutants.mjs', '--run', 'node', '--plan', path.join(dir, 'plan.json'), '--head', head, '--result-out', path.join(dir, 'node.json'));
    check('CLI: --run runs one group and leaves its result, exit 0 though a pick survives (the judge says so, not the group)', run.status === 0 && fs.existsSync(path.join(dir, 'node.json')) && /stryker \(node\)/.test(run.out), run.out);
    const vrun = tool('check-mutants.mjs', '--run', 'vitest-1', '--plan', path.join(dir, 'plan.json'), '--head', head, '--result-out', path.join(dir, 'vitest-1.json'));
    const vleft = fs.existsSync(path.join(dir, 'vitest-1.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'vitest-1.json'), 'utf8')) : null;
    check('CLI: --run runs a vitest group with the real Stryker, and its strong test kills each pick', vrun.status === 0 && vleft?.listed?.length > 0 && vleft.listed.some(([k, st]) => k.startsWith('web/age.ts:2:10 EqualityOperator') && st === 'Killed'), vrun.out + JSON.stringify(vleft));
    const saved = path.join(scratch, 'cli-survivors.json');
    const judgeWith = (answersFile, ...more) => tool('mutation-judge.mjs', '--dir', dir, '--answers', answersFile, '--head', head, '--plan-job', 'success', '--group-jobs', 'success', '--survivors-out', saved, ...more);
    const red = judgeWith(none);
    check('CLI: the judge is red on the unanswered survivor, and names it', red.status === 1 && red.out.includes(want) && /unanswered/.test(red.out), red.out);
    check('CLI: what it saved is what tools/mutation-answers.mjs reads', fs.existsSync(saved) && recheck(JSON.parse(fs.readFileSync(saved, 'utf8')), fs.readFileSync(yes, 'utf8'), head).ok);
    const green = judgeWith(yes);
    check('CLI: the judge is green once it is answered', green.status === 0 && /1 survivor\(s\), 0 unanswered/.test(green.out), green.out);
    const failed = tool('mutation-judge.mjs', '--dir', dir, '--answers', yes, '--head', head, '--plan-job', 'success', '--group-jobs', 'failure');
    check('poison: CLI: the judge exits 1 when a group job failed, though every file is there', failed.status === 1 && /PROBLEM/.test(failed.out), failed.out);
    fs.rmSync(path.join(dir, 'node.json'), { force: true });
    fs.rmSync(saved, { force: true });
    const gone = judgeWith(yes);
    check('poison: CLI: the judge exits 1 when the group\'s file is gone, and saves nothing', gone.status === 1 && /left no result/.test(gone.out) && !fs.existsSync(saved), gone.out);
    for (const [name, args] of [
      ['no --group-jobs', ['--dir', dir, '--answers', yes, '--head', head, '--plan-job', 'success']],
      ['no --plan-job', ['--dir', dir, '--answers', yes, '--head', head, '--group-jobs', 'success']],
      ['no --head', ['--dir', dir, '--answers', yes, '--plan-job', 'success', '--group-jobs', 'success']],
      ['an argument it does not know', ['--nope']],
      ['an answers file that is not there', ['--dir', dir, '--answers', path.join(scratch, 'no.md'), '--head', head, '--plan-job', 'success', '--group-jobs', 'success']],
    ]) { const x = tool('mutation-judge.mjs', ...args); check(`poison: CLI: the judge with ${name} exits 2`, x.status === 2 && /PROBLEM/.test(x.out), JSON.stringify(x)); }
    const refused = (argv) => { try { parseArgs(argv); return false; } catch { return true; } };
    check('CLI: --run needs --plan, --head and --result-out, and does not go with --base; --plan-out needs --base', ['--plan', '--head', '--result-out'].every((x) => { const a = ['--run', 'node', '--plan', 'p', '--head', 'h', '--result-out', 'o']; a.splice(a.indexOf(x), 2); return refused(a); }) && refused(['--run', 'node', '--plan', 'p', '--head', 'h', '--result-out', 'o', '--base', 'b']) && refused(['--plan-out', 'p']) && !refused(['--run', 'node', '--plan', 'p', '--head', 'h', '--result-out', 'o']));
    const bad = tool('check-mutants.mjs', '--base', 'no-such-ref', '--plan-out', path.join(scratch, 'never.json'));
    check('poison: CLI: a plan that fails exits 1, says why and leaves no file', bad.status === 1 && /PROBLEM/.test(bad.out) && !fs.existsSync(path.join(scratch, 'never.json')), JSON.stringify(bad));
    /* The last job installs nothing: a tool it runs may import only Node's modules and its neighbor of the same kind. */
    for (const f of ['mutation-judge.mjs', 'mutation-answers.mjs']) {
      const imports = [...fs.readFileSync(path.join(here, 'tools', f), 'utf8').matchAll(/^import .* from '([^']+)';/gm)].map((m) => m[1]);
      check(`${f} imports only Node's own modules and ./mutation-answers.mjs, so the last job needs no npm ci`, imports.length > 0 && imports.every((i) => i.startsWith('node:') || i === './mutation-answers.mjs'), imports.join());
    }
  }
  check('nothing of the check is left in os.tmpdir() by a plan, a group or a run ended at the limit', !fs.readdirSync(os.tmpdir()).some((d) => d.startsWith('check-mutants-')), fs.readdirSync(os.tmpdir()).join());
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
