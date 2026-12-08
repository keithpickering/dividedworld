/**
 * The `ui` job of .github/workflows/build.yml runs `vitest run --shard i/n` once for each shard, in a job of its
 * own, and `tools/build.mjs --without-ui` leaves that whole step to it (issue #1441). So a file vitest never hands
 * to any shard is a unit test that no build runs, and a file handed to two runs twice. This asks vitest itself, with
 * the shard count the workflow's matrix holds, and fails unless the shards together are the full run's files, each
 * exactly once.
 *
 * A "file" is a project and a path: web/a11y.test.tsx is one file in each of its eight sweep projects
 * (vitest.config.ts). Those are the long pole, so the shards must also spread them: vitest's default sequencer
 * hashes only the path and put all eight in one shard, so vitest.config.ts names tools/vitest-sequencer.ts, which
 * deals files round-robin. Vitest's `list` ignores `--shard`, so this builds the same context a run builds and calls
 * the configured sequencer's `shard()`, the call `vitest run` makes on the files it found (vitest's pool, in
 * `executeTests`). A new test file lands in exactly one shard with no list edited, and this is what shows it.
 *
 * The `ui` job and the unsharded build must also run the same command, so `test:ui` is held to `vitest run`.
 *
 * The cases before the real run drive the comparison red on purpose: a dropped file, a doubled one, and a file no run
 * has, and the workflow reader on a job it cannot read.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createVitest } from 'vitest/node';

/**
 * @param {string[]} full    every file of the full run
 * @param {string[][]} shards  the files of each shard, in shard order
 * @returns {string[]} what is wrong, empty when the shards are the full run, each file once
 */
export function shardProblems(full, shards) {
  const out = [];
  const seen = new Map();
  shards.forEach((files, i) => {
    for (const f of files) seen.set(f, [...(seen.get(f) ?? []), i + 1]);
  });
  for (const f of full) {
    const where = seen.get(f) ?? [];
    if (where.length === 0) out.push(`${f} is in no shard, so no build runs it`);
    if (where.length > 1) out.push(`${f} is in shards ${where.join(' and ')}, so it runs more than once`);
  }
  for (const f of seen.keys()) if (!full.includes(f)) out.push(`${f} is in a shard but not in the full run`);
  return out;
}

/**
 * A path that several projects run (the sweep) is spread: no shard holds more than ceil(parts / n) of them.
 * @param {string[][]} shards  `project|path` ids for each shard
 */
export function spreadProblems(shards) {
  const out = [];
  const byPath = new Map();
  shards.forEach((files, i) => {
    for (const f of files) {
      const file = f.slice(f.indexOf('|') + 1);
      const row = byPath.get(file) ?? new Array(shards.length).fill(0);
      row[i] += 1;
      byPath.set(file, row);
    }
  });
  for (const [file, row] of byPath) {
    const parts = row.reduce((a, b) => a + b, 0);
    const most = Math.ceil(parts / shards.length);
    if (parts > 1 && Math.max(...row) > most) {
      out.push(`${file} runs in ${parts} projects, dealt ${row.join('/')} to the shards: one holds more than ${most}`);
    }
  }
  return out;
}

/** `test:ui` is what the ui job's shards split, so it is exactly `vitest run`. */
export function uiScriptProblems(scripts) {
  return scripts['test:ui'] === 'vitest run' ? [] : [`package.json's test:ui is \`${scripts['test:ui']}\`, not \`vitest run\``];
}

/** The shard count the workflow runs: the `ui` job's matrix, the one list (the job's total is strategy.job-total). */
export function workflowShards(text) {
  const job = text.match(/^ {2}ui:\n([\s\S]*?)(?=^ {2}\S|(?![\s\S]))/m)?.[1];
  if (!job) return { error: 'build.yml has no `ui` job' };
  const list = job.match(/^ {8}shard: \[([\d,\s]*)\]\s*$/m)?.[1];
  if (!list) return { error: 'the `ui` job has no `shard: [1, 2, ...]` matrix' };
  const shards = list.split(',').map((s) => Number(s.trim()));
  if (shards.some((n, i) => n !== i + 1)) return { error: `the \`ui\` job's shards must be 1..n in order, got [${shards.join(', ')}]` };
  const run = job.match(/^\s+- run: (npx vitest run .*)$/m)?.[1];
  const want = 'npx vitest run --shard ${{ matrix.shard }}/${{ strategy.job-total }}';
  if (run !== want) return { error: `the \`ui\` job must run exactly \`${want}\`, got \`${run ?? 'nothing'}\`` };
  return { count: shards.length };
}

const ids = (specs) => specs.map((s) => `${s.project.name}|${path.relative(process.cwd(), s.moduleId)}`).sort();

async function files(shard) {
  const ctx = await createVitest('test', { watch: false, ...(shard ? { shard } : {}) });
  try {
    const specs = await ctx.globTestSpecifications();
    if (!shard) return ids(specs);
    const Sequencer = ctx.config.sequence.sequencer;
    return ids(await new Sequencer(ctx).shard(specs));
  } finally {
    await ctx.close();
  }
}

let failures = 0;
function check(name, found, expected) {
  if (expected ? found.some((p) => expected.test(p)) : found.length === 0) {
    console.log(`ok    ${name}`);
    return;
  }
  failures += 1;
  console.error(`FAIL  ${name}`);
  console.error(found.length ? `      got:${found.map((f) => `\n        - ${f}`).join('')}` : '      got: no complaints at all');
}

/* ---- the comparison, driven red ---- */
const FULL = ['a|a.test.ts', 'a|b.test.ts', 'b|a.test.ts', 'c|c.test.ts'];
check('shards that together are the full run pass', shardProblems(FULL, [['a|a.test.ts', 'c|c.test.ts'], ['a|b.test.ts', 'b|a.test.ts']]));
check('a file in no shard is named',
  shardProblems(FULL, [['a|a.test.ts'], ['a|b.test.ts', 'b|a.test.ts']]), /c\|c\.test\.ts is in no shard/);
check('a file in two shards is named',
  shardProblems(FULL, [['a|a.test.ts', 'c|c.test.ts'], ['a|a.test.ts', 'a|b.test.ts', 'b|a.test.ts']]), /a\|a\.test\.ts is in shards 1 and 2/);
check('a file only a shard has is named',
  shardProblems(FULL, [[...FULL.slice(0, 2), 'z|z.test.ts'], FULL.slice(2)]), /z\|z\.test\.ts is in a shard but not in the full run/);
check('the workflow reader refuses a ui job with no run line',
  [workflowShards('jobs:\n  ui:\n    strategy:\n      matrix:\n        shard: [1, 2]\n').error ?? ''], /must run exactly/);
check('the workflow reader refuses a missing ui job', [workflowShards('jobs:\n  build:\n    steps: []\n').error ?? ''], /no `ui` job/);

check('shards that spread the sweep pass', spreadProblems([['a|x.tsx', 'b|x.tsx', 'a|y.ts'], ['c|x.tsx', 'd|x.tsx']]));
check('a sweep dealt all to one shard is named',
  spreadProblems([['a|x.tsx', 'b|x.tsx', 'c|x.tsx', 'd|x.tsx'], ['a|y.ts']]), /x\.tsx runs in 4 projects, dealt 4\/0/);
check('an uneven sweep within ceil(parts/n) passes', spreadProblems([['a|x.tsx', 'b|x.tsx', 'c|x.tsx'], ['d|x.tsx', 'e|x.tsx']]));
check('the workflow reader refuses shards that are not 1..n',
  [workflowShards('jobs:\n  ui:\n    strategy:\n      matrix:\n        shard: [1, 3]\n').error ?? ''], /must be 1\.\.n in order/);
check('the workflow reader refuses a run line that is not the sharded one',
  [workflowShards('jobs:\n  ui:\n    strategy:\n      matrix:\n        shard: [1, 2]\n    steps:\n      - run: npx vitest run\n').error ?? ''],
  /must run exactly/);
check('a test:ui that is not `vitest run` is named', uiScriptProblems({ 'test:ui': 'vitest run --reporter=dot' }), /not `vitest run`/);
check('test:ui as `vitest run` passes', uiScriptProblems({ 'test:ui': 'vitest run' }));

/* ---- the real thing ---- */
const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts;
const script = uiScriptProblems(scripts);
if (script.length) {
  failures += 1;
  console.error(`FAIL  ${script.join('; ')}`);
}
const wf = workflowShards(fs.readFileSync('.github/workflows/build.yml', 'utf8'));
if (wf.error) {
  failures += 1;
  console.error(`FAIL  ${wf.error}`);
} else {
  const full = await files(null);
  const shards = [];
  for (let i = 1; i <= wf.count; i += 1) shards.push(await files(`${i}/${wf.count}`));
  const bad = [...shardProblems(full, shards), ...spreadProblems(shards)];
  if (bad.length) {
    failures += 1;
    console.error(`FAIL  the ${wf.count} shards are not the full run of ${full.length} files, spread:${bad.map((f) => `\n        - ${f}`).join('')}`);
  } else {
    console.log(`ok    the ${wf.count} shards (${shards.map((s) => s.length).join(' + ')} files) are the full run's ${full.length} files, each once`);
  }
}

if (failures) {
  console.error(`\n${failures} failure(s) in test-vitest-shards`);
  process.exit(1);
}
console.log('\nall vitest-shard cases pass');
