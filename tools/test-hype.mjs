/**
 * Runs every `*.test.mjs` in tools/hype/ (the film's camera, the music's map and windows, the edit) and in tools/deck/ (the deck's
 * seeded takes), as one build step: both globs go to ONE `node --test`. The runner's steps are `node tools/x.mjs` or `npm run x`, and
 * `node --test` takes a glob only on a command line, so this is that command line. Node 22 reads the glob itself; a folder named alone
 * would be run as a file. (tools/deck's `*.acceptance.test.ts` is not `*.test.mjs`: the acceptance runner runs it, not this.)
 *
 *   node tools/test-hype.mjs [glob ...]    (globs given replace both defaults: tools/test-test-hype.mjs passes one to drive this red,
 *                                           and tools/hype/test-hype.test.mjs passes two to drive the per-glob refusal red)
 *
 * It fails when a test failed, and, for EACH glob on its own, when no test ran for it (nothing matched, the files hold no test, or every
 * test was skipped or todo): one folder's tests passing must not cover for the other's having none. A runner that passes over nothing
 * has only shown that it runs. The count per glob comes from a small reporter (written beside this run, not kept) that tallies, by file,
 * the tests and suites that ran; a file that holds no test is itself reported as one, named by its path, and is not counted.
 */
import { spawnSync } from 'node:child_process';
import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const globs = process.argv.length > 2 ? process.argv.slice(2) : ['tools/hype/*.test.mjs', 'tools/deck/*.test.mjs'];

const tmp = mkdtempSync(path.join(tmpdir(), 'test-hype-'));
let r;
let ran = {};
try {
  const counts = path.join(tmp, 'counts.json');
  const reporter = path.join(tmp, 'reporter.mjs');
  writeFileSync(reporter, `
export default async function* (source) {
  const ran = {};
  for await (const e of source) {
    if (e.type !== 'test:pass' && e.type !== 'test:fail') continue;
    const d = e.data;
    if (d.skip !== undefined || d.todo !== undefined || /\\.mjs$/u.test(d.name) || !d.file) continue;
    ran[d.file] = (ran[d.file] ?? 0) + 1;
  }
  yield JSON.stringify(ran);
}
`);
  r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${reporter}`, `--test-reporter-destination=${counts}`, ...globs], { encoding: 'utf8', maxBuffer: 1 << 26 });
  try { ran = JSON.parse(readFileSync(counts, 'utf8')); } catch { /* the run died before the reporter finished: no test ran */ }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.stdout.write(r.stdout);
process.stderr.write(r.stderr);
if (r.status !== 0) process.exit(r.status ?? 1);
let refused = false;
for (const glob of globs) {
  const files = new Set(globSync(glob).map((f) => path.resolve(f)));
  const n = Object.entries(ran).filter(([f]) => files.has(path.resolve(f))).reduce((s, [, c]) => s + c, 0);
  if (n === 0) {
    console.error(`test-hype: no test ran for ${glob}: no *.test.mjs matched, or the files hold no test`);
    refused = true;
  }
}
if (refused) process.exit(1);
